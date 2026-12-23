/**
 * Kaartje bij een melding. Apart bestand omdat react-native-maps op het web
 * niet bestaat: Metro pakt daar automatisch MiniKaart.web.tsx, zodat de app
 * in een browser te testen is zonder de kaart aan te raken.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polygon, Polyline } from 'react-native-maps';
import type { Geometry } from 'geojson';
import { kaartVlakken, omvang, vlakKleur } from '../gebied';
import { kaartStijlVoor, appleKaartVoor } from '../kaartstijl';
import { T, type Palet } from '../theme';
import { useThema, useStijlen } from '../thema';
import { beeldOm, type WindUur } from '../windData';
import { WindMarker, WindVlak } from './WindMarker';
import { KAART_BESCHIKBAAR } from '../kaartBeschikbaar';

export function MiniKaart({ lat, lon, kleur, gebied, niveau = 0, sporen = [], wind = null, windVlak = null }: {
  lat: number; lon: number; kleur: string;
  /** Het gebied van de waarschuwing; het kaartje zoomt dan zo ver uit dat het past. */
  gebied?: Geometry | null; niveau?: number;
  /** Sporen van blustoestellen boven deze brand (12-12), in hun eigen kleur. */
  sporen?: Array<{ sleutel: string; kleur: string; punten: Array<{ lat: number; lon: number }> }>;
  /** De wind van nu bij een brand, en het vlak onder de wind (23-12). */
  wind?: WindUur | null; windVlak?: { latitude: number; longitude: number }[] | null;
}) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  // De wind komt na het kaartje binnen: dan uitzoomen tot het vlak erin past.
  const kaart = useRef<MapView>(null);
  const vlakSleutel = windVlak ? JSON.stringify(beeldOm(windVlak)) : null;
  useEffect(() => {
    if (vlakSleutel) kaart.current?.animateToRegion(JSON.parse(vlakSleutel), 300);
  }, [vlakSleutel]);
  // Android zonder Maps-sleutel: geen kaart, want die crasht (zie kaartBeschikbaar).
  if (!KAART_BESCHIKBAAR) {
    return (
      <View style={[styles.kaart, styles.leeg]}>
        <Text style={styles.leegTekst}>Map coming soon on Android</Text>
      </View>
    );
  }
  const vlakken = kaartVlakken(gebied);
  const doos = omvang(gebied);
  const k = vlakKleur(niveau);
  // Met een gebied: het hele gebied in beeld, met een rand eromheen.
  const regio = doos
    ? {
      latitude: (doos[0] + doos[2]) / 2, longitude: (doos[1] + doos[3]) / 2,
      latitudeDelta: Math.max(0.02, (doos[2] - doos[0]) * 1.4), longitudeDelta: Math.max(0.02, (doos[3] - doos[1]) * 1.4),
    }
    : { latitude: lat, longitude: lon, latitudeDelta: 0.02, longitudeDelta: 0.02 };
  return (
    <MapView
      ref={kaart}
      style={styles.kaart}
      initialRegion={regio}
      scrollEnabled={false} zoomEnabled={false} pitchEnabled={false} rotateEnabled={false}
      toolbarEnabled={false}
      // Zelfde ondergrond als het kaarttabblad (Android; iOS = Apple Maps).
      customMapStyle={kaartStijlVoor(C.donker)}
      {...appleKaartVoor(C.donker)}
    >
      {windVlak ? <WindVlak punten={windVlak} /> : null}
      {vlakken.map((v, i) => (
        <Polygon key={i} coordinates={v.coordinates} holes={v.holes} strokeColor={k.rand} fillColor={k.vulling} strokeWidth={2} />
      ))}
      {sporen.filter((s) => s.punten.length >= 2).map((s) => (
        <Polyline
          key={s.sleutel}
          coordinates={s.punten.map((p) => ({ latitude: p.lat, longitude: p.lon }))}
          strokeColor={s.kleur}
          strokeWidth={1.5}
          lineCap="round"
          lineJoin="round"
        />
      ))}
      <Marker coordinate={{ latitude: lat, longitude: lon }} anchor={{ x: 0.5, y: 0.5 }}>
        <View style={[styles.pin, { backgroundColor: kleur }]} />
      </Marker>
      {wind ? <WindMarker key={`${wind.van}-${wind.kmh}`} lat={lat} lon={lon} van={wind.van} kmh={wind.kmh} tracksViewChanges /> : null}
    </MapView>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  kaart: { flex: 1 },
  leeg: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.chipBg },
  leegTekst: { ...T.klein, color: C.textSecondary },
  pin: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: '#fff' },
});
