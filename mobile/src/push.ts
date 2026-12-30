/**
 * Pushregistratie via het bestaande gebruikersmodel van de backend: deze app
 * is daar gewoon een gebruiker met een straal-filter. Twee stappen, zoals de
 * backend het verwacht: register (deviceId + token) en daarna het filter.
 *
 * Stille uren is bewust geschrapt (Chris 15-08): wie nachtrust wil zet zijn
 * telefoon op Niet storen, dat is het patroon dat iedereen al kent.
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { registreerGebruiker, zetPushFilter, zetInstallToken } from './api';
import { bepaalPlek, bepaalPlekSnel } from './locatie';
import type { Instellingen } from './instellingen';
import { effectief } from './premium';
import { GELUIDEN, STANDAARD_GELUID, geldigGeluid, kanaalVoor } from './geluiden';
import { PUSH_BESCHIKBAAR } from './pushBeschikbaar';
import { kritiekVelden } from './pushRegels';
import { iosKritiekToegestaan } from './noodalarm';

const DEVICE_KEY = 'device_id_v1';
const TOKEN_KEY = 'install_token_v1';
const USER_KEY = 'user_id_v1';

async function deviceId(): Promise<string> {
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = `dispatch-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    await AsyncStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export async function laadInstallToken(): Promise<void> {
  zetInstallToken(await AsyncStorage.getItem(TOKEN_KEY));
}

/** In de voorgrond: banner tonen, zacht geluid. */
export function zetNotificatieGedrag(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  // Zonder push (Android zonder google-services.json) geen meldingskanalen:
  // anders staan er in de systeeminstellingen "Alerts"-kanalen die nooit iets
  // brengen.
  if (Platform.OS === 'android' && PUSH_BESCHIKBAAR) {
    // Eén kanaal per geluid: een kanaalgeluid ligt vast zodra het kanaal
    // bestaat, dus je kunt het achteraf niet meer omzetten. De ids liggen vast
    // bij de backend (kanaalVoor in src/geluiden.ts): de server stuurt het
    // kanaal mee dat bij de keuze van de gebruiker hoort. Id, belang en
    // geluid blijven dus zoals ze zijn.
    // De naam zegt sinds 31-10 wat de melding is, niet alleen welk geluid
    // (R8.1). Android werkt naam en uitleg van een bestaand kanaal gewoon bij.
    for (const g of GELUIDEN) {
      const standaard = g.sleutel === STANDAARD_GELUID;
      Notifications.setNotificationChannelAsync(kanaalVoor(g.sleutel), {
        name: standaard ? 'Incident alerts' : `Incident alerts (${g.naam} sound)`,
        description: standaard
          ? 'Fires, floods, storms and other incidents within your radius, from the official agencies.'
          : `The same alerts with the ${g.naam} sound.`,
        // HIGH: shown as a heads-up banner, as people expect from an emergency alert.
        importance: Notifications.AndroidImportance.HIGH,
        sound: `${g.sleutel}.wav`,
      }).catch(() => {});
    }
    // Zonder geluid of banner: een waarschuwing is voorbij (backend, QUIET_CHANNEL).
    Notifications.setNotificationChannelAsync('dispatch_rustig', {
      name: 'When a warning ends',
      description: 'A warning you were alerted to was lowered, lifted or is no longer listed.',
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
    }).catch(() => {});
  }
}

// Premium of niet: App.tsx zet dit zodra de winkel het weet. Tot die tijd
// gaat er niets naar de server (werkPushFilterBij wacht erop), zodat het
// filter van een betalende gebruiker nooit even wordt teruggeschroefd.
let premiumNu: boolean | null = null;
export function zetPremiumVoorPush(premium: boolean): void { premiumNu = premium; }

// Behind the full paywall without a subscription (muurRegels.ts): no alerts at
// all, since a tap would only open the paywall. The setting itself stays, so
// everything is back with the subscription.
let opSlot = false;
export function zetSlotVoorPush(slot: boolean): void { opSlot = slot; }

// Of iOS nu echte kritieke meldingen doorlaat (alleen met de entitlement in
// de build). Ververst vlak voor elk filter dat naar de server gaat.
let iosKritiekNu = false;
async function ververs(): Promise<void> { iosKritiekNu = await iosKritiekToegestaan(); }

/** Het filter zoals het naar de server gaat: zonder Premium alleen het gratis deel (premium.ts). */
function filterVelden(inst: Instellingen) {
  const e = effectief(inst, premiumNu === true);
  return {
    radius: e.straalKm,
    radiusPerDienst: e.straalPerDienst,
    disciplines: e.disciplines,
    priorityLevel: e.alleenGroot ? 'p1' as const : 'all' as const,
    geluid: geldigGeluid(e.geluid),
    geluidPerDienst: e.geluidPerDienst,
    notificationsEnabled: e.notificaties && !opSlot,
    gripOnly: e.gripAlarm,
    airTankers: e.blusvliegtuigen,
    roadCrashes: e.verkeersongevallen,
    fireDanger: e.brandgevaarMelding,
    warningsAllServices: e.waarschuwingenAltijd === true,
    warningEnds: e.waarschuwingVoorbij === true,
    ...kritiekVelden(e.noodalarm === true && e.notificaties && !opSlot, Platform.OS, iosKritiekNu),
    places: e.extraPlekken.map((p) => ({ name: p.naam, lat: p.lat, lon: p.lon })),
    follows: (e.gevolgd ?? []).map((g) => g.id),
  };
}

/**
 * Alleen de installatie aanmelden, zonder push-token. Nodig omdat we anders
 * niemand tellen die de app installeert maar geen meldingen aanzet: de
 * installatieteller op het dashboard telt rijen in `users` (les 17-08, de
 * grote app zakte daardoor van ~150 naar ~90 per dag terwijl Play doortelde).
 * Idempotent: doet niets zodra er al een gebruiker bekend is.
 */
export async function meldInstallatie(): Promise<void> {
  if (!Device.isDevice) return;
  if (await AsyncStorage.getItem(USER_KEY)) return;
  try {
    const user = await registreerGebruiker({ deviceId: await deviceId(), fcmToken: '' });
    if (user.installationToken) {
      await AsyncStorage.setItem(TOKEN_KEY, user.installationToken);
      zetInstallToken(user.installationToken);
    }
    await AsyncStorage.setItem(USER_KEY, user.id);
  } catch { /* offline: volgende start opnieuw */ }
}

/**
 * Vraagt permissie (indien nodig), haalt het pushtoken en zet registratie +
 * filter op de backend. Veilig om vaker aan te roepen.
 */
export async function registreerVoorPushMetInstellingen(inst: Instellingen): Promise<boolean> {
  if (!Device.isDevice) return false;
  // Vangnet: zonder push nooit om meldingstoestemming vragen. De installatie
  // telt wel mee, net als bij een geweigerde toestemming (pushBeschikbaar.ts).
  if (!PUSH_BESCHIKBAAR) { await meldInstallatie(); return false; }
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) { await meldInstallatie(); return false; }

  // The device's own token: APNs on iOS, FCM on Android. The backend sends
  // straight to Apple and Google, so no Expo account is involved.
  const token = String((await Notifications.getDevicePushTokenAsync()).data);
  const plek = await bepaalPlek(inst);

  // Zie werkPushFilterBij: de noodplek midden in Nederland gaat nooit mee.
  const plekVelden = plek.bron === 'geen' || plek.bron === 'buiten-au' ? {} : { lat: plek.lat, lon: plek.lon };

  const user = await registreerGebruiker({
    deviceId: await deviceId(), fcmToken: token, ...plekVelden,
  });
  if (user.installationToken) {
    await AsyncStorage.setItem(TOKEN_KEY, user.installationToken);
    zetInstallToken(user.installationToken);
  }
  await AsyncStorage.setItem(USER_KEY, user.id);

  await ververs();
  await zetPushFilter(user.id, {
    ...plekVelden,
    ...filterVelden(inst),
  });
  return true;
}

/** Het opgeslagen gebruikers-id, of null zolang er nog niet geregistreerd is. */
export async function huidigeGebruiker(): Promise<string | null> {
  return AsyncStorage.getItem(USER_KEY);
}

/**
 * Zorgt dat er een gebruiker bestaat, en vraagt zo nodig eerst toestemming
 * voor meldingen. Nodig voor capcodes: een capcode volgen betekent pushes
 * voor die capcode, ook als de gewone buurtmeldingen uit staan.
 * Levert null als de gebruiker de toestemming weigert.
 */
export async function zorgVoorGebruiker(inst: Instellingen): Promise<string | null> {
  const bestaand = await AsyncStorage.getItem(USER_KEY);
  if (bestaand) return bestaand;
  const gelukt = await registreerVoorPushMetInstellingen(inst);
  if (!gelukt) return null;
  return AsyncStorage.getItem(USER_KEY);
}

/**
 * Filter bijwerken zonder opnieuw te registreren (bij gewijzigde instellingen).
 *
 * Gooit door bij een mislukking, zodat de aanroeper de gebruiker kan
 * waarschuwen. Dat is nodig voor de schakelaar "meldingen ontvangen": stil
 * falen betekent daar dat de app "uit" toont terwijl de server vrolijk door
 * pusht — zichtbaar aan, onzichtbaar kapot (melding Geert 24-08).
 */
let laatsteUpdate = Promise.resolve();
export function werkPushFilterBij(inst: Instellingen): Promise<void> {
  const opdracht = laatsteUpdate.then(() => stuurInstellingen(inst));
  laatsteUpdate = opdracht.catch(() => {});
  return opdracht;
}
async function stuurInstellingen(inst: Instellingen): Promise<void> {
  const userId = await AsyncStorage.getItem(USER_KEY);
  if (!userId) return;
  // Nog niet bekend of dit Premium is: wachten, niet gokken.
  if (premiumNu === null) return;
  // GEEN verse GPS-fix afwachten. bepaalPlek gunt zichzelf tot zes seconden
  // voor een fix, en pas dáárna ging het filter de deur uit. Wie de schakelaar
  // omzette en meteen zijn telefoon wegleefde, bevroor de app voordat het
  // verzoek verstuurd was — precies wat Geert overkwam: 's avonds meldingen
  // uitgezet, toch de hele nacht pushes. Het anker verandert hier trouwens
  // toch niet: dat verhuist alleen bij een expliciete actie.
  const plek = await bepaalPlekSnel(inst);
  // Niets bekend (null) of de noodplek midden in Nederland: geen coördinaten
  // meesturen. Die noodplek mag je nooit naar de server sturen — dan verhuist
  // iemands pushgebied naar de Veluwe omdat hij de locatietoestemming introk
  // of de app een fix miste (gevonden 18-08). De server laat de opgeslagen
  // plek staan als lat/lon ontbreken, dus de rest van het filter gaat gewoon
  // door; juist bij het UITZETTEN van meldingen is dat wat telt.
  const plekVelden = !plek || plek.bron === 'geen' || plek.bron === 'buiten-au' ? {} : { lat: plek.lat, lon: plek.lon };
  await ververs();
  await zetPushFilter(userId, {
    ...plekVelden,
    ...filterVelden(inst),
  });
}
