/**
 * Het bewegende kaartje boven het Premium-scherm (13-12, wens Chris:
 * "kleurrijker en met animatie zoals op de YouTube-video"): de getekende
 * kaart met het blusvliegtuig en de reddingshelikopter (KaartVerhaal.tsx) in
 * een rood kader, met eronder het gele kaartje uit de video.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { F } from '../theme';
import { Icoon } from './Icoon';
import { KaartVerhaal } from './KaartVerhaal';

const GEEL = '#FFD21E';
/** Marge van het rode vlak rond de kaart. */
const RAND = 8;
/** Verhouding van de liggende tekening (320×176). */
const VERHOUDING = 176 / 320;

export function PremiumBeeld({ label }: {
  /** Het gele kaartje onder het beeld, zoals in de video. */
  label?: string;
}) {
  const [breedte, zetBreedte] = useState(0);
  const kaartB = Math.max(0, breedte - 2 * RAND);
  const kaartH = kaartB * VERHOUDING;

  return (
    <View
      style={styles.vak}
      onLayout={(e) => zetBreedte(Math.round(e.nativeEvent.layout.width))}
      // Voor VoiceOver en TalkBack is dit één plaatje; de uitleg staat eronder.
      accessible
      accessibilityRole="image"
      accessibilityLabel="A water bomber and a rescue helicopter flying to a bushfire on the map"
    >
      <View style={styles.poster}>
        {breedte > 0 ? (
          <>
            <Svg width={breedte} height={kaartH + 2 * RAND} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="premiumRood" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor="#FF6252" />
                  <Stop offset="1" stopColor="#C9241C" />
                </LinearGradient>
              </Defs>
              <Rect x={0} y={0} width={breedte} height={kaartH + 2 * RAND} fill="url(#premiumRood)" />
            </Svg>
            <View style={[styles.kaart, { margin: RAND, width: kaartB, height: kaartH }]}>
              <KaartVerhaal opzet="liggend" breedte={kaartB} />
            </View>
          </>
        ) : (
          // Tot de breedte bekend is: de plek vasthouden, zodat niets verspringt.
          <View style={styles.wacht} />
        )}
      </View>

      {label ? (
        <View style={styles.label} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icoon naam="inbegrepen" grootte={14} kleur="#7A120C" />
          <Text style={styles.labelTekst} allowFontScaling={false}>{label}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  vak: { width: '100%', alignItems: 'center' },
  poster: {
    alignSelf: 'stretch', borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden',
    backgroundColor: '#D9382E',
  },
  kaart: {
    overflow: 'hidden', borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#1F5F63',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.35)',
  },
  wacht: { height: 180 },
  // Het gele kaartje uit de video: een tikje scheef, half over de rand.
  label: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -15,
    backgroundColor: GEEL, borderRadius: 9, borderCurve: 'continuous',
    paddingVertical: 6, paddingHorizontal: 12, transform: [{ rotate: '-2deg' }],
  },
  labelTekst: { fontSize: 14, fontWeight: F.weightBold, color: '#7A120C', letterSpacing: -0.1 },
});
