/**
 * Eén afgesloten weg op de kaart (05-12-2026): het stuk weg als lijn in de
 * kleur van de oorzaak, en op het beginpunt een klein vierkant met het
 * icoon. Een tik toont het systeemballonnetje met wat er dicht is; geen
 * eigen scherm, want meer dan die regel weten we niet. Al weken dicht: half
 * doorzichtig, zodat wat vandaag dichtging opvalt.
 *
 * Uitgezoomd (WEG_ICOON_DELTA) alleen dunne, vage lijnen zonder iconen: in
 * Queensland stonden er anders tientallen blokjes over elkaar en over de
 * branden (Chris 23-12).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker, Polyline } from 'react-native-maps';
import { LAAG } from '../kaartLaag';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { WEG_ICOON, WEG_KLEUR, wegNaam, wegZin, type Weg } from '../wegData';

type Eigen = {
  w: Weg;
  /** Ver genoeg ingezoomd voor iconen. */
  dichtbij: boolean;
};

/** De lijn van een afgesloten weg. Los van het icoon: elk is één laag op de kaart (vasteVolgorde.ts). */
export const WegLijn = React.memo(function WegLijn({ w, dichtbij }: Eigen) {
  const kleur = WEG_KLEUR[w.oorzaak];
  return (
    <Polyline
      {...LAAG}
      coordinates={w.lijn!.map((p) => ({ latitude: p.lat, longitude: p.lon }))}
      strokeColor={dichtbij ? (w.lang ? `${kleur}66` : kleur) : (w.lang ? `${kleur}33` : `${kleur}80`)}
      strokeWidth={dichtbij ? (w.dicht === 'road' ? 4 : 3) : 2}
      lineDashPattern={w.dicht === 'road' ? undefined : [6, 4]}
      zIndex={0}
    />
  );
});

/** Het icoon van een afgesloten weg, alleen dichtbij. */
export const WegMarker = React.memo(function WegMarker({ w, tracksViewChanges }: {
  w: Weg;
  tracksViewChanges: boolean;
}) {
  const kleur = WEG_KLEUR[w.oorzaak];
  const naam = wegNaam(w);
  const zin = wegZin(w);
  return (
    <Marker
      {...LAAG}
      coordinate={{ latitude: w.lat, longitude: w.lon }}
      anchor={{ x: 0.5, y: 0.5 }}
      zIndex={w.lang ? 0 : 1}
      title={naam}
      description={`${zin} · ${w.bron}`}
      accessibilityLabel={`Road closure: ${naam}. ${zin}`}
      tracksViewChanges={tracksViewChanges}
    >
      <View style={[styles.vak, { backgroundColor: kleur, opacity: w.lang ? 0.45 : 1 }]}>
        <MaterialCommunityIcons name={WEG_ICOON[w.oorzaak]} size={13} color="#fff" />
      </View>
    </Marker>
  );
});

const styles = StyleSheet.create({
  vak: {
    width: 22, height: 22, borderRadius: 6, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#fff',
  },
});
