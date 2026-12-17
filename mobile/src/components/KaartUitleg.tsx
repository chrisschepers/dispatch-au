/**
 * Het uitlegkaartje op de kaart (13-12, idee Chris: een kaart-tutorial).
 * Eén kaartje dat de eerste keer onderin de kaart verschijnt en zegt wat je
 * ziet en waar je op kunt tikken. Bewust geen rondleiding in stappen met een
 * gedimde kaart: die tik je weg zonder te lezen, en de kaart zelf is wat
 * mensen willen zien. Dit kaartje laat de kaart vrij en gaat met één tik weg.
 *
 * De plaatjes in de rijen zijn de echte markers en de echte kleuren van de
 * waarschuwingsgebieden (gebied.ts), zodat je ze op de kaart herkent.
 *
 * Het schuift van onderen in beeld. Alleen een verschuiving, geen dekking:
 * op iOS 26 is het vlak van glas, en dat mag niet doorschijnend worden
 * gemaakt (ZwevendVlak.tsx).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { T, F, isIOS, type Palet } from '../theme';
import { useThema, useStijlen, useMinderBeweging } from '../thema';
import { opKleur } from '../kleur';
import { vlakKleur } from '../gebied';
import { MAX_SMAL } from '../inhoudMaat';
import { Drukbaar } from './Drukbaar';
import { Icoon } from './Icoon';
import { ZwevendVlak } from './ZwevendVlak';
import { HeliIcoon, VliegtuigIcoon, WaterDruppel } from './VliegtuigMarker';
import { KLEUR_BLUS, KLEUR_REDDING } from './KaartVerhaal';

/** Ver genoeg om het kaartje helemaal onder de rand te laten beginnen. */
const UIT_BEELD = 520;

export function KaartUitleg({ onSluit }: { onSluit: () => void }) {
  const C = useThema();
  const styles = useStijlen(maak_styles);
  const rustig = useMinderBeweging();
  const y = useRef(new Animated.Value(rustig ? 0 : UIT_BEELD)).current;
  const weg = useRef(false);

  useEffect(() => {
    if (rustig) { y.setValue(0); return; }
    const a = Animated.timing(y, {
      toValue: 0, duration: 420, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [rustig, y]);

  function sluit() {
    if (weg.current) return;
    weg.current = true;
    if (rustig) { onSluit(); return; }
    Animated.timing(y, {
      toValue: UIT_BEELD, duration: 240, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true,
    }).start(() => onSluit());
  }

  const brand = C.brandweer;

  return (
    <Animated.View style={[styles.plek, { transform: [{ translateY: y }] }]}>
      <ZwevendVlak rond={26} style={styles.vlak}>
        <View style={styles.binnen}>
          <Text style={styles.titel} accessibilityRole="header">How the map works</Text>

          <Rij
            titel="Incidents"
            tekst="Tap a pin for the details. A number is a group."
            beeld={
              <View style={[styles.rondje, { backgroundColor: brand }]}>
                <Icoon naam="brand" grootte={15} kleur={opKleur(brand)} />
              </View>
            }
          />
          <Rij
            titel="Aircraft, live"
            tekst="Tap one to see its route. A blue drop means it is water bombing now."
            beeld={
              <View style={styles.stapel}>
                <View style={[styles.rondje, styles.rondjeKlein, { backgroundColor: KLEUR_REDDING }]}>
                  <HeliIcoon size={16} kleur={opKleur(KLEUR_REDDING)} />
                </View>
                <View style={[styles.rondje, styles.rondjeKlein, styles.voorop, { backgroundColor: KLEUR_BLUS }]}>
                  <VliegtuigIcoon size={16} kleur={opKleur(KLEUR_BLUS)} />
                </View>
                <View style={styles.druppel}><WaterDruppel maat={15} /></View>
              </View>
            }
          />
          <Rij
            titel="Warning areas"
            tekst="Yellow is Advice, orange is Watch and Act, red is Emergency Warning."
            beeld={
              <View style={styles.stapel}>
                {[1, 2, 3].map((niveau, i) => {
                  const k = vlakKleur(niveau);
                  return (
                    <View
                      key={niveau}
                      style={[styles.vlakje, { borderColor: k.rand, backgroundColor: k.vulling, marginLeft: i === 0 ? 0 : -8 }]}
                    />
                  );
                })}
              </View>
            }
          />
          <Rij
            titel="Layers and filters"
            tekst="Fires seen from space, boats, road closures and the satellite map are under the layers button. Filter by time and service at the top."
            beeld={
              <View style={[styles.rondje, styles.tegel]}>
                <Icoon naam="lagen" grootte={18} kleur={C.textPrimary} />
              </View>
            }
          />

          <Drukbaar style={styles.knop} onPress={sluit} label="Got it" trillen={false}>
            <Text style={styles.knopTekst}>Got it</Text>
          </Drukbaar>
        </View>
      </ZwevendVlak>
    </Animated.View>
  );
}

function Rij({ titel, tekst, beeld }: { titel: string; tekst: string; beeld: React.ReactNode }) {
  const styles = useStijlen(maak_styles);
  return (
    <View style={styles.rij} accessible accessibilityLabel={`${titel}. ${tekst}`}>
      <View style={styles.beeld}>{beeld}</View>
      <View style={styles.rijTekst}>
        <Text style={styles.rijTitel}>{titel}</Text>
        <Text style={styles.rijUitleg}>{tekst}</Text>
      </View>
    </View>
  );
}

const maak_styles = (C: Palet) => StyleSheet.create({
  // Onder de knoppen rechtsonder, over de volle breedte van de smalle kolom.
  plek: { width: '100%', maxWidth: MAX_SMAL, alignSelf: 'center', marginTop: 12 },
  vlak: { alignSelf: 'stretch' },
  binnen: { padding: 16, gap: 12 },
  titel: { ...T.kop, color: C.textPrimary },
  rij: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  beeld: { width: 52, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  rijTekst: { flex: 1 },
  rijTitel: { fontSize: 15, fontWeight: F.weightSemibold, color: C.textPrimary },
  rijUitleg: { ...T.klein, color: C.textSecondary, marginTop: 1 },
  rondje: {
    width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#ffffff',
  },
  rondjeKlein: { width: 30, height: 30, borderRadius: 15 },
  voorop: { marginLeft: -10 },
  druppel: { position: 'absolute', top: -5, right: -5 },
  stapel: { flexDirection: 'row', alignItems: 'center' },
  vlakje: { width: 24, height: 24, borderRadius: 7, borderCurve: 'continuous', borderWidth: 2 },
  tegel: { borderRadius: 10, borderCurve: 'continuous', borderWidth: 0, backgroundColor: C.chipBg },
  // iOS 44 pt, Android 48 dp hoog.
  knop: {
    minHeight: isIOS ? 44 : 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.accent, marginTop: 2,
  },
  knopTekst: { fontSize: 16, fontWeight: F.weightSemibold, color: opKleur(C.accent) },
});
