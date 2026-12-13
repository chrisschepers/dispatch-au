/**
 * De nagebouwde schermen in het telefoontje van het startscherm, op de vaste
 * maat van Toestel (320×693). Waar het kan met de échte onderdelen van de app
 * (MeldingRij, de dienstkleuren, de geluidsnamen), zodat het voorbeeld er
 * precies zo uitziet als wat je daarna krijgt.
 *
 * Dat geldt per platform: de tabbalk, de chips en de instellingenrijen zijn
 * op iOS en Android elk die van de echte app op dat platform (navigatie.tsx,
 * BuurtScreen, InstellingenScreen). Verandert daar iets, dan hier ook.
 *
 * The sample incidents are typical VicEmergency rows around Kilmore, Victoria.
 */
import React from 'react';
import {
  View, Text, StyleSheet, Image, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import type { Melding } from '../../api';
import { DIENSTEN, type Dienst } from '../../diensten';
import { PUSH_BESCHIKBAAR } from '../../pushBeschikbaar';
import { PALET_LICHT as C, T, F, isIOS, isIOS26 } from '../../theme';
import { leesbaar, mengKleur } from '../../kleur';
import { MeldingRij } from '../MeldingRij';
import { Icoon, DienstIcoon } from '../Icoon';
import type { IcoonNaam } from '../../iconen';
import { NepKaart } from './NepKaart';
import { KaartVerhaal } from '../KaartVerhaal';
import { SCHERM_B, SCHERM_H } from './Toestel';

const minuten = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

const VOORBEELDEN: Melding[] = [
  {
    id: 'v1', timestamp: minuten(2), priority: 'Watch and Act', level: 'Watch and Act', discipline: 'Fire',
    title: 'Grass fire', rawMessage: 'Grass fire · Responding', city: 'Kilmore', location: 'Lancefield Rd',
  },
  {
    id: 'v2', timestamp: minuten(9), priority: 'Responding', discipline: 'Rescue',
    title: 'Road crash rescue', rawMessage: 'Road crash rescue · Responding', city: 'Wallan', location: 'Hume Fwy',
  },
  {
    id: 'v3', timestamp: minuten(24), priority: 'Responding', discipline: 'Storm',
    title: 'Tree down', rawMessage: 'Tree down · Responding', city: 'Broadford', location: 'High St',
  },
  {
    id: 'v4', timestamp: minuten(41), priority: 'Under control', discipline: 'Fire',
    title: 'Structure fire', rawMessage: 'Structure fire · Under control', city: 'Seymour', location: 'Emily St',
  },
  {
    id: 'v5', timestamp: minuten(58), priority: 'Responding', discipline: 'Fire',
    title: 'Fire alarm', rawMessage: 'Fire alarm · Responding', city: 'Kilmore', location: 'Sydney St',
  },
];
const AFSTANDEN = [1.2, 4.8, 2.3, 7.9, 3.1];

const niets = () => {};

// ── Losse onderdelen ────────────────────────────────────────────────────────

type TabNaam = 'buurt' | 'nieuws' | 'kaart' | 'zoeken' | 'instellingen';

/** Label en iconen per tab, met dezelfde namen uit iconen.ts als navigatie.tsx. */
const TABS: Record<TabNaam, { label: string; icoon: IcoonNaam; gekozen: IcoonNaam }> = {
  buurt: { label: 'Nearby', icoon: 'tabBuurt', gekozen: 'tabBuurtActief' },
  nieuws: { label: 'News', icoon: 'tabNieuws', gekozen: 'tabNieuwsActief' },
  kaart: { label: 'Map', icoon: 'tabKaart', gekozen: 'tabKaartActief' },
  zoeken: { label: 'Search', icoon: 'zoeken', gekozen: 'zoeken' },
  instellingen: { label: 'Settings', icoon: 'tabInstellingen', gekozen: 'tabInstellingenActief' },
};

/** De volgorde van de echte balk (navigatie.tsx): News tussen Nearby en Map
 *  (05-12), zoeken op iOS achteraan, op Android geen zoektab. */
const VOLGORDE: TabNaam[] = isIOS
  ? ['buurt', 'nieuws', 'kaart', 'instellingen', 'zoeken']
  : ['buurt', 'nieuws', 'kaart', 'instellingen'];

/** systemGray: de niet-gekozen tabs onder iOS 26, net als in navigatie.tsx. */
const SYSTEEMGRIJS = '#8e8e93';

/** Eén iOS-tab: icoon met het label eronder, in één kleur. */
function TabKnop({ naam, aan, kleur, grootte, stijl, labelStijl }: {
  naam: TabNaam; aan: boolean; kleur: string; grootte: number;
  stijl: StyleProp<ViewStyle>; labelStijl: StyleProp<TextStyle>;
}) {
  const t = TABS[naam];
  return (
    <View style={stijl}>
      <Icoon naam={aan ? t.gekozen : t.icoon} grootte={grootte} kleur={kleur} />
      <Text style={[labelStijl, { color: kleur }]}>{t.label}</Text>
    </View>
  );
}

/**
 * De tabbalk van het systeem, zoals dit toestel hem in de app krijgt, met
 * één tab gekozen.
 * - iOS 26: een zwevende glazen pil met vier tabs en zoeken als los rondje
 *   ernaast. Gekozen in het accent op een neutraal vlakje, de rest in de
 *   tekstkleur.
 * - Ouder iOS: de volle balk onderin met vijf tabs, zoeken achteraan. Gekozen
 *   in het accent, de rest systeemgrijs.
 * - Android: de M3-navigatiebalk op het kaartvlak met vier tabs, zonder
 *   zoeken. Achter het gekozen icoon een indicator van 64×32.
 */
function TabBalk({ actief }: { actief: Exclude<TabNaam, 'zoeken'> }) {
  if (!isIOS) {
    return (
      <View style={s.m3Balk}>
        {VOLGORDE.map((naam) => {
          const aan = naam === actief;
          const kleur = aan ? C.accent : C.textSecondary;
          const t = TABS[naam];
          return (
            <View key={naam} style={s.m3Tab}>
              <View style={[s.m3Indicator, aan && { backgroundColor: C.accentSoft }]}>
                <Icoon naam={aan ? t.gekozen : t.icoon} grootte={24} kleur={kleur} />
              </View>
              <Text style={[s.m3Label, { color: kleur }]}>{t.label}</Text>
            </View>
          );
        })}
      </View>
    );
  }
  if (!isIOS26) {
    return (
      <View style={s.iosBalk}>
        {VOLGORDE.map((naam) => (
          <TabKnop
            key={naam} naam={naam} aan={naam === actief} grootte={20}
            kleur={naam === actief ? C.accent : SYSTEEMGRIJS}
            stijl={s.iosTab} labelStijl={s.tabLabel}
          />
        ))}
      </View>
    );
  }
  return (
    <View style={s.tabOmhulsel}>
      <View style={s.tabPil}>
        {VOLGORDE.filter((naam) => naam !== 'zoeken').map((naam) => (
          <TabKnop
            key={naam} naam={naam} aan={naam === actief} grootte={20}
            kleur={naam === actief ? C.accent : C.textPrimary}
            stijl={[s.tab, naam === actief && s.tabActief]} labelStijl={s.tabLabel}
          />
        ))}
      </View>
      {/* Zoeken staat los rechts naast de pil, als in de echte balk. */}
      <View style={s.tabZoek}>
        <Icoon naam="zoeken" grootte={20} kleur={C.textPrimary} />
      </View>
    </View>
  );
}

function Pil() {
  return (
    <View style={s.pil}>
      <View style={s.pilStip} />
      <Text style={s.pilTekst}>Live</Text>
    </View>
  );
}

/** iOS: het vlak van een gekozen chip is de dienstkleur op 0x14 (8%), als in BuurtScreen. */
const TINT_IOS = '14';

/**
 * De tekst van een gekozen iOS-chip: de dienstkleur, maar donker genoeg voor
 * 4.5:1 op het getinte vlak, zoals BuurtScreen. Het voorbeeld is altijd licht.
 */
const CHIP_TEKST_IOS = Object.fromEntries(DIENSTEN.map((d) => [
  d.key, leesbaar(d.kleur, mengKleur(d.kleur, C.bg, parseInt(TINT_IOS, 16) / 255)),
])) as Record<string, string>;

/**
 * Een gekozen dienst-chip, zoals de lijst hem standaard toont (alles aan).
 * iOS: een capsule met rand, het SF-icoon van de dienst en de tekst in zijn
 * kleur. Android: de gekozen M3-filterchip, een getint vlak met een vinkje
 * vooraan en de tekst in textPrimary.
 */
function Chip({ d }: { d: Dienst }) {
  if (isIOS) {
    return (
      <View style={[s.chip, { backgroundColor: `${d.kleur}${TINT_IOS}`, borderColor: d.kleur }]}>
        <DienstIcoon dienst={d} grootte={13} kleur={d.kleur} />
        <Text style={[s.chipTekst, { color: CHIP_TEKST_IOS[d.key] }]}>{d.label}</Text>
      </View>
    );
  }
  return (
    <View style={[s.chip, { backgroundColor: `${d.kleur}29` }]}>
      <Icoon naam="gekozen" grootte={14} kleur={C.textPrimary} />
      <Text style={s.chipTekst}>{d.label}</Text>
    </View>
  );
}

/**
 * Een schakelaar zoals Schakelaar.tsx hem tekent. iOS: de Switch van het
 * systeem met het merkrood als aan-kleur. Android: het M3-schuifje, aan een
 * grote witte knop op een rode baan, uit een kleine knop in een omlijnde baan.
 */
function Schakelaar({ aan = true }: { aan?: boolean }) {
  if (isIOS) {
    return (
      <View style={[s.schakelaar, !aan && s.schakelaarUit]}>
        <View style={[s.schakelBol, !aan && s.schakelBolUit]} />
      </View>
    );
  }
  return (
    <View style={[s.m3Baan, !aan && s.m3BaanUit]}>
      <View style={aan ? s.m3Knop : s.m3KnopUit} />
    </View>
  );
}

/**
 * Het icoon vooraan een instellingenrij, als in InstellingenScreen. iOS: wit
 * in een gekleurd tegeltje. Android: los op 24 (M3-lijstitem), een dienst in
 * zijn eigen kleur en de rest in textSecondary.
 */
function RijIcoon({ icoon, tegel }: { icoon: IcoonNaam | Dienst; tegel: string }) {
  if (isIOS) {
    return (
      <View style={[s.instIcoon, { backgroundColor: tegel }]}>
        {typeof icoon === 'string'
          ? <Icoon naam={icoon} grootte={15} kleur="#fff" />
          : <DienstIcoon dienst={icoon} grootte={15} kleur="#fff" />}
      </View>
    );
  }
  return typeof icoon === 'string'
    ? <Icoon naam={icoon} grootte={24} kleur={C.textSecondary} />
    : <DienstIcoon dienst={icoon} grootte={24} kleur={icoon.kleur} />;
}

// ── Schermen ────────────────────────────────────────────────────────────────

/**
 * De lijst "In de buurt", zoals na het openen van de app. Net als daar geen
 * grote titel (keuze Chris 01-09): bovenaan alleen de Live-pil.
 */
export function SchermLijst() {
  return (
    <View style={s.scherm}>
      <View style={s.bovenRij}>
        <Pil />
      </View>
      <Text style={s.subkop}>Around your current location · 20 km</Text>
      <View style={s.chips}>
        {DIENSTEN.slice(0, 3).map((d) => <Chip key={d.key} d={d} />)}
      </View>
      {/* T.sectie zet hem op iOS in kapitalen; Android houdt de zinsvorm. */}
      <Text style={s.sectie}>Today</Text>
      <View style={s.lijst}>
        {VOORBEELDEN.map((m, i) => (
          <MeldingRij key={m.id} m={m} km={AFSTANDEN[i] ?? null} onPress={niets} />
        ))}
      </View>
      <TabBalk actief="buurt" />
    </View>
  );
}

/**
 * De kaart met de vliegende toestellen, voor de kaartstap (13-12): het
 * verhaal uit de advertentievideo, bewegend (KaartVerhaal.tsx), met de
 * filterpil en de tabbalk van de echte kaart eroverheen.
 */
export function SchermKaart() {
  return (
    <View style={[s.scherm, { backgroundColor: '#1F5F63' }]}>
      <View style={StyleSheet.absoluteFill}>
        <KaartVerhaal opzet="staand" breedte={SCHERM_B} />
      </View>
      <View style={s.kaartPil}>
        <Icoon naam="filter" grootte={14} kleur={C.textSecondary} />
        <Text style={s.kaartPilTekst}>Active now · All services</Text>
        <View style={s.kaartPilTeller}><Text style={s.kaartPilAantal}>24</Text></View>
      </View>
      <TabBalk actief="kaart" />
    </View>
  );
}

/** Kaart met je straal, voor de locatiestap. */
export function SchermStraal() {
  const ik = { x: 160, y: 300 };
  return (
    <View style={s.scherm}>
      <View style={StyleSheet.absoluteFill}>
        <NepKaart
          b={SCHERM_B} h={SCHERM_H}
          ik={ik}
          straal={112}
          pinnen={[
            { x: 118, y: 250, kleur: C.brandweer },
            { x: 214, y: 332, kleur: C.ambulance },
            { x: 236, y: 212, kleur: C.knrm },
            { x: 60, y: 520, kleur: C.ambulance },
          ]}
        />
      </View>
      <View style={s.blad}>
        <View style={s.bladGreep} />
        <Text style={s.bladKop}>How far do you want to look?</Text>
        <View style={s.straalRij}>
          <Text style={s.rijLabel}>Radius</Text>
          <Text style={s.rijWaarde}>20 km</Text>
        </View>
        <View style={s.schuif}>
          <View style={s.schuifVol} />
          <View style={s.schuifBol} />
        </View>
        <Text style={s.bladKlein}>You only see incidents inside the circle.</Text>
      </View>
    </View>
  );
}

/** Vergrendelscherm met twee pushmeldingen. */
export function SchermVergrendel() {
  return (
    <View style={[s.scherm, { backgroundColor: '#000' }]}>
      <Svg width={SCHERM_B} height={SCHERM_H} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="lucht" x1="0" y1="0" x2="0.6" y2="1">
            <Stop offset="0" stopColor="#1d2b64" />
            <Stop offset="0.55" stopColor="#4b2a6e" />
            <Stop offset="1" stopColor="#b8435a" />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={SCHERM_B} height={SCHERM_H} fill="url(#lucht)" />
      </Svg>
      <Text style={s.lockDatum}>Monday 19 October</Text>
      <Text style={s.lockKlok}>9:41</Text>
      <View style={s.pushen}>
        <Push
          titel="Grass fire in Kilmore"
          tekst="Lancefield Rd · Watch and Act · 1.2 km"
          tijd="now"
        />
        <Push
          titel="Road crash rescue in Wallan"
          tekst="Hume Fwy · Responding · 4.8 km"
          tijd="7 min"
        />
      </View>
    </View>
  );
}

function Push({ titel, tekst, tijd }: { titel: string; tekst: string; tijd: string }) {
  return (
    <View style={s.push}>
      <Image source={require('../../../assets/icon.png')} style={s.pushIcoon} />
      <View style={{ flex: 1 }}>
        <View style={s.pushKopRij}>
          <Text style={s.pushApp}>Emergencies</Text>
          <Text style={s.pushTijd}>{tijd}</Text>
        </View>
        <Text style={s.pushTitel} numberOfLines={1}>{titel}</Text>
        <Text style={s.pushTekst} numberOfLines={2}>{tekst}</Text>
      </View>
    </View>
  );
}

/**
 * Diensten aan/uit met een eigen straal, als in Instellingen op dit platform.
 * iOS: de grote titel, kopjes in kapitalen, tegeltjes en haarlijnen. Android:
 * de kleine M3-kopbalk, kopjes in de accentkleur en lijstitems zonder tegel
 * of scheidingslijn.
 *
 * Zonder push (`metMeldingen` false, Android zonder google-services.json)
 * alleen de afstand per dienst, zoals Instellingen die dan toont: geen
 * "Alerts for" en geen "Warnings only".
 */
export function SchermDiensten({ metMeldingen = true }: { metMeldingen?: boolean }) {
  const stralen = ['50 km', '10 km', '20 km', '30 km', '100 km', '10 km'];
  const kop = [s.groepKop, !isIOS && s.instKopAndroid];
  if (!metMeldingen) {
    return (
      <View style={s.scherm}>
        <Text style={isIOS ? s.schermTitel : s.kopbalkTitel}>Settings</Text>
        <Text style={kop}>Distance</Text>
        <View style={s.groep}>
          {DIENSTEN.map((d, i) => (
            <View key={d.key} style={[s.instRij, isIOS && i > 0 && s.scheiding]}>
              <RijIcoon icoon={d} tegel={d.kleur} />
              <Text style={[s.rijLabel, !isIOS && s.instLabelAndroid, { flex: 1 }]}>{d.label}</Text>
              <Text style={[s.rijWaarde, { color: d.kleur, fontWeight: '600' }]}>{stralen[i]}</Text>
            </View>
          ))}
        </View>
        <TabBalk actief="instellingen" />
      </View>
    );
  }
  return (
    <View style={s.scherm}>
      <Text style={isIOS ? s.schermTitel : s.kopbalkTitel}>Settings</Text>
      <Text style={kop}>Alerts for</Text>
      <View style={s.groep}>
        {DIENSTEN.map((d, i) => (
          <View key={d.key} style={[s.instRij, isIOS && i > 0 && s.scheiding]}>
            <RijIcoon icoon={d} tegel={d.kleur} />
            <View style={{ flex: 1 }}>
              <Text style={[s.rijLabel, !isIOS && s.instLabelAndroid]}>{d.label}</Text>
              <Text style={s.rijSub}>Within {stralen[i]}</Text>
            </View>
            <Schakelaar />
          </View>
        ))}
      </View>
      <Text style={kop}>General</Text>
      <View style={s.groep}>
        <View style={s.instRij}>
          <RijIcoon icoon="alleenWaarschuwingen" tegel="#ff9500" />
          <View style={{ flex: 1 }}>
            <Text style={[s.rijLabel, !isIOS && s.instLabelAndroid]}>Warnings only</Text>
            <Text style={s.rijSub}>Alert only for Watch and Act or higher</Text>
          </View>
          <Schakelaar aan={false} />
        </View>
      </View>
      <TabBalk actief="instellingen" />
    </View>
  );
}

const DETAIL_RIJEN: Array<{ icoon: IcoonNaam; naam: string; post: string; nr: string }> = [
  { icoon: 'bron', naam: 'CFA', post: 'Country Fire Authority', nr: 'VIC' },
  { icoon: 'eenheden', naam: '6 resources', post: 'assigned to this incident', nr: 'Live' },
];

/** Detail van een melding: kaart, straatbeeld, route en voertuigen. */
export function SchermDetail() {
  return (
    <View style={s.scherm}>
      <View style={s.detailKaart}>
        <NepKaart b={SCHERM_B} h={250} pinnen={[{ x: 170, y: 150, kleur: C.brandweer }]} />
        <View style={s.straatbeeld}>
          <Svg width="100%" height="100%" viewBox="0 0 110 70" preserveAspectRatio="none">
            <Rect x={0} y={0} width={110} height={40} fill="#c9dcef" />
            <Rect x={0} y={40} width={110} height={30} fill="#8f9194" />
            <Rect x={8} y={14} width={40} height={30} fill="#9b5a45" />
            <Rect x={52} y={10} width={50} height={34} fill="#b46a4f" />
            <Rect x={14} y={22} width={8} height={9} fill="#e8eef5" />
            <Rect x={30} y={22} width={8} height={9} fill="#e8eef5" />
            <Rect x={60} y={18} width={9} height={10} fill="#e8eef5" />
            <Rect x={78} y={18} width={9} height={10} fill="#e8eef5" />
          </Svg>
          <View style={s.verrekijker}>
            <Icoon naam="straatbeeld" grootte={11} kleur="#fff" />
          </View>
        </View>
      </View>
      <View style={s.detailInhoud}>
        <View style={s.titelRij}>
          <View style={[s.titelIcoon, { backgroundColor: `${C.brandweer}18` }]}>
            <MaterialCommunityIcons name="fire" size={22} color={C.brandweer} />
          </View>
          <Text style={s.detailTitel}>Grass fire</Text>
        </View>
        <View style={s.kaartje}>
          <View style={s.navRij}>
            <View style={s.navIcoon}>
              <Icoon naam="route" grootte={15} kleur="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.rijLabel}>Lancefield Rd, Kilmore</Text>
              <Text style={s.rijSub}>Directions to the incident</Text>
            </View>
            <Text style={s.rijWaarde}>1.2 km</Text>
          </View>
        </View>
        <Text style={s.groepKop}>From the agency</Text>
        <View style={s.kaartje}>
          {DETAIL_RIJEN.map(({ icoon, naam, post, nr }, i) => (
            <View key={nr} style={[s.voertuig, i > 0 && s.scheiding]}>
              <Icoon naam={icoon} grootte={18} kleur={C.brandweer} />
              <View style={{ flex: 1 }}>
                <Text style={s.rijLabel}>{naam}</Text>
                <Text style={s.rijSub}>{post}</Text>
              </View>
              <Text style={s.nummer}>{nr}</Text>
            </View>
          ))}
        </View>
        <Text style={s.groepKop}>Timeline</Text>
        <View style={[s.kaartje, { paddingVertical: 10 }]}>
          {[
            ['2:02 pm', 'Grass fire reported by CFA', C.brandweer],
            ['2:09 pm', 'Watch and Act issued for Kilmore', C.accent],
          ].map(([tijd, tekst, kleur]) => (
            <View key={tijd} style={s.verloopRij}>
              <View style={[s.verloopBol, { backgroundColor: kleur }]} />
              <Text style={s.nummer}>{tijd}</Text>
              <Text style={[s.rijSub, { flex: 1, marginTop: 0 }]}>{tekst}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * Het News-tabblad (05-12), nagebouwd zoals NieuwsScreen: titel, de keuze
 * staat of heel Australië, bovenaan een groot bericht met beeld en het
 * incident uit onze feed eronder, daaronder compacte berichten.
 *
 * Bewust verzonnen koppen met een algemene bron ("Local news"), en een
 * getekend beeld in plaats van een persfoto: een voorbeeld mag geen echte
 * kop of foto van een nieuwssite tonen alsof die van ons is.
 */
const NIEUWS_VOORBEELDEN = [
  { bron: 'Regional radio', kop: 'Firefighters hold bushfire near Kilmore as winds ease', tijd: 'Kilmore, VIC · 12 min ago' },
  { bron: 'State news', kop: 'Storm warning for central Victoria as heat breaks', tijd: 'Victoria · 1 h ago' },
  { bron: 'Local news', kop: 'Driver freed after crash on the Hume Freeway', tijd: 'Wallan, VIC · 2 h ago' },
];

/** Getekend beeld: rook boven een heuvel, in plaats van een persfoto. */
function NieuwsBeeld({ h }: { h: number }) {
  return (
    <Svg width="100%" height={h} viewBox="0 0 296 150" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="lucht" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#e9b27a" />
          <Stop offset="1" stopColor="#f6dcc0" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={296} height={150} fill="url(#lucht)" />
      <Rect x={150} y={18} width={70} height={60} rx={30} fill="#a7a1a0" opacity={0.75} />
      <Rect x={120} y={40} width={80} height={50} rx={25} fill="#bdb6b3" opacity={0.8} />
      <Rect x={0} y={92} width={296} height={58} fill="#8a9a5b" />
      <Rect x={0} y={110} width={296} height={40} fill="#6f7f45" />
      <Rect x={160} y={86} width={34} height={8} rx={4} fill="#e2541a" />
    </Svg>
  );
}

export function SchermNieuws() {
  const [groot, ...rest] = NIEUWS_VOORBEELDEN;
  return (
    <View style={s.scherm}>
      <View style={s.nieuwsKop}>
        <Text style={s.nieuwsTitel}>News</Text>
        <Text style={s.nieuwsOnder}>Fires, floods, storms, crashes and rescues, from Australian news sites.</Text>
        <View style={s.segment}>
          <View style={[s.segmentKnop, s.segmentAan]}><Text style={[s.segmentTekst, s.segmentTekstAan]}>Victoria</Text></View>
          <View style={s.segmentKnop}><Text style={s.segmentTekst}>All Australia</Text></View>
        </View>
      </View>
      <View style={s.lijst}>
        <View style={s.nieuwsKaart}>
          <NieuwsBeeld h={128} />
          <View style={s.nieuwsTekst}>
            <View style={s.bronRij}>
              <Text style={s.bron}>{groot!.bron}</Text>
              <Icoon naam="extern" grootte={10} kleur={C.textMuted} />
            </View>
            <Text style={s.nieuwsKopGroot} numberOfLines={2}>{groot!.kop}</Text>
            <Text style={s.nieuwsMeta}>{groot!.tijd}</Text>
          </View>
          <View style={s.nieuwsIncident}>
            <MeldingRij m={VOORBEELDEN[0]!} km={AFSTANDEN[0] ?? null} ingebed onPress={niets} />
          </View>
        </View>
        {rest.map((n) => (
          <View key={n.kop} style={[s.nieuwsKaart, s.nieuwsRij]}>
            <View style={s.bronRij}>
              <Text style={s.bron}>{n.bron}</Text>
              <Icoon naam="extern" grootte={10} kleur={C.textMuted} />
            </View>
            <Text style={s.nieuwsKopKlein} numberOfLines={2}>{n.kop}</Text>
            <Text style={s.nieuwsMeta}>{n.tijd}</Text>
          </View>
        ))}
      </View>
      <TabBalk actief="nieuws" />
    </View>
  );
}

/** Trial preview on the paywall: what you get today, during and after. */
export function SchermProef({ prijsZin, proefTekst }: { prijsZin: string | null; proefTekst: string }) {
  const stappen: Array<{ icoon: IcoonNaam; kleur: string; kop: string; tekst: string }> = [
    { icoon: 'ontgrendeld', kleur: C.success, kop: 'Today', tekst: 'All of Premium unlocked, free.' },
    {
      icoon: PUSH_BESCHIKBAAR ? 'meldingen' : 'kaart', kleur: C.ambulance, kop: proefTekst === 'The trial' ? 'During the trial' : `For ${proefTekst}`,
      tekst: PUSH_BESCHIKBAAR ? 'An alert for every incident, at every place you watch.' : 'Live helicopters and water bombers on the map, and every place you watch.',
    },
    { icoon: 'beoordelen', kleur: C.accent, kop: 'After that', tekst: prijsZin ? `${prijsZin}. Cancel any time.` : 'The yearly price. Cancel any time.' },
  ];
  return (
    <View style={s.scherm}>
      <View style={s.proefKop}>
        <Image source={require('../../../assets/icon.png')} style={s.proefIcoon} />
        <Text style={[s.schermTitel, { paddingTop: 10 }]}>Emergencies Near Me</Text>
        <Text style={s.proefSub}>Premium</Text>
      </View>
      <View style={s.tijdlijn}>
        {stappen.map((st, i) => (
          <View key={st.kop} style={s.tlRij}>
            <View style={s.tlKolom}>
              <View style={[s.tlBol, { backgroundColor: st.kleur }]}>
                <Icoon naam={st.icoon} grootte={15} kleur="#fff" />
              </View>
              {i < stappen.length - 1 && <View style={s.tlLijn} />}
            </View>
            <View style={s.tlInhoud}>
              <Text style={s.rijLabel}>{st.kop}</Text>
              <Text style={s.tlTekst}>{st.tekst}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={s.voordelen}>
        {['Live rescue helicopters and water bombers', 'Alerts for every incident', '5 extra places, in any state', 'Your own distance per service'].map((t) => (
          <View key={t} style={s.voordeel}>
            <Icoon naam="inbegrepen" grootte={17} kleur={C.success} />
            <Text style={s.voordeelTekst}>{t}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  scherm: { width: SCHERM_B, height: SCHERM_H, backgroundColor: C.bg, overflow: 'hidden' },
  bovenRij: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingTop: 56,
  },
  pil: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card,
    borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5,
  },
  pilStip: { width: 7, height: 7, borderRadius: 4, backgroundColor: C.success },
  // De filterpil van de kaart (KaartScreen), op de maat van het telefoontje.
  kaartPil: {
    position: 'absolute', top: 56, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7,
    backgroundColor: 'rgba(255,255,255,0.96)', borderRadius: 999, paddingLeft: 12, paddingRight: 6, paddingVertical: 6,
  },
  kaartPilTekst: { fontSize: 13, fontWeight: F.weightSemibold, color: C.textPrimary },
  kaartPilTeller: {
    minWidth: 24, height: 22, borderRadius: 11, paddingHorizontal: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.chipBg,
  },
  kaartPilAantal: { fontSize: 11.5, fontWeight: F.weightSemibold, color: C.textSecondary },
  pilTekst: { fontSize: 12, fontWeight: F.weightSemibold, color: C.textPrimary },
  subkop: { ...T.klein, fontSize: 12, color: C.textSecondary, paddingHorizontal: 18, marginTop: 10 },
  chips: { flexDirection: 'row', gap: 6, paddingHorizontal: 14, marginTop: 10 },
  chip: isIOS ? {
    flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1,
    borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5,
  } : {
    // M3-filterchip op de schaal van dit voorbeeld; in BuurtScreen 32 hoog
    // met hoek 8, vooraan 8 en achteraan 16.
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 26,
    borderRadius: 7, paddingLeft: 7, paddingRight: 13,
  },
  chipTekst: isIOS
    ? { fontSize: 11.5, fontWeight: '600' }
    : { fontSize: 11.5, fontWeight: F.weightMedium, letterSpacing: 0.1, color: C.textPrimary },
  sectie: { ...T.sectie, fontSize: 11, color: C.textSecondary, marginTop: 14, marginBottom: 6, marginLeft: 18 },
  lijst: { paddingHorizontal: 12 },

  // News (SchermNieuws), op de schaal van dit voorbeeld; NieuwsScreen is de maat.
  nieuwsKop: { paddingHorizontal: 14, paddingTop: 52 },
  nieuwsTitel: { ...T.display, fontSize: 26, lineHeight: 31, color: C.textPrimary },
  nieuwsOnder: { ...T.klein, fontSize: 11, lineHeight: 14, color: C.textSecondary, marginTop: 2, marginBottom: 8 },
  segment: { flexDirection: 'row', backgroundColor: C.chipBg, borderRadius: 9, padding: 2, marginBottom: 8 },
  segmentKnop: { flex: 1, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  segmentAan: { backgroundColor: C.card },
  segmentTekst: { fontSize: 11.5, fontWeight: F.weightMedium, color: C.textSecondary },
  segmentTekstAan: { color: C.textPrimary, fontWeight: F.weightSemibold },
  nieuwsKaart: { backgroundColor: C.card, borderRadius: 14, overflow: 'hidden', marginBottom: 8 },
  nieuwsRij: { padding: 10 },
  nieuwsTekst: { padding: 10 },
  bronRij: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bron: { fontSize: 10.5, fontWeight: F.weightSemibold, color: C.textSecondary },
  nieuwsKopGroot: { fontSize: 15, lineHeight: 19, fontWeight: F.weightBold, color: C.textPrimary, marginTop: 3 },
  nieuwsKopKlein: { fontSize: 13, lineHeight: 16.5, fontWeight: F.weightSemibold, color: C.textPrimary, marginTop: 2 },
  nieuwsMeta: { fontSize: 10.5, color: C.textSecondary, marginTop: 4 },
  nieuwsIncident: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator },

  // iOS 26: pil en zoekrondje zweven boven de lijst, als glas.
  tabOmhulsel: {
    position: 'absolute', left: 0, right: 0, bottom: 22,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16,
  },
  tabPil: {
    flex: 1, flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.97)', borderRadius: 999,
    padding: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
    boxShadow: '0px 3px 20px rgba(0, 0, 0, 0.12)',
  },
  tab: { flex: 1, alignItems: 'center', paddingHorizontal: 4, paddingVertical: 5, borderRadius: 999 },
  tabActief: { backgroundColor: C.chipBg },
  tabZoek: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.97)',
    alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
    boxShadow: '0px 3px 20px rgba(0, 0, 0, 0.12)',
  },
  tabLabel: { fontSize: 11, lineHeight: 13, fontWeight: F.weightSemibold, marginTop: 1 },
  // Ouder iOS: de doorschijnende balk over de volle breedte, met ruimte
  // voor de thuisbalk eronder.
  iosBalk: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row',
    paddingTop: 6, paddingBottom: 26, backgroundColor: 'rgba(249,249,249,0.94)',
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border,
  },
  iosTab: { flex: 1, alignItems: 'center' },
  // Android: de M3-navigatiebalk, 80 hoog, plus de strook van de gebarenbalk.
  m3Balk: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row',
    backgroundColor: C.card, paddingTop: 12, paddingBottom: 30,
  },
  m3Tab: { flex: 1, alignItems: 'center' },
  m3Indicator: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  m3Label: { fontSize: 12, lineHeight: 16, letterSpacing: 0.5, fontWeight: F.weightMedium, marginTop: 4 },

  blad: {
    position: 'absolute', left: 10, right: 10, bottom: 18, backgroundColor: C.card,
    borderRadius: 22, padding: 16,
    boxShadow: '0px 3px 24px rgba(0, 0, 0, 0.12)',
  },
  bladGreep: { width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center', marginBottom: 10 },
  bladKop: { ...T.kop, fontSize: 16, color: C.textPrimary, marginBottom: 10 },
  bladKlein: { fontSize: 11.5, color: C.textSecondary, marginTop: 10 },
  straalRij: { flexDirection: 'row', justifyContent: 'space-between' },
  schuif: { height: 4, borderRadius: 2, backgroundColor: C.chipBg, marginTop: 12, justifyContent: 'center' },
  schuifVol: { width: '22%', height: 4, borderRadius: 2, backgroundColor: C.accent },
  schuifBol: {
    position: 'absolute', left: '19%', width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
    boxShadow: '0px 1px 6px rgba(0, 0, 0, 0.25)',
  },

  lockDatum: { color: 'rgba(255,255,255,0.9)', fontSize: 16, fontWeight: '600', textAlign: 'center', marginTop: 70 },
  lockKlok: { color: '#fff', fontSize: 78, fontWeight: '700', textAlign: 'center', marginTop: -4, letterSpacing: -2 },
  pushen: { position: 'absolute', left: 10, right: 10, bottom: 120, gap: 8 },
  push: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: 'rgba(245,245,247,0.86)', borderRadius: 20, padding: 12,
  },
  pushIcoon: { width: 34, height: 34, borderRadius: 8 },
  pushKopRij: { flexDirection: 'row', justifyContent: 'space-between' },
  pushApp: { fontSize: 12, fontWeight: '600', color: '#1c1c1e' },
  pushTijd: { fontSize: 11, color: '#6e6e73' },
  pushTitel: { fontSize: 13, fontWeight: '700', color: '#1c1c1e', marginTop: 1 },
  pushTekst: { fontSize: 12, color: '#3a3a3c', marginTop: 1 },

  schermTitel: { ...T.titel, fontSize: 26, color: C.textPrimary, paddingHorizontal: 18, paddingTop: 58 },
  // Android-instellingen: de titel in de kleine M3-kopbalk (64 hoog, titleLarge).
  kopbalkTitel: {
    fontSize: 22, fontWeight: F.weightRegular, lineHeight: 28, color: C.textPrimary,
    paddingHorizontal: 16, paddingTop: 64, paddingBottom: 18,
  },
  groepKop: { ...T.sectie, fontSize: 11, color: C.textSecondary, marginTop: 18, marginBottom: 6, marginLeft: 18 },
  // Het M3-kopje in de accentkleur, gelijk met de iconen eronder.
  instKopAndroid: { fontSize: 12, lineHeight: 16, color: C.accentTekst, marginTop: 20, marginLeft: 28 },
  groep: { backgroundColor: C.card, borderRadius: 14, marginHorizontal: 12, paddingLeft: isIOS ? 12 : 16 },
  instRij: {
    flexDirection: 'row', alignItems: 'center', gap: isIOS ? 10 : 16,
    paddingVertical: 10, paddingRight: isIOS ? 12 : 16,
  },
  scheiding: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator },
  instIcoon: { width: 28, height: 28, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  // M3-lijstitem: de titel in gewoon gewicht (bodyLarge).
  instLabelAndroid: { fontWeight: F.weightRegular },
  rijLabel: { fontSize: 14, fontWeight: F.weightSemibold, color: C.textPrimary },
  rijSub: { fontSize: 11.5, color: C.textSecondary, marginTop: 1 },
  rijWaarde: { fontSize: 13, color: C.textSecondary },
  schakelaar: {
    width: 44, height: 26, borderRadius: 13, backgroundColor: C.accent, padding: 2, alignItems: 'flex-end',
  },
  schakelaarUit: { backgroundColor: C.chipBg, alignItems: 'flex-start' },
  schakelBol: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  schakelBolUit: { boxShadow: '0px 1px 4px rgba(0, 0, 0, 0.15)' },
  // M3-schakelaar op de schaal van dit voorbeeld (echt: baan 52×32, knop 24/16).
  m3Baan: {
    width: 42, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.accent,
    backgroundColor: C.accent, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 1,
  },
  m3BaanUit: {
    backgroundColor: C.schakelBaan, borderColor: C.schakelRand, alignItems: 'flex-start', paddingHorizontal: 4.5,
  },
  m3Knop: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff',
    boxShadow: '0px 1px 2px rgba(0, 0, 0, 0.20)',
  },
  m3KnopUit: {
    width: 13, height: 13, borderRadius: 6.5, backgroundColor: C.schakelKnop,
    boxShadow: '0px 1px 2px rgba(0, 0, 0, 0.20)',
  },

  detailKaart: { height: 250 },
  straatbeeld: {
    position: 'absolute', left: 12, top: 58, width: 110, height: 70, borderRadius: 10,
    overflow: 'hidden', borderWidth: 2, borderColor: C.card,
  },
  verrekijker: { position: 'absolute', right: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, padding: 3 },
  detailInhoud: { padding: 12, gap: 10 },
  titelRij: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titelIcoon: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  detailTitel: { ...T.titel, fontSize: 22, color: C.textPrimary },
  kaartje: { backgroundColor: C.card, borderRadius: 14, paddingHorizontal: 12 },
  navRij: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  navIcoon: { width: 28, height: 28, borderRadius: 8, backgroundColor: '#2f6fde', alignItems: 'center', justifyContent: 'center' },
  voertuig: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  // textSecondary, als in DetailScreen: textMuted haalt als tekst geen 4.5:1.
  nummer: { fontSize: 12, color: C.textSecondary },

  proefKop: { alignItems: 'center', paddingTop: 66 },
  voordelen: { marginHorizontal: 22, marginTop: 20, gap: 10 },
  voordeel: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  voordeelTekst: { fontSize: 13.5, color: C.textPrimary },
  verloopRij: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  verloopBol: { width: 9, height: 9, borderRadius: 5 },
  proefIcoon: { width: 76, height: 76, borderRadius: 18 },
  proefSub: { ...T.body, color: C.textSecondary, marginTop: 4 },
  tijdlijn: { backgroundColor: C.card, borderRadius: 18, marginHorizontal: 14, marginTop: 22, padding: 16, paddingBottom: 2 },
  tlRij: { flexDirection: 'row', gap: 12 },
  tlKolom: { alignItems: 'center', width: 30 },
  tlBol: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tlLijn: { flex: 1, width: 3, backgroundColor: C.chipBg, marginVertical: 3, minHeight: 22 },
  tlInhoud: { flex: 1, paddingBottom: 16, paddingTop: 4 },
  tlTekst: { fontSize: 13, color: C.textSecondary, marginTop: 2, lineHeight: 18 },
});
