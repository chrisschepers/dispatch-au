/**
 * Het openingsscherm: wat gebeurt er bij mij in de buurt.
 *
 * Indeling geleend van wat aantoonbaar werkt bij de concurrent (Chris 15-08),
 * maar zonder hun jargon: zij zetten "A1 Ambu 07126 Rit 252363" als titel, wij
 * "Ambulance met spoed". Wat we wél overnemen is de rustige, zakelijke opzet:
 * gekleurde balk links per dienst, vakicoon in plaats van emoji, urgentie in
 * gewone taal eronder, en tijd rechts uitgelijnd.
 *
 * Gesorteerd op tijd met kopjes per periode: eerder stond dichtstbij bovenaan
 * en dan kwam een ongeval van drie weken geleden boven een brand van vanmiddag.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, SectionList, RefreshControl, AppState, ScrollView, ActivityIndicator, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { haalFeed, haalMeldingenPerVenster, haalBrandgevaar, type Melding } from '../api';
import { GevolgdBlok } from '../components/GevolgdBlok';
import { ratingKleur, ratingTekst, isErnstig, gevaarZin, type Brandgevaar, type DagGevaar } from '../brandgevaar';
import { periodeVan, tijdTekst } from '../vertaal';
import { afstandKm } from '../afstand';
import { MeldingRij } from '../components/MeldingRij';
import { useLive, type LiveStatus } from '../live';
import { vertraagdBij, type Vertraging } from '../bronVertraagd';
import { useInstellingen } from '../instellingen';
import { bepaalPlek, bepaalPlekSnel } from '../locatie';
import { PlaatsVraag } from '../components/PlaatsVraag';
import { binnenGebied, binnenTekst, vlakKleur } from '../gebied';
import { usePremium } from '../premiumPoort';
import { geldigePlekken, type Plek } from '../premium';
import { niveauVan, isAfgelopen } from '../kaartFilter';
import { eersteAfstand } from '../voorstel';
import { T, F, isIOS, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import { DIENSTEN, wisselDienst, straalVoor, straalTekst, LANDELIJK_KM } from '../diensten';
import { Drukbaar } from '../components/Drukbaar';
import { Icoon } from '../components/Icoon';
import { DienstChip } from '../components/DienstChip';
import { useInhoudMaat } from '../inhoudMaat';
import { PUSH_BESCHIKBAAR } from '../pushBeschikbaar';
import { VasteBanner } from '../components/VasteBanner';
import { wensKaartTonen, wensGevraagd, mailIdee } from '../wens';
import { WENS } from '../wensRegels';

type Nav = NativeStackNavigationProp<{ Detail: { melding: Melding }; Zoeken: undefined }>;

interface Rij { m: Melding; km: number | null }

export default function BuurtScreen() {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const { inst, zet } = useInstellingen();
  const navigation = useNavigation<Nav>();
  // Op een breed scherm een kolom in het midden in plaats van rand tot rand.
  const { marge, kolom } = useInhoudMaat();
  const [rijen, setRijen] = useState<Rij[]>([]);
  const [laden, setLaden] = useState(true);
  // Laatste keer laden mislukt: dan zegt een lege lijst dat, niet 'All quiet'.
  const [fout, setFout] = useState(false);
  // De bron van je staat loopt achter: dan zegt een rustige lijst niets.
  const [vertraging, setVertraging] = useState<Vertraging | null>(null);
  // Alleen voor het trekken aan de lijst: live- en voorgrondverversingen
  // horen geen draaiertje bovenin te geven.
  const [verversen, setVerversen] = useState(false);
  const [plaatsLabel, setPlaatsLabel] = useState<string | null>(null);
  // Outside Australia the list shows Melbourne; the header then says so.
  const [buitenAu, setBuitenAu] = useState(false);
  // Geen toestemming en geen gekozen plaats: ook dan Melbourne, met de vraag
  // waar te kijken erboven (PlaatsVraag, 23-12).
  const [geenPlek, setGeenPlek] = useState(false);
  const [meerBezig, setMeerBezig] = useState(false);
  const [eindeBereikt, setEindeBereikt] = useState(false);
  // Laatst gebruikte plek: de live-verbinding toetst daar nieuwe meldingen aan.
  const plekRef = useRef<{ lat: number; lon: number } | null>(null);
  // Dezelfde plek als state: de balk 'je zit in dit gebied' tekent ermee.
  const [plekNu, setPlekNu] = useState<{ lat: number; lon: number } | null>(null);

  // Premium: de lijst ook rond een van je extra plekken bekijken (thuis, het
  // vakantiehuis). null = je eigen plek. Dit wisselt alleen de lijst; je
  // meldingen gelden altijd voor al je plekken.
  const { premium } = usePremium();
  const extraPlekken = useMemo(() => (premium ? geldigePlekken(inst.extraPlekken) : []), [premium, inst.extraPlekken]);
  const [kijkPlek, setKijkPlek] = useState<Plek | null>(null);
  // De gekozen plek is weggehaald (of Premium is afgelopen): terug naar je eigen plek.
  useEffect(() => {
    if (kijkPlek && !extraPlekken.some((p) => p.naam === kijkPlek.naam && p.lat === kijkPlek.lat)) setKijkPlek(null);
  }, [kijkPlek, extraPlekken]);

  // Hoeveel rijen er nu staan: een stille verversing haalt er minstens zoveel
  // op, anders springt de lijst terug naar boven terwijl je terug scrolt.
  const aantalRef = useRef(0);
  aantalRef.current = rijen.length;

  const laad = useCallback(async (stil = false) => {
    try {
      // Eerst de plek die we al weten, anders wacht dit scherm tot zes seconden
      // op een verse GPS-fix voordat het ook maar begint met ophalen (melding
      // Wilbert 24-08: dienst uitzetten "duurt vrij lang, je krijgt het idee
      // dat het niet werkt"). De verse fix komt hieronder alsnog.
      const plek = kijkPlek
        ? { lat: kijkPlek.lat, lon: kijkPlek.lon, bron: 'handmatig' as const }
        : (await bepaalPlekSnel(inst)) ?? (await bepaalPlek(inst));
      setPlaatsLabel(kijkPlek ? kijkPlek.naam : plek.bron === 'handmatig' ? inst.handPlaats : null);
      setBuitenAu(plek.bron === 'buiten-au');
      plekRef.current = plek;
      setGeenPlek(plek.bron === 'geen');
      // Melbourne als noodplek is niet waar je bent: geen "You are inside this
      // area", geen brandgevaar en geen afstanden daarvandaan.
      const echt = plek.bron !== 'geen' && plek.bron !== 'buiten-au';
      setPlekNu((oud) => (!echt ? null : oud && oud.lat === plek.lat && oud.lon === plek.lon ? oud : { lat: plek.lat, lon: plek.lon }));
      // Geen tijdvenster in de lijst (keuze Chris 16-08): het venster is er om
      // de kaart behapbaar te houden, hier wil je gewoon terug kunnen scrollen.
      // strikt: zonder dat wordt een mislukt verzoek stilletjes een lege
      // lijst, en dan stond er 'All quiet nearby' terwijl het netwerk weg
      // was. Zonder venster delen alle diensten één feedverzoek, dus het
      // lukt of mislukt in zijn geheel.
      const ms = await haalMeldingenPerVenster({
        lat: plek.lat, lon: plek.lon, radiusKm: inst.straalKm,
        disciplines: inst.lijstDiensten,
        straalPerDienst: inst.straalPerDienst,
        zonderVenster: true,
        limietPerVenster: stil ? Math.max(60, aantalRef.current) : 60,
        strikt: true,
      });
      const metAfstand = ms.map((m) => ({ m, km: echt ? afstandKm(plek.lat, plek.lon, m) : null }));
      metAfstand.sort((a, b) => +new Date(b.m.timestamp) - +new Date(a.m.timestamp));
      setRijen(metAfstand);
      // Dezelfde feed als hierboven (nog in de cache), dus geen extra verzoek.
      const { feed } = await haalFeed(168);
      setVertraging(vertraagdBij(feed.sources, echt ? plek : null));
      if (!stil) setEindeBereikt(ms.length === 0);
      setFout(false);
    } catch {
      // Netwerkfout: de oude lijst blijft staan. Is er geen, dan toont de
      // lege lijst de foutkaart met 'Try again'. Een stille verversing zwijgt:
      // de live-pil laat al zien dat de verbinding weg is.
      if (!stil) setFout(true);
    }
    setLaden(false);
  }, [inst, kijkPlek]);

  /** Trekken aan de lijst: het draaiertje staat tot de herlading klaar is. */
  const ververs = useCallback(async () => {
    setVerversen(true);
    await laad();
    setVerversen(false);
  }, [laad]);

  /** 'Try again' op de foutkaart: het skelet als teken dat er iets gebeurt. */
  const opnieuw = useCallback(() => {
    setFout(false);
    setLaden(true);
    laad();
  }, [laad]);

  /** Onderaan aangekomen: oudere meldingen erbij halen. */
  const laadMeer = useCallback(async () => {
    if (laden || meerBezig || eindeBereikt || rijen.length === 0) return;
    setMeerBezig(true);
    try {
      const plek = kijkPlek ?? await bepaalPlek(inst);
      const oudste = rijen[rijen.length - 1]!.m.timestamp;
      const ms = await haalMeldingenPerVenster({
        lat: plek.lat, lon: plek.lon, radiusKm: inst.straalKm,
        disciplines: inst.lijstDiensten,
        straalPerDienst: inst.straalPerDienst,
        zonderVenster: true,
        voor: new Date(new Date(oudste).getTime() - 1000),
        limietPerVenster: 60,
        // Een netwerkfout is geen 'einde bereikt': die blijft dan staan.
        strikt: true,
      });
      if (ms.length === 0) { setEindeBereikt(true); return; }
      setRijen((oud) => {
        // Op id ontdubbelen: bij gelijke tijdstempels kan er overlap zijn.
        const gezien = new Set(oud.map((r) => r.m.id));
        const nieuw = ms.filter((m) => !gezien.has(m.id))
          .map((m) => ({ m, km: plekNu ? afstandKm(plek.lat, plek.lon, m) : null }));
        if (nieuw.length === 0) setEindeBereikt(true);
        return [...oud, ...nieuw];
      });
    } catch { /* stil: volgende scroll probeert opnieuw */ }
    finally { setMeerBezig(false); }
  }, [inst, rijen, laden, meerBezig, eindeBereikt, kijkPlek, plekNu]);

  useEffect(() => { laad(); }, [laad]);

  /**
   * Live: valt een nieuwe melding binnen jouw diensten en straal, dan de lijst
   * verversen. Niet de melding zelf erin plakken: de lijst hoort precies te
   * zijn wat de backend voor deze plek teruggeeft (vertaald, ontdubbeld,
   * gesorteerd). Kort wachten vangt een reeks alarmeringen voor één incident
   * op in één verversing.
   */
  const verversTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveStatus = useLive((m) => {
    const plek = plekRef.current;
    if (!plek) return;
    const aan = inst.lijstDiensten;
    const dienstAan = aan.length === 0 || aan.includes(m.discipline);
    if (!dienstAan) return;
    const km = afstandKm(plek.lat, plek.lon, m);
    if (km == null || km > straalVoor(m.discipline, inst.straalKm, inst.straalPerDienst)) return;
    if (verversTimer.current) clearTimeout(verversTimer.current);
    verversTimer.current = setTimeout(() => { verversTimer.current = null; laad(); }, 1200);
  }, () => {
    // Elke ronde (per minuut): de lijst opnieuw uit de verse feed, ook als er
    // niets bij kwam. Zonder dit bleef een rij op "Responding" staan terwijl
    // het detail al "Ended" zei, en liep "4 min" niet mee (toesteltest 22-11).
    if (navigation.isFocused() && !verversTimer.current) void laad(true);
  });
  useEffect(() => () => { if (verversTimer.current) clearTimeout(verversTimer.current); }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') laad(); });
    return () => sub.remove();
  }, [laad]);

  // Bij een straal per dienst is één getal een leugen; toon dan de reeks.
  const straalLabel = useMemo(() => {
    const waarden = inst.lijstDiensten.map((d) => straalVoor(d, inst.straalKm, inst.straalPerDienst));
    const min = Math.min(...waarden), max = Math.max(...waarden);
    if (min === max) return straalTekst(max);
    // "10 km tot heel Nederland", niet "10 tot 500 km" (KNRM/traumaheli landelijk).
    return max >= LANDELIJK_KM ? `${min} km to anywhere in Australia` : `${min} to ${max} km`;
  }, [inst.lijstDiensten, inst.straalKm, inst.straalPerDienst]);


  /**
   * De lijst volgt de schakelaars METEEN, zonder op het netwerk te wachten.
   *
   * Melding Wilbert 24-08: ambulance uitzetten en dan blijven de ambulance-
   * meldingen nog seconden staan, "je krijgt het idee dat het niet werkt".
   * Klopte: een schakelaar startte een volledige herlading (plaatsbepaling +
   * vijf vensters ophalen) en pas het antwoord daarvan verving de lijst. Nu
   * verdwijnt de dienst op het moment dat je hem uitzet en vult de herlading
   * de rest daarna aan.
   *
   * MMT staat nooit in het discipline-veld (de traumaheli rijdt mee op een
   * ambulance-alarmering en is alleen aan de tekst te herkennen), dus die
   * toetsen we net als de vertaler op de meldtekst.
   */
  const zichtbaar = useMemo(() => {
    const aan = new Set(inst.lijstDiensten);
    if (aan.size === 0) return rijen; // geen keuze gemaakt = alles tonen
    return rijen.filter((r) => aan.has(r.m.discipline));
  }, [rijen, inst.lijstDiensten]);


  const secties = useMemo(() => {
    const groepen: Array<{ title: string; data: Rij[] }> = [];
    for (const r of zichtbaar) {
      const p = periodeVan(r.m.timestamp);
      const laatste = groepen[groepen.length - 1];
      if (laatste && laatste.title === p) laatste.data.push(r);
      else groepen.push({ title: p, data: [r] });
    }
    return groepen;
  }, [zichtbaar]);

  /**
   * De kop scrollt mee met de lijst in plaats van er vast boven te staan
   * (01-09). Hij nam ~150 van de 874 punten permanent in beslag — een vijfde
   * van het scherm, oftewel ruim één meldingskaart die je nooit zag.
   *
   * "In de buurt" is helemaal weg: die stond drie centimeter boven de tab die
   * óók "In de buurt" heet. De regel eronder zegt al waar je kijkt en hoe ver.
   *
   * De dienst-chips blijven wél staan, alleen niet meer permanent: wie alleen
   * brandweer volgt gebruikt ze dagelijks, dus verstoppen in Instellingen is
   * geen verbetering. Bij aankomst zichtbaar, bij lezen uit de weg.
   */
  // Waarschuwingen waar je plek ín ligt, de zwaarste eerst. Dit is het
  // belangrijkste op het scherm en staat daarom boven alles, niet tussen de
  // autobranden van vanochtend.
  const binnen = React.useMemo(() => (plekNu
    ? rijen
      .filter((r) => !isAfgelopen(r.m) && niveauVan(r.m) >= 1 && binnenGebied(r.m.geometry, plekNu.lat, plekNu.lon))
      .sort((a, b) => niveauVan(b.m) - niveauVan(a.m))
      .slice(0, 3)
    : []), [rijen, plekNu]);

  // Brandgevaar van het district rond de plek waar je naar kijkt. Verandert
  // twee keer per dag, dus alleen opnieuw als de plek verandert.
  const [gevaar, setGevaar] = useState<Brandgevaar | null>(null);
  useEffect(() => {
    if (!plekNu) { setGevaar(null); return; }
    let geldig = true;
    haalBrandgevaar(plekNu.lat, plekNu.lon).then((g) => { if (geldig) setGevaar(g); });
    return () => { geldig = false; };
  }, [plekNu]);

  const gevaarGroot = !!gevaar && (isErnstig(gevaar.vandaag) || isErnstig(gevaar.morgen));
  // Dicht bij elke start: het is een blik als je het wilt, geen vaste kaart.
  const [gevaarOpen, setGevaarOpen] = useState(false);

  // "Missing something?" (wens Chris 17-12): een kaartje als iemand de app
  // echt gebruikt (wensRegels.ts); weg na versturen of wegtikken.
  const [wensKaart, setWensKaart] = useState(false);
  useEffect(() => { wensKaartTonen().then(setWensKaart).catch(() => {}); }, []);

  const gevaarDag = (naam: string, d: DagGevaar) => {
    const k = ratingKleur(d.rating);
    return (
      <View style={styles.gevaarDag}>
        <Text style={styles.gevaarNaam}>{naam}</Text>
        <View style={[styles.gevaarPil, { backgroundColor: k.vlak }]}>
          <Text style={[styles.gevaarPilTekst, { color: k.tekst }]}>{ratingTekst(d)}</Text>
        </View>
        {d.totalFireBan ? <Text style={styles.gevaarVerbod}>Total Fire Ban</Text> : null}
      </View>
    );
  };

  const dag = rijen.filter(({m}) => {
    const leeftijd = Date.now() - Date.parse(m.timestamp);
    return leeftijd >= 0 && leeftijd < 86400000;
  });
  const lijstKop = (
    <>
      {binnen.map(({ m }) => {
        const niveau = niveauVan(m);
        return (
          <Drukbaar
            key={`binnen-${m.id}`}
            style={[styles.binnen, { borderLeftColor: vlakKleur(niveau).rand }]}
            label={`${binnenTekst(niveau)}. ${m.title ?? ''}`}
            hint="Opens the warning"
            onPress={() => navigation.navigate('Detail', { melding: m })}
          >
            <Text style={styles.binnenKop}>{binnenTekst(niveau)}</Text>
            <Text style={styles.binnenTitel} numberOfLines={2}>{m.title}</Text>
            {m.action ? <Text style={styles.binnenActie} numberOfLines={2}>{m.action}</Text> : null}
          </Drukbaar>
        );
      })}
      {/* Verbonden-status, zoals in de grote app (wens Chris 27-09). Android:
          rechts het vergrootglas, want de M3-balk heeft geen zoektab (19-11,
          zoals Alarmeringen P2000). iOS zoekt via de tabbalk. */}
      <View style={styles.bovenRij}>
        <View style={styles.bovenLinks}>
          <StatusPil status={liveStatus} />
          {gevaar && !gevaarGroot ? (
            <GevaarPil gevaar={gevaar} open={gevaarOpen} onPress={() => setGevaarOpen((o) => !o)} />
          ) : null}
        </View>
        {!isIOS && (
          <Drukbaar
            style={styles.zoekKnop}
            rol="button"
            label="Search incidents"
            onPress={() => navigation.navigate('Zoeken')}
          >
            <Icoon naam="zoeken" grootte={24} kleur={C.textSecondary} />
          </Drukbaar>
        )}
      </View>
      {/* Brandgevaar: een pil naast Live die de kaart uitklapt; uit zichzelf
          open alleen bij Extreme, Catastrophic of een Total Fire Ban (wens
          Chris 17-12: niet altijd in beeld, "klein naast live als drop down"). */}
      {gevaar && (gevaarGroot || gevaarOpen) ? (
        <Drukbaar
          style={[styles.gevaar, gevaarGroot && styles.gevaarErnstig]}
          rol={gevaar.url ? 'link' : 'button'}
          label={gevaarZin(gevaar)}
          hint={gevaar.url ? `Opens ${gevaar.bron}` : undefined}
          onPress={() => { if (gevaar.url) Linking.openURL(gevaar.url).catch(() => {}); }}
        >
          <Text style={styles.gevaarKop}>Fire danger · {gevaar.district}</Text>
          <View style={styles.gevaarRij}>
            {gevaarDag('Today', gevaar.vandaag)}
            {gevaarDag('Tomorrow', gevaar.morgen)}
          </View>
          {gevaar.bron ? <Text style={styles.gevaarBron}>Source: {gevaar.bron}</Text> : null}
        </Drukbaar>
      ) : null}
      {vertraging ? (
        <Drukbaar
          style={styles.vertraagd}
          rol="link"
          label={`${vertraging.staat} data is delayed. Check ${vertraging.naam}`}
          onPress={() => { Linking.openURL(vertraging.url).catch(() => {}); }}
        >
          <Icoon naam="waarschuwing" grootte={18} kleur={C.ambulance} />
          <Text style={styles.vertraagdTekst}>
            {`${vertraging.staat} data is delayed${vertraging.sinds ? `, last update ${tijdTekst(vertraging.sinds)}` : ''}. New incidents may be missing. `}
            <Text style={{ color: C.accentTekst }}>{`Check ${vertraging.naam}`}</Text>
          </Text>
        </Drukbaar>
      ) : null}
      {geenPlek && !kijkPlek ? <PlaatsVraag onOpnieuw={opnieuw} /> : null}
      {/* Wat je volgt (Premium, 13-12), waar het ook is. */}
      {wensKaart ? (
        <View style={styles.wens}>
          <View style={styles.wensInhoud}>
            <Text style={styles.wensTitel} accessibilityRole="header">{WENS.kaartTitel}</Text>
            <Text style={styles.wensTekst}>{WENS.kaartTekst}</Text>
            <Drukbaar
              rol="link"
              label={WENS.kaartKnop}
              hint="Opens an email to Chris"
              onPress={() => { wensGevraagd(); setWensKaart(false); void mailIdee(); }}
              style={styles.wensKnop}
            >
              <Icoon naam="idee" grootte={16} kleur={C.accentTekst} />
              <Text style={styles.wensKnopTekst}>{WENS.kaartKnop}</Text>
            </Drukbaar>
          </View>
          <Drukbaar
            rol="button"
            label="Not now"
            hint="Hides this question"
            onPress={() => { wensGevraagd(); setWensKaart(false); }}
            style={styles.wensWeg}
          >
            <Icoon naam="wissen" grootte={14} kleur={C.textMuted} />
          </Drukbaar>
        </View>
      ) : null}
      <GevolgdBlok onOpen={(m) => navigation.navigate('Detail', { melding: m })} />
      {/* Je plekken naast elkaar, alleen als je er meer dan één hebt. */}
      {extraPlekken.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRij} contentContainerStyle={styles.chips}>
          {[null, ...extraPlekken].map((p) => {
            const aan = p === null ? kijkPlek === null : kijkPlek?.naam === p.naam && kijkPlek.lat === p.lat;
            return (
              <Drukbaar
                key={p ? `${p.naam}-${p.lat}` : 'eigen'}
                style={[styles.plekChip, aan && { backgroundColor: C.accent, borderColor: C.accent }]}
                rol="button"
                geselecteerd={aan}
                label={p ? `Show incidents around ${p.naam}` : 'Show incidents around your own place'}
                onPress={() => { setLaden(true); setKijkPlek(p); }}
              >
                <Text style={[styles.plekChipTekst, aan && { color: '#ffffff' }]} numberOfLines={1}>{p ? p.naam : 'My place'}</Text>
              </Drukbaar>
            );
          })}
        </ScrollView>
      )}
      <Text style={styles.subkop}>
        {plaatsLabel ? `Around ${plaatsLabel}` : buitenAu ? 'Outside Australia, showing Melbourne' : geenPlek ? 'Showing Melbourne' : 'Around your current location'} · {straalLabel}
      </Text>

      {dag.length > 0 && !fout && (
        <Text style={styles.subkop}>Last 24 h in this list · {dag.length} {dag.length === 1 ? 'report' : 'reports'} · {dag.filter(r => r.m.discipline === 'Fire').length} fire-related</Text>
      )}
      {/* Vijf diensten passen niet meer naast elkaar op een telefoon, dus
          schuifbaar in plaats van afgekapt of over twee regels. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsRij}
        contentContainerStyle={styles.chips}
      >
        {DIENSTEN.map((d) => (
          <DienstChip
            key={d.key}
            dienst={d}
            aan={inst.lijstDiensten.includes(d.key)}
            onWissel={() => zet('lijstDiensten', wisselDienst(inst.lijstDiensten, d.key))}
          />
        ))}
      </ScrollView>

      {/* Zonder deze regel denk je dat je met de chips ook je meldingen
          uitzet. Zelfde uitleg als in de grote app (1.4.6), alleen zichtbaar
          als je daadwerkelijk iets hebt weggefilterd. */}
      {inst.lijstDiensten.length < DIENSTEN.length && (
        <Text style={styles.filterHint}>
          {PUSH_BESCHIKBAAR
            ? 'This only filters this list. What you get alerts for is set in Settings.'
            : 'This only filters this list.'}
        </Text>
      )}
    </>
  );

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SectionList
        // iOS: de lijst loopt onder de tabbalk door en houdt er zelf ruimte
        // voor vrij. Android: de tabcontainer houdt de balk al vrij.
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={lijstKop}
        keyboardShouldPersistTaps="handled"
        sections={secties}
        keyExtractor={(r) => r.m.id}
        stickySectionHeadersEnabled={false}
        refreshControl={(
          <RefreshControl
            refreshing={verversen}
            onRefresh={ververs}
            tintColor={C.textMuted}
            // Android: rood draaiend op een schijf in de kaartkleur. Zonder
            // deze twee is de schijf in het donker wit.
            colors={[C.accent]}
            progressBackgroundColor={C.card}
          />
        )}
        onEndReached={laadMeer}
        onEndReachedThreshold={0.6}
        ListFooterComponent={meerBezig ? (
          <ActivityIndicator color={C.textMuted} style={{ marginVertical: 18 }} />
        ) : eindeBereikt && rijen.length > 0 ? (
          <Text style={styles.eindeTekst}>That's everything we have for this area.</Text>
        ) : null}
        contentContainerStyle={[styles.lijst, kolom, { paddingHorizontal: marge }]}
        // Kopjes per periode als kop: de koppenrotor van VoiceOver en de
        // koppennavigatie van TalkBack springen er dan van dag naar dag.
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectieKop} accessibilityRole="header">{section.title}</Text>
        )}
        // Drie lege staten, en 'All quiet' alleen als het echt stil is: de
        // eerste keer laden een skelet in de vorm van de lijst, bij een
        // mislukte herlading zonder oude lijst de foutkaart.
        ListEmptyComponent={laden ? <Skelet /> : fout ? (
          <View style={[kaartStijl, styles.leeg]}>
            {/* Selecteerbaar: een foutmelding wil je kunnen doorsturen. */}
            <Text style={styles.leegTitel} accessibilityRole="header" selectable>Could not load incidents</Text>
            <Text style={styles.leegTekst} selectable>Check your connection and try again.</Text>
            <Drukbaar style={styles.opnieuw} onPress={opnieuw}>
              <Text style={styles.opnieuwTekst}>Try again</Text>
            </Drukbaar>
          </View>
        ) : (
          <View style={[kaartStijl, styles.leeg]}>
            <Text style={styles.leegTitel}>All quiet nearby</Text>
            <Text style={styles.leegTekst}>
              No incidents within {straalLabel}. Increase your radius in Settings
              to look further.
            </Text>
            {Object.keys(inst.straalPerDienst).length === 0 && !geenPlek && !buitenAu
              ? <VerderKijken plek={plekRef.current} /> : null}
          </View>
        )}
        renderItem={({ item }) => (
          <MeldingRij m={item.m} km={item.km} onPress={() => navigation.navigate('Detail', { melding: item.m })} />
        )}
      />
      {/* Free version: one fixed banner above the tab bar (05-12, like P2000);
          nothing for Premium. */}
      <VasteBanner />
    </SafeAreaView>
  );
}

/**
 * Stil hier? Dan één tik naar de eerste afstand waar wel iets was, in plaats
 * van een verwijzing naar Instellingen (23-12). Weg als er tot 100 km niets is.
 */
function VerderKijken({ plek }: { plek: { lat: number; lon: number } | null }) {
  const styles = useStijlen(maak_styles);
  const { inst, zet } = useInstellingen();
  const [km, setKm] = useState<number | null>(null);
  const lat = plek?.lat, lon = plek?.lon;
  useEffect(() => {
    setKm(null);
    if (lat == null || lon == null) return;
    let geldig = true;
    haalFeed(168).then(({ meldingen }) => {
      if (geldig) setKm(eersteAfstand(meldingen, { lat, lon }, inst.straalKm, inst.lijstDiensten));
    }).catch(() => {});
    return () => { geldig = false; };
  }, [lat, lon, inst.straalKm, inst.lijstDiensten]);
  if (km === null) return null;
  return (
    <>
      <Drukbaar style={styles.opnieuw} rol="button" onPress={() => zet('straalKm', km)}>
        <Text style={styles.opnieuwTekst}>{`Look within ${km} km`}</Text>
      </Drukbaar>
      <Text style={styles.leegNoot}>This is also the distance for your alerts.</Text>
    </>
  );
}

/**
 * Eerste keer laden: vijf kaarten in de vorm van een meldingsrij, met twee
 * grijze balkjes waar titel en plaats komen. Stil, zonder glinstering: die
 * trekt de aandacht naar iets dat nog niets zegt. Voor een schermlezer één
 * element.
 */
function Skelet() {
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading incidents">
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={[kaartStijl, styles.skeletRij]}>
          <View style={[styles.skeletBalk, styles.skeletLang]} />
          <View style={[styles.skeletBalk, styles.skeletKort]} />
        </View>
      ))}
    </View>
  );
}

/**
 * Brandgevaar van vandaag als kleine pil naast Live: "Fire danger" met het
 * gekleurde label erin en een pijltje. Nog niets voor vandaag uitgegeven,
 * dan morgen. Tik = de kaart met vandaag, morgen en de bron eronder open/dicht.
 */
function GevaarPil({ gevaar, open, onPress }: { gevaar: Brandgevaar; open: boolean; onPress: () => void }) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const morgen = gevaar.vandaag.rating === null && gevaar.morgen.rating !== null;
  const dag = morgen ? gevaar.morgen : gevaar.vandaag;
  if (dag.rating === null) return null;
  const k = ratingKleur(dag.rating);
  return (
    <Drukbaar
      style={styles.pil}
      rol="button"
      label={`Fire danger ${morgen ? 'tomorrow' : 'today'}: ${ratingTekst(dag)}`}
      hint={open ? 'Hides today and tomorrow' : 'Shows today and tomorrow'}
      uitgeklapt={open}
      onPress={onPress}
    >
      <Text style={styles.pilTekst}>{morgen ? 'Tomorrow' : 'Fire danger'}</Text>
      <View style={[styles.pilLabel, { backgroundColor: k.vlak }]}>
        <Text style={[styles.pilLabelTekst, { color: k.tekst }]} numberOfLines={1}>{ratingTekst(dag)}</Text>
      </View>
      <Icoon naam={open ? 'inklappen' : 'uitklappen'} grootte={12} kleur={C.textSecondary} />
    </Drukbaar>
  );
}

/** "Verbonden" met een groene stip; eerlijk als het even niet lukt. */
function StatusPil({ status }: { status: LiveStatus }) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kleur = status === 'verbonden' ? C.success : status === 'verbinden' ? C.ambulance : C.dienstOnbekend;
  const tekst = status === 'verbonden' ? 'Live' : status === 'verbinden' ? 'Updating…' : 'Offline';
  return (
    <View
      style={styles.pil}
      accessible
      accessibilityLabel={status === 'verbonden' ? 'Live, new incidents appear automatically' : tekst}
    >
      <View style={[styles.pilStip, { backgroundColor: kleur }]} />
      <Text style={styles.pilTekst}>{tekst}</Text>
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  bovenRij: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 8,
  },
  pil: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: C.card, borderRadius: 999,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  pilStip: { width: 8, height: 8, borderRadius: 4 },
  bovenLinks: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  pilLabel: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: 7, borderCurve: 'continuous' },
  pilLabelTekst: { ...T.klein, fontWeight: F.weightBold },
  // M3-icoonknop: raakvlak 48 dp, ronde drukstaat.
  zoekKnop: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginVertical: -8, marginRight: -8 },
  pilTekst: { ...T.klein, fontWeight: F.weightSemibold, color: C.textPrimary },
  kop: { ...T.display, color: C.textPrimary, paddingHorizontal: 20, paddingTop: 8 },
  // marginBottom 2 + de 8 bovenin de chiprij = dezelfde 10 als voorheen.
  subkop: { ...T.klein, color: C.textSecondary, paddingHorizontal: 20, marginTop: 10, marginBottom: 2 },

  // flexGrow: 0, anders eist de schuifrij alle resterende hoogte op en blijft
  // er niets over voor de lijst eronder.
  chipsRij: { flexGrow: 0, flexShrink: 0 },
  filterHint: { ...T.klein, color: C.textSecondary, paddingHorizontal: 20, marginTop: -4, marginBottom: 10 },
  eindeTekst: { ...T.klein, color: C.textSecondary, textAlign: 'center', marginVertical: 18 },
  // paddingTop 8: een ScrollView neemt geen aanrakingen buiten zijn eigen
  // rand aan, dus zonder die ruimte viel de bovenste 8 van de hitSlop weg.
  // Zo is elke chip minstens 48 hoog te raken.
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },

  lijst: { paddingHorizontal: 16, paddingBottom: 24 },
  sectieKop: {
    ...T.sectie, color: C.textSecondary,
    marginTop: 18, marginBottom: 8, marginLeft: 4,
  },


  leeg: { padding: 24, alignItems: 'center', marginTop: 12 },
  // Volle breedte: Android kapte de gecentreerde titel af tot "All quiet".
  leegTitel: { ...T.kop, color: C.textPrimary, alignSelf: 'stretch', textAlign: 'center' },
  leegNoot: { ...T.klein, color: C.textSecondary, textAlign: 'center' },
  binnen: {
    marginHorizontal: 16, marginTop: 8, padding: 14, borderRadius: 14, borderCurve: 'continuous',
    borderLeftWidth: 6, backgroundColor: C.accentSoft, gap: 2,
  },
  binnenKop: { ...T.kop, color: C.accentTekst },
  gevaar: {
    marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: C.card, gap: 8,
  },
  wens: {
    flexDirection: 'row', alignItems: 'flex-start',
    marginHorizontal: 16, marginTop: 8, padding: 14, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: C.card,
  },
  wensInhoud: { flex: 1, gap: 4 },
  vertraagd: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    marginHorizontal: 16, marginTop: 8, padding: 14, borderRadius: 14, borderCurve: 'continuous',
    backgroundColor: C.card,
  },
  vertraagdTekst: { ...T.klein, color: C.textPrimary, flex: 1 },
  wensTitel: { ...T.kop, color: C.textPrimary },
  wensTekst: { ...T.body, color: C.textSecondary },
  wensKnop: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 8, marginTop: 2 },
  wensKnopTekst: { ...T.rij, color: C.accentTekst },
  wensWeg: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: -6, marginRight: -6 },
  gevaarErnstig: { borderWidth: 1.5, borderColor: '#F78100' },
  gevaarKop: { ...T.klein, color: C.textSecondary },
  gevaarRij: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  gevaarDag: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  gevaarNaam: { ...T.rij, color: C.textPrimary },
  gevaarPil: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, borderCurve: 'continuous' },
  gevaarPilTekst: { ...T.klein, fontWeight: F.weightBold },
  gevaarVerbod: { ...T.klein, color: C.accentTekst, fontWeight: F.weightBold },
  gevaarBron: { ...T.klein, color: C.textMuted },
  plekChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, borderCurve: 'continuous',
    borderWidth: 1, borderColor: C.border, backgroundColor: C.card, maxWidth: 200,
  },
  plekChipTekst: { ...T.klein, color: C.textPrimary, fontWeight: F.weightSemibold },
  binnenTitel: { ...T.rij, color: C.textPrimary },
  binnenActie: { ...T.klein, color: C.textSecondary },
  leegTekst: { ...T.body, color: C.textSecondary, textAlign: 'center', marginTop: 6 },
  // Tekstknop in de accentkleur; de ronding staat op de Drukbaar zelf, zodat
  // de Android-drukstaat dezelfde vorm heeft.
  opnieuw: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 22, marginTop: 12 },
  opnieuwTekst: { ...T.kop, color: C.accentTekst },

  // Zelfde maat als een meldingsrij; de balkjes beginnen waar de titel staat
  // (4 kleurbalk + 44 icoonvak).
  skeletRij: { height: 72, marginBottom: 8, paddingLeft: 48, paddingRight: 16, justifyContent: 'center' },
  skeletBalk: { height: 12, borderRadius: 6, backgroundColor: C.chipBg },
  skeletLang: { width: '60%' },
  skeletKort: { width: '35%', height: 10, marginTop: 10 },
});
