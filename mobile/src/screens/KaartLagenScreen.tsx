/**
 * Kaartlagen (wens Chris 08-11-2026), zoals in de grote app: de ondergrond
 * (Standard of Satellite) en per groep overheidsvliegtuigen een schakelaar.
 * Alleen de groepen die de backend kent (vliegtuigData.ts); met de
 * bronvermelding eronder, want de posities vallen onder ODbL en die eist
 * naamsvermelding zolang je ze toont.
 *
 * Sinds 13-11 ook "On the water": per soort vaartuig die de backend nu heeft
 * een schakelaar (vaartuigData.ts), met de bronvermelding van de AIS-gegevens.
 * Geeft de backend geen vaartuigen (oudere versie, of de route faalt), dan
 * staat het kopje er niet. Het blad schuift, want met beide groepen past het
 * niet meer op elk scherm.
 *
 * Sinds 25-11 (keuze Chris) zijn alle lagen in de lucht en op het water
 * Premium: zonder Premium staan ze half doorzichtig met een slotje en opent
 * een tik de betaalmuur. De ondergrond blijft gratis.
 *
 * Sinds 05-12 ook "On the road": afgesloten wegen (wegen.ts), Premium.
 *
 * Sinds 17-12 ook "From space": satellietbranden (hotspots.ts), Premium,
 * met de uitleg dat een hotspot niet altijd een brand is en de bron.
 * Staat de bron op de server uit, dan staat het kopje er niet.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { StapelParams } from '../navigatie';
import { useKaartKeuze, zetKaartKeuze } from '../kaartKeuze';
import { useLuchtBeeld } from '../vliegtuigen';
import { beschikbareGroepen, GROEP_VAN_ROL, type LuchtGroep } from '../vliegtuigData';
import { useVaartBeeld } from '../vaartuigen';
import { beschikbareWaterLagen, type VaartSoort } from '../vaartuigData';
import type { MciNaam } from '../iconen';
import { T, F, isIOS, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import { BladGreep } from '../components/BladGreep';
import { Segment, BladKop } from '../components/Segment';
import { Schakelaar } from '../components/Schakelaar';
import { Drukbaar } from '../components/Drukbaar';
import { tikSchakel } from '../trilling';
import { usePremium } from '../premiumPoort';
import { useWegen } from '../wegen';
import { WEG_BRON } from '../wegData';
import { useHotspots } from '../hotspots';
import { useWindKaart } from '../wind';
import { WIND_UITLEG } from '../windData';
import { WIND_KLEUR } from '../components/WindMarker';
import { Icoon } from '../components/Icoon';
import { toonUitleg } from '../kaartUitleg';

type Nav = NativeStackNavigationProp<StapelParams, 'KaartLagen'>;

export default function KaartLagenScreen() {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const navigation = useNavigation<Nav>();
  const keuze = useKaartKeuze();
  const { premium, vraag } = usePremium();
  const opSlot = !premium;
  // Zonder Premium staan water en wegen uit, ook als ze tijdens de proef aan stonden;
  // de keuze zelf blijft bewaard voor als iemand (weer) Premium neemt.
  const wissel = (zet: (v: boolean) => void, reden: 'vliegtuigen' | 'wegen' | 'hotspots' | 'wind' = 'vliegtuigen') => (v: boolean) => {
    if (!premium) { vraag(reden); return; }
    zet(v);
  };
  // Wegen: ook hier ophalen, voor het aantal; zonder antwoord geen kopje.
  const wegen = useWegen(true);
  // Hotspots: alleen of de bron aan staat (geen aantal: dat hangt van het kaartbeeld af).
  const hotspots = useHotspots(true, null);
  const wind = useWindKaart(true, null);
  // Ook hier ophalen: het aantal per laag, en welke lagen er zijn.
  const beeld = useLuchtBeeld(true);
  const groepen = beschikbareGroepen(beeld?.rollen ?? null);
  const aantal = (g: LuchtGroep) => beeld?.vliegtuigen.filter((v) => GROEP_VAN_ROL[v.role] === g).length ?? null;
  // Lucht is gratis sinds 12-12 (keuze Chris); water en wegen blijven Premium.
  const iets = groepen.some((g) => keuze.lucht[g.key]);
  // Vaartuigen: ook hier ophalen, voor de lagen die er zijn en het aantal per laag.
  const water = useVaartBeeld(true);
  const waterLagen = beschikbareWaterLagen(water);
  const aantalWater = (s: VaartSoort) => water?.vaartuigen.filter((v) => v.soort === s).length ?? null;
  const ietsWater = premium && waterLagen.some((l) => keuze.water[l.key]);
  const waterMelding = !water || waterLagen.length === 0 ? null
    : !water.aan ? 'Vessel positions are not available at the moment.'
      : water.pauzeTot ? `Vessel positions are paused until ${new Date(water.pauzeTot).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}.`
        : null;

  // Eerlijk als de posities er even niet zijn: gepauzeerd na een limiet, of
  // geen sleutel op de server.
  const melding = !beeld ? null
    : !beeld.aan ? 'Aircraft positions are not available at the moment.'
      : beeld.pauzeTot ? `Aircraft positions are paused until ${new Date(beeld.pauzeTot).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}, to stay within the data limit.`
        : null;

  const inhoud = (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.root}
      // Android: de lijst geeft het slepen door aan het blad.
      nestedScrollEnabled
    >
      <Text style={styles.titel} accessibilityRole="header">Map layers</Text>

      <BladKop>Map</BladKop>
      <Segment
        opties={[
          { waarde: 'standard', label: 'Standard', icoon: 'map-outline' },
          { waarde: 'hybrid', label: 'Satellite', icoon: 'satellite-variant' },
        ] as const}
        waarde={keuze.kaartType}
        onKies={(kaartType) => zetKaartKeuze({ kaartType })}
      />

      <BladKop>In the air</BladKop>
      <View style={kaartStijl}>
        {groepen.map((g, i) => (
          <LaagRij
            key={g.key}
            groep={g}
            telling={aantal(g.key)}
            aan={keuze.lucht[g.key]}
            scheiding={i > 0}
            opSlot={false}
            onWissel={(v) => zetKaartKeuze({ lucht: { ...keuze.lucht, [g.key]: v } })}
          />
        ))}
      </View>
      {melding ? <Text style={styles.waarschuwing}>{melding}</Text> : null}
      <Text style={styles.voet}>
        {iets && beeld ? `${beeld.bron} Updated every few minutes; aircraft can switch off their transponder.` : 'Positions update every few minutes.'}
      </Text>

      {waterLagen.length > 0 ? (
        <>
          <BladKop>On the water</BladKop>
          <View style={kaartStijl}>
            {waterLagen.map((l, i) => (
              <LaagRij
                key={l.key}
                groep={l}
                telling={aantalWater(l.key)}
                aan={premium && keuze.water[l.key]}
                scheiding={i > 0}
                opSlot={opSlot}
                onWissel={wissel((v) => zetKaartKeuze({ water: { ...keuze.water, [l.key]: v } }))}
              />
            ))}
          </View>
          {waterMelding ? <Text style={styles.waarschuwing}>{waterMelding}</Text> : null}
          <Text style={styles.voet}>
            {ietsWater && water?.bron ? `${water.bron} ` : ''}Vessels that send AIS; a boat can switch it off, and a
            boat at its berth often has.
          </Text>
        </>
      ) : null}

      {wegen && wegen.length > 0 ? (
        <>
          <BladKop>On the road</BladKop>
          <View style={kaartStijl}>
            <LaagRij
              groep={{
                label: 'Road closures',
                sub: 'Roads closed by fire, flood or a crash',
                kleur: '#C2410C',
                icoon: 'road-variant',
              }}
              telling={wegen.filter((w) => !w.lang).length}
              aan={premium && keuze.wegen}
              scheiding={false}
              opSlot={opSlot}
              onWissel={wissel((v) => zetKaartKeuze({ wegen: v }), 'wegen')}
            />
          </View>
          <Text style={styles.voet}>
            New South Wales, Victoria, Queensland and Tasmania, updated every five minutes. Roads closed for weeks are shown faded. {WEG_BRON}
          </Text>
        </>
      ) : null}

      {hotspots?.aan ? (
        <>
          <BladKop>From space</BladKop>
          <View style={kaartStijl}>
            <LaagRij
              groep={{
                label: 'Satellite hotspots',
                sub: 'Heat seen by satellite in the last 24 hours',
                kleur: '#F07818',
                icoon: 'fire',
              }}
              telling={null}
              aan={premium && keuze.hotspots}
              scheiding={false}
              opSlot={opSlot}
              onWissel={wissel((v) => zetKaartKeuze({ hotspots: v }), 'hotspots')}
            />
          </View>
          <Text style={styles.voet}>
            {hotspots.uitleg} Brightest: seen in the last 6 hours; older heat fades. {hotspots.bron}
          </Text>
        </>
      ) : null}

      {wind?.aan ? (
        <>
          <BladKop>Weather</BladKop>
          <View style={kaartStijl}>
            <LaagRij
              groep={{
                label: 'Wind at fires',
                sub: 'Where it blows and how hard, up to 24 hours ahead',
                kleur: WIND_KLEUR,
                icoon: 'weather-windy',
              }}
              telling={null}
              aan={premium && keuze.wind}
              scheiding={false}
              opSlot={opSlot}
              onWissel={wissel((v) => zetKaartKeuze({ wind: v }), 'wind')}
            />
          </View>
          <Text style={styles.voet}>
            The arrows point where the wind blows to, with the speed in km/h. {WIND_UITLEG} {wind.bron}
          </Text>
        </>
      ) : null}

      {/* De uitleg van de eerste keer, om terug te vinden (kaartUitleg.ts). */}
      <Drukbaar
        style={styles.uitleg}
        rol="button"
        label="How the map works"
        onPress={() => { toonUitleg(); navigation.goBack(); }}
      >
        <Icoon naam="toestand" grootte={18} kleur={C.accentTekst} />
        <Text style={styles.uitlegTekst}>How the map works</Text>
      </Drukbaar>
    </ScrollView>
  );

  if (isIOS) return inhoud;
  return (
    <View style={{ flex: 1 }}>
      <BladGreep onPress={() => navigation.goBack()} />
      {inhoud}
    </View>
  );
}

/**
 * Eén laag: gekleurd tegeltje, naam met het aantal in de lucht, uitleg en
 * een schakelaar. Dezelfde regels als de rijen in Instellingen: op Android is
 * de hele rij de schakelaar (M3), op iOS draagt de Switch naam en uitleg.
 */
function LaagRij({ groep: g, telling, aan, scheiding, opSlot, onWissel }: {
  groep: { label: string; sub: string; kleur: string; icoon: MciNaam };
  telling: number | null;
  aan: boolean;
  scheiding: boolean;
  /** Premium zonder Premium: half doorzichtig met een slotje. */
  opSlot: boolean;
  onWissel: (v: boolean) => void;
}) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const titel = telling != null && telling > 0 ? `${g.label} (${telling})` : g.label;
  const dim = opSlot ? styles.opSlot : null;
  const hint = opSlot ? `${g.sub}. Needs Premium` : g.sub;
  const inhoud = (
    <>
      <View style={[styles.tegel, { backgroundColor: isIOS ? g.kleur : 'transparent' }, dim]}>
        <MaterialCommunityIcons name={g.icoon} size={isIOS ? 18 : 24} color={isIOS ? '#fff' : g.kleur} />
      </View>
      <View style={[styles.midden, dim]} accessibilityElementsHidden={isIOS}>
        <Text style={styles.label}>{titel}</Text>
        <Text style={styles.sub}>{g.sub}</Text>
      </View>
      {opSlot ? <Icoon naam="slot" grootte={16} kleur={C.textSecondary} /> : null}
      {isIOS
        ? <View style={dim}><Schakelaar value={aan} onValueChange={onWissel} label={titel} hint={hint} /></View>
        : (
          <View pointerEvents="none" style={dim}>
            <Schakelaar value={aan} onValueChange={onWissel} verborgenVoorLezer />
          </View>
        )}
    </>
  );
  if (isIOS) {
    return <View style={[styles.rij, scheiding && styles.scheiding]}>{inhoud}</View>;
  }
  return (
    <Drukbaar
      style={styles.rij}
      rol="switch"
      aan={aan}
      label={titel}
      hint={hint}
      trillen={false}
      onPress={() => {
        tikSchakel(!aan);
        onWissel(!aan);
      }}
    >
      {inhoud}
    </Drukbaar>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  root: { paddingHorizontal: 16, paddingTop: isIOS ? 20 : 0, paddingBottom: 32 },
  titel: isIOS
    ? { fontSize: 22, fontWeight: F.weightBold, letterSpacing: -0.3, lineHeight: 28, color: C.textPrimary, minHeight: 44, textAlignVertical: 'center' }
    : { fontSize: 22, fontWeight: F.weightRegular, lineHeight: 28, color: C.textPrimary, paddingVertical: 8 },
  rij: {
    flexDirection: 'row', alignItems: 'center', gap: isIOS ? 12 : 16,
    paddingHorizontal: 16, paddingVertical: isIOS ? 10 : 12, minHeight: isIOS ? 44 : 72,
  },
  scheiding: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator },
  tegel: isIOS
    ? { width: 30, height: 30, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' }
    : { width: 24, alignItems: 'center', justifyContent: 'center' },
  midden: { flex: 1 },
  opSlot: { opacity: 0.4 },
  label: { ...T.body, fontSize: 16, color: C.textPrimary },
  sub: { ...T.klein, color: C.textSecondary, marginTop: 2 },
  waarschuwing: { ...T.klein, color: C.textPrimary, marginTop: 10, marginHorizontal: 4 },
  voet: { ...T.klein, color: C.textSecondary, marginTop: 8, marginHorizontal: 4 },
  uitleg: {
    alignSelf: 'center', minHeight: isIOS ? 44 : 48, marginTop: 20, paddingHorizontal: 16, borderRadius: 24,
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  uitlegTekst: { fontSize: 15, fontWeight: F.weightSemibold, color: C.accentTekst },
});
