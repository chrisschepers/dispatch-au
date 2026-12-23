/**
 * Eén melding in mensentaal: wat, waar, wie erheen gaat en met welk soort
 * voertuig, plus de oorspronkelijke meldtekst voor wie het naadje wil weten.
 * Codes vertalen we; we verbergen ze niet voor wie doorleest.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Share, Image, Linking, Platform, Pressable, Alert, useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { GebiedVerloop } from '../components/GebiedVerloop';
import { MiniKaart } from '../components/MiniKaart';
import { BrandendIcoon, BotsingIcoon, VlammenIcoon } from '../components/IncidentIcoon';
import type { CompositeNavigationProp, RouteProp } from '@react-navigation/native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { NativeBottomTabNavigationProp } from '@react-navigation/bottom-tabs/unstable';
import {
  haalMelding, haalVerloop, deelPad,
  type Melding, type VerloopRegel,
} from '../api';
import { afstandKm } from '../afstand';
import { misschienVragen } from '../recensie';
import { misschienTussendoor } from '../tussendoor';
import { misschienAanbod } from '../aanbod';
import { LookAround } from '../../modules/look-around';
import { useInstellingen } from '../instellingen';
import { bepaalPlekSnel } from '../locatie';
import { binnenGebied, binnenTekst, deltaOm, heeftVlak } from '../gebied';
import { niveauVan } from '../kaartFilter';
import { Reclame } from '../components/Reclame';
import { reclameOnderMelding } from '../reclameRegels';
import {
  vertaalMelding, tijdTekst, nettePlaats, plaatsRegel, afstandTekst, plaatsOnnauwkeurig,
} from '../vertaal';
import { T, F, isIOS, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import { Drukbaar } from '../components/Drukbaar';
import { Icoon } from '../components/Icoon';
import { ICONEN, type IcoonNaam } from '../iconen';
import { bronVan, domeinVan } from '../bronnen';
import { watNu } from '../watNu';
import type { StapelParams, TabParams } from '../navigatie';
import { useInhoudMaat } from '../inhoudMaat';
import { leesbaar, mengKleur, opKleur } from '../kleur';
import { metGevolgd, zonderGevolgd, MAX_GEVOLGD } from '../premium';
import { meetStap } from '../meting';
import { huidigeGebruiker, werkPushFilterBij } from '../push';
import { PUSH_BESCHIKBAAR } from '../pushBeschikbaar';
import { haalBrandToestellen } from '../vluchten';
import { grootLabel, inzetTekst, inzetTijd, samenvattingTekst, type BrandSamenvatting, type BrandToestel } from '../vluchtData';
import { rolTekst } from '../vliegtuigData';
import { klok } from '../spoor';
import { ToestelRondje, kleurVan } from '../components/VliegtuigMarker';
import { usePremium } from '../premiumPoort';
import { haalWegenBij } from '../wegen';
import { useWindBij } from '../wind';
import { WindBlok } from '../components/WindBlok';
import { beeldOm, benedenwinds } from '../windData';
import { wegSoortVoor, wegNaam, wegZin, uniekeWegen, WEG_BRON, WEG_ICOON, WEG_KLEUR, type Weg } from '../wegData';

/** De site van de app; staat onder elk gedeeld incident. */
const APP_SITE = 'https://emergenciesnearme.online';
/** De kleur van "volgen", dezelfde als op het Premium-scherm (premium.ts). */
const VOLG_KLEUR = '#12A4B4';

type Rt = RouteProp<{ Detail: { melding: Melding; vanAlert?: boolean } }, 'Detail'>;
// Detail zit in de stapel van een tabblad, en het kaartje springt naar een
// ander tabblad: dus beide navigators in één type.
type Nav = CompositeNavigationProp<
  NativeStackNavigationProp<StapelParams, 'Detail'>,
  NativeBottomTabNavigationProp<TabParams>
>;

/**
 * Navigeren naar de melding (wens Chris 27-09). iOS: routebeschrijving in
 * Apple Kaarten. Android: een geo:-link, dan kiest de telefoon zelf (Google
 * Maps, Waze, ...). Lukt geen van beide, dan Google Maps op het web.
 */
async function navigeer(lat: number, lon: number, label: string) {
  const naam = encodeURIComponent(label);
  const url = Platform.OS === 'ios'
    ? `maps://?daddr=${lat},${lon}&q=${naam}&dirflg=d`
    : `geo:0,0?q=${lat},${lon}(${naam})`;
  try {
    await Linking.openURL(url);
  } catch {
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`).catch(() => {});
  }
}

/** Street View on the web, when Apple Look Around has nothing here. */
function openStraatbeeld(lat: number, lon: number) {
  Linking.openURL(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`).catch(() => {});
}

/** Is dit moment vandaag (op de klok van het toestel)? */
function vandaag(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

/** Een cijfer met een gekleurd icoontje, zoals de tegeltjes in Instellingen. */
function Tegel({ icoon, kleur, waarde, label }: { icoon: IcoonNaam; kleur: string; waarde: string; label: string }) {
  const styles = useStijlen(maak_styles);
  return (
    <View style={styles.tegel}>
      <View style={[styles.tegelIcoon, { backgroundColor: kleur }]}>
        <Icoon naam={icoon} grootte={14} kleur="#fff" />
      </View>
      <Text style={styles.tegelWaarde} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{waarde}</Text>
      <Text style={styles.tegelLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

/**
 * Sporen voor het kaartje. Werkt er nu iemand: de toestellen die nu werken
 * (hooguit 4). Anders de laatste 3 toestellen van de afgelopen 24 uur, zodat
 * je de volgende ochtend nog ziet waar ze vlogen. Alleen het laatste uur van
 * elk spoor en half doorzichtig: met meer wordt het kaartje één oranje vlek.
 * De lijst komt met wie nu werkt bovenaan, daarna de nieuwste.
 */
function brandSporen(toestellen: BrandToestel[]) {
  const nu = toestellen.some((b) => b.working);
  return toestellen
    .filter((b) => !nu || b.working)
    .slice(0, nu ? 4 : 3)
    .map((b) => ({
      sleutel: `${b.toestel.hex}-${b.flightId ?? ''}`,
      kleur: `${kleurVan(b.toestel)}B3`,
      punten: b.spoor.slice(-60),
    }));
}

export default function DetailScreen() {
  const C = useThema();
  const { premium, vraag } = usePremium();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const { melding: begin, vanAlert } = useRoute<Rt>().params;
  const navigation = useNavigation<Nav>();
  // Op een breed scherm een kolom in het midden in plaats van rand tot rand.
  const { marge, kolom } = useInhoudMaat();
  // Grote tekst (vanaf 150%): de routeregel mag dan over twee regels.
  const groot = useWindowDimensions().fontScale >= 1.5;
  const [melding, setMelding] = useState<Melding>(begin);
  const v = vertaalMelding(melding);
  const doen = v.afgelopen ? null : watNu(niveauVan(melding), melding.discipline);
  // De uitspaartruc in BrandendIcoon schildert de vlamrand in de fondkleur en
  // heeft dus een dékkende kleur nodig. De tegel achter het titel-icoon is de
  // dienstkleur op 0x18 over de grond van het scherm; dit is diezelfde tint
  // als één vaste kleur, zodat de rand naadloos wegvalt. Eerst mengde dit
  // altijd naar wit, wat in het donker een lichte rand om de vlam gaf.
  const tegelFond = mengKleur(v.kleur, C.bg, 0x18 / 255);
  const [verloop, setVerloop] = useState<VerloopRegel[]>([]);
  const { inst, zet } = useInstellingen();
  const [mijnPlek, setMijnPlek] = useState<{ lat: number; lon: number } | null>(null);
  // Pas tonen als het plaatje er echt is: bij 404 (geen beeld, of functie
  // uit op de server) blijft de hoek van het kaartje gewoon leeg.
  const [straatbeeld, setStraatbeeld] = useState<'laden' | 'ok' | 'geen'>('laden');
  // Waar het plaatje vandaan komt. iOS eerst Apple Look Around (gratis, op het
  // toestel, en de Google-daglimiet blijft voor Android); heeft Apple op die
  // plek niets, dan alsnog Google via de backend (wens Chris 27-09).
  const [beeldBron, setBeeldBron] = useState<{ soort: 'apple'; bron: { uri: string } } | null>(null);

  // Terug uit een melding: het moment om eventueel om een recensie te vragen
  // (recensie.ts beslist of het er de tijd voor is). Kort wachten zodat de
  // terug-animatie eerst klaar is.
  // Niet als je via het kaartje weggaat: in de kaartstapel haalt dat Detail
  // van de stapel (pop terug naar de kaart), en dan kwam de vraag over de
  // kaart heen die je net opende.
  // In de stapel van Buurt of Zoeken blijft Detail staan (alleen het tabblad
  // wisselt); kom je terug, dan telt een gewone terug weer.
  //
  // Komt de vraag niet, dan is het hetzelfde rustmoment voor een
  // schermvullende advertentie in de gratis versie (tussendoor.ts, 05-12).
  // Nooit na een waarschuwing of een melding uit een push: dat beslist
  // magTussendoor met het niveau en vanAlert van deze melding.
  const naarKaart = useRef(false);
  const vraagRef = useRef(vraag);
  vraagRef.current = vraag;
  const vertrek = useRef({ niveau: niveauVan(begin), vanAlert: vanAlert === true, premium });
  vertrek.current = { niveau: niveauVan(melding), vanAlert: vanAlert === true, premium };
  useEffect(() => navigation.addListener('focus', () => { naarKaart.current = false; }), [navigation]);
  useEffect(() => () => {
    if (naarKaart.current) return;
    const bij = vertrek.current;
    setTimeout(() => {
      void (async () => {
        if (await misschienVragen()) return;
        // Heel af en toe het Premium-scherm, in plaats van de advertentie.
        if (await misschienAanbod(bij, () => vraagRef.current('incidenten'))) return;
        await misschienTussendoor(bij);
      })();
    }, 700);
  }, []);

  useEffect(() => {
    bepaalPlekSnel(inst).then((p) => { if (p && p.bron !== 'geen' && p.bron !== 'buiten-au') setMijnPlek(p); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let actief = true;
    setVerloop([]);
    const ververs = () => {
      haalVerloop(begin.id).then(v => { if (actief) setVerloop(v); }).catch(() => {});
      haalMelding(begin.id).then(m => { if (actief) setMelding(m); }).catch(() => {});
    };
    ververs();
    const timer = setInterval(() => { if (navigation.isFocused()) ververs(); }, 60000);
    return () => { actief = false; clearInterval(timer); };
  }, [begin.id, navigation]);

  // Blustoestellen bij deze brand (13-11): de backend koppelt bommenwerpers
  // en blushelikopters aan een bush- of grasbrand waar ze boven werken, en
  // geeft ze 24 uur terug. Alleen vragen bij een brandmelding; elke minuut
  // opnieuw zolang het scherm open is. Niets, een oudere backend of een fout:
  // dan blijft het blok weg.
  const [toestellen, setToestellen] = useState<BrandToestel[]>([]);
  const [toestelBron, setToestelBron] = useState<string | null>(null);
  const [samenvatting, setSamenvatting] = useState<BrandSamenvatting | null>(null);
  const isBrand = begin.discipline === 'Fire' && begin.kind !== 'warning';
  useEffect(() => {
    if (!isBrand) return;
    let levend = true;
    const haal = () => {
      if (!navigation.isFocused()) return;
      haalBrandToestellen(begin.id).then((t) => {
        if (levend) { setToestellen(t.toestellen); setToestelBron(t.bron); setSamenvatting(t.samenvatting); }
      }).catch(() => {});
    };
    haal();
    const timer = setInterval(haal, 60_000);
    return () => { levend = false; clearInterval(timer); };
  }, [begin.id, isBrand, navigation]);

  // Afgesloten wegen bij deze melding (05-12): bij een bos- of grasbrand en
  // een overstroming of storm de wegen in de buurt, bij een crash de weg
  // zelf. Elke vijf minuten opnieuw zolang het scherm open is.
  const [wegen, setWegen] = useState<Weg[]>([]);
  const wegSoort = wegSoortVoor(begin);
  const wegLat = begin.lat, wegLon = begin.lon ?? begin.lng;
  useEffect(() => {
    if (!wegSoort || wegLat == null || wegLon == null) return;
    let levend = true;
    const haal = () => {
      if (!navigation.isFocused()) return;
      haalWegenBij(wegLat, wegLon, wegSoort).then((w) => { if (levend) setWegen(w); }).catch(() => {});
    };
    haal();
    const timer = setInterval(haal, 5 * 60_000);
    return () => { levend = false; clearInterval(timer); };
  }, [wegSoort, wegLat, wegLon, navigation]);
  // Een weg die dicht is bij een waarschuwing is veiligheidsinformatie en
  // blijft gratis; de hinder bij een crash is Premium (keuze 05-12).
  const wegenOpSlot = wegSoort === 'crash' && !premium;

  // Delen hoort in de kop: het is een bijactie, geen hoofdknop (audit 20-08).
  // iOS: een echte UIBarButtonItem met het deelsymbool van het systeem, in de
  // tintkleur van de kop (het accent); op iOS 26 krijgt hij vanzelf een
  // glazen capsule. Met een icoon toont iOS het label niet; VoiceOver leest
  // 'Share incident'.
  // Android: een M3-actie in de kopbalk. Raakvlak 48 dp, icoon in
  // onSurfaceVariant, ronde rimpel van 40 dp zoals een M3-icoonknop. Gewone
  // Pressable: Drukbaar kent geen randloze rimpel.
  // Elke optie alleen op haar eigen platform: native-stack verwerkt de
  // knoppenlijst ook op Android. Opnieuw zetten als de volledige melding
  // binnen is (met straat en status), anders deelt de knop de korte versie.
  useLayoutEffect(() => {
    navigation.setOptions(isIOS
      ? {
        unstable_headerRightItems: () => [{
          type: 'button',
          label: 'Share',
          icon: { type: 'sfSymbol', name: ICONEN.delen.ios },
          onPress: deel,
          accessibilityLabel: 'Share incident',
        }],
      }
      : {
        headerRight: () => (
          <Pressable
            onPress={deel}
            accessibilityRole="button"
            accessibilityLabel="Share incident"
            android_ripple={{ color: C.rimpel, borderless: true, radius: 20 }}
            style={styles.deelKnop}
          >
            <Icoon naam="delen" grootte={24} kleur={C.textSecondary} />
          </Pressable>
        ),
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, melding, C]);

  const lat = melding.lat, lon = melding.lon ?? melding.lng;
  // De wind bij een bos- of grasbrand die nog loopt (23-12, gratis), en het
  // vlak onder de wind (Premium).
  const wind = useWindBij(wegSoort === 'fire' && !v.afgelopen, lat, lon);
  const windVlak = React.useMemo(
    () => (wind && lat != null && lon != null ? benedenwinds(lat, lon, wind, melding.geometry, plaatsOnnauwkeurig(melding)) : null),
    // Alleen bij andere cijfers: windNu geeft elke keer een gelijke stand terug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wind?.van, wind?.kmh, lat, lon, melding],
  );
  const opStraat = lat != null && lon != null && !plaatsOnnauwkeurig(melding);

  useEffect(() => {
    if (!opStraat || lat == null || lon == null) return;
    let levend = true;
    // Apple Look Around only: free, on the device, and it covers the
    // Australian capitals and many towns. No image is better than a paid one.
    if (LookAround) {
      LookAround.snapshot(lat, lon, 348, 222)
        .then((uri) => { if (levend && uri) setBeeldBron({ soort: 'apple', bron: { uri } }); })
        .catch(() => {});
    }
    return () => { levend = false; };
  }, [opStraat, lat, lon]);

  function openBeeld() {
    if (lat == null || lon == null) return;
    if (beeldBron?.soort === 'apple' && LookAround) {
      LookAround.open(lat, lon).then((ok) => { if (!ok) openStraatbeeld(lat, lon); }).catch(() => openStraatbeeld(lat, lon));
    } else {
      openStraatbeeld(lat, lon);
    }
  }
  const afstand = mijnPlek ? afstandTekst(afstandKm(mijnPlek.lat, mijnPlek.lon, melding)) : null;

  // Eén incident volgen (13-12, Premium): elke verandering geeft een melding,
  // waar het incident ook is (backend/push.mjs, followUpdates). Zelfde gang
  // als de tankerschakelaar: zonder Premium het aanbod, zonder meldingen eerst
  // die aanzetten, en terugdraaien als de server het niet heeft.
  const gevolgd = inst.gevolgd ?? [];
  const volgtDit = premium && gevolgd.some((g) => g.id === melding.id);
  async function wisselVolgen() {
    if (!premium) { vraag('volgen'); return; }
    if (!inst.notificaties) {
      Alert.alert('Alerts are off', 'Switch on alerts in Settings first, then you can follow an incident.');
      return;
    }
    const nieuw = volgtDit
      ? zonderGevolgd(gevolgd, melding.id)
      : metGevolgd(gevolgd, {
        id: melding.id, titel: v.titel, plaats: plaatsRegel(melding.location, melding.city) ?? '',
        sinds: new Date().toISOString(),
      });
    if (!nieuw) {
      Alert.alert(`You follow ${MAX_GEVOLGD} incidents`, 'Stop following one first. You find them at the top of Nearby.');
      return;
    }
    zet('gevolgd', nieuw);
    try {
      if (!(await huidigeGebruiker())) throw new Error('not registered');
      await werkPushFilterBij({ ...inst, gevolgd: nieuw });
      if (!volgtDit) meetStap('premium_use', 'volgen', 'app');
    } catch {
      zet('gevolgd', gevolgd);
      Alert.alert('That did not work', 'This did not reach the server. Check your connection and try again.');
    }
  }

  // "Premium had je hiervoor gewaarschuwd" (13-12): alleen als dat klopt. Het
  // incident loopt nog, is geen officiële waarschuwing (die krijgt iedereen),
  // ligt binnen je eigen straal en hoort bij een dienst die je volgt. Niet
  // als je hier via een melding kwam: dan ben je gewaarschuwd.
  const kmVanMij = mijnPlek ? afstandKm(mijnPlek.lat, mijnPlek.lon, melding) : null;
  const gemist = PUSH_BESCHIKBAAR && !premium && vanAlert !== true && !v.afgelopen
    && niveauVan(melding) === 0 && kmVanMij != null && kmVanMij <= inst.straalKm
    && (inst.disciplines.length === 0 || inst.disciplines.includes(melding.discipline));
  const plaatsNaam = melding.city ? nettePlaats(melding.city) : null;
  // De bron van precies deze rij als de feed die noemt (verkeer, WA), anders
  // de bron van de staat.
  const bron = melding.bron ?? bronVan(melding.sourceRegion);
  // Rijen van het blok "From the agency" hieronder.
  const vanDeDienst: Array<{ icoon: IcoonNaam; titel: string; sub: string | null }> = [
    // De eigen tekst van de dienst, onveranderd (05-12, zoals de meldtekst
    // in de Nederlandse app); alleen als hij meer zegt dan de titel.
    ...(melding.ruw && melding.ruw.trim().toLowerCase() !== (melding.title ?? '').trim().toLowerCase()
      ? [{ icoon: 'meldtekst' as const, titel: melding.ruw.trim(), sub: 'As published by the agency' }]
      : []),
    { icoon: 'bron', titel: melding.agency || 'Emergency services', sub: bron ? `Source: ${bron.naam}` : melding.sourceRegion ? melding.sourceRegion.toUpperCase() : null },
    // Ended (off the agency's list): say so, with the last status as context.
    // "Responding" on a fire that ended days ago made the map look on fire
    // (melding Chris 08-11).
    v.afgelopen
      ? {
        icoon: 'afgerond' as const, titel: 'Ended',
        sub: [
          melding.status ? `Last status: ${melding.status}` : null,
          (melding.lastSeen ?? melding.updated) ? tijdTekst((melding.lastSeen ?? melding.updated)!) : null,
        ].filter(Boolean).join(' · ') || null,
      }
      : { icoon: 'status' as const, titel: melding.status || 'Status not published', sub: melding.updated ? `updated ${tijdTekst(melding.updated)}` : null },
    ...(melding.resources ? [{ icoon: 'eenheden' as const, titel: `${melding.resources} ${melding.resources === 1 ? 'resource' : 'resources'} assigned`, sub: null }] : []),
    ...(melding.grootte ? [{ icoon: 'grootte' as const, titel: `Size: ${melding.grootte}`, sub: null }] : []),
    ...(melding.gemeente ? [{ icoon: 'gemeente' as const, titel: `${melding.gemeente} council area`, sub: null }] : []),
  ];

  async function deel() {
    const plek = plaatsRegel(melding.location, melding.city);
    const pad = melding.discipline === 'Ambulance' ? null : await deelPad(melding.id);
    const link = APP_SITE + (pad ?? '');
    const bericht = [
      [v.emoji, v.titel, plek].filter(Boolean).join(' · '),
      melding.listed === false ? 'No longer listed' : melding.priority || melding.status,
      [melding.agency, new Date(melding.updated || melding.timestamp).toUTCString()].filter(Boolean).join(' · '),
      melding.officialUrl,
      'Shared from Emergencies Near Me',
    ].filter(Boolean).join('\n');
    try {
      await Share.share(isIOS ? {message:bericht, url:link} : {message:bericht + '\n' + link});
    } catch { Alert.alert('Could not share', 'Please try again.'); }
  }

  return (
    <ScrollView
      style={styles.root}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.inhoud, kolom, { paddingHorizontal: marge }]}
    >
      {/* Icoon in plaats van emoji (audit 20-08): dezelfde reden als in de
          lijst en de tabbalk. Het is meteen het soort-icoon van de kaart. */}
      <View style={styles.titelRij}>
        <View style={[styles.titelIcoon, { backgroundColor: `${v.kleur}18` }]}>
          {v.kaartBrandend ? (
            <BrandendIcoon object={v.kaartBrandend} maat={30} kleur={v.kleur} fond={tegelFond} />
          ) : v.kaartBotsing ? (
            <BotsingIcoon maat={30} kleur={v.kleur} fond={tegelFond} />
          ) : v.kaartVlammen ? (
            <VlammenIcoon vlammen={v.kaartVlammen} maat={28} kleur={v.kleur} />
          ) : (
            <MaterialCommunityIcons name={v.kaartIcoon as never} size={26} color={v.kleur} />
          )}
        </View>
        {/* Kop voor de schermlezer; selecteerbaar, zoals alle gegevens
            hieronder die je wilt kunnen kopiëren of doorsturen. */}
        <Text style={[styles.titel, { flex: 1 }]} accessibilityRole="header" selectable>{v.titel}</Text>
      </View>
      <Text style={styles.sub} selectable>
        {[plaatsRegel(melding.location, melding.city), tijdTekst(melding.timestamp)].filter(Boolean).join(' · ')}
      </Text>

      {gemist ? (
        <Drukbaar
          style={styles.gemist}
          rol="button"
          label="Premium would have alerted you to this"
          hint="Shows what Premium adds"
          onPress={() => vraag('incidenten')}
        >
          <Icoon naam="meldingen" grootte={15} kleur={C.accentTekst} />
          <Text style={styles.gemistTekst}>Premium would have alerted you to this</Text>
          <Icoon naam="chevron" grootte={12} kleur={C.accentTekst} />
        </Drukbaar>
      ) : null}

      {/* Opschaling. De brandweer schaalt op van middel naar groot, zeer groot
          en GRIP; dat is precies het verschil tussen "er staat wat te roken" en
          "de halve regio rijdt uit" (wens Chris 18-08). De backend heelt dit
          uit de ether, dus het kan uren na de melding nog binnenkomen. */}
      {/* Australian Warning System level, with the agency's own advice. */}
      {v.opschaling ? (
        <View style={styles.opschaling}>
          <Icoon naam="waarschuwing" grootte={20} kleur={C.accent} />
          <Text style={styles.opschalingTekst}>
            {v.opschaling}{melding.action ? ` · ${melding.action}` : ''}
          </Text>
        </View>
      ) : null}

      {/* The first question with a warning: is my place inside the area? */}
      {mijnPlek && heeftVlak(melding.geometry) && !v.afgelopen ? (
        binnenGebied(melding.geometry, mijnPlek.lat, mijnPlek.lon) ? (
          <View style={styles.opschaling} accessibilityRole="alert">
            <Icoon naam="waarschuwing" grootte={20} kleur={C.accent} />
            <Text style={styles.opschalingTekst}>{binnenTekst(niveauVan(melding))}</Text>
          </View>
        ) : (
          <Text style={styles.buitenGebied}>Your place is outside this area.</Text>
        )
      ) : null}

      {/* Alleen bij Watch and Act en Emergency Warning (watNu.ts). */}
      {doen ? (
        <View style={[kaartStijl, styles.blok]}>
          <Text style={styles.blokKop} accessibilityRole="header">What to do now</Text>
          <Text style={styles.blokTekst}>{doen.uitleg}</Text>
          {melding.officialUrl ? (
            <Drukbaar
              style={[styles.rij, { marginTop: 6 }]}
              rol="link"
              label={`Read the official advice on ${domeinVan(melding.officialUrl)}`}
              onPress={() => { Linking.openURL(melding.officialUrl!).catch(() => {}); }}
            >
              <Icoon naam="extern" grootte={20} kleur={C.accent} style={styles.rijIcoon} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rijTitel, { color: C.accentTekst }]}>Read the official advice</Text>
                <Text style={styles.rijSub}>{domeinVan(melding.officialUrl)}</Text>
              </View>
            </Drukbaar>
          ) : null}
          {doen.bellen.map((b) => (
            <Drukbaar
              key={b.nummer}
              style={[styles.rij, styles.scheiding]}
              rol="button"
              label={`Call ${b.nummer}. ${b.waarvoor}`}
              onPress={() => { Linking.openURL(b.tel).catch(() => {}); }}
            >
              <Icoon naam="bellen" grootte={20} kleur={C.accent} style={styles.rijIcoon} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rijTitel, { color: C.accentTekst }]}>{`Call ${b.nummer}`}</Text>
                <Text style={styles.rijSub}>{b.waarvoor}</Text>
              </View>
            </Drukbaar>
          ))}
        </View>
      ) : null}

      {lat != null && lon != null && (
        // Tikken opent het kaarttabblad ingezoomd op dit incident: het
        // kaartje is een voorproefje, geen doodlopend plaatje (wens Chris).
        <Drukbaar
          schaal={0.99}
          trillen={false}
          style={[kaartStijl, styles.kaartWrap]}
          label="Show this incident on the map"
          // Het straatbeeld is een knop binnen deze knop; de schermlezer ziet
          // alleen de buitenste. Daarom zit hij er ook als actie op, zodra
          // het plaatje er echt staat.
          acties={opStraat && beeldBron && straatbeeld === 'ok'
            ? [{ naam: 'lookAround', label: 'Look around this place', doe: openBeeld }]
            : undefined}
          // pop: in de kaartstapel terug naar de bestaande kaart in plaats
          // van een tweede kaart erbovenop. t: ook bij dezelfde plek als de
          // vorige keer opnieuw inzoomen.
          onPress={() => {
            naarKaart.current = true;
            navigation.navigate('KaartTab', {
              screen: 'Kaart',
              // Ver genoeg uitzoomen om het gebied, of het vlak onder de wind, te
              // zien; anders is de hele kaart één kleur (23-12).
              params: { lat, lon, id: melding.id, t: Date.now(), delta: premium && windVlak ? beeldOm(windVlak).latitudeDelta * 1.5 : deltaOm(melding.geometry, lat, lon) ?? undefined },
              pop: true,
            });
          }}
        >
          <MiniKaart
            lat={lat} lon={lon} kleur={v.kleur} gebied={v.afgelopen ? null : melding.geometry} niveau={niveauVan(melding)}
            // De sporen van de blustoestellen boven deze brand (12-12): wie nu
            // werkt, en wie de laatste drie uur langskwam. Premium, zoals de lijst.
            sporen={premium ? brandSporen(toestellen) : []}
            wind={wind}
            windVlak={premium ? windVlak : null}
          />
          {/* Straatbeeld linksboven, zoals in de grote app. Alleen als de pin
              op een straat staat: een foto van "midden in de plaats" zegt
              niets en wekt de indruk dat het dáár is. */}
          {opStraat && beeldBron && straatbeeld !== 'geen' && (
            <Drukbaar
              style={[styles.straatbeeld, straatbeeld === 'laden' && styles.verborgen]}
              onPress={openBeeld}
              label="Look around this place"
              schaal={0.96}
            >
              <Image
                key={beeldBron.soort}
                source={beeldBron.bron}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
                onLoad={() => setStraatbeeld('ok')}
                onError={() => {
                  // Apple-plaatje stuk (cache gewist)? Dan alsnog Google.
                  setStraatbeeld('geen');
                }}
              />
              <View style={styles.straatbeeldIcoon}>
                <Icoon naam="straatbeeld" grootte={14} kleur="#fff" />
              </View>
            </Drukbaar>
          )}
          <View style={styles.kaartHint}>
            <Text style={styles.kaartHintTekst}>Tap for the map</Text>
          </View>
        </Drukbaar>
      )}

      {/* Eerlijk zijn over de pin. Niet elke alarmering bevat een straat; dan
          zetten we hem midden in de plaats en dat ziet er even precies uit als
          een echte locatie (wens Chris 16-08). Alleen tonen als het speelt:
          bij de brandweer staat er vrijwel altijd een straat bij, dus die
          krijgt deze regel vanzelf nooit te zien. */}
      {plaatsOnnauwkeurig(melding) && (
        <Text style={styles.pinHint}>
          The agency did not publish an exact address, so the pin is
          {melding.city ? ` in the middle of ${nettePlaats(melding.city)}` : ' approximate'}
          {' '}and not at the exact spot.
        </Text>
      )}

      {/* De wind van nu, alleen bij een brand die nog loopt (23-12). */}
      {wind ? (
        <WindBlok wind={wind} vlak={premium && !!windVlak} onSlot={!premium && windVlak ? () => vraag('wind') : undefined} />
      ) : null}

      {lat != null && lon != null && (
        <Drukbaar
          style={[kaartStijl, styles.navRij]}
          // Een rij, geen knop: oplichten in plaats van inzakken (iOS).
          markeer
          onPress={() => navigeer(lat, lon, plaatsRegel(melding.location, melding.city) || v.titel)}
          label={`Directions to ${plaatsNaam ?? 'the incident'}${afstand ? `, ${afstand}` : ''}`}
        >
          <View style={styles.navIcoon}>
            <Icoon naam="route" grootte={19} kleur="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rijTitel} numberOfLines={groot ? 2 : 1}>
              {plaatsRegel(melding.location, melding.city) || 'Incident location'}
            </Text>
            <Text style={styles.rijSub}>
              {opStraat ? 'Directions to the incident' : `Directions to ${plaatsNaam ?? 'the area'} (approximate)`}
            </Text>
          </View>
          {afstand ? <Text style={styles.nummer}>{afstand}</Text> : null}
          {/* Alleen iOS: Android kent geen chevron, daar zegt de drukstaat het. */}
          {isIOS && <Icoon naam="chevron" grootte={18} kleur={C.textMuted} gewicht="semibold" />}
        </Drukbaar>
      )}

      {/* What the agency publishes: who, the status, how many resources.
          Met de bron en het overheidsdomein erbij: Google Play wil dat elke
          melding herleidbaar is tot de officiële site (afwijzing 26-10). */}
      {PUSH_BESCHIKBAAR && (!v.afgelopen || volgtDit) ? (
        <Drukbaar
          style={[kaartStijl, styles.blok, styles.volg]}
          markeer
          rol={premium ? 'switch' : 'button'}
          aan={premium ? volgtDit : undefined}
          label={volgtDit ? 'Following this incident' : 'Follow this incident'}
          hint={premium ? 'An alert at every change of this incident' : 'Needs Premium. Shows what Premium adds'}
          onPress={() => { void wisselVolgen(); }}
        >
          <View style={[styles.volgTegel, { backgroundColor: volgtDit ? VOLG_KLEUR : mengKleur(VOLG_KLEUR, C.card, 0.16) }]}>
            <Icoon
              naam={volgtDit ? 'volgenAan' : 'volgen'}
              grootte={20}
              kleur={volgtDit ? opKleur(VOLG_KLEUR) : leesbaar(VOLG_KLEUR, C.card, 3)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.volgTitel}>{volgtDit ? 'Following this incident' : 'Follow this incident'}</Text>
            <Text style={styles.rijSub}>
              {volgtDit
                ? 'You get an alert at every change. Tap to stop.'
                : premium
                  ? 'An alert at every change: warning level, status, water bombing.'
                  : 'An alert at every change, wherever you are. Comes with Premium.'}
            </Text>
          </View>
          {!premium ? (
            <Icoon naam="slot" grootte={16} kleur={C.textSecondary} />
          ) : volgtDit ? (
            <Icoon naam="inbegrepen" grootte={22} kleur={leesbaar(VOLG_KLEUR, C.card, 3)} />
          ) : null}
        </Drukbaar>
      ) : null}

      <View style={[kaartStijl, styles.blok]}>
        <Text style={styles.blokKop} accessibilityRole="header">From the agency</Text>
        {vanDeDienst.map(({ icoon, titel, sub }, i) => (
          <View key={icoon} style={[styles.rij, i > 0 && styles.scheiding]}>
            <Icoon naam={icoon} grootte={20} kleur={v.kleur} style={styles.rijIcoon} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rijTitel} selectable>{titel}</Text>
              {sub ? <Text style={styles.rijSub}>{sub}</Text> : null}
            </View>
          </View>
        ))}
        {melding.officialUrl ? (
          <Drukbaar
            style={[styles.rij, styles.scheiding]}
            onPress={() => { Linking.openURL(melding.officialUrl!).catch(() => {}); }}
            kopieerbaar
            label={`Open official advice on ${domeinVan(melding.officialUrl)}`}
          >
            <Icoon naam="extern" grootte={20} kleur={C.accent} style={styles.rijIcoon} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rijTitel, { color: C.accentTekst }]}>Official advice and warnings</Text>
              <Text style={styles.rijSub} selectable>{domeinVan(melding.officialUrl)}</Text>
            </View>
          </Drukbaar>
        ) : null}
      </View>

      {/* De volledige waarschuwing van de dienst: wat er speelt en wat je moet
          doen (05-12). Veiligheidsinformatie, dus altijd gratis. */}
      {melding.tekst ? (
        <View style={[kaartStijl, styles.blok]}>
          <Text style={styles.blokKop} accessibilityRole="header">Warning message</Text>
          <Text style={styles.blokTekst} selectable>{melding.tekst}</Text>
          {bron ? <Text style={[styles.rijSub, { marginTop: 10 }]}>{`Source: ${bron.naam}. Always follow the advice of the agency.`}</Text> : null}
        </View>
      ) : null}

      {/* Luchtinzet bij deze brand (12-12, wens Chris: "met iets meer design,
          zoals het alarmeringsverloop"): drie tegels met de cijfers, dan per
          toestel een regel in een verloop, met zijn eigen rondje. De cijfers
          zijn gratis; welke toestellen en waar ze vlogen is Premium. */}
      {toestellen.length > 0 && (
        <View style={[kaartStijl, styles.blok]}>
          <Text style={styles.blokKop} accessibilityRole="header">Aircraft at this fire</Text>

          {samenvatting && samenvatting.nu > 0 ? (
            <View style={styles.luchtNu} accessible accessibilityLabel={`${samenvatting.nu === 1 ? '1 aircraft is' : `${samenvatting.nu} aircraft are`} water bombing now`}>
              <View style={styles.luchtNuStip} />
              <Text style={styles.luchtNuTekst}>
                {samenvatting.nu === 1 ? '1 aircraft water bombing now' : `${samenvatting.nu} aircraft water bombing now`}
              </Text>
            </View>
          ) : null}

          <View
            style={styles.tegels}
            accessible
            accessibilityLabel={[
              samenvattingTekst(samenvatting),
              `${toestellen.length === 1 ? '1 aircraft' : `${toestellen.length} aircraft`} in the last 24 hours`,
            ].filter(Boolean).join('. ')}
          >
            {samenvatting ? (
              <Tegel icoon="druppel" kleur="#1D7FE0" waarde={samenvatting.rondes === 1 ? '1' : `~${samenvatting.rondes}`} label="Water runs" />
            ) : null}
            <Tegel icoon="blusvliegtuig" kleur="#E85A16" waarde={String(toestellen.length)} label="Aircraft" />
            {samenvatting?.laatste ? (
              <Tegel icoon="wacht" kleur="#6B7280" waarde={klok(samenvatting.laatste)} label={vandaag(samenvatting.laatste) ? 'Last run' : 'Last run, yesterday'} />
            ) : null}
          </View>

          {!premium ? (
            // Zonder Premium: de rondjes van de toestellen als voorproefje.
            <Drukbaar style={styles.luchtSlot} markeer onPress={() => vraag('vliegtuigen')} hint="Shows what Premium adds">
              <View style={styles.luchtSlotKop}>
                <View style={styles.rondjes}>
                  {toestellen.slice(0, 6).map((b, i) => (
                    <View key={b.toestel.hex} style={[styles.rondje, { marginLeft: i === 0 ? 0 : -10, zIndex: 10 - i }]}>
                      <ToestelRondje v={{ role: b.toestel.role, rotor: b.toestel.rotor, track: null }} maat={30} draai={false} />
                    </View>
                  ))}
                  <View style={styles.slotBol}>
                    <Icoon naam="slot" grootte={13} kleur={C.textSecondary} />
                  </View>
                </View>
                {isIOS && <Icoon naam="chevron" grootte={18} kleur={C.textMuted} gewicht="semibold" />}
              </View>
              <Text style={[styles.rijSub, { marginTop: 0 }]}>
                See which aircraft, their water runs and where they flew over the fire with Premium.
              </Text>
            </Drukbaar>
          ) : (
            <View style={styles.luchtLijst}>
              {toestellen.map((b, i) => {
                const soort = [grootLabel(b.toestel), rolTekst(b.toestel), b.toestel.model].filter(Boolean).join(' · ');
                const inzet = inzetTekst(b);
                const tijd = inzetTijd(b);
                return (
                  <Drukbaar
                    key={b.toestel.hex}
                    style={styles.tlRij}
                    markeer
                    onPress={() => navigation.navigate('Vliegtuig', { toestel: b.toestel, vlucht: b.flightId, spoor: b.spoor })}
                    label={[b.naam, soort, b.working ? 'working now' : null, tijd, inzet].filter(Boolean).join(', ')}
                    hint="Shows this aircraft and its track"
                  >
                    <View style={styles.luchtKolom}>
                      {/* Altijd in volle kleur: of hij nu werkt staat in het label ernaast. */}
                      <ToestelRondje v={{ role: b.toestel.role, rotor: b.toestel.rotor, track: null }} maat={30} draai={false} />
                      {i < toestellen.length - 1 && <View style={styles.tlLijn} />}
                    </View>
                    <View style={styles.tlInhoud}>
                      <View style={styles.luchtKop}>
                        <Text style={styles.tlTijd}>{tijd}</Text>
                        {b.working ? (
                          <View style={styles.nuChip}><Text style={styles.nuChipTekst}>Working now</Text></View>
                        ) : null}
                      </View>
                      <Text style={styles.luchtNaam}>{b.naam}</Text>
                      <Text style={styles.rijSub}>{soort}</Text>
                      {inzet ? (
                        <View style={styles.luchtInzet}>
                          <Icoon naam={b.rondes > 0 ? 'druppel' : 'toestand'} grootte={13} kleur={C.accentTekst} />
                          <Text style={styles.luchtInzetTekst}>{inzet}</Text>
                        </View>
                      ) : null}
                    </View>
                    {isIOS && <Icoon naam="chevron" grootte={18} kleur={C.textMuted} gewicht="semibold" style={{ marginTop: 6 }} />}
                  </Drukbaar>
                );
              })}
            </View>
          )}
          <Text style={styles.rijSub}>
            Seen working over this fire in the last 24 hours. Runs are estimated from the flight track. {toestelBron ?? 'Aircraft positions: adsb.lol (ODbL).'}
          </Text>
        </View>
      )}

      {wegen.length > 0 && (
        <View style={[kaartStijl, styles.blok]}>
          <Text style={styles.blokKop} accessibilityRole="header">
            {wegSoort === 'crash' ? 'Traffic impact' : 'Roads closed nearby'}
          </Text>
          {wegenOpSlot ? (
            <Drukbaar style={styles.rij} markeer onPress={() => vraag('wegen')} hint="Shows what Premium adds">
              <Icoon naam="slot" grootte={18} kleur={C.textSecondary} style={styles.rijIcoon} />
              <Text style={[styles.rijSub, { flex: 1 }]}>
                Lanes or roads are closed at this crash. See which, and the delays, with Premium.
              </Text>
            </Drukbaar>
          ) : uniekeWegen(wegen).slice(0, 5).map((w, i) => (
            <View
              key={w.id}
              style={[styles.rij, i > 0 && styles.scheiding]}
              accessible
              accessibilityLabel={`${wegNaam(w)}. ${wegZin(w)}${w.km != null && w.km >= 1 ? `, ${w.km} kilometres away` : ''}`}
            >
              <View style={[styles.wegVak, { backgroundColor: WEG_KLEUR[w.oorzaak] }]}>
                <MaterialCommunityIcons name={WEG_ICOON[w.oorzaak]} size={14} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rijTitel}>{wegNaam(w)}</Text>
                <Text style={styles.rijSub}>{wegZin(w)}</Text>
                {w.advies[0] ? <Text style={styles.rijSub}>{w.advies[0]}</Text> : null}
              </View>
              {w.km != null && w.km >= 1 ? <Text style={styles.nummer}>{w.km} km</Text> : null}
            </View>
          ))}
          <Text style={[styles.rijSub, { marginTop: 8 }]}>{WEG_BRON}</Text>
        </View>
      )}

      {/* Verloop: wie werd wanneer opgeroepen, in gewone zinnen. De backend
          maakt de zinnen (services/verloop.ts); hier staat alleen de vorm.
          Eén regel is geen verloop, dus dan tonen we het blok niet: dat is
          precies wat de eenheden-lijst hierboven al zegt. */}
      {melding.discipline === 'Fire' && lat != null && lon != null && (
        <GebiedVerloop key={melding.id} id={melding.id} lat={lat} lon={lon} warning={melding.kind === 'warning'}/>
      )}
      {verloop.length > 1 && (
        <View style={[kaartStijl, styles.blok]}>
          <Text style={styles.blokKop} accessibilityRole="header">Timeline</Text>
          {verloop.map((r, i) => {
            const bol = r.soort === 'alarmering' ? v.kleur : C.accent;
            return (
              <View key={`${r.at}-${i}`} style={styles.tlRij}>
                {/* De lijn loopt door tussen de bolletjes, maar niet ná de
                    laatste: anders lijkt het alsof er nog iets komt. */}
                <View style={styles.tlKolom}>
                  {/* Wit of bijna-zwart, wat het meest afsteekt: wit op het
                      amber van de ambulance was 2:1. */}
                  <View style={[styles.tlBol, { backgroundColor: bol }]}>
                    <Icoon
                      naam={r.soort === 'alarmering' ? 'alarmering' : r.soort === 'opschaling' ? 'opschaling' : 'afgerond'}
                      grootte={13}
                      kleur={opKleur(bol)}
                      gewicht={r.soort === 'opschaling' ? 'bold' : 'regular'}
                    />
                  </View>
                  {i < verloop.length - 1 && <View style={styles.tlLijn} />}
                </View>
                <View style={styles.tlInhoud}>
                  <Text style={styles.tlTijd} selectable>
                    {new Date(r.at).toLocaleString('en-AU', { day:'numeric', month:'short', hour: 'numeric', minute: '2-digit' })}
                    {r.kop ? `  ·  ${r.kop}` : ''}
                  </Text>
                  <Text style={styles.tlTekst} selectable>{r.tekst}</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <View style={[kaartStijl, styles.blok]}>
        <Text style={styles.blokKop} accessibilityRole="header">Good to know</Text>
        <Text style={styles.blokTekst}>
          This app shows public information published by the emergency services. It is not an
          emergency service and it can be delayed or incomplete. In an emergency, call 000. Always
          follow the advice of the agency.
        </Text>
      </View>

      {/* Free version: one ad at the very bottom, after everything about the
          incident. Not under a Watch and Act or Emergency Warning, and not
          when the incident opened from an alert (reclameRegels.ts). */}
      {reclameOnderMelding(niveauVan(melding), vanAlert === true) && <Reclame plek="detail" />}

    </ScrollView>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  deelKnop: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  inhoud: { padding: 16, paddingBottom: 32, gap: 12 },
  titel: { ...T.titel, color: C.textPrimary },
  titelRij: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // borderCurve 'continuous': de vloeiende iOS-hoek op vlakken met afgeronde
  // hoeken; Android negeert hem.
  titelIcoon: {
    width: 46, height: 46, borderRadius: 13, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center',
  },
  sub: { ...T.body, color: C.textSecondary, marginTop: -6 },
  kaartWrap: { height: 180, overflow: 'hidden' },
  straatbeeld: {
    position: 'absolute', left: 10, top: 10, width: 116, height: 74,
    borderRadius: 10, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: C.chipBg,
    borderWidth: 2, borderColor: C.card,
  },
  // Onzichtbaar tot het plaatje er is, en dan ook niet aanraakbaar: een tik
  // op die plek opent gewoon de kaart.
  verborgen: { opacity: 0, pointerEvents: 'none' },
  straatbeeldIcoon: {
    position: 'absolute', right: 5, bottom: 5, borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.55)', padding: 4,
  },
  navRij: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  navIcoon: {
    width: 32, height: 32, borderRadius: 9, borderCurve: 'continuous', backgroundColor: '#2f6fde',
    alignItems: 'center', justifyContent: 'center',
  },
  // Dicht vlak, geen glas: de kaart eromheen knipt af (overflow: 'hidden'),
  // en glas mag geen knippende ouder hebben. Vast wit was in het donker wit
  // op wit.
  kaartHint: {
    position: 'absolute', right: 10, bottom: 10,
    backgroundColor: C.zwevend, borderRadius: 999,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  pinHint: { ...T.klein, color: C.textSecondary, marginTop: 6, marginHorizontal: 4 },
  kaartHintTekst: { fontSize: 12, fontWeight: F.weightSemibold, color: C.textPrimary },
  blok: { padding: 16 },
  tlRij: { flexDirection: 'row', gap: 12 },
  tlKolom: { alignItems: 'center', width: 24 },
  tlBol: {
    width: 24, height: 24, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  tlLijn: { flex: 1, width: 2, backgroundColor: C.separator, marginVertical: 2 },
  tlInhoud: { flex: 1, paddingBottom: 14 },
  tlTijd: { ...T.klein, color: C.textSecondary, marginBottom: 2 },
  tlTekst: { ...T.body, color: C.textPrimary },
  blokKop: { ...T.sectie, color: C.textSecondary, marginBottom: 8 },
  blokTekst: { ...T.body, color: C.textPrimary },
  meldtekst: { ...T.klein, color: C.textSecondary },
  opschaling: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: C.accentSoft, borderRadius: 12, borderCurve: 'continuous',
    paddingHorizontal: 12, paddingVertical: 10, marginTop: 2,
  },
  // accentTekst: het gewone accent haalt op accentSoft geen 4.5:1.
  opschalingTekst: { ...T.rij, color: C.accentTekst, flex: 1 },
  buitenGebied: { ...T.klein, color: C.textSecondary, paddingHorizontal: 20, marginTop: 6 },
  // Eén regel onder de plaats, geen blok: het is een wenk, geen waarschuwing.
  gemist: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  gemistTekst: { ...T.klein, fontWeight: F.weightSemibold, color: C.accentTekst },
  volg: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  volgTegel: {
    width: 36, height: 36, borderRadius: 10, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center',
  },
  volgTitel: { ...T.rij, color: C.textPrimary },
  rijIcoon: { width: 24 },
  wegVak: {
    width: 24, height: 24, borderRadius: 6, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center',
  },
  rij: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 10 },
  scheiding: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator },
  rijTitel: { ...T.body, color: C.textPrimary },
  // textSecondary, niet textMuted: dat is op wit maar ~2:1, te licht voor
  // tekst die iets zegt. textMuted blijft voor chevrons en plaatshouders.
  rijSub: { ...T.klein, color: C.textSecondary, marginTop: 2 },
  nummer: { fontSize: T.klein.fontSize, color: C.textSecondary, fontVariant: ['tabular-nums'] },
  // Luchtinzet (12-12): tegels met de cijfers en een verloop per toestel.
  tegels: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  tegel: {
    flex: 1, backgroundColor: C.chipBg, borderRadius: 14, borderCurve: 'continuous',
    paddingHorizontal: 10, paddingVertical: 12,
  },
  tegelIcoon: {
    width: 26, height: 26, borderRadius: 7, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center', marginBottom: 8,
  },
  tegelWaarde: {
    fontSize: 20, lineHeight: 25, fontWeight: F.weightBold, color: C.textPrimary,
    fontVariant: ['tabular-nums'], letterSpacing: -0.3,
  },
  tegelLabel: { ...T.klein, color: C.textSecondary, marginTop: 1 },
  luchtNu: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: C.accentSoft, borderRadius: 12, borderCurve: 'continuous',
    paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10,
  },
  luchtNuStip: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent },
  luchtNuTekst: { ...T.rij, color: C.accentTekst, flex: 1, fontWeight: F.weightSemibold },
  luchtSlot: { gap: 8, paddingVertical: 4, marginBottom: 12 },
  luchtSlotKop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rondjes: { flexDirection: 'row', alignItems: 'center' },
  rondje: { borderRadius: 17, borderWidth: 2, borderColor: C.card },
  slotBol: {
    width: 34, height: 34, borderRadius: 17, marginLeft: -10,
    backgroundColor: C.chipBg, borderWidth: 2, borderColor: C.card,
    alignItems: 'center', justifyContent: 'center',
  },
  luchtLijst: { marginBottom: 2 },
  luchtKolom: { alignItems: 'center', width: 30 },
  luchtKop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  luchtNaam: { ...T.rij, color: C.textPrimary, fontWeight: F.weightSemibold },
  luchtInzet: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  luchtInzetTekst: { ...T.klein, color: C.accentTekst, fontWeight: F.weightSemibold, flex: 1 },
  nuChip: {
    backgroundColor: C.accentSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 2,
  },
  nuChipTekst: { fontSize: 11, fontWeight: F.weightSemibold, color: C.accentTekst },
});
