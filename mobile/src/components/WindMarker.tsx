/**
 * De wind bij een brand op de kaart (23-12-2026, Premium): een pijl waar hij
 * heen waait, met de snelheid. Hij hangt onder het punt van de brand, zodat
 * de pin zelf vrij blijft en gewoon te tikken is.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { naar, windRegel, windTitel, type WindUur } from '../windData';

export const WIND_KLEUR = '#1D4E89';

export const WindMarker = React.memo(function WindMarker({ lat, lon, van, kmh, tracksViewChanges }: WindUur & {
  lat: number;
  lon: number;
  tracksViewChanges: boolean;
}) {
  const u = { van, kmh };
  return (
    <Marker
      coordinate={{ latitude: lat, longitude: lon }}
      anchor={{ x: 0.5, y: 0 }}
      centerOffset={{ x: 0, y: 15 }}
      zIndex={0}
      title={windTitel(u)}
      description={`${windRegel(u)} · Forecast, MET Norway`}
      accessibilityLabel={`${windTitel(u)}. ${windRegel(u)}`}
      tracksViewChanges={tracksViewChanges}
    >
      <View style={styles.ruimte}>
        <View style={styles.pil}>
          <MaterialCommunityIcons name="arrow-up-thick" size={14} color="#fff" style={{ transform: [{ rotate: `${naar(u)}deg` }] }} />
          <Text style={styles.tekst} allowFontScaling={false}>{kmh}</Text>
        </View>
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  ruimte: { paddingTop: 4 },
  pil: {
    flexDirection: 'row', alignItems: 'center', gap: 3, height: 22, paddingHorizontal: 7,
    borderRadius: 11, backgroundColor: WIND_KLEUR, borderWidth: 1.5, borderColor: '#fff',
  },
  tekst: { color: '#fff', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
