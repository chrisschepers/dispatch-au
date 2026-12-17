/**
 * Eén satellietbrand op de kaart (17-12-2026): een klein rond stipje, rood
 * als hij de laatste zes uur gezien is, daarna oranje en vager
 * (hotspotStijl). Kleiner dan een melding-pin en onder alles, want het is
 * geen melding. Een tik toont het systeemballonnetje met wanneer, welke
 * satelliet en hoe precies; geen eigen scherm, meer weten we niet.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { hotspotRegel, hotspotStijl, hotspotTitel, type Hotspot } from '../hotspotData';

export const HotspotMarker = React.memo(function HotspotMarker({ h, tracksViewChanges }: {
  h: Hotspot;
  tracksViewChanges: boolean;
}) {
  const { kleur, dekking } = hotspotStijl(h);
  const titel = hotspotTitel(h);
  const regel = hotspotRegel(h);
  return (
    <Marker
      coordinate={{ latitude: h.lat, longitude: h.lon }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={-1}
      title={titel}
      description={regel}
      accessibilityLabel={`${titel}. ${regel}`}
      tracksViewChanges={tracksViewChanges}
    >
      <View style={styles.raak}>
        <View style={[styles.stip, { backgroundColor: kleur, opacity: dekking }]} />
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  // Ruimer dan de stip, zodat hij met een vinger te raken is.
  raak: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  stip: { width: 11, height: 11, borderRadius: 5.5, borderWidth: 1.5, borderColor: '#fff' },
});
