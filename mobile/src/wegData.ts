/**
 * Wegen die dicht zijn door brand, overstroming of een crash (05-12-2026):
 * de vorm van /v1/roads en /v1/roads/near (backend/roads.mjs) en wat de app
 * ermee doet. Los van react-native, zodat de tests het zonder toestel
 * nalopen (tests/wegen.test.mjs).
 *
 * Bronnen: Live Traffic NSW (Transport for NSW) en VicTraffic (Department of
 * Transport and Planning), beide CC BY 4.0, QLDTraffic, en sinds 23-12-2026
 * de lijst van Tasmania Police met de ligging uit de LIST (CC BY 3.0 AU). De
 * app toont gewoon wat de backend geeft.
 *
 * Wat gratis is en wat Premium (keuze 05-12): een afgesloten weg bij een
 * brand- of overstromingswaarschuwing is veiligheidsinformatie en blijft
 * gratis; de laag op de hele kaart en de hinder bij een crash zijn Premium.
 */
import { plekVan, alsMoment, type Plek } from './spoor.ts';

export type WegOorzaak = 'fire' | 'flood' | 'crash' | 'other';

export interface Weg {
  id: string;
  regio: string;
  bron: string;
  lat: number;
  lon: number;
  /** Het stuk weg dat dicht is, als de bron het geeft. */
  lijn: Plek[] | null;
  oorzaak: WegOorzaak;
  /** 'road' = helemaal dicht, 'lanes' = rijstroken dicht. */
  dicht: 'road' | 'lanes' | null;
  titel: string;
  weg: string | null;
  plaats: string | null;
  richting: string | null;
  rijstroken: string | null;
  advies: string[];
  vertraging: string | null;
  omleiding: boolean;
  sinds: string | null;
  /** Al weken dicht of voor onbepaalde tijd: wel op de kaart, gedimd. */
  lang: boolean;
  /** Alleen bij /near: afstand tot de melding. */
  km: number | null;
}

const OORZAKEN: readonly WegOorzaak[] = ['fire', 'flood', 'crash', 'other'];
const tekst = (v: unknown, max = 200): string | null =>
  typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null;

/** Eén weg uit de backend, gecontroleerd; null als iets wezenlijks ontbreekt. */
function parseWeg(raw: unknown): Weg | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = tekst(r.id, 120);
  const plek = plekVan(r.lat, r.lon);
  if (!id || !plek) return null;
  const lijn = Array.isArray(r.line)
    ? r.line
      .map((p) => (Array.isArray(p) ? plekVan(p[0], p[1]) : null))
      .filter((p): p is Plek => p != null)
    : [];
  const oorzaak = OORZAKEN.includes(r.cause as WegOorzaak) ? (r.cause as WegOorzaak) : 'other';
  const km = typeof r.km === 'number' && Number.isFinite(r.km) ? r.km : null;
  return {
    id,
    regio: tekst(r.region, 8) ?? '',
    bron: tekst(r.source, 60) ?? 'Road agency',
    lat: plek.lat,
    lon: plek.lon,
    lijn: lijn.length > 1 ? lijn : null,
    oorzaak,
    dicht: r.closure === 'road' || r.closure === 'lanes' ? r.closure : null,
    titel: tekst(r.title, 300) ?? 'Road incident',
    weg: tekst(r.road, 120),
    plaats: tekst(r.place, 120),
    richting: tekst(r.direction, 40),
    rijstroken: tekst(r.lanes, 60),
    advies: Array.isArray(r.advice) ? r.advice.map((a) => tekst(a, 120)).filter((a): a is string => !!a).slice(0, 3) : [],
    vertraging: tekst(r.delay, 80),
    omleiding: r.diversion === true,
    sinds: alsMoment(r.started),
    lang: r.longTerm === true,
    km,
  };
}

/** De lijst uit /v1/roads of /v1/roads/near; leeg bij alles wat niet klopt. */
export function parseWegen(raw: unknown): Weg[] {
  const lijst = raw && typeof raw === 'object' ? (raw as { roads?: unknown }).roads : null;
  if (!Array.isArray(lijst)) return [];
  return lijst.map(parseWeg).filter((w): w is Weg => w != null);
}

/**
 * Welke wegen bij deze melding horen, in de taal van /v1/roads/near: een
 * bos- of grasbrand ('fire'), een overstroming of storm ('flood'), een crash
 * ('crash'); anders null (een woningbrand sluit geen wegen in de buurt af).
 */
export function wegSoortVoor(m: {
  discipline: string; title?: string | null; kind?: string; status?: string | null; location?: string | null;
}): 'fire' | 'flood' | 'crash' | null {
  const t = m.title ?? '';
  if (/flood|storm|cyclone|severe weather|water over road/i.test(t) || m.discipline === 'Storm') return 'flood';
  // Victorian flood warnings: title is only the level ("Watch and Act"), the
  // flood class is the status ("Moderate") and the place a river (05-12).
  if (m.kind === 'warning' && m.discipline !== 'Fire'
    && /\b(?:minor|moderate|major)\b|flood|river|creek/i.test(`${m.status ?? ''} ${m.location ?? ''}`)) return 'flood';
  if (m.discipline === 'Fire') {
    if (/structure|house|building|residential|vehicle|car fire|alarm|smoke detector|chimney/i.test(t)) return null;
    return 'fire';
  }
  if (/crash|collision|mva|motor vehicle|road accident|rollover/i.test(t)) return 'crash';
  return null;
}

/** Wat er dicht is, in een paar woorden: "Closed, both directions", "1 of 3 lanes closed". */
export function wegZin(w: Weg): string {
  const richting = w.richting && !/^both|all/i.test(w.richting) ? ` ${w.richting.toLowerCase()}` : '';
  const dicht = w.dicht === 'road'
    ? `Closed${richting || ' both directions'}`
    : w.dicht === 'lanes'
      ? `${w.rijstroken ?? 'Lanes closed'}${richting}`
      : 'Affected';
  const reden = { fire: ' due to fire', flood: ' due to flooding', crash: ' after a crash', other: '' }[w.oorzaak];
  const extra = [w.vertraging, w.omleiding ? 'diversion in place' : null].filter(Boolean).join(', ');
  return `${dicht}${w.dicht === 'road' ? reden : ''}${extra ? ` · ${extra}` : ''}`;
}

/** Eén regel per weg: een weg die in stukken dicht is, telt één keer (de dichtstbijzijnde). */
export function uniekeWegen(wegen: readonly Weg[]): Weg[] {
  const gezien = new Set<string>();
  return wegen.filter((w) => {
    const k = `${wegNaam(w).toLowerCase()}|${wegZin(w)}`;
    if (gezien.has(k)) return false;
    gezien.add(k);
    return true;
  });
}

/** Naam van de weg met de plaats, zonder dubbeling. */
export function wegNaam(w: Weg): string {
  const weg = w.weg ? titelCase(w.weg) : null;
  if (weg && w.plaats && !weg.toLowerCase().includes(w.plaats.toLowerCase())) return `${weg}, ${w.plaats}`;
  return weg ?? w.plaats ?? w.titel;
}

const titelCase = (s: string) =>
  s === s.toUpperCase() ? s.toLowerCase().replace(/\b([a-z])/g, (x) => x.toUpperCase()) : s;

/** Kleur per oorzaak: geen kleur van een dienst, wel herkenbaar. */
/** Tot zo veel lengtegraden in beeld (± 250 km) krijgen de wegen hun icoon. */
export const WEG_ICOON_DELTA = 2.5;

export const WEG_KLEUR: Record<WegOorzaak, string> = {
  fire: '#C2410C',
  flood: '#0369A1',
  crash: '#A16207',
  other: '#57534E',
};

export const WEG_ICOON: Record<WegOorzaak, 'fire' | 'waves' | 'car-emergency' | 'road-variant'> = {
  fire: 'fire',
  flood: 'waves',
  crash: 'car-emergency',
  other: 'road-variant',
};

/** Bronvermelding (CC BY 4.0) onder de laag en het blok. */
export const WEG_BRON =
  'Road closures: Live Traffic NSW (© Transport for NSW) and VicTraffic (© State of Victoria, Department of Transport and Planning), CC BY 4.0; QLDTraffic (© State of Queensland); Tasmania Police, road lines from the LIST (© State of Tasmania), CC BY 3.0 AU.';
