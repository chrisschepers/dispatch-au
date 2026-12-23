/**
 * De wind bij de brand waar je op tikte (23-12-2026): een pijl waar hij heen
 * waait, met de snelheid, en het vlak onder de wind (Premium). De pijl hangt
 * onder het punt van de brand, zodat de pin zelf vrij blijft.
 */
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Marker, Polygon, Polyline } from 'react-native-maps';
import { LAAG } from '../kaartLaag';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { naar, windRegel, windTitel, type WindUur } from '../windData';

const WIND_KLEUR = '#1D4E89';
const VULLING = 'rgba(29,78,137,0.10)';
const NIETS = 'rgba(0,0,0,0)';
/** Hoogte van de pil. */
const PIL = 22;

export const WindMarker = React.memo(function WindMarker({ lat, lon, van, kmh, top, tracksViewChanges }: WindUur & {
  lat: number;
  lon: number;
  /** Hoeveel punten onder de plek de pil begint: net onder de pin die er staat. */
  top: number;
  tracksViewChanges: boolean;
}) {
  const u = { van, kmh };
  return (
    <Marker
      {...LAAG}
      coordinate={{ latitude: lat, longitude: lon }}
      anchor={{ x: 0.5, y: 0 }}
      centerOffset={{ x: 0, y: top + PIL / 2 }}
      zIndex={0}
      title={windTitel(u)}
      description={`${windRegel(u)} · MET Norway`}
      accessibilityLabel={`${windTitel(u)}. ${windRegel(u)}`}
      tracksViewChanges={tracksViewChanges}
    >
      <View style={Platform.OS === 'android' ? { paddingTop: top } : undefined}>
        <View style={styles.pil}>
          <MaterialCommunityIcons name="arrow-up-thick" size={14} color="#fff" style={{ transform: [{ rotate: `${naar(u)}deg` }] }} />
          <Text style={styles.tekst} allowFontScaling={false}>{kmh}</Text>
        </View>
      </View>
    </Marker>
  );
});

type Punten = { latitude: number; longitude: number }[];
/** Geen vlak: drie keer hetzelfde punt midden in zee, zonder kleur. */
const LEEG: Punten = [0, 1, 2].map(() => ({ latitude: -50, longitude: 100 }));

/**
 * Blauw en gestreept: niet te verwarren met een officieel waarschuwingsgebied.
 * Zet hem als allereerste laag op de kaart en laat hem altijd staan, ook met
 * null: react-native-maps op Android overschrijft bij een ingevoegde laag de
 * plek van een andere (MapView.safeAddFeature) en kan hem daarna niet meer
 * weghalen. Het vlak bleef daardoor na het sluiten op de kaart (23-12).
 */
export function WindVlak({ punten }: { punten: Punten | null }) {
  if (Platform.OS !== 'android') {
    return punten ? (
      <Polygon
        {...LAAG}
        coordinates={punten}
        strokeColor={WIND_KLEUR}
        fillColor={VULLING}
        strokeWidth={1.5}
        lineDashPattern={[6, 5]}
        zIndex={0}
      />
    ) : null;
  }
  // Google Maps tekent de rand van een vlak altijd dicht, ook met een
  // streeppatroon; daar komt de streep dus van een losse lijn (23-12).
  const p = punten ?? LEEG;
  return (
    <>
      <Polygon {...LAAG} coordinates={p} strokeColor={NIETS} fillColor={punten ? VULLING : NIETS} strokeWidth={0} zIndex={0} />
      <Polyline
        {...LAAG}
        coordinates={[...p, p[0]!]}
        strokeColor={punten ? WIND_KLEUR : NIETS}
        strokeWidth={2}
        lineDashPattern={[18, 12]}
        zIndex={0}
      />
    </>
  );
}

const styles = StyleSheet.create({
  pil: {
    flexDirection: 'row', alignItems: 'center', gap: 3, height: PIL, paddingHorizontal: 7,
    borderRadius: 11, backgroundColor: WIND_KLEUR, borderWidth: 1.5, borderColor: '#fff',
  },
  tekst: { color: '#fff', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
