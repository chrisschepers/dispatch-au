/**
 * "Suggested settings" (23-12-2026): kies wat je wilt horen, de app kiest de
 * afstand die bij de drukte van jouw plek past en zegt vooraf hoeveel dat er
 * ongeveer zijn. Tot "Save" verandert er niets, en daarna kan het nog terug.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useInstellingen, type Instellingen } from '../instellingen';
import { huidigeGebruiker, registreerVoorPushMetInstellingen, werkPushFilterBij } from '../push';
import { usePremium } from '../premiumPoort';
import { haalBrandgevaar } from '../api';
import { Drukbaar } from '../components/Drukbaar';
import { Icoon } from '../components/Icoon';
import { PlaatsVraag } from '../components/PlaatsVraag';
import { usePassend } from '../components/usePassend';
import { T, F, isIOS, type Palet } from '../theme';
import { useKaartStijl, useStijlen, useThema } from '../thema';
import { useInhoudMaat } from '../inhoudMaat';
import { VOORSTELLEN, aantalTekst, actiefVoorstel, veldenVoor, voorstelVan, type VoorstelSleutel } from '../voorstel';

export default function VoorstelScreen() {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const { marge, kolom } = useInhoudMaat();
  const { inst, zetVeel } = useInstellingen();
  const { premium, vraag } = usePremium();
  const stand = usePassend(inst);
  const actief = actiefVoorstel(inst, premium);
  const [keuze, setKeuze] = useState<VoorstelSleutel | null>(actief ?? (inst.notificaties ? null : 'waarschuwingen'));
  const [bezig, setBezig] = useState(false);
  const [klaar, setKlaar] = useState<{ tekst: string; vorige: Partial<Instellingen> | null } | null>(null);

  // Een keuze op slot: de betaalmuur, en na het kopen staat hij meteen gekozen.
  const gewenst = useRef<VoorstelSleutel | null>(null);
  useEffect(() => {
    if (!premium || !gewenst.current) return;
    setKeuze(gewenst.current);
    gewenst.current = null;
  }, [premium]);

  // Brandgevaar is gratis, maar er is het niet overal: alleen aanzetten en
  // noemen waar we het hebben (zelfde regel als in de intro).
  const [gevaarHier, setGevaarHier] = useState(false);
  const plek = stand.soort === 'klaar' ? stand.plek : null;
  const lat = plek?.lat, lon = plek?.lon;
  useEffect(() => {
    setGevaarHier(false);
    if (lat == null || lon == null) return;
    let geldig = true;
    haalBrandgevaar(lat, lon).then((g) => { if (geldig) setGevaarHier(g != null); }).catch(() => {});
    return () => { geldig = false; };
  }, [lat, lon]);

  function kies(s: VoorstelSleutel) {
    if (voorstelVan(s).premium && !premium) { gewenst.current = s; vraag('incidenten'); return; }
    setKeuze(s);
    setKlaar(null);
  }

  /** Zelfde regel als de hoofdschakelaar: gecontroleerd naar de server, anders terug. */
  async function naarServer(nieuw: Instellingen): Promise<boolean> {
    if (nieuw.notificaties && !(inst.notificaties && (await huidigeGebruiker()))) {
      return registreerVoorPushMetInstellingen(nieuw);
    }
    await werkPushFilterBij(nieuw);
    return true;
  }

  async function bewaar() {
    if (stand.soort !== 'klaar' || !keuze || bezig) return;
    const { km } = stand.passend[keuze];
    const velden = { ...veldenVoor(keuze, km, premium), ...(gevaarHier ? { brandgevaarMelding: true } : {}) };
    const vorige: Partial<Instellingen> = {
      notificaties: inst.notificaties, alleenGroot: inst.alleenGroot, disciplines: inst.disciplines,
      waarschuwingenAltijd: inst.waarschuwingenAltijd, straalKm: inst.straalKm,
      straalPerDienst: inst.straalPerDienst, brandgevaarMelding: inst.brandgevaarMelding,
    };
    setBezig(true);
    setKlaar(null);
    try {
      if (await naarServer({ ...inst, ...velden })) {
        zetVeel(velden);
        setKlaar({ tekst: `Saved. ${voorstelVan(keuze).titel} within ${km} km.`, vorige });
      } else {
        setKlaar({ tekst: 'Not saved: alerts are blocked for this app in the settings of your phone.', vorige: null });
      }
    } catch {
      Alert.alert('That did not work', 'Your choice did not reach the server. Check your connection and try again.');
    }
    setBezig(false);
  }

  async function terug(vorige: Partial<Instellingen>) {
    if (bezig) return;
    setBezig(true);
    try {
      await werkPushFilterBij({ ...inst, ...vorige });
      zetVeel(vorige);
      setKeuze(actiefVoorstel({ ...inst, ...vorige }, premium));
      setKlaar({ tekst: 'Your previous settings are back.', vorige: null });
    } catch {
      Alert.alert('That did not work', 'This did not reach the server. Check your connection and try again.');
    }
    setBezig(false);
  }

  const gekozen = stand.soort === 'klaar' && keuze ? stand.passend[keuze] : null;
  const alZo = !!gekozen && keuze === actief && inst.straalKm === gekozen.km
    && (!premium || Object.keys(inst.straalPerDienst).length === 0)
    && (!gevaarHier || inst.brandgevaarMelding);
  const kanBewaren = !!gekozen && !alZo && !bezig;
  const waar = inst.volgLocatie || !inst.handPlaats ? 'your location' : inst.handPlaats;

  return (
    <ScrollView
      style={styles.root}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[styles.inhoud, kolom, { paddingHorizontal: marge }]}
    >
      <Text style={styles.intro}>
        What do you want to hear about? We pick a distance that suits how busy it is around {waar}.
      </Text>
      {stand.soort === 'geenPlek' ? <PlaatsVraag onOpnieuw={stand.opnieuw} /> : null}
      <View style={kaartStijl} accessibilityRole="radiogroup">
        {VOORSTELLEN.map((v, i) => {
          const slot = v.premium && !premium;
          const aan = keuze === v.sleutel;
          const p = stand.soort === 'klaar' ? stand.passend[v.sleutel] : null;
          const hier = p ? `Within ${p.km} km: ${aantalTekst(p.perWeek)}` : null;
          return (
            <Drukbaar
              key={v.sleutel}
              style={[styles.rij, i > 0 && styles.scheiding]}
              rol="radio"
              aan={aan}
              markeer
              disabled={bezig}
              label={[v.titel, v.uitleg, hier, slot ? 'Needs Premium' : null].filter(Boolean).join('. ')}
              onPress={() => kies(v.sleutel)}
            >
              <View style={styles.tekst}>
                <Text style={styles.titel}>{v.titel}</Text>
                <Text style={styles.sub}>{v.uitleg}</Text>
                {hier ? <Text style={styles.hier}>{hier}</Text> : null}
              </View>
              {slot
                ? <Icoon naam="slot" grootte={18} kleur={C.textSecondary} />
                : (
                  <View style={[styles.rondje, aan && { borderColor: C.accent }]}>
                    {aan ? <View style={[styles.stip, { backgroundColor: C.accent }]} /> : null}
                  </View>
                )}
            </Drukbaar>
          );
        })}
      </View>
      {stand.soort === 'laden' ? (
        <View style={styles.laden}>
          <ActivityIndicator color={C.textMuted} />
          <Text style={styles.voetnoot}>Counting what happened near you</Text>
        </View>
      ) : null}
      {stand.soort === 'fout' ? (
        <Drukbaar style={styles.link} onPress={stand.opnieuw} rol="button">
          <Text style={styles.linkTekst}>Could not load incidents. Try again</Text>
        </Drukbaar>
      ) : null}
      {gekozen ? (
        <Text style={styles.voetnoot}>
          {[
            'Numbers are from the last 7 days; a bad fire day brings more.',
            'A warning for the area you are in always reaches you, whatever the distance.',
            `Nearby will also show ${gekozen.km} km.`,
            gevaarHier ? 'You also hear the evening before a Total Fire Ban or Extreme fire danger.' : null,
          ].filter(Boolean).join(' ')}
        </Text>
      ) : null}

      {alZo ? (
        <View style={styles.nu}>
          <Icoon naam="gekozen" grootte={18} kleur={C.success} />
          <Text style={styles.klaarTekst}>This is what you have now</Text>
        </View>
      ) : (
      <Drukbaar
        style={[styles.knop, { backgroundColor: C.accent }, !kanBewaren && styles.uit]}
        rol="button"
        disabled={!kanBewaren}
        onPress={() => { void bewaar(); }}
      >
        {bezig ? <ActivityIndicator color="#fff" /> : (
          <Text style={styles.knopTekst}>
            {inst.notificaties ? 'Save' : 'Save and turn on alerts'}
          </Text>
        )}
      </Drukbaar>
      )}

      {klaar ? (
        <View style={styles.klaar} accessibilityLiveRegion="polite">
          <Text style={styles.klaarTekst}>{klaar.tekst}</Text>
          {klaar.vorige ? (
            <Drukbaar style={styles.link} rol="button" label="Undo, back to your previous settings" onPress={() => { void terug(klaar.vorige!); }}>
              <Text style={styles.linkTekst}>Undo</Text>
            </Drukbaar>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  inhoud: { paddingTop: 16, paddingBottom: 32, gap: 12 },
  intro: { ...T.body, color: C.textSecondary, marginHorizontal: 4 },
  rij: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14, minHeight: 64 },
  scheiding: isIOS ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator } : {},
  tekst: { flex: 1, gap: 2 },
  titel: { ...T.body, fontSize: 17, fontWeight: F.weightSemibold, color: C.textPrimary },
  sub: { ...T.klein, color: C.textSecondary },
  hier: { ...T.klein, color: C.textPrimary, fontWeight: F.weightSemibold, fontVariant: ['tabular-nums'] },
  rondje: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.textMuted, alignItems: 'center', justifyContent: 'center' },
  stip: { width: 12, height: 12, borderRadius: 6 },
  laden: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 4 },
  voetnoot: { ...T.klein, color: C.textSecondary, marginHorizontal: 4 },
  knop: { minHeight: 50, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, marginTop: 6 },
  knopTekst: { color: '#fff', fontSize: 17, fontWeight: F.weightBold, textAlign: 'center' },
  uit: { opacity: 0.45 },
  nu: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, marginHorizontal: 4 },
  klaar: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 4 },
  klaarTekst: { ...T.body, flex: 1, color: C.textPrimary },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4, borderRadius: 8 },
  linkTekst: { ...T.kop, color: C.accentTekst },
});
