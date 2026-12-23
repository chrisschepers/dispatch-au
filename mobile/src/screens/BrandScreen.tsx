/**
 * Het blad van een brand op de kaart (23-12-2026, wens Chris): een tik op een
 * brandpin opent geen nieuwe pagina meer. De kaart blijft staan, met de wind
 * en het gebied onder de wind erop (KaartScreen), en dit blad vertelt onderin
 * wat het is. "All details" opent de volledige pagina. Zelfde soort blad als
 * dat van een toestel: half open blijft de kaart erboven te bedienen.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { haalMelding, type Melding } from '../api';
import type { StapelParams } from '../navigatie';
import { vertaalMelding, plaatsRegel, plaatsOnnauwkeurig, tijdTekst } from '../vertaal';
import { useWindBij } from '../wind';
import { benedenwinds, naar, windRegel, windTitel, vlakUitleg, WIND_BRON, WIND_UITLEG } from '../windData';
import { usePremium } from '../premiumPoort';
import { T, F, isIOS, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import { opKleur } from '../kleur';
import { BladGreep } from '../components/BladGreep';
import { Drukbaar } from '../components/Drukbaar';
import { Icoon } from '../components/Icoon';

type Nav = NativeStackNavigationProp<StapelParams, 'Brand'>;

/** Een andere brand aantikken terwijl het blad open is: dan schoon beginnen. */
export default function BrandScreen() {
  const { melding } = useRoute<RouteProp<StapelParams, 'Brand'>>().params;
  return <BrandBlad key={melding.id} begin={melding} />;
}

function BrandBlad({ begin }: { begin: Melding }) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const navigation = useNavigation<Nav>();
  const { premium, vraag } = usePremium();
  const [melding, setMelding] = useState(begin);
  useEffect(() => {
    let levend = true;
    const haal = () => { haalMelding(begin.id).then((m) => { if (levend) setMelding(m); }).catch(() => {}); };
    haal();
    const timer = setInterval(haal, 60_000);
    return () => { levend = false; clearInterval(timer); };
  }, [begin.id]);

  const v = vertaalMelding(melding);
  const lat = melding.lat, lon = melding.lon ?? melding.lng;
  const wind = useWindBij(!v.afgelopen, lat, lon);
  const heeftGebied = !!wind && lat != null && lon != null
    && benedenwinds(lat, lon, wind, melding.geometry, plaatsOnnauwkeurig(melding)) != null;

  const inhoud = (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.inhoud}
      // Android: de lijst geeft het slepen door aan het blad.
      nestedScrollEnabled
    >
      <View>
        <Text style={styles.titel} accessibilityRole="header" numberOfLines={2}>{v.titel}</Text>
        <Text style={styles.sub} numberOfLines={2}>
          {[plaatsRegel(melding.location, melding.city), tijdTekst(melding.timestamp)].filter(Boolean).join(' · ')}
        </Text>
      </View>

      {v.opschaling ? (
        <View style={styles.niveau}>
          <Icoon naam="waarschuwing" grootte={18} kleur={C.accent} />
          <Text style={styles.niveauTekst}>{v.opschaling}{melding.action ? ` · ${melding.action}` : ''}</Text>
        </View>
      ) : null}

      {wind ? (
        <View style={[kaartStijl, styles.wind]}>
          <View style={styles.rij} accessible accessibilityLabel={`${windTitel(wind)}. ${windRegel(wind)}`}>
            <View style={styles.pijl}>
              <MaterialCommunityIcons name="arrow-up-thick" size={22} color={C.accentTekst} style={{ transform: [{ rotate: `${naar(wind)}deg` }] }} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.windTitel}>{windTitel(wind)}</Text>
              <Text style={styles.sub}>{windRegel(wind)}</Text>
            </View>
          </View>
          {heeftGebied && premium ? <Text style={styles.sub}>{vlakUitleg(wind)}</Text> : null}
          {heeftGebied && !premium ? (
            <Drukbaar style={styles.slot} markeer onPress={() => vraag('wind')} hint="Shows what Premium adds">
              <Icoon naam="slot" grootte={18} kleur={C.textSecondary} />
              <Text style={[styles.sub, { flex: 1 }]}>See the area downwind of this fire on the map, with Premium.</Text>
            </Drukbaar>
          ) : null}
        </View>
      ) : null}

      <Drukbaar
        style={styles.knop}
        onPress={() => {
          // Eerst het blad dicht, dan Detail in dezelfde stapel (zoals GroepScreen).
          navigation.goBack();
          navigation.navigate('Detail', { melding });
        }}
      >
        <Text style={styles.knopTekst}>All details</Text>
      </Drukbaar>

      {wind ? <Text style={styles.sub}>{WIND_UITLEG} {WIND_BRON}</Text> : null}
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

const maak_styles = (C: Palet) => StyleSheet.create({
  inhoud: { paddingHorizontal: 16, paddingTop: isIOS ? 24 : 0, paddingBottom: 32, gap: 12 },
  titel: isIOS
    ? { fontSize: 22, fontWeight: F.weightBold, letterSpacing: -0.3, lineHeight: 28, color: C.textPrimary }
    : { fontSize: 22, fontWeight: F.weightRegular, lineHeight: 28, color: C.textPrimary },
  sub: { ...T.klein, color: C.textSecondary },
  niveau: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  niveauTekst: { ...T.rij, color: C.accentTekst, flex: 1 },
  wind: { padding: 12, gap: 8 },
  rij: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pijl: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.chipBg,
  },
  windTitel: { ...T.body, fontWeight: F.weightSemibold, color: C.textPrimary },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  knop: {
    minHeight: isIOS ? 44 : 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.accent,
  },
  knopTekst: { fontSize: 16, fontWeight: F.weightSemibold, color: opKleur(C.accent) },
});
