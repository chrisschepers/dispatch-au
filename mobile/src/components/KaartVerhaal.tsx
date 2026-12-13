/**
 * De getekende kaart met het verhaal uit de advertentievideo: een brand met
 * een waarschuwingsgebied, een blusvliegtuig dat er met een gele stippellijn
 * naartoe vliegt, water op de brand, en daarna een reddingshelikopter met een
 * witte lijn. Gebruikt boven het Premium-scherm (liggend, PremiumBeeld.tsx)
 * en in het telefoontje van de introductie (staand, Schermpjes.tsx).
 *
 * Getekend, geen echte MapView en geen filmpje: scherp op elk toestel, geen
 * netwerk, en de markers zijn die van de echte kaart (VliegtuigMarker.tsx).
 *
 * Alles hangt aan één klok `t` (0 → 1, in een lus) en gebruikt alleen
 * transform en opacity met de native driver: de animatie loopt dus door
 * terwijl JavaScript bezig is, en er wordt per beeld niets opnieuw getekend.
 * Bij "minder beweging" staat het beeld stil op het eindplaatje.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect, Text as SvgTekst } from 'react-native-svg';
import { F } from '../theme';
import { useMinderBeweging } from '../thema';
import { opKleur } from '../kleur';
import { Icoon } from './Icoon';
import { HeliIcoon, VliegtuigIcoon } from './VliegtuigMarker';
import { LUCHT_GROEPEN } from '../vliegtuigData';

const LUS_MS = 7600;
/** Stilstaand beeld: beide toestellen zijn aangekomen, de sporen staan er. */
const EINDBEELD = 0.9;

const ROOD = '#E5372C';
const GEEL = '#FFD21E';
/** Lichtblauw: op de donkere kaart leest dat als water. */
const WATER = '#8FD6FF';
/**
 * De druppels uit het blusvliegtuig: wanneer ze loslaten (op de klok) en waar
 * ze ten opzichte van het midden van de brand landen. VAL is hoe lang een
 * druppel onderweg is: 0.06 van de lus is bijna een halve seconde.
 */
const VAL = 0.06;
const DRUPPELS = [
  { vanaf: 0.405, dx: 4, dy: -2 },
  { vanaf: 0.425, dx: -3, dy: 3 },
  { vanaf: 0.445, dx: 1, dy: 0 },
  { vanaf: 0.465, dx: -5, dy: -3 },
];
export const KLEUR_BLUS = LUCHT_GROEPEN.find((g) => g.key === 'blussen')?.kleur ?? '#E85A16';
export const KLEUR_REDDING = LUCHT_GROEPEN.find((g) => g.key === 'redding')?.kleur ?? '#F5B324';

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

interface Opzet {
  /** De maat waarop de tekening is gemaakt; hij schaalt mee met de breedte. */
  b: number;
  h: number;
  /** Hoeveel groter de markers en letters zijn dan in de liggende tekening. */
  maat: number;
  land: { d: string; kleur: string }[];
  rivieren: { d: string; dik: number }[];
  wegen: { d: string; kleur: string; dik: number }[];
  gebied: string;
  labels: (Punt & { t: string })[];
  pinnen: Punt[];
  ik: Punt;
  brand: Punt;
  blus: Baan;
  redding: Baan;
  chip: Punt;
}

const LIGGEND: Opzet = {
  b: 320, h: 176, maat: 1,
  land: [
    { d: 'M-10 40 C40 20 90 46 120 30 S200 -4 240 -10 L-10 -10 Z', kleur: '#256C6C' },
    { d: 'M210 176 C230 140 280 128 330 138 L330 186 Z', kleur: '#1A5458' },
    { d: 'M-10 120 C30 110 50 150 30 186 L-10 186 Z', kleur: '#1A5458' },
  ],
  rivieren: [
    { d: 'M70 -6 C82 40 60 70 78 104 S70 150 96 182', dik: 2.2 },
    { d: 'M330 84 C290 92 262 80 232 96 S210 150 232 182', dik: 1.8 },
  ],
  wegen: [
    { d: 'M-6 76 C60 66 120 92 190 70 S290 60 330 44', kleur: 'rgba(255,255,255,0.10)', dik: 1.6 },
    { d: 'M132 -6 C140 50 118 120 150 182', kleur: 'rgba(255,255,255,0.08)', dik: 1.4 },
  ],
  gebied: 'M96 112 C92 86 122 72 150 78 C178 68 208 84 210 110 C214 136 196 154 168 152 C150 162 118 160 104 146 C94 136 94 124 96 112 Z',
  labels: [{ x: 196, y: 26, t: 'Dubbo' }, { x: 30, y: 100, t: 'Parkes' }, { x: 226, y: 118, t: 'Orange' }],
  pinnen: [{ x: 54, y: 58 }, { x: 236, y: 30 }, { x: 286, y: 108 }, { x: 26, y: 136 }],
  ik: { x: 120, y: 134 },
  brand: { x: 152, y: 112 },
  // Het toestel stopt een eindje vóór de brand, zodat je het water ziet vallen.
  blus: baan({ x: 334, y: 4 }, { x: 258, y: 66 }, { x: 194, y: 84 }, 0.05, 0.42, 11),
  redding: baan({ x: -14, y: 166 }, { x: 84, y: 150 }, { x: 250, y: 148 }, 0.5, 0.84, 14),
  chip: { x: 10, y: 10 },
};

/** Het hele telefoonscherm (Toestel.tsx: 320×693); de tabbalk ligt eroverheen. */
const STAAND: Opzet = {
  b: 320, h: 693, maat: 1.4,
  land: [
    { d: 'M-10 170 C60 120 130 190 190 140 S300 50 340 30 L340 -10 L-10 -10 Z', kleur: '#256C6C' },
    { d: 'M196 700 C220 590 290 550 340 572 L340 700 Z', kleur: '#1A5458' },
    { d: 'M-10 440 C54 428 84 520 40 700 L-10 700 Z', kleur: '#1A5458' },
  ],
  rivieren: [
    { d: 'M84 -6 C100 120 60 220 86 330 S70 560 110 700', dik: 2.6 },
    { d: 'M340 250 C290 262 258 244 240 286 S216 560 244 700', dik: 2.2 },
  ],
  wegen: [
    { d: 'M-6 238 C70 222 130 262 200 228 S300 200 340 176', kleur: 'rgba(255,255,255,0.10)', dik: 2 },
    { d: 'M140 -6 C150 200 118 430 164 700', kleur: 'rgba(255,255,255,0.08)', dik: 1.8 },
  ],
  gebied: 'M82 328 C76 284 122 260 160 272 C198 256 240 282 242 322 C248 366 220 396 180 392 C154 408 108 402 92 380 C78 364 78 346 82 328 Z',
  labels: [{ x: 196, y: 150, t: 'Dubbo' }, { x: 22, y: 296, t: 'Parkes' }, { x: 252, y: 352, t: 'Orange' }],
  pinnen: [{ x: 58, y: 190 }, { x: 256, y: 198 }, { x: 284, y: 430 }, { x: 40, y: 452 }, { x: 204, y: 566 }],
  ik: { x: 118, y: 360 },
  brand: { x: 160, y: 326 },
  blus: baan({ x: 346, y: 92 }, { x: 280, y: 240 }, { x: 208, y: 288 }, 0.05, 0.42, 12),
  redding: baan({ x: -18, y: 524 }, { x: 90, y: 472 }, { x: 250, y: 462 }, 0.5, 0.84, 14),
  chip: { x: 74, y: 408 },
};

const OPZETTEN = { liggend: LIGGEND, staand: STAAND };

export function KaartVerhaal({ opzet, breedte }: {
  opzet: keyof typeof OPZETTEN;
  /** Breedte in punten; de hoogte volgt uit de tekening. */
  breedte: number;
}) {
  const o = OPZETTEN[opzet];
  const rustig = useMinderBeweging();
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

  const s = breedte / o.b;
  const hoogte = o.h * s;
  // Markers en letters: de schaal van de tekening maal de maat van de opzet.
  const m = s * o.maat;

  const lagen = useMemo(() => {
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
      blus: vlucht(o.blus, 26 * m),
      blusDraai: draai(o.blus),
      redding: vlucht(o.redding, 24 * m),
      reddingDraai: draai(o.redding),
      stip,
      // Het water valt: een ring die vanaf de brand uitdijt en vervaagt.
      plons: {
        opacity: t.interpolate({ inputRange: [0.465, 0.485, 0.61], outputRange: [0, 0.9, 0], extrapolate: 'clamp' }),
        transform: [{ scale: t.interpolate({ inputRange: [0.465, 0.61], outputRange: [0.35, 2.3], extrapolate: 'clamp' }) }],
      },
      // Het water zelf (13-12, wens Chris): druppels die uit het toestel
      // vallen en op de brand landen, de een net na de ander. Elke druppel
      // begint bij het toestel, landt een eindje uit het midden van de brand
      // en wordt onderweg iets kleiner, alsof hij van hoogte komt.
      druppels: DRUPPELS.map((d) => {
        const van = { x: o.blus.x[o.blus.x.length - 1]!, y: o.blus.y[o.blus.y.length - 1]! };
        const tot = { x: o.brand.x + d.dx * o.maat, y: o.brand.y + d.dy * o.maat };
        const maat = 14 * m;
        const duur = [d.vanaf, d.vanaf + VAL];
        return {
          opacity: t.interpolate({
            inputRange: [d.vanaf, d.vanaf + 0.006, d.vanaf + VAL - 0.004, d.vanaf + VAL + 0.006],
            outputRange: [0, 1, 1, 0], extrapolate: 'clamp',
          }),
          transform: [
            { translateX: t.interpolate({ inputRange: duur, outputRange: [van.x * s - maat / 2, tot.x * s - maat / 2], extrapolate: 'clamp' }) },
            { translateY: t.interpolate({ inputRange: duur, outputRange: [van.y * s - maat / 2, tot.y * s - maat / 2], extrapolate: 'clamp' }) },
            { scale: t.interpolate({ inputRange: duur, outputRange: [1.15, 0.75], extrapolate: 'clamp' }) },
          ],
        };
      }),
      chip: {
        opacity: t.interpolate({ inputRange: [0.48, 0.52], outputRange: [0, 1], extrapolate: 'clamp' }),
        transform: [
          { translateY: t.interpolate({ inputRange: [0.48, 0.54], outputRange: [5, 0], extrapolate: 'clamp' }) },
          { scale: t.interpolate({ inputRange: [0.48, 0.54], outputRange: [0.94, 1], extrapolate: 'clamp' }) },
        ],
      },
      gloed: {
        opacity: hart.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
        transform: [{ scale: hart.interpolate({ inputRange: [0, 1], outputRange: [0.8, 2.4] }) }],
      },
    };
  }, [o, s, m, t, hart]);

  if (breedte <= 0) return null;

  const pin = 24 * m;
  const ring = 30 * m;
  const rond = (p: Punt, maat: number) => ({
    left: p.x * s - maat / 2, top: p.y * s - maat / 2,
    width: maat, height: maat, borderRadius: maat / 2,
  });

  return (
    <View
      style={{ width: breedte, height: hoogte, overflow: 'hidden', backgroundColor: '#1F5F63' }}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={breedte} height={hoogte} viewBox={`0 0 ${o.b} ${o.h}`}>
        <Defs>
          <Pattern id={`arcering-${opzet}`} patternUnits="userSpaceOnUse" width={7} height={7}>
            <Path d="M-1 1 L1 -1 M0 7 L7 0 M6 8 L8 6" stroke="rgba(229,55,44,0.55)" strokeWidth={1.3} />
          </Pattern>
        </Defs>
        {/* Het land in de tinten van de kaart uit de video. */}
        <Rect x={0} y={0} width={o.b} height={o.h} fill="#1F5F63" />
        {o.land.map((l) => <Path key={l.d} d={l.d} fill={l.kleur} />)}
        {o.rivieren.map((r) => <Path key={r.d} d={r.d} stroke="#184B58" strokeWidth={r.dik} fill="none" />)}
        {o.wegen.map((w) => <Path key={w.d} d={w.d} stroke={w.kleur} strokeWidth={w.dik} fill="none" />)}

        {/* Het waarschuwingsgebied rond de brand. */}
        <Path d={o.gebied} fill="rgba(229,55,44,0.20)" />
        <Path d={o.gebied} fill={`url(#arcering-${opzet})`} stroke={ROOD} strokeWidth={2} />

        {o.labels.map((l) => (
          <SvgTekst key={l.t} x={l.x} y={l.y} fontSize={8 * o.maat} fontWeight="600" fill="rgba(255,255,255,0.5)">{l.t}</SvgTekst>
        ))}

        {/* Andere incidenten in de buurt. */}
        {o.pinnen.map((p) => (
          <React.Fragment key={`${p.x}-${p.y}`}>
            <Circle cx={p.x} cy={p.y} r={6.5 * o.maat} fill="#ffffff" />
            <Circle cx={p.x} cy={p.y} r={4.6 * o.maat} fill={ROOD} />
          </React.Fragment>
        ))}

        {/* Jij, binnen het gebied. */}
        <Circle cx={o.ik.x} cy={o.ik.y} r={9 * o.maat} fill="rgba(0,122,255,0.25)" />
        <Circle cx={o.ik.x} cy={o.ik.y} r={5 * o.maat} fill="#ffffff" />
        <Circle cx={o.ik.x} cy={o.ik.y} r={3.6 * o.maat} fill="#0A84FF" />
      </Svg>

      {/* De brand: een kloppende ring en de pin van de kaart. */}
      <Animated.View style={[styles.los, rond(o.brand, ring), { backgroundColor: ROOD }, lagen.gloed]} />
      <Animated.View style={[styles.los, rond(o.brand, ring), { borderWidth: 2.5 * o.maat, borderColor: '#BFE3FF' }, lagen.plons]} />
      <View style={[styles.pin, rond(o.brand, pin), { borderWidth: 2 * o.maat }]}>
        <Icoon naam="brand" grootte={Math.round(pin * 0.5)} kleur="#ffffff" />
      </View>

      <Animated.View style={[StyleSheet.absoluteFill, { opacity: lagen.beweegt }]}>
        {o.blus.stippen.map((p) => (
          <Animated.View
            key={`b${p.vanaf}`}
            style={[styles.los, rond(p, 4.6 * m), { backgroundColor: GEEL, opacity: lagen.stip(p.vanaf) }]}
          />
        ))}
        {o.redding.stippen.map((p) => (
          <Animated.View
            key={`r${p.vanaf}`}
            style={[styles.los, rond(p, 4.2 * m), { backgroundColor: '#ffffff', opacity: lagen.stip(p.vanaf) }]}
          />
        ))}

        <Animated.View
          style={[
            styles.toestel,
            { width: 26 * m, height: 26 * m, borderRadius: 13 * m, borderWidth: 1.5 * o.maat, backgroundColor: KLEUR_BLUS },
            lagen.blus,
          ]}
        >
          <Animated.View style={lagen.blusDraai}>
            <VliegtuigIcoon size={Math.round(18 * m)} kleur={opKleur(KLEUR_BLUS)} />
          </Animated.View>
        </Animated.View>
        <Animated.View
          style={[
            styles.toestel,
            { width: 24 * m, height: 24 * m, borderRadius: 12 * m, borderWidth: 1.5 * o.maat, backgroundColor: KLEUR_REDDING },
            lagen.redding,
          ]}
        >
          <Animated.View style={lagen.reddingDraai}>
            <HeliIcoon size={Math.round(17 * m)} kleur={opKleur(KLEUR_REDDING)} />
          </Animated.View>
        </Animated.View>

        {lagen.druppels.map((stijl, i) => (
          <Animated.View key={`d${i}`} style={[styles.druppel, { width: 14 * m, height: 14 * m }, stijl]}>
            <Icoon naam="druppel" grootte={Math.round(14 * m)} kleur={WATER} />
          </Animated.View>
        ))}

        <Animated.View
          style={[
            styles.chip,
            {
              left: o.chip.x * s, top: o.chip.y * s, gap: 6 * o.maat, borderRadius: 14 * o.maat,
              paddingVertical: 4 * o.maat, paddingLeft: 4 * o.maat, paddingRight: 10 * o.maat,
            },
            lagen.chip,
          ]}
        >
          <View
            style={[
              styles.chipRondje,
              { width: 18 * o.maat, height: 18 * o.maat, borderRadius: 9 * o.maat, backgroundColor: KLEUR_BLUS },
            ]}
          >
            <Icoon naam="druppel" grootte={Math.round(10 * o.maat)} kleur="#ffffff" />
          </View>
          <Text style={[styles.chipTekst, { fontSize: 11.5 * o.maat }]} allowFontScaling={false}>Water bombing now</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  los: { position: 'absolute' },
  pin: {
    position: 'absolute', alignItems: 'center', justifyContent: 'center',
    backgroundColor: ROOD, borderColor: '#ffffff',
  },
  toestel: {
    position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center',
    borderColor: '#ffffff',
  },
  chip: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(18,18,20,0.92)',
  },
  druppel: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  chipRondje: { alignItems: 'center', justifyContent: 'center' },
  chipTekst: { fontWeight: F.weightBold, color: '#ffffff' },
});
