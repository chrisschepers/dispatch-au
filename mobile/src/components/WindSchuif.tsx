/**
 * De tijdschuif van de windlaag (23-12-2026): nu tot 24 uur vooruit, in
 * stappen van drie uur. De pijlen op de kaart lopen mee tijdens het slepen.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import Slider from '@react-native-community/slider';
import { T, F, isIOS, type Palet } from '../theme';
import { useThema, useStijlen } from '../thema';
import { tikStap } from '../trilling';
import { overTekst, WIND_MAX, WIND_STAP } from '../windData';
import { ZwevendVlak } from './ZwevendVlak';

export function WindSchuif({ uur, onKies }: { uur: number; onKies: (uur: number) => void }) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  // De beginwaarde blijft staan: de schuif houdt zelf bij waar hij is.
  const [begin] = React.useState(uur);
  return (
    <ZwevendVlak rond={20} style={styles.vlak}>
      <Text style={styles.tekst} maxFontSizeMultiplier={1.4}>Wind: {overTekst(uur).toLowerCase()}</Text>
      <Slider
        style={isIOS ? undefined : styles.schuifAndroid}
        minimumValue={0}
        maximumValue={WIND_MAX}
        step={WIND_STAP}
        value={begin}
        minimumTrackTintColor={C.accent}
        thumbTintColor={isIOS ? undefined : C.accent}
        maximumTrackTintColor={isIOS ? undefined : `${C.accent}40`}
        accessibilityLabel="Wind forecast time"
        accessibilityValue={{ min: 0, max: WIND_MAX, now: uur, text: overTekst(uur) }}
        onValueChange={(v: number) => {
          const h = Math.round(v / WIND_STAP) * WIND_STAP;
          if (h === uur) return;
          tikStap();
          onKies(h);
        }}
      />
    </ZwevendVlak>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  vlak: { width: '100%', maxWidth: 480, marginBottom: 22, paddingHorizontal: 16, paddingTop: 10, paddingBottom: isIOS ? 6 : 0 },
  tekst: { ...T.klein, fontWeight: F.weightSemibold, color: C.textPrimary },
  schuifAndroid: { height: 48 },
});
