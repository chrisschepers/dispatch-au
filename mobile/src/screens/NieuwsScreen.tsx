/**
 * News (05-12-2026, wens Chris): emergency news from Australian news sites,
 * in your state or from all of Australia. What we show comes from the site's
 * own feed: headline, source, time and its picture. A tap opens the article
 * at the source.
 *
 * Is the backend certain which incident a story is about, then that incident
 * stands under it as the same row as in Nearby, and a tap opens it.
 *
 * Without Premium the newest three stories show; a card under them says how
 * many more there are and opens Premium (keuze Chris 05-12).
 *
 * Layout: the first story with a picture is large, the rest compact (text
 * left, small picture right), so three to four fit on a phone.
 *
 * Built like Nearby: no navigation header, the title in the list, and in the
 * free version the fixed banner above the tab bar.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, AppState, FlatList, Image, Linking, RefreshControl, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { haalFeed, haalNieuws, type Melding } from '../api';
import { afstandKm } from '../afstand';
import { useInstellingen } from '../instellingen';
import { bepaalPlekSnel } from '../locatie';
import {
  bronnenTekst, kiesLijst, leesbaar, metaRegel, slotTitel, staatNaam,
  type Nieuws, type NieuwsDeel, type NieuwsIncident, type NieuwsItem,
} from '../nieuws';
import { T, F, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import { useInhoudMaat } from '../inhoudMaat';
import { usePremium } from '../premiumPoort';
import { Drukbaar } from '../components/Drukbaar';
import { Icoon } from '../components/Icoon';
import { MeldingRij } from '../components/MeldingRij';
import { VasteBanner } from '../components/VasteBanner';
import type { StapelParams } from '../navigatie';

type Nav = NativeStackNavigationProp<StapelParams>;

/** Refresh when the tab is opened again after this long. */
const VERS_MS = 5 * 60_000;

function openArtikel(n: NieuwsItem) {
  Linking.openURL(n.url).catch(() => {
    Alert.alert('Could not open the article', 'No browser was found to open it.');
  });
}

/** The incident under a story when it is no longer in the feed: text only. */
function IncidentRegel({ incident }: { incident: NieuwsIncident }) {
  const styles = useStijlen(maak_styles);
  const stand = incident.listed ? (incident.level ?? incident.status) : 'Ended';
  return (
    <View style={styles.incidentRegel}>
      <Text style={styles.incidentTitel} numberOfLines={1}>{incident.title}</Text>
      <Text style={styles.incidentStand} numberOfLines={1}>
        {[incident.location, stand].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );
}

const Bericht = React.memo(function Bericht({ n, nu, groot, melding, km, onMelding }: {
  n: NieuwsItem;
  nu: number;
  /** The lead story: the picture large on top. */
  groot: boolean;
  melding: Melding | null;
  km: number | null;
  onMelding: (m: Melding) => void;
}) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const [fotoKapot, setFotoKapot] = useState(false);
  const foto = n.image && !fotoKapot ? n.image : null;
  const meta = metaRegel(n, nu);
  const tekst = (
    <View style={styles.tekst}>
      <View style={styles.bronRij}>
        <Text style={styles.bron} numberOfLines={1}>{n.source}</Text>
        <Icoon naam="extern" grootte={12} kleur={C.textMuted} />
      </View>
      <Text style={groot ? styles.titelGroot : styles.titel} numberOfLines={groot ? 4 : 3}>{n.title}</Text>
      {groot && n.summary ? <Text style={styles.intro} numberOfLines={3}>{n.summary}</Text> : null}
      {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
    </View>
  );
  return (
    <View style={[kaartStijl, styles.kaart]}>
      <Drukbaar
        markeer
        rol="link"
        label={[n.source, n.title, meta].filter(Boolean).join('. ')}
        hint={`Opens the article at ${n.source}`}
        style={groot && foto ? undefined : styles.rij}
        onPress={() => openArtikel(n)}
      >
        {groot && foto ? (
          <>
            <Image
              source={{ uri: foto }}
              style={styles.fotoGroot}
              resizeMode="cover"
              onError={() => setFotoKapot(true)}
              accessibilityIgnoresInvertColors
            />
            <View style={styles.onderFoto}>{tekst}</View>
          </>
        ) : (
          <>
            {tekst}
            {foto ? (
              <Image
                source={{ uri: foto }}
                style={styles.foto}
                resizeMode="cover"
                onError={() => setFotoKapot(true)}
                accessibilityIgnoresInvertColors
              />
            ) : null}
          </>
        )}
      </Drukbaar>
      {n.incident ? (
        <View style={styles.incident}>
          {melding
            ? <MeldingRij m={melding} km={km} ingebed onPress={() => onMelding(melding)} />
            : <IncidentRegel incident={n.incident} />}
        </View>
      ) : null}
    </View>
  );
});

export default function NieuwsScreen() {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const navigation = useNavigation<Nav>();
  const { inst } = useInstellingen();
  const { marge, kolom } = useInhoudMaat();
  const { premium, vraag } = usePremium();

  const [nieuws, setNieuws] = useState<Nieuws | null>(null);
  const [deel, setDeel] = useState<NieuwsDeel>('staat');
  const [fout, setFout] = useState(false);
  const [verversen, setVerversen] = useState(false);
  const [nu, setNu] = useState(() => Date.now());
  const [plek, setPlek] = useState<{ lat: number; lon: number } | null>(null);
  /** The incidents under the stories, from the feed the app already reads. */
  const [meldingen, setMeldingen] = useState<Map<string, Melding>>(new Map());
  const ronde = useRef(0);
  const geladenOp = useRef(0);

  const laad = useCallback(async () => {
    const mijn = ++ronde.current;
    try {
      const p = await bepaalPlekSnel(inst).catch(() => null);
      // Only a real position in Australia says which state is yours.
      const hier = p && p.bron !== 'geen' && p.bron !== 'buiten-au' ? { lat: p.lat, lon: p.lon } : null;
      const antwoord = await haalNieuws(hier);
      if (mijn !== ronde.current) return;
      setPlek(hier);
      setNieuws(antwoord);
      setFout(false);
      setNu(Date.now());
      geladenOp.current = Date.now();
      // The full incidents only when a story has one: a week of the feed.
      const ids = new Set(antwoord.items.map((n) => n.incident?.id).filter((id): id is string => !!id));
      if (ids.size) {
        const { meldingen: alle } = await haalFeed(168);
        if (mijn !== ronde.current) return;
        setMeldingen(new Map(alle.filter((m) => ids.has(m.id)).map((m) => [m.id, m])));
      } else {
        setMeldingen(new Map());
      }
    } catch {
      if (mijn !== ronde.current) return;
      setFout(true);
    }
  // The position follows the settings; a new manual place reloads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inst.handLat, inst.handLon]);

  useEffect(() => { void laad(); }, [laad]);

  // Back on the tab, or back in the app, after a while: fresh news.
  useEffect(() => {
    const vers = () => { if (Date.now() - geladenOp.current > VERS_MS) void laad(); };
    const weg = navigation.addListener('focus', vers);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && navigation.isFocused()) vers(); });
    return () => { weg(); sub.remove(); };
  }, [navigation, laad]);

  const trek = async () => {
    setVerversen(true);
    await laad();
    setVerversen(false);
  };

  const openMelding = useCallback((m: Melding) => {
    navigation.navigate('Detail', { melding: m });
  }, [navigation]);

  // Without Premium: the newest three of this list; the rest is counted on
  // the Premium card under them (keuze Chris 05-12).
  const { items, uitleg, opSlot } = useMemo(() => {
    if (!nieuws) return { items: [], uitleg: null, opSlot: 0 };
    const keuze = kiesLijst(nieuws, deel);
    return { uitleg: keuze.uitleg, ...leesbaar(keuze.items, premium) };
  }, [nieuws, deel, premium]);
  // The lead: the newest story that has a picture, if it is near the top.
  const grootId = useMemo(() => items.slice(0, 3).find((n) => n.image)?.id ?? null, [items]);
  const staat = staatNaam(nieuws?.region)?.replace(/^the /, '') ?? null;

  const kop = (
    <View>
      <Text style={styles.schermTitel} accessibilityRole="header">News</Text>
      <Text style={styles.onderTitel}>
        Fires, floods, storms, crashes and rescues, from Australian news sites.
      </Text>
      {staat ? (
        <View style={styles.segment} accessibilityRole="tablist">
          {(['staat', 'land'] as const).map((d) => (
            <Drukbaar
              key={d}
              rol="tab"
              geselecteerd={deel === d}
              schaal={0.97}
              style={[styles.segmentKnop, deel === d && styles.segmentAan]}
              onPress={() => setDeel(d)}
            >
              <Text style={[styles.segmentTekst, deel === d && styles.segmentTekstAan]} numberOfLines={1}>
                {d === 'staat' ? staat : 'All Australia'}
              </Text>
            </Drukbaar>
          ))}
        </View>
      ) : null}
      {uitleg && items.length ? <Text style={styles.uitleg}>{uitleg}</Text> : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <FlatList
        // iOS: the list runs under the tab bar and keeps room for it itself.
        contentInsetAdjustmentBehavior="automatic"
        data={items}
        keyExtractor={(n) => n.id}
        contentContainerStyle={[styles.lijst, kolom, { paddingHorizontal: marge }]}
        ListHeaderComponent={kop}
        renderItem={({ item }) => {
          const m = item.incident ? meldingen.get(item.incident.id) ?? null : null;
          return (
            <Bericht
              n={item}
              nu={nu}
              groot={item.id === grootId}
              melding={m}
              km={m && plek ? afstandKm(plek.lat, plek.lon, m) : null}
              onMelding={openMelding}
            />
          );
        }}
        ListEmptyComponent={nieuws == null && !fout ? (
          <ActivityIndicator color={C.textMuted} style={styles.laden} />
        ) : (
          <View style={[kaartStijl, styles.leeg]}>
            <Text style={styles.leegTitel} accessibilityRole="header">
              {fout ? 'Could not load the news' : 'No emergency news right now'}
            </Text>
            <Text style={styles.leegTekst}>
              {fout
                ? 'Check your connection and try again.'
                : 'When news sites report on a fire, flood, storm, crash or rescue, it shows here.'}
            </Text>
            {fout ? (
              <Drukbaar style={styles.opnieuw} onPress={() => { setFout(false); setNieuws(null); void laad(); }}>
                <Text style={styles.opnieuwTekst}>Try again</Text>
              </Drukbaar>
            ) : null}
          </View>
        )}
        ListFooterComponent={items.length && nieuws ? (
          <>
            {opSlot > 0 ? (
              <Drukbaar
                style={[kaartStijl, styles.slot]}
                label={`${slotTitel(opSlot)}. The newest three stories are free.`}
                hint="Shows what Premium adds"
                onPress={() => vraag('nieuws')}
              >
                <View style={styles.slotKop}>
                  <Icoon naam="slot" grootte={16} kleur={C.textSecondary} />
                  <Text style={styles.slotTitel}>{slotTitel(opSlot)}</Text>
                </View>
                <Text style={styles.slotTekst}>
                  The newest three stories are free. Premium shows all emergency news, and has no ads.
                </Text>
                <Text style={styles.slotKnop}>See Premium</Text>
              </Drukbaar>
            ) : null}
            <Text style={styles.voet}>{bronnenTekst(nieuws.sources)}</Text>
          </>
        ) : null}
        refreshControl={(
          <RefreshControl
            refreshing={verversen}
            onRefresh={trek}
            tintColor={C.textMuted}
            colors={[C.accent]}
            progressBackgroundColor={C.card}
          />
        )}
        initialNumToRender={6}
        windowSize={7}
      />
      {/* Free version: the fixed banner above the tab bar, as in Nearby. */}
      <VasteBanner />
    </SafeAreaView>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  lijst: { paddingBottom: 24 },
  schermTitel: { ...T.display, color: C.textPrimary, marginTop: 8 },
  onderTitel: { ...T.klein, color: C.textSecondary, marginTop: 2, marginBottom: 12 },

  segment: {
    flexDirection: 'row', backgroundColor: C.chipBg, borderRadius: 10, padding: 2, marginBottom: 12,
  },
  // At least 44 high to touch.
  segmentKnop: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentAan: { backgroundColor: C.card },
  segmentTekst: { ...T.klein, fontWeight: F.weightMedium, color: C.textSecondary },
  segmentTekstAan: { color: C.textPrimary, fontWeight: F.weightSemibold },
  uitleg: { ...T.klein, color: C.textSecondary, marginBottom: 12 },

  kaart: { marginBottom: 10 },
  rij: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12 },
  tekst: { flex: 1, minWidth: 0 },
  onderFoto: { padding: 12 },
  bronRij: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  bron: { ...T.klein, fontWeight: F.weightSemibold, color: C.textSecondary, flexShrink: 1 },
  titel: { ...T.rij, color: C.textPrimary, marginTop: 3 },
  titelGroot: { ...T.kop, fontSize: 20, lineHeight: 25, color: C.textPrimary, marginTop: 4 },
  intro: { ...T.body, color: C.textSecondary, marginTop: 6 },
  meta: { ...T.klein, color: C.textSecondary, marginTop: 6, fontVariant: ['tabular-nums'] },
  fotoGroot: { width: '100%', aspectRatio: 16 / 9, backgroundColor: C.chipBg },
  foto: { width: 84, height: 84, borderRadius: 8, backgroundColor: C.chipBg },

  incident: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator },
  incidentRegel: { paddingHorizontal: 12, paddingVertical: 10 },
  incidentTitel: { ...T.klein, fontWeight: F.weightSemibold, color: C.textPrimary },
  incidentStand: { ...T.klein, color: C.textSecondary, marginTop: 1 },

  slot: { padding: 16, marginBottom: 10 },
  slotKop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slotTitel: { ...T.kop, color: C.textPrimary, flexShrink: 1 },
  slotTekst: { ...T.body, color: C.textSecondary, marginTop: 6 },
  // Text button with a touch area of at least 44 through the card itself.
  slotKnop: { ...T.kop, color: C.accentTekst, marginTop: 12 },

  laden: { marginTop: 40 },
  leeg: { padding: 24, alignItems: 'center', marginTop: 4 },
  leegTitel: { ...T.kop, color: C.textPrimary, textAlign: 'center' },
  leegTekst: { ...T.body, color: C.textSecondary, textAlign: 'center', marginTop: 6 },
  opnieuw: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, marginTop: 12 },
  opnieuwTekst: { ...T.kop, color: C.accentTekst },
  voet: { ...T.klein, color: C.textSecondary, textAlign: 'center', marginTop: 8, marginHorizontal: 8 },
});
