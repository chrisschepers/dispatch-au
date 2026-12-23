/**
 * De wind bij een brand (23-12-2026): hoe hij nu waait, wat er verandert en
 * de komende twaalf uur in stappen van drie. De pijl wijst waar de wind heen
 * waait, zoals op de kaart. Gratis: het is veiligheidsinformatie.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { T, F, type Palet } from '../theme';
import { useThema, useStijlen, useKaartStijl } from '../thema';
import {
  naar, streek, windOver, windRegel, windTitel, windVerandering, WIND_BRON, WIND_UITLEG, type Wind,
} from '../windData';

const STAPPEN = [0, 3, 6, 9, 12];

export function WindBlok({ wind }: { wind: Wind }) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const nu = windOver(wind, 0);
  if (!nu) return null;
  const anders = windVerandering(wind);
  return (
    <View style={[kaartStijl, styles.blok]}>
      <Text style={styles.kop} accessibilityRole="header">Wind at this fire</Text>
      <View style={styles.rij} accessible accessibilityLabel={[windTitel(nu), windRegel(nu), anders].filter(Boolean).join('. ')}>
        <View style={styles.vak}>
          <MaterialCommunityIcons name="arrow-up-thick" size={24} color={C.accentTekst} style={{ transform: [{ rotate: `${naar(nu)}deg` }] }} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.titel}>{windTitel(nu)}</Text>
          <Text style={styles.sub}>{windRegel(nu)}</Text>
          {anders ? <Text style={styles.anders}>{anders}</Text> : null}
        </View>
      </View>
      <View style={styles.strook}>
        {STAPPEN.map((h) => {
          const u = windOver(wind, h);
          if (!u) return null;
          return (
            <View
              key={h}
              style={styles.stap}
              accessible
              accessibilityLabel={`${h === 0 ? 'Now' : `In ${h} hours`}: ${u.kmh} kilometres an hour, towards the ${streek(naar(u))}`}
            >
              <Text style={styles.stapKop} maxFontSizeMultiplier={1.4}>{h === 0 ? 'Now' : `+${h} h`}</Text>
              <MaterialCommunityIcons name="arrow-up-thick" size={18} color={C.textSecondary} style={{ transform: [{ rotate: `${naar(u)}deg` }] }} />
              <Text style={styles.stapWaarde} maxFontSizeMultiplier={1.4}>{u.kmh}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.sub}>Speed in km/h; the arrows point where the wind blows to. {WIND_UITLEG} {WIND_BRON}</Text>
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
  anders: { ...T.klein, fontWeight: F.weightSemibold, color: C.textPrimary, marginTop: 2 },
  strook: { flexDirection: 'row', justifyContent: 'space-between' },
  stap: { flex: 1, alignItems: 'center', gap: 4 },
  stapKop: { ...T.klein, color: C.textSecondary },
  stapWaarde: { ...T.body, fontSize: 15, fontWeight: F.weightSemibold, color: C.textPrimary, fontVariant: ['tabular-nums'] },
});
