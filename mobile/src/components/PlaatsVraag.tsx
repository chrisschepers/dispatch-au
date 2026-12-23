/**
 * "Where should we look?" (23-12-2026): in Nearby zolang de app geen plek
 * heeft. Tot die dag stond er dan stil een lijst van Melbourne onder "Around
 * your current location", en kwamen er geen meldingen zonder dat de app het
 * zei.
 */
import React, { useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { T, type Palet } from '../theme';
import { useKaartStijl, useStijlen } from '../thema';
import { useInstellingen } from '../instellingen';
import { Drukbaar } from './Drukbaar';
import { PlaatsZoeker } from './PlaatsZoeker';

export function PlaatsVraag({ onOpnieuw }: { onOpnieuw: () => void }) {
  const styles = useStijlen(maak_styles);
  const kaartStijl = useKaartStijl();
  const { zetVeel } = useInstellingen();
  const [bezig, setBezig] = useState(false);

  async function gebruikLocatie() {
    if (bezig) return;
    setBezig(true);
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (p.granted) { zetVeel({ volgLocatie: true }); onOpnieuw(); }
      // Eerder geweigerd: het systeem vraagt niet nog eens, alleen de
      // instellingen helpen dan. Terug in de app laadt de lijst vanzelf.
      else if (!p.canAskAgain && AppState.currentState === 'active') await Linking.openSettings();
    } catch { /* de plaats zelf kiezen blijft over */ }
    setBezig(false);
  }

  return (
    <View style={[kaartStijl, styles.blok]}>
      <Text style={styles.kop} accessibilityRole="header">Where should we look?</Text>
      <Text style={styles.tekst}>
        The app does not know your place yet. Until it does, you see Melbourne and get no alerts for your area.
      </Text>
      <PlaatsZoeker
        waarde={null}
        onKies={(k) => zetVeel({ volgLocatie: false, handPlaats: k.naam, handLat: k.lat, handLon: k.lon })}
        onWis={() => {}}
      />
      <Drukbaar style={styles.knop} onPress={() => { void gebruikLocatie(); }} disabled={bezig}>
        <Text style={styles.knopTekst}>Use my location</Text>
      </Drukbaar>
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  blok: { marginHorizontal: 16, marginTop: 8, padding: 14, gap: 8 },
  kop: { ...T.kop, color: C.textPrimary },
  tekst: { ...T.body, color: C.textSecondary },
  knop: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', borderRadius: 22 },
  knopTekst: { ...T.rij, color: C.accentTekst },
});
