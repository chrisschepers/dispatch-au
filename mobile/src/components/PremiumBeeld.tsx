/**
 * Het bewegende kaartje boven het Premium-scherm (13-12, wens Chris:
 * "kleurrijker en met animatie zoals op de YouTube-video"). Zelfde verhaal
 * als de advertentievideo: een brand met een waarschuwingsgebied, een
 * blusvliegtuig dat er met een gele stippellijn naartoe vliegt, en daarna een
 * reddingshelikopter met een witte.
 *
 * Getekend, geen echte MapView en geen filmpje: scherp op elk toestel, geen
 * netwerk, en de markers zijn die van de echte kaart (VliegtuigMarker.tsx).
 *
 * Alles hangt aan één klok `t` (0 → 1, in een lus) en gebruikt alleen
 * transform en opacity met de native driver: de animatie loopt dus door
 * terwijl JavaScript bezig is, en er wordt per beeld niets opnieuw getekend.
 * Bij "minder beweging" staat het beeld stil op het eindplaatje.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle, Defs, LinearGradient, Path, Pattern, Rect, Stop, Text as SvgTekst,
} from 'react-native-svg';
import { F } from '../theme';
import { useMinderBeweging } from '../thema';
import { opKleur } from '../kleur';
import { Icoon } from './Icoon';
import { HeliIcoon, VliegtuigIcoon } from './VliegtuigMarker';
import { LUCHT_GROEPEN } from '../vliegtuigData';

/** De tekening is gemaakt op 320×176 en schaalt mee met de breedte. */
const B = 320;
const H = 176;
const LUS_MS = 7600;
/** Stilstaand beeld: beide toestellen zijn aangekomen, de sporen staan er. */
const EINDBEELD = 0.9;

const ROOD = '#E5372C';
const GEEL = '#FFD21E';
const KLEUR_BLUS = LUCHT_GROEPEN.find((g) => g.key === 'blussen')?.kleur ?? '#E85A16';
const KLEUR_REDDING = LUCHT_GROEPEN.find((g) => g.key === 'redding')?.kleur ?? '#F5B324';

const BRAND = { x: 152, y: 112 };

type Punt = { x: number; y: number };

interface Baan {
  /** Momenten op de klok, oplopend, met de plek en de koers op dat moment. */
  tijden: number[];
  x: number[];
  y: number[];
  koers: string[];
  /** De stippen van het spoor en het moment waarop het toestel erlangs is. */
  stippen: (Punt & { vanaf: number })[];
}

/**
 * Een vlucht langs een boog (kwadratische bézier) tussen `van` en `tot` op de
 * klok. Snel op gang en zacht tot stilstand: het toestel remt af boven de
 * brand in plaats van er tegenaan te botsen.
 */
function baan(p0: Punt, p1: Punt, p2: Punt, van: number, tot: number, aantalStippen: number): Baan {
  const op = (u: number): Punt => ({
    x: (1 - u) * (1 - u) * p0.x + 2 * (1 - u) * u * p1.x + u * u * p2.x,
    y: (1 - u) * (1 - u) * p0.y + 2 * (1 - u) * u * p1.y + u * u * p2.y,
  });
  const richting = (u: number): number => {
    const dx = 2 * (1 - u) * (p1.x - p0.x) + 2 * u * (p2.x - p1.x);
    const dy = 2 * (1 - u) * (p1.y - p0.y) + 2 * u * (p2.y - p1.y);
    // Neus omhoog is 0 graden, met de klok mee.
    return (Math.atan2(dx, -dy) * 180) / Math.PI;
  };
  const zacht = (k: number) => 1 - (1 - k) * (1 - k);
  const STAPPEN = 18;
  const tijden: number[] = [], x: number[] = [], y: number[] = [], koers: string[] = [];
  for (let i = 0; i <= STAPPEN; i++) {
    const k = i / STAPPEN;
    const u = zacht(k);
    const p = op(u);
    tijden.push(van + k * (tot - van));
    x.push(p.x); y.push(p.y);
    // Net voor het eind is de raaklijn nog bruikbaar; op u = 1 ook.
    koers.push(`${richting(Math.min(u, 0.999)).toFixed(1)}deg`);
  }
  const stippen = Array.from({ length: aantalStippen }, (_, j) => {
    const u = (j + 0.6) / (aantalStippen + 0.6);
    // Omgekeerde van `zacht`: wanneer is het toestel op dit punt van de boog.
    const k = 1 - Math.sqrt(1 - u);
    return { ...op(u), vanaf: van + k * (tot - van) };
  });
  return { tijden, x, y, koers, stippen };
}

const BAAN_BLUS = baan({ x: 334, y: 4 }, { x: 250, y: 72 }, { x: 180, y: 96 }, 0.05, 0.42, 11);
const BAAN_REDDING = baan({ x: -14, y: 166 }, { x: 84, y: 150 }, { x: 250, y: 148 }, 0.5, 0.84, 14);

export function PremiumBeeld({ label }: {
  /** Het gele kaartje onder het beeld, zoals in de video. */
  label?: string;
}) {
  const rustig = useMinderBeweging();
  const [breedte, zetBreedte] = useState(0);
  const t = useRef(new Animated.Value(rustig ? EINDBEELD : 0)).current;
  const hart = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (rustig) {
      t.stopAnimation();
      hart.stopAnimation();
      t.setValue(EINDBEELD);
      hart.setValue(0);
      return;
    }
    t.setValue(0);
    const lus = Animated.loop(
      Animated.timing(t, { toValue: 1, duration: LUS_MS, easing: Easing.linear, useNativeDriver: true }),
    );
    // De brand "ademt" los van de vluchten, in een eigen tempo.
    const klop = Animated.loop(
      Animated.timing(hart, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    lus.start();
    klop.start();
    return () => { lus.stop(); klop.stop(); };
  }, [rustig, t, hart]);

  // Marge van het rode vlak rond de kaart; de kaart zelf is de rest.
  const RAND = 8;
  const kaartB = Math.max(0, breedte - 2 * RAND);
  const s = kaartB / B;
  const kaartH = H * s;

  const lagen = useMemo(() => {
    if (s <= 0) return null;
    const vlucht = (b: Baan, maat: number) => ({
      transform: [
        { translateX: t.interpolate({ inputRange: b.tijden, outputRange: b.x.map((v) => v * s - maat / 2), extrapolate: 'clamp' }) },
        { translateY: t.interpolate({ inputRange: b.tijden, outputRange: b.y.map((v) => v * s - maat / 2), extrapolate: 'clamp' }) },
      ],
    });
    const draai = (b: Baan) => ({
      transform: [{ rotate: t.interpolate({ inputRange: b.tijden, outputRange: b.koers, extrapolate: 'clamp' }) }],
    });
    const stip = (vanaf: number) => t.interpolate({
      inputRange: [vanaf, vanaf + 0.015], outputRange: [0, 1], extrapolate: 'clamp',
    });
    return {
      // Alles wat beweegt verdwijnt aan het eind zacht en begint dan opnieuw.
      beweegt: t.interpolate({ inputRange: [0, 0.04, 0.94, 1], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
      blus: vlucht(BAAN_BLUS, 26 * s),
      blusDraai: draai(BAAN_BLUS),
      redding: vlucht(BAAN_REDDING, 24 * s),
      reddingDraai: draai(BAAN_REDDING),
      stip,
      // Het water valt: een ring die vanaf de brand uitdijt en vervaagt.
      plons: {
        opacity: t.interpolate({ inputRange: [0.42, 0.44, 0.56], outputRange: [0, 0.9, 0], extrapolate: 'clamp' }),
        transform: [{ scale: t.interpolate({ inputRange: [0.42, 0.56], outputRange: [0.35, 2.3], extrapolate: 'clamp' }) }],
      },
      chip: {
        opacity: t.interpolate({ inputRange: [0.44, 0.48], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [
          { translateY: t.interpolate({ inputRange: [0.44, 0.5], outputRange: [5, 0], extrapolate: 'clamp' }) },
          { scale: t.interpolate({ inputRange: [0.44, 0.5], outputRange: [0.94, 1], extrapolate: 'clamp' }) },
        ],
      },
      gloed: {
        opacity: hart.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
        transform: [{ scale: hart.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2.4] }) }],
      },
    };
  }, [s, t, hart]);

  const pin = 24 * s;
  const ring = 30 * s;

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
          <Svg width={breedte} height={kaartH + 2 * RAND} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="premiumRood" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#FF6252" />
                <Stop offset="1" stopColor="#C9241C" />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={breedte} height={kaartH + 2 * RAND} fill="url(#premiumRood)" />
          </Svg>
        ) : null}

        {lagen ? (
          <View
            style={[styles.kaart, { margin: RAND, width: kaartB, height: kaartH, borderRadius: 18 }]}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Svg width={kaartB} height={kaartH} viewBox={`0 0 ${B} ${H}`}>
              <Defs>
                <Pattern id="premiumArcering" patternUnits="userSpaceOnUse" width={7} height={7}>
                  <Path d="M-1 1 L1 -1 M0 7 L7 0 M6 8 L8 6" stroke="rgba(229,55,44,0.55)" strokeWidth={1.3} />
                </Pattern>
              </Defs>
              {/* Het land in de tinten van de kaart uit de video. */}
              <Rect x={0} y={0} width={B} height={H} fill="#1F5F63" />
              <Path d="M-10 40 C40 20 90 46 120 30 S200 -4 240 -10 L-10 -10 Z" fill="#256C6C" />
              <Path d="M210 176 C230 140 280 128 330 138 L330 186 Z" fill="#1A5458" />
              <Path d="M-10 120 C30 110 50 150 30 186 L-10 186 Z" fill="#1A5458" />
              {/* Rivieren */}
              <Path d="M70 -6 C82 40 60 70 78 104 S70 150 96 182" stroke="#184B58" strokeWidth={2.2} fill="none" />
              <Path d="M330 84 C290 92 262 80 232 96 S210 150 232 182" stroke="#184B58" strokeWidth={1.8} fill="none" />
              {/* Wegen */}
              <Path d="M-6 76 C60 66 120 92 190 70 S290 60 330 44" stroke="rgba(255,255,255,0.10)" strokeWidth={1.6} fill="none" />
              <Path d="M132 -6 C140 50 118 120 150 182" stroke="rgba(255,255,255,0.08)" strokeWidth={1.4} fill="none" />

              {/* Het waarschuwingsgebied rond de brand. */}
              <Path
                d="M96 112 C92 86 122 72 150 78 C178 68 208 84 210 110 C214 136 196 154 168 152 C150 162 118 160 104 146 C94 136 94 124 96 112 Z"
                fill="rgba(229,55,44,0.20)"
              />
              <Path
                d="M96 112 C92 86 122 72 150 78 C178 68 208 84 210 110 C214 136 196 154 168 152 C150 162 118 160 104 146 C94 136 94 124 96 112 Z"
                fill="url(#premiumArcering)" stroke={ROOD} strokeWidth={2}
              />

              <SvgTekst x={196} y={26} fontSize={8} fontWeight="600" fill="rgba(255,255,255,0.5)">Dubbo</SvgTekst>
              <SvgTekst x={30} y={100} fontSize={8} fontWeight="600" fill="rgba(255,255,255,0.5)">Parkes</SvgTekst>
              <SvgTekst x={226} y={118} fontSize={8} fontWeight="600" fill="rgba(255,255,255,0.5)">Orange</SvgTekst>

              {/* Andere incidenten in de buurt. */}
              {[{ x: 54, y: 58 }, { x: 236, y: 30 }, { x: 286, y: 108 }, { x: 26, y: 136 }].map((p) => (
                <React.Fragment key={`${p.x}-${p.y}`}>
                  <Circle cx={p.x} cy={p.y} r={6.5} fill="#ffffff" />
                  <Circle cx={p.x} cy={p.y} r={4.6} fill={ROOD} />
                </React.Fragment>
              ))}

              {/* Jij, binnen het gebied. */}
              <Circle cx={120} cy={134} r={9} fill="rgba(0,122,255,0.25)" />
              <Circle cx={120} cy={134} r={5} fill="#ffffff" />
              <Circle cx={120} cy={134} r={3.6} fill="#0A84FF" />
            </Svg>

            {/* De brand: een kloppende ring en de pin van de kaart. */}
            <Animated.View
              style={[
                styles.ring,
                {
                  left: BRAND.x * s - ring / 2, top: BRAND.y * s - ring / 2,
                  width: ring, height: ring, borderRadius: ring / 2, backgroundColor: ROOD,
                },
                lagen.gloed,
              ]}
            />
            <Animated.View
              style={[
                styles.ring,
                {
                  left: BRAND.x * s - ring / 2, top: BRAND.y * s - ring / 2,
                  width: ring, height: ring, borderRadius: ring / 2,
                  borderWidth: 2.5, borderColor: '#BFE3FF',
                },
                lagen.plons,
              ]}
            />
            <View
              style={[
                styles.pin,
                { left: BRAND.x * s - pin / 2, top: BRAND.y * s - pin / 2, width: pin, height: pin, borderRadius: pin / 2 },
              ]}
            >
              <Icoon naam="brand" grootte={Math.round(pin * 0.5)} kleur="#ffffff" />
            </View>

            <Animated.View style={[StyleSheet.absoluteFill, { opacity: lagen.beweegt }]}>
              {BAAN_BLUS.stippen.map((p) => (
                <Animated.View
                  key={`b${p.vanaf}`}
                  style={[styles.stip, stipPlek(p, 4.6 * s, s), { backgroundColor: GEEL, opacity: lagen.stip(p.vanaf) }]}
                />
              ))}
              {BAAN_REDDING.stippen.map((p) => (
                <Animated.View
                  key={`r${p.vanaf}`}
                  style={[styles.stip, stipPlek(p, 4.2 * s, s), { backgroundColor: '#ffffff', opacity: lagen.stip(p.vanaf) }]}
                />
              ))}

              <Animated.View style={[styles.toestel, { width: 26 * s, height: 26 * s, borderRadius: 13 * s, backgroundColor: KLEUR_BLUS }, lagen.blus]}>
                <Animated.View style={lagen.blusDraai}>
                  <VliegtuigIcoon size={Math.round(18 * s)} kleur={opKleur(KLEUR_BLUS)} />
                </Animated.View>
              </Animated.View>
              <Animated.View style={[styles.toestel, { width: 24 * s, height: 24 * s, borderRadius: 12 * s, backgroundColor: KLEUR_REDDING }, lagen.redding]}>
                <Animated.View style={lagen.reddingDraai}>
                  <HeliIcoon size={Math.round(17 * s)} kleur={opKleur(KLEUR_REDDING)} />
                </Animated.View>
              </Animated.View>

              <Animated.View style={[styles.chip, { left: 10 * s, top: 10 * s }, lagen.chip]}>
                <View style={[styles.chipRondje, { backgroundColor: KLEUR_BLUS }]}>
                  <Icoon naam="druppel" grootte={10} kleur="#ffffff" />
                </View>
                <Text style={styles.chipTekst} allowFontScaling={false}>Water bombing now</Text>
              </Animated.View>
            </Animated.View>
          </View>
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

function stipPlek(p: Punt, maat: number, s: number) {
  return {
    left: p.x * s - maat / 2, top: p.y * s - maat / 2,
    width: maat, height: maat, borderRadius: maat / 2,
  };
}

const styles = StyleSheet.create({
  vak: { width: '100%', alignItems: 'center' },
  poster: {
    alignSelf: 'stretch', borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden',
    backgroundColor: '#D9382E',
  },
  kaart: {
    overflow: 'hidden', borderCurve: 'continuous', backgroundColor: '#1F5F63',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.35)',
  },
  wacht: { height: 180 },
  ring: { position: 'absolute' },
  pin: {
    position: 'absolute', alignItems: 'center', justifyContent: 'center',
    backgroundColor: ROOD, borderWidth: 2, borderColor: '#ffffff',
  },
  stip: { position: 'absolute' },
  toestel: {
    position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: '#ffffff',
  },
  chip: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(18,18,20,0.92)', borderRadius: 14, paddingVertical: 4, paddingLeft: 4, paddingRight: 10,
  },
  chipRondje: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  chipTekst: { fontSize: 11.5, fontWeight: F.weightBold, color: '#ffffff' },
  // Het gele kaartje uit de video: een tikje scheef, half over de rand.
  label: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -15,
    backgroundColor: GEEL, borderRadius: 9, borderCurve: 'continuous',
    paddingVertical: 6, paddingHorizontal: 12, transform: [{ rotate: '-2deg' }],
  },
  labelTekst: { fontSize: 14, fontWeight: F.weightBold, color: '#7A120C', letterSpacing: -0.1 },
});
