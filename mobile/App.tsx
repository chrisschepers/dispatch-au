/**
 * Dispatch Australia: emergency incidents near you, from the official
 * Australian agency feeds. Built on the 112 Meldingen app: Nearby, Map and
 * Settings plus a Search tab on the system tab bar (src/navigatie.tsx), a
 * short introduction with the two permission questions, and a detail screen
 * in every tab.
 */
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { View, Text, ActivityIndicator, Appearance } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { InstellingenProvider, useInstellingen } from './src/instellingen';
import { ThemaProvider, useThema } from './src/thema';
import { T, PALET_LICHT, PALET_DONKER, type Palet } from './src/theme';
import { vraagLocatiePermissie } from './src/locatie';
import { laadInstallToken, zetNotificatieGedrag, meldInstallatie, registreerVoorPushMetInstellingen, werkPushFilterBij, zetPremiumVoorPush, zetSlotVoorPush } from './src/push';
import { laadAppConfig, volledigeMuur } from './src/appConfig';
import { bepaalGroep, leesGroep } from './src/muur';
import { muurGeldt, muurStand, WINKEL_WACHT_MS, type Groep } from './src/muurRegels';
import { startMeting } from './src/meting';
import IntroScreen from './src/screens/IntroScreen';
import SlotScreen from './src/screens/SlotScreen';
import { PremiumPoort, usePremium } from './src/premiumPoort';
import { AbonnementProvider, useAbonnement } from './src/abonnement';
import { aanbodBesluit } from './src/abonnementRegels';
import { navRef, luisterNaarMeldingTikken } from './src/meldingOpenen';
import { telOpening } from './src/recensie';
import { TussendoorKlaarzetten } from './src/tussendoor';
import { TabNavigatie } from './src/navigatie';
import { Navigatiebalk } from './src/components/Navigatiebalk';

/**
 * Het opstartscherm van het systeem blijft staan tot de app weet wat hij
 * moet tonen (instellingen geladen, startscherm al gezien of niet, stand van
 * het abonnement). Zo zit er geen leeg vlak of draaiertje tussen het logo en
 * het eerste scherm. Hooguit 3 s: blijft het opstarten ergens hangen, dan
 * gaat het toch weg en neemt het Laadscherm het over. Zonder de native
 * module (oude build) doen beide aanroepen niets.
 */
SplashScreen.preventAutoHideAsync().catch(() => {});
setTimeout(() => { SplashScreen.hideAsync().catch(() => {}); }, 3000);

/**
 * Vangnet: een JS-fout bij het opstarten gaf een stil wit scherm (melding
 * Chris, build 6). Met deze boundary staat de fout leesbaar op het scherm,
 * zodat een tester hem kan doorsturen in plaats van 'er gebeurt niks'.
 *
 * De boundary hangt buiten de ThemaProvider, dus de kleuren komen uit
 * Appearance. Die geeft na setColorScheme (thema.tsx) de keuze in de app
 * terug, en anders de stand van de telefoon. Bij een fout verdwijnt de
 * Systeembalk mee met de rest van de app; daarom zet de foutpagina zelf de
 * statusbalk en de Android-navigatiebalk.
 */
class FoutVanger extends React.Component<{ children: React.ReactNode }, { fout: Error | null }> {
  state = { fout: null as Error | null };
  static getDerivedStateFromError(fout: Error) { return { fout }; }
  // Fout tijdens het opstarten: meteen het opstartscherm weg, niet pas na
  // de 3 s, anders lijkt de app te hangen.
  componentDidCatch() { SplashScreen.hideAsync().catch(() => {}); }
  render() {
    if (this.state.fout) {
      const P = Appearance.getColorScheme() === 'dark' ? PALET_DONKER : PALET_LICHT;
      const stijl = P.donker ? 'light' : 'dark';
      return (
        <View style={{ flex: 1, backgroundColor: P.bg, justifyContent: 'center', padding: 24 }}>
          <StatusBar style={stijl} />
          <Navigatiebalk stijl={stijl} />
          <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: P.textPrimary }}>
            Something went wrong
          </Text>
          <Text style={{ marginTop: 10, color: P.textSecondary, fontSize: 13 }} selectable>
            {String(this.state.fout)}
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

const ONBOARD_KEY = 'dispatch.onboarded.v2';

/**
 * Wat er onder het opstartscherm klaarstaat: een leeg vlak in de grondkleur,
 * zonder logo of emoji die het opstartscherm nadoen. Duurt het opstarten
 * langer dan 2 s (het opstartscherm gaat na 3 s hoe dan ook weg), dan een
 * klein draaiertje met 'Loading…'. Zo zie je bij het testen nog steeds of
 * React draait of dat de bundel al eerder sneuvelde.
 */
function Laadscherm() {
  const C = useThema();
  const [traag, setTraag] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setTraag(true), 2000);
    return () => clearTimeout(t);
  }, []);
  return (
    <View
      style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
    >
      {traag && (
        <>
          <ActivityIndicator color={C.textSecondary} />
          <Text style={[T.klein, { color: C.textSecondary, marginTop: 8 }]}>Loading…</Text>
        </>
      )}
    </View>
  );
}

/**
 * Navigatiekleuren volgen het thema; anders flitst er wit tussen schermen.
 * `dark` stuurt ook de tabbalk en de koppen (licht of donker, los van het
 * systeem), `card` is de achtergrond van de Android-tabbalk en `background`
 * die van de native container.
 */
function navThemaVoor(C: Palet) {
  const basis = C.donker ? DarkTheme : DefaultTheme;
  return {
    ...basis,
    colors: {
      ...basis.colors,
      background: C.bg,
      card: C.card,
      primary: C.accent,
      text: C.textPrimary,
      border: C.border,
    },
  };
}

const AANBOD_KEY = 'dispatch.premiumAanbod.v1';

/**
 * Het Premium-scherm uit zichzelf tonen, op twee momenten en verder nooit:
 * één keer na het startscherm (de proefperiode aanbieden), en één keer als
 * een abonnement is afgelopen. Daarna alleen nog als iemand zelf op een
 * vergrendelde functie tikt.
 */
function PremiumAanbod() {
  const abonnement = useAbonnement();
  const { vraag, meldAanbodBeslist } = usePremium();
  const gedaan = useRef(false);
  useEffect(() => {
    if (gedaan.current) return;
    const besluit = aanbodBesluit({
      vereist: abonnement.vereist, premium: abonnement.premium, toegang: abonnement.toegang,
      productGeladen: abonnement.productGeladen, heeftProduct: abonnement.product != null,
    });
    if (besluit === 'wacht') return;
    if (besluit === 'niet') {
      // Geen product (winkel hapert): het scherm blijft weg, zonder het als
      // getoond te onthouden. Bij de volgende start komt de vraag opnieuw.
      if (abonnement.vereist && !abonnement.premium) { gedaan.current = true; meldAanbodBeslist(); }
      return;
    }
    gedaan.current = true;
    const soort = abonnement.wasActief ? 'verlopen' : 'intro';
    AsyncStorage.getItem(AANBOD_KEY).then((v) => {
      if (v !== soort) {
        AsyncStorage.setItem(AANBOD_KEY, soort).catch(() => {});
        vraag(soort);
      }
      // Het scherm staat er nu, of het komt niet: de reclame mag verder.
      meldAanbodBeslist();
    }).catch(() => meldAanbodBeslist());
  }, [abonnement.vereist, abonnement.premium, abonnement.toegang, abonnement.productGeladen, abonnement.product, abonnement.wasActief, vraag, meldAanbodBeslist]);
  // Laadt het product niet (geen netwerk, winkel hapert), dan komt het
  // scherm ook niet uit zichzelf: na acht seconden mag de reclame verder.
  useEffect(() => {
    const t = setTimeout(meldAanbodBeslist, 8000);
    return () => clearTimeout(t);
  }, [meldAanbodBeslist]);
  return null;
}

function Binnenkant() {
  const C = useThema();
  // Statusbalk mee: donkere letters op licht, lichte op donker.
  const navThema = useMemo(() => navThemaVoor(C), [C]);
  const { inst, geladen, zet } = useInstellingen();
  const abonnement = useAbonnement();
  const [onboarded, setOnboarded] = useState<boolean | null>(null);
  // The full paywall for new installs (muurRegels.ts).
  const [groep, setGroep] = useState<Groep | null>(null);
  const [server, setServer] = useState<boolean | null>(null);
  const [opgegeven, setOpgegeven] = useState(false);
  const vol = groep !== null && muurGeldt(groep, server);
  const muur = muurStand({
    geldt: vol, vereist: abonnement.vereist, premium: abonnement.premium, toegang: abonnement.toegang,
    productGeladen: abonnement.productGeladen, heeftProduct: abonnement.product != null, opgegeven,
  });
  useEffect(() => {
    if (!onboarded || muur !== 'wacht') return;
    const t = setTimeout(() => setOpgegeven(true), WINKEL_WACHT_MS);
    return () => clearTimeout(t);
  }, [onboarded, muur]);

  useEffect(() => {
    laadInstallToken();
    zetNotificatieGedrag();
    // Firebase Analytics for Google Ads (iPhone; src/meting.ts decides when).
    startMeting();
    // Kaarttijden uit de backend; zonder verbinding de ingebouwde waarden.
    laadAppConfig().then(() => setServer(volledigeMuur()));
    leesGroep().then((g) => setGroep((h) => h ?? g));
    // Installatie meteen aanmelden, ook zonder push. Anders telt het dashboard
    // alleen wie meldingen aanzet (zie meldInstallatie).
    meldInstallatie().catch(() => {});
    // Tikken op een push opent die melding (ook als de app dicht was).
    const stopLuisteren = luisterNaarMeldingTikken();
    AsyncStorage.getItem(ONBOARD_KEY)
      .then((v) => setOnboarded(v === '1'))
      .catch(() => setOnboarded(false));
    // Vangnet: wat er ook gebeurt, na 3 s tonen we de app.
    const t = setTimeout(() => setOnboarded((h) => (h === null ? false : h)), 3000);
    return () => { clearTimeout(t); stopLuisteren(); };
  }, []);

  /**
   * Instellingen gewijzigd → filter op de backend laten meelopen.
   *
   * Deze lijst moet ELKE waarde bevatten die in werkPushFilterBij() meegaat.
   * Ging fout (18-08): de handmatige plek stond er niet in. Wie "Huidige
   * locatie" uitzette en dáárna een plaats intypte, stuurde alleen bij het
   * omzetten van de schakelaar iets naar de server — en op dat moment was er
   * nog geen plaats gekozen, dus ging de GPS-plek mee. De ingetypte plaats
   * bereikte de server nooit en de pushes bleven om je oude locatie draaien.
   * Zelfde les als in de grote app (1.4.6, anker versus weergave-locatie).
   *
   * Kort uitstellen zodat een reeks wijzigingen (plaatsnaam, breedte, lengte)
   * één verzoek wordt in plaats van drie.
   */
  // Premium of niet bepaalt wat er naar de server gaat (premium.ts). Pas
  // doorgeven als de winkel het weet; tot dan blijft het filter zoals het was.
  const premiumBekend = !abonnement.vereist || abonnement.toegang !== 'onbekend' || abonnement.premium;
  useEffect(() => {
    if (premiumBekend) zetPremiumVoorPush(abonnement.premium);
  }, [premiumBekend, abonnement.premium]);

  useEffect(() => {
    if (!onboarded || !premiumBekend || groep === null || muur === 'wacht') return;
    zetSlotVoorPush(muur === 'muur');
    const t = setTimeout(() => { werkPushFilterBij(inst).catch(() => {}); }, 400);
    return () => clearTimeout(t);
  }, [
    onboarded, premiumBekend, groep, muur, abonnement.premium, inst.extraPlekken, inst.verkeersongevallen, inst.brandgevaarMelding, inst.waarschuwingenAltijd, inst.waarschuwingVoorbij,
    inst.straalKm, inst.straalPerDienst,
    inst.disciplines, inst.alleenGroot, inst.gripAlarm, inst.blusvliegtuigen, inst.notificaties,
    inst.volgLocatie, inst.handLat, inst.handLon,
    inst.geluid, inst.geluidPerDienst, inst.gevolgd, inst.noodalarm,
  ]);

  // Telt mee voor het moment van de recensievraag (recensie.ts); pas na het
  // startscherm, de eerste keer is geen "keer openen".
  useEffect(() => { if (onboarded) telOpening(); }, [onboarded]);

  // Voor de gratis versie wacht opstarten niet op de winkel; alleen achter de
  // volledige muur (muurRegels.ts) wel, hooguit WINKEL_WACHT_MS.
  const opstarten = !geladen || onboarded === null || groep === null || (onboarded && muur === 'wacht');

  // Klaar met opstarten: het opstartscherm weg, het eerste scherm staat er.
  useEffect(() => {
    if (!opstarten) SplashScreen.hideAsync().catch(() => {});
  }, [opstarten]);

  if (opstarten) return <Laadscherm />;
  if (!onboarded) {
    return <IntroScreen klaar={async () => {
      // First the group, then the app: otherwise the free version flashes by.
      setGroep(await bepaalGroep());
      setServer(volledigeMuur());
      AsyncStorage.setItem(ONBOARD_KEY, '1').catch(() => {});
      setOnboarded(true);
    }} />;
  }
  if (muur === 'muur') return <PremiumPoort vol><SlotScreen /></PremiumPoort>;
  return (
    <PremiumPoort vol={vol}>
      <PremiumAanbod />
      {/* Free version: one full-screen ad ready for going back from an
          incident (tussendoor.ts); nothing for Premium. */}
      <TussendoorKlaarzetten />
      <NavigationContainer theme={navThema} ref={navRef}>
        {/* Eén navigatietaal (audit 20-08): elk subscherm dezelfde native kop
            als Detail, in plaats van losse chevron-knopjes per scherm. */}
        <TabNavigatie />
      </NavigationContainer>
    </PremiumPoort>
  );
}

/**
 * Los component: de systeembalken moeten binnen de ThemaProvider hangen.
 * Lichte tekens op donker, donkere op licht; op Android ook de knoppen van de
 * navigatiebalk, die over de tabbalk liggen.
 */
function Systeembalk() {
  const C = useThema();
  const stijl = C.donker ? 'light' : 'dark';
  return (
    <>
      <StatusBar style={stijl} />
      <Navigatiebalk stijl={stijl} />
    </>
  );
}

export default function App() {
  return (
    <FoutVanger>
    <SafeAreaProvider>
      <InstellingenProvider>
        <ThemaProvider>
          <Systeembalk />
          <AbonnementProvider>
            <Binnenkant />
          </AbonnementProvider>
        </ThemaProvider>
      </InstellingenProvider>
    </SafeAreaProvider>
    </FoutVanger>
  );
}

