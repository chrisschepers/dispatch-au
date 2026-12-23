/**
 * Startscherm (wens Chris 27-09, naar het voorbeeld van Alarmeringen P2000).
 * Sinds 23-12 vier stappen in plaats van acht: wat dit is, je plek, je
 * meldingen, klaar. Daarna volgt de proefperiode (BetaalmuurScreen).
 *
 * - De twee toestemmingen krijgen eerst uitleg: wie weet waarom, zegt vaker ja.
 * - Weiger je je locatie, dan kies je meteen een plaats. Zonder plek toont de
 *   app Melbourne en komen er geen meldingen voor je buurt.
 * - Op de laatste stap staan de twee gratis waarschuwingen die anders diep in
 *   Instellingen zitten: brandgevaar (alleen waar we dat hebben) en het
 *   noodalarm. Dat laatste gaat door Focus of Niet storen, dus het staat uit
 *   tot je het zelf aanzet.
 *
 * Bewust géén vegen: vragen beantwoord je met de knop, niet per ongeluk met
 * je duim.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, View } from 'react-native';
import { useInstellingen } from '../instellingen';
import { bepaalPlek, vraagLocatiePermissie } from '../locatie';
import { registreerVoorPushMetInstellingen } from '../push';
import { PUSH_BESCHIKBAAR } from '../pushBeschikbaar';
import { haalBrandgevaar } from '../api';
import { IOS_KRITIEK_IN_BUILD, maakKritiekKanaal, vraagKritiekToestemming } from '../noodalarm';
import { INTRO, IntroSchil } from '../components/intro/IntroSchil';
import { SchermKaart, SchermLijst, SchermStraal, SchermVergrendel } from '../components/intro/Schermpjes';
import { usePassend } from '../components/usePassend';
import { PlaatsZoeker } from '../components/PlaatsZoeker';
import { Schakelaar } from '../components/Schakelaar';
import { F } from '../theme';

interface Props { klaar: () => void }

/** De afstand waarmee iedereen begint (instellingen.tsx). */
const STANDAARD_KM = 20;

type Soort = 'welkom' | 'locatie' | 'meldingen' | 'klaar';

/** Zonder push (pushBeschikbaar.ts) valt de vraag om meldingen weg. */
const STAPPEN: Soort[] = PUSH_BESCHIKBAAR
  ? ['welkom', 'locatie', 'meldingen', 'klaar']
  : ['welkom', 'locatie', 'klaar'];

export default function IntroScreen({ klaar }: Props) {
  const { inst, zet, zetVeel } = useInstellingen();
  const [stap, setStap] = useState(0);
  const [bezig, setBezig] = useState(false);
  // Locatie geweigerd: dezelfde stap, nu met de vraag welke plaats.
  const [kiesPlaats, setKiesPlaats] = useState(false);
  const [gevaarHier, setGevaarHier] = useState(false);
  const soort = STAPPEN[stap]!;

  // Android: de systeemterug gaat een stap terug en sluit de app pas op de
  // eerste stap. Terwijl een vraag of de aanmelding loopt (bezig) slikken we
  // hem in, zodat die niet half wordt afgebroken.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (bezig) return true;
      if (kiesPlaats) { setKiesPlaats(false); return true; }
      if (stap === 0) return false;
      setStap(stap - 1);
      return true;
    });
    return () => sub.remove();
  }, [stap, bezig, kiesPlaats]);

  // Brandgevaar alleen aanbieden waar we het hebben (VIC, NSW, ACT). Kijken
  // zodra de plek bekend is, dus terwijl je de vraag over meldingen leest.
  useEffect(() => {
    if (soort !== 'meldingen') return;
    let levend = true;
    void (async () => {
      const plek = await bepaalPlek(inst);
      if (plek.bron === 'geen' || plek.bron === 'buiten-au') return;
      const gevaar = await haalBrandgevaar(plek.lat, plek.lon);
      if (levend) setGevaarHier(gevaar != null);
    })().catch(() => {});
    return () => { levend = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soort]);

  // Pas aan als de schakelaar ook in beeld staat: nooit ongezien.
  const aangeboden = useRef(false);
  useEffect(() => {
    if (soort !== 'klaar' || !gevaarHier || !inst.notificaties || aangeboden.current) return;
    aangeboden.current = true;
    zet('brandgevaarMelding', true);
  }, [soort, gevaarHier, inst.notificaties, zet]);

  // De afstand die bij de drukte van deze plek past (voorstel.ts): buiten de
  // steden komt er binnen 20 km bijna nooit een waarschuwing. Ook dit alleen
  // met de schakelaar in beeld, en nooit over een eigen keuze heen.
  const passend = usePassend(inst, soort === 'meldingen' || soort === 'klaar');
  const ruimer = passend.soort === 'klaar' && passend.passend.waarschuwingen.km > STANDAARD_KM
    ? passend.passend.waarschuwingen.km : null;
  const straalAangeboden = useRef(false);
  useEffect(() => {
    if (soort !== 'klaar' || ruimer === null || !inst.notificaties || straalAangeboden.current) return;
    straalAangeboden.current = true;
    if (inst.straalKm === STANDAARD_KM) zet('straalKm', ruimer);
  }, [soort, ruimer, inst.notificaties, inst.straalKm, zet]);

  async function verder() {
    if (soort === 'locatie' && !kiesPlaats) {
      setBezig(true);
      const ok = await vraagLocatiePermissie().catch(() => false);
      setBezig(false);
      if (!ok) { setKiesPlaats(true); return; }
      zet('volgLocatie', true);
    } else if (soort === 'meldingen') {
      setBezig(true);
      // Only switch alerts on when the device is really registered.
      const ok = await registreerVoorPushMetInstellingen({ ...inst, notificaties: true }).catch(() => false);
      zet('notificaties', ok === true);
      setBezig(false);
    }
    setKiesPlaats(false);
    if (stap === STAPPEN.length - 1) klaar();
    else setStap(stap + 1);
  }

  /**
   * Het filter gaat naar de server zodra de intro klaar is (App.tsx); hier
   * alleen wat de telefoon zelf nodig heeft. Android moet het kanaal hebben
   * vóór de server erheen stuurt.
   */
  async function wisselAlarm(aan: boolean) {
    if (aan) {
      try { await maakKritiekKanaal(); } catch { return; }
      if (IOS_KRITIEK_IN_BUILD) await vraagKritiekToestemming();
    }
    zet('noodalarm', aan);
  }

  const vast = { stap, aantal: STAPPEN.length, onKnop: () => { void verder(); }, bezig };

  if (soort === 'welkom') {
    return (
      <IntroSchil
        {...vast} sleutel="welkom" scherm={<SchermKaart />} schermDonker
        titel="Welcome to Emergencies Near Me"
        tekst="Fires, floods, storms and rescues around you, live on the map and straight from the official agencies."
        knop="Get started"
      />
    );
  }

  if (soort === 'locatie' && kiesPlaats) {
    const gekozen = !inst.volgLocatie && inst.handLat != null ? inst.handPlaats : null;
    return (
      <IntroSchil
        {...vast} sleutel="plaats" scherm={null} beeld={<View />}
        titel="Which place should we watch?"
        tekst={(
          <View style={styles.blok}>
            <Text style={styles.tekst}>Your suburb or town is enough. You can change it later in Settings.</Text>
            <View style={styles.vlak}>
              <PlaatsZoeker
                waarde={gekozen}
                onKies={(k) => zetVeel({ volgLocatie: false, handPlaats: k.naam, handLat: k.lat, handLon: k.lon })}
                onWis={() => zetVeel({ volgLocatie: true, handPlaats: null, handLat: null, handLon: null })}
              />
            </View>
          </View>
        )}
        knop="Continue"
        knopUit={!gekozen}
        // De systeemvraag is al geweest, dus hier mag je verder zonder keuze.
        onOverslaan={() => { void verder(); }}
      />
    );
  }

  // No way back on a permission step: Apple rejects a screen before the system
  // prompt that lets you leave without seeing it (5.1.1(iv), UV Sun Index
  // 02-07). The button always leads to the prompt, labelled "Continue".
  if (soort === 'locatie') {
    return (
      <IntroSchil
        {...vast} sleutel="locatie" scherm={<SchermStraal />}
        titel="What is near you?"
        tekst="Your location shows what is happening around you, and which warnings are for your place. If you would rather not share it, you can pick a suburb next."
        knop="Continue"
      />
    );
  }

  if (soort === 'meldingen') {
    return (
      <IntroSchil
        {...vast} sleutel="meldingen" scherm={<SchermVergrendel />} schermDonker
        titel="Hear about it in time"
        tekst="Get an alert when there is an official warning for your place: Advice, Watch and Act or Emergency Warning."
        knop="Continue"
      />
    );
  }

  return (
    <IntroSchil
      {...vast} sleutel="klaar" scherm={<SchermLijst />}
      titel="Ready to go"
      tekst={(
        <View style={styles.blok}>
          {inst.notificaties ? (
            <View style={[styles.vlak, styles.keuzes]}>
              {ruimer !== null ? (
                <Keuze
                  titel={`Look up to ${ruimer} km around you`}
                  uitleg={`It is quieter here, so ${STANDAARD_KM} km would miss a lot`}
                  aan={inst.straalKm === ruimer}
                  wissel={(v) => zet('straalKm', v ? ruimer : STANDAARD_KM)}
                />
              ) : null}
              {gevaarHier ? (
                <Keuze
                  titel="Fire danger for tomorrow"
                  uitleg="Total Fire Bans, and Extreme or higher"
                  aan={inst.brandgevaarMelding}
                  wissel={(v) => zet('brandgevaarMelding', v)}
                />
              ) : null}
              <Keuze
                titel="Emergency Warning alarm"
                uitleg={Platform.OS === 'android'
                  ? 'The highest warning for your place, as an alarm'
                  : IOS_KRITIEK_IN_BUILD
                    ? 'The highest warning for your place, also on silent'
                    : 'The highest warning for your place, also through Focus'}
                aan={inst.noodalarm}
                wissel={(v) => { void wisselAlarm(v); }}
              />
            </View>
          ) : null}
          <Text style={styles.tekst}>This app is not an emergency service. In an emergency, call 000.</Text>
        </View>
      )}
      knop="Start"
      onTerug={() => setStap(stap - 1)}
    />
  );
}

function Keuze({ titel, uitleg, aan, wissel }: { titel: string; uitleg: string; aan: boolean; wissel: (v: boolean) => void }) {
  return (
    <View style={styles.keuze}>
      <View style={styles.keuzeTekst} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={styles.keuzeTitel}>{titel}</Text>
        <Text style={styles.keuzeUitleg}>{uitleg}</Text>
      </View>
      <Schakelaar value={aan} onValueChange={wissel} label={titel} hint={uitleg} />
    </View>
  );
}

const styles = StyleSheet.create({
  blok: { gap: 14, marginTop: 10 },
  tekst: { fontSize: 16.5, lineHeight: 23, color: INTRO.zacht, textAlign: 'center' },
  vlak: { backgroundColor: INTRO.vlak, borderRadius: 16, borderCurve: 'continuous', paddingHorizontal: 14, paddingVertical: 10 },
  keuzes: { gap: 12 },
  keuze: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  keuzeTekst: { flex: 1, gap: 2 },
  keuzeTitel: { fontSize: 16, fontWeight: F.weightSemibold, color: INTRO.tekst },
  keuzeUitleg: { fontSize: 13.5, lineHeight: 18, color: INTRO.zacht },
});
