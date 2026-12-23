/**
 * Eén toestel op de kaart: een gekleurd rondje per laag (vliegtuigData.ts)
 * met een vliegtuig of helikopter in bovenaanzicht, neus in de vliegrichting.
 * Zelfde vorm als de heli's in de grote app, zodat wie beide kent het meteen
 * herkent.
 *
 * Vloeiend doorvliegen (23-11, wens Chris: "dat je hem ook echt ziet
 * bewegen"): de backend geeft elke 10 s een positie, en daartussen trekt de
 * marker die elke seconde door op koers en snelheid (vooruit, hooguit 30 s).
 * Bij "minder beweging" niet: dan verspringt hij per verversing. Zonder
 * signaal (STIL_NA_MIN) wordt het rondje gedempt: laatst bekende plek.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';
import { LAAG } from '../kaartLaag';
import Svg, { Ellipse, Line, Path, Rect } from 'react-native-svg';
import { Icoon } from './Icoon';
import { opKleur } from '../kleur';
import {
  GROEP_VAN_ROL, LUCHT_GROEPEN, rolTekst, hoogteTekst, vooruit, VOORUIT_MAX_S, VOORUIT_MIN_KTS,
  type Vliegtuig,
} from '../vliegtuigData';
import { leeftijdSec } from '../vliegtuigen';
import { useMinderBeweging } from '../thema';

const KLEUR = Object.fromEntries(LUCHT_GROEPEN.map((g) => [g.key, g.kleur])) as Record<string, string>;

export function kleurVan(v: Pick<Vliegtuig, 'role'>): string {
  return KLEUR[GROEP_VAN_ROL[v.role]] ?? '#E85A16';
}

// Bovenaanzicht, neus omhoog: draait met de koers mee.
export function HeliIcoon({ size, kleur }: { size: number; kleur: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1="4" y1="4.5" x2="20" y2="15.5" stroke={kleur} strokeWidth={1.7} strokeLinecap="round" />
      <Line x1="20" y1="4.5" x2="4" y2="15.5" stroke={kleur} strokeWidth={1.7} strokeLinecap="round" />
      <Ellipse cx="12" cy="10" rx="3.2" ry="4.6" fill={kleur} />
      <Rect x="11.2" y="13" width="1.6" height="8" rx="0.8" fill={kleur} />
      <Line x1="9.4" y1="20.6" x2="14.6" y2="20.6" stroke={kleur} strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  );
}

// Vliegtuig in bovenaanzicht, neus omhoog.
export function VliegtuigIcoon({ size, kleur }: { size: number; kleur: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 2.5c.8 0 1.3.7 1.3 1.6V9l7.2 3.6v1.9l-7.2-2v4.9l2.2 1.7v1.6L12 19.9l-3.5.8v-1.6l2.2-1.7v-4.9l-7.2 2v-1.9L10.7 9V4.1c0-.9.5-1.6 1.3-1.6z"
        fill={kleur}
      />
    </Svg>
  );
}

/** Rondje met het toestel erin; ook gebruikt in het blad van het toestel. */
export function ToestelRondje({ v, maat = 32, stil = false, draai = true }: {
  v: Pick<Vliegtuig, 'role' | 'rotor' | 'track'>;
  maat?: number;
  stil?: boolean;
  /** Op de kaart draait Android de marker zelf; iOS draait het rondje. */
  draai?: boolean;
}) {
  const kleur = kleurVan(v);
  // Wit of bijna-zwart, wat het best leest op de laagkleur (amber haalt met wit maar 2:1).
  const glyph = opKleur(kleur);
  const icoon = Math.round(maat * 0.69);
  return (
    <View
      style={[
        styles.rondje,
        { backgroundColor: kleur, width: maat, height: maat, borderRadius: maat / 2 },
        stil && styles.stil,
        draai && v.track != null ? { transform: [{ rotate: `${v.track}deg` }] } : null,
      ]}
    >
      {v.rotor ? <HeliIcoon size={icoon} kleur={glyph} /> : <VliegtuigIcoon size={icoon} kleur={glyph} />}
    </View>
  );
}

/**
 * De plek van het toestel op dit moment: elke seconde een stukje verder
 * zolang het vliegt en de positie vers is.
 */
function usePlek(v: Vliegtuig, stil: boolean): { latitude: number; longitude: number } {
  const rustig = useMinderBeweging();
  const vliegt = !stil && !rustig && !v.onGround && v.track != null
    && v.gsKts != null && v.gsKts >= VOORUIT_MIN_KTS;
  const [, tik] = useState(0);
  useEffect(() => {
    if (!vliegt) return;
    const timer = setInterval(() => {
      // Voorbij de grens verandert er niets meer: dan ook niet opnieuw tekenen.
      const oud = leeftijdSec(v.seenAt);
      if (oud != null && oud <= VOORUIT_MAX_S + 1) tik((n) => n + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [vliegt, v.seenAt]);
  return vliegt ? vooruit(v, leeftijdSec(v.seenAt)) : { latitude: v.lat, longitude: v.lon };
}

/** Het blauw van water: op de witte druppelbol leest het als water, niet als brand. */
const WATER = '#0A84FF';

/**
 * De druppel op een toestel dat nu water gooit (13-12): een wit bolletje met
 * een blauwe druppel, rechtsboven op het rondje. Ook in de uitleg van de
 * kaart (KaartUitleg.tsx), zodat je hem herkent.
 */
export function WaterDruppel({ maat = 17 }: { maat?: number }) {
  return (
    <View style={[styles.druppel, { width: maat, height: maat, borderRadius: maat / 2 }]}>
      <Icoon naam="druppel" grootte={Math.round(maat * 0.62)} kleur={WATER} />
    </View>
  );
}

/**
 * Vallende druppels onder een toestel dat nu water gooit (13-12, wens Chris:
 * "animatie met die druppel"). Twee druppels die om beurten onder het rondje
 * vandaan vallen en vervagen, in een rustige lus.
 *
 * Alleen iOS: daar is de marker een echte view die kan bewegen. Op Android is
 * een marker een plaatje dat de kaart af en toe opnieuw tekent; daar blijft
 * het bij de stilstaande druppel. Niet bij "minder beweging".
 */
function VallendeDruppels() {
  const rustig = useMinderBeweging();
  const klok = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (rustig) { klok.setValue(0); return; }
    const lus = Animated.loop(
      Animated.timing(klok, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true }),
    );
    lus.start();
    return () => lus.stop();
  }, [rustig, klok]);
  if (rustig) return null;
  // De tweede druppel loopt een halve lus achter; elk valt in het eerste
  // deel van zijn beurt en is daarna even weg.
  const val = (van: number) => {
    const p = [van, van + 0.04, van + 0.34, van + 0.4];
    return {
      opacity: klok.interpolate({ inputRange: p, outputRange: [0, 1, 0.9, 0], extrapolate: 'clamp' }),
      transform: [
        { translateY: klok.interpolate({ inputRange: [van, van + 0.4], outputRange: [0, 15], extrapolate: 'clamp' }) },
        { scale: klok.interpolate({ inputRange: [van, van + 0.4], outputRange: [1, 0.7], extrapolate: 'clamp' }) },
      ],
    };
  };
  return (
    <View style={styles.val} pointerEvents="none">
      <Animated.View style={[styles.valDruppel, { left: -9 }, val(0.05)]}>
        <Icoon naam="druppel" grootte={12} kleur={WATER} />
      </Animated.View>
      <Animated.View style={[styles.valDruppel, { left: 1 }, val(0.55)]}>
        <Icoon naam="druppel" grootte={12} kleur={WATER} />
      </Animated.View>
    </View>
  );
}

function VliegtuigMarkerInner({ v, stil, water = false, tracksViewChanges, onPress }: {
  v: Vliegtuig;
  /** Geen recente positie (zonderSignaal); de kaart rekent dat uit bij elke verversing. */
  stil: boolean;
  /** Gooit nu water (gooitWater); de kaart rekent dat uit bij elke verversing. */
  water?: boolean;
  tracksViewChanges: boolean;
  onPress: (v: Vliegtuig) => void;
}) {
  const android = Platform.OS === 'android';
  const hoogte = hoogteTekst(v);
  const plek = usePlek(v, stil);
  return (
    <Marker
      {...LAAG}
      coordinate={plek}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={tracksViewChanges}
      // Boven de meldingen: een toestel boven een brand hoort niet onder de
      // pin van die brand te verdwijnen.
      zIndex={7}
      // Android (Google Maps) draait de marker native, zonder het plaatje
      // opnieuw te tekenen; flat = koers blijft kloppen als de kaart draait.
      {...(android && v.track != null ? { rotation: v.track, flat: true } : {})}
      accessibilityRole="button"
      accessibilityLabel={[v.callsign, rolTekst(v), water ? 'water bombing now' : null, hoogte, stil ? 'no recent signal' : null].filter(Boolean).join(', ')}
      accessibilityHint="Shows this aircraft"
      onPress={(e) => { e.stopPropagation(); onPress(v); }}
    >
      {/* 44 × 44 tikvlak (HIG) om het rondje. */}
      <View collapsable={false} style={styles.tikvlak}>
        <ToestelRondje v={v} stil={stil} draai={!android} />
        {water ? (
          // Android draait de hele marker met de koers mee; terugdraaien
          // houdt de druppel rechtsboven en rechtop. iOS draait alleen het
          // rondje, daar staat dit vlak al stil.
          <View
            style={[
              styles.druppelVlak,
              android && v.track != null ? { transform: [{ rotate: `${-v.track}deg` }] } : null,
            ]}
          >
            <WaterDruppel />
          </View>
        ) : null}
        {water && !android ? <VallendeDruppels /> : null}
      </View>
    </Marker>
  );
}

/** Alleen opnieuw tekenen als er voor dit toestel iets veranderde. */
export const VliegtuigMarker = React.memo(VliegtuigMarkerInner, (a, b) =>
  a.tracksViewChanges === b.tracksViewChanges && a.stil === b.stil && a.water === b.water
  && a.onPress === b.onPress
  && a.v.lat === b.v.lat && a.v.lon === b.v.lon && a.v.track === b.v.track
  && a.v.seenAt === b.v.seenAt && a.v.role === b.v.role
  && a.v.gsKts === b.v.gsKts && a.v.onGround === b.v.onGround);

const styles = StyleSheet.create({
  tikvlak: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rondje: {
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#fff',
    boxShadow: '0px 1px 3px rgba(0, 0, 0, 0.35)',
  },
  // Over het hele tikvlak, zodat terugdraaien om het midden van de marker gaat.
  druppelVlak: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'flex-end' },
  druppel: {
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff',
    boxShadow: '0px 1px 2px rgba(0, 0, 0, 0.35)',
  },
  // Onder het midden van het rondje, net buiten de rand: daar beginnen de
  // vallende druppels.
  val: { position: 'absolute', left: '50%', top: 34, width: 0, height: 0 },
  valDruppel: { position: 'absolute', top: 0 },
  // Laatst bekende plek, geen live signaal.
  stil: { opacity: 0.55 },
});
