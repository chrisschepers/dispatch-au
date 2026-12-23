/**
 * De wind bij een brand (23-12-2026): hoe hij nu waait, met de pijl waar hij
 * heen waait. Gratis: het is veiligheidsinformatie. Het vlak onder de wind op
 * de kaart is Premium; zonder Premium staat hier de regel daarnaartoe.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { T, F, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import { Drukbaar } from './Drukbaar';
import { Icoon } from './Icoon';
import { naar, windRegel, windTitel, vlakUitleg, WIND_BRON, WIND_UITLEG, type WindUur } from '../windData';

export function WindBlok({ wind, vlak, onSlot }: {
  wind: WindUur;
  /** Staat het vlak onder de wind op het kaartje? Dan hoort de uitleg erbij. */
  vlak: boolean;
  /** Zonder Premium, als er een vlak te zien zou zijn. */
  onSlot?: () => void;
}) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  return (
    <View style={[kaartStijl, styles.blok]}>
      <Text style={styles.kop} accessibilityRole="header">Wind at this fire</Text>
      <View style={styles.rij} accessible accessibilityLabel={`${windTitel(wind)}. ${windRegel(wind)}`}>
        <View style={styles.vak}>
          <MaterialCommunityIcons name="arrow-up-thick" size={24} color={C.accentTekst} style={{ transform: [{ rotate: `${naar(wind)}deg` }] }} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.titel}>{windTitel(wind)}</Text>
          <Text style={styles.sub}>{windRegel(wind)}</Text>
        </View>
      </View>
      {vlak ? <Text style={styles.sub}>{vlakUitleg(wind)}</Text> : null}
      {onSlot ? (
        <Drukbaar style={styles.slot} markeer onPress={onSlot} hint="Shows what Premium adds">
          <Icoon naam="slot" grootte={18} kleur={C.textSecondary} />
          <Text style={[styles.sub, { flex: 1 }]}>See the area downwind of this fire on the map, with Premium.</Text>
        </Drukbaar>
      ) : null}
      <Text style={styles.sub}>{WIND_UITLEG} {WIND_BRON}</Text>
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  blok: { padding: 16, gap: 12 },
  kop: { ...T.sectie, color: C.textSecondary, marginBottom: -4 },
  rij: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vak: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.chipBg,
  },
  titel: { ...T.body, fontSize: 16, fontWeight: F.weightSemibold, color: C.textPrimary },
  sub: { ...T.klein, color: C.textSecondary },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
});
