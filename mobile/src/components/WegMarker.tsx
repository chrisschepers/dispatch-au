/**
 * Eén afgesloten weg op de kaart (05-12-2026): het stuk weg als lijn in de
 * kleur van de oorzaak, en op het beginpunt een klein vierkant met het
 * icoon. Een tik toont het systeemballonnetje met wat er dicht is; geen
 * eigen scherm, want meer dan die regel weten we niet. Al weken dicht: half
 * doorzichtig, zodat wat vandaag dichtging opvalt.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker, Polyline } from 'react-native-maps';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { WEG_ICOON, WEG_KLEUR, wegNaam, wegZin, type Weg } from '../wegData';

export const WegMarker = React.memo(function WegMarker({ w, tracksViewChanges }: {
  w: Weg;
  tracksViewChanges: boolean;
}) {
  const kleur = WEG_KLEUR[w.oorzaak];
  const naam = wegNaam(w);
  const zin = wegZin(w);
  return (
    <>
      {w.lijn ? (
        <Polyline
          coordinates={w.lijn.map((p) => ({ latitude: p.lat, longitude: p.lon }))}
          strokeColor={w.lang ? `${kleur}66` : kleur}
          strokeWidth={w.dicht === 'road' ? 4 : 3}
          lineDashPattern={w.dicht === 'road' ? undefined : [6, 4]}
          zIndex={0}
        />
      ) : null}
      <Marker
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
    </>
  );
});

const styles = StyleSheet.create({
  vak: {
    width: 22, height: 22, borderRadius: 6, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#fff',
  },
});
