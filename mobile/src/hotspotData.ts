/**
 * Satellietbranden (hotspots, 17-12-2026, wens Chris): de vorm van
 * /v1/hotspots (backend/hotspots.mjs) en wat de app ermee doet. Los van
 * react-native, zodat de tests het zonder toestel nalopen
 * (tests/hotspots.test.mjs).
 *
 * Bron: Digital Earth Australia Hotspots van Geoscience Australia, CC BY 4.0.
 * De backend geeft per rastervak één punt (de laatste waarneming), dus één
 * brand die Himawari elke tien minuten ziet is hier één vlek.
 *
 * Premium, zoals de wegen op de kaart (keuze 17-12): een extra laag naast de
 * officiële meldingen, geen waarschuwing. Een hotspot is geen melding: veel
 * zijn landbouw- of savannebranden die gepland zijn.
 */

export interface Hotspot {
  lat: number;
  lon: number;
  /** Laatste waarneming in dit vak (ISO). */
  tijd: string;
  /** Hoe vaak het vak in het venster gezien is. */
  keer: number;
  satelliet: string | null;
  sensor: string | null;
  /** Nauwkeurigheid van de plek in km (± 0.375 bij VIIRS, ± 2 bij Himawari). */
  nauwkeurigKm: number | null;
}

export interface HotspotBeeld {
  /** Staat de bron op de server aan? Zo niet, dan geen laag in het blad. */
  aan: boolean;
  hotspots: Hotspot[];
  bron: string;
  uitleg: string;
}

export const HOTSPOT_BRON = 'Geoscience Australia, DEA Hotspots, CC BY 4.0.';
export const HOTSPOT_UITLEG =
  'Hotspots are heat detected by satellite. Not every hotspot is a fire, and not every fire is detected.';
/** Het venster dat de kaart vraagt. */
export const HOTSPOT_UREN = 24;

const tekst = (v: unknown, max = 160): string | null =>
  typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null;
const getal = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** Het antwoord van /v1/hotspots, gecontroleerd; kapotte punten vallen weg. */
export function parseHotspots(raw: unknown): HotspotBeeld {
  const leeg: HotspotBeeld = { aan: false, hotspots: [], bron: HOTSPOT_BRON, uitleg: HOTSPOT_UITLEG };
  if (!raw || typeof raw !== 'object') return leeg;
  const r = raw as Record<string, unknown>;
  const lijst = Array.isArray(r.hotspots) ? r.hotspots : [];
  const hotspots: Hotspot[] = [];
  for (const h of lijst) {
    if (!h || typeof h !== 'object') continue;
    const p = h as Record<string, unknown>;
    const lat = getal(p.lat);
    const lon = getal(p.lon);
    const tijd = tekst(p.time, 40);
    if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
    if (!tijd || !Number.isFinite(Date.parse(tijd))) continue;
    hotspots.push({
      lat, lon, tijd,
      keer: Math.max(1, Math.round(getal(p.detections) ?? 1)),
      satelliet: tekst(p.satellite, 40),
      sensor: tekst(p.sensor, 20),
      nauwkeurigKm: getal(p.accuracyKm),
    });
  }
  return {
    aan: r.enabled === true,
    hotspots,
    // Korte vaste vermelding: die van de backend is te lang voor de voetregel.
    bron: HOTSPOT_BRON,
    uitleg: tekst(r.disclaimer, 300) ?? HOTSPOT_UITLEG,
  };
}

/** Hoe lang geleden (uren), nooit negatief. */
export function urenGeleden(h: Pick<Hotspot, 'tijd'>, nu = Date.now()): number {
  return Math.max(0, (nu - Date.parse(h.tijd)) / 3_600_000);
}

/**
 * De kleur (o.a. ballonnetje en tests): rood als hij de laatste zes uur gezien is, daarna oranje, en
 * hoe ouder hoe vager. Nooit onzichtbaar binnen het venster.
 */
export function hotspotStijl(h: Pick<Hotspot, 'tijd'>, nu = Date.now()): { kleur: string; dekking: number } {
  const uur = urenGeleden(h, nu);
  if (uur < 6) return { kleur: '#E5372C', dekking: 1 };
  if (uur < 12) return { kleur: '#F07818', dekking: 0.8 };
  return { kleur: '#F07818', dekking: 0.5 };
}

/**
 * Heatmap (17-12, Chris: "mag echt als een soort heatmap"): elke hotspot is
 * een zachte gloed (geel hart, rode rand, naar buiten doorzichtig); waar er
 * veel bij elkaar liggen lopen ze in elkaar over tot één warme vlek. De maat
 * groeit mee met inzoomen, zodat een brand ook dichtbij een vlek blijft en
 * geen speldenprik wordt. Recent is vol, ouder vager (zelfde grenzen als
 * hotspotStijl).
 */
export type GloedMaat = 's' | 'm' | 'l';
export function gloedMaat(longitudeDelta: number): GloedMaat {
  if (longitudeDelta > 8) return 's';
  if (longitudeDelta > 1) return 'm';
  return 'l';
}
export function gloedDekking(h: Pick<Hotspot, 'tijd'>, nu = Date.now()): number {
  const uur = urenGeleden(h, nu);
  if (uur < 6) return 1;
  if (uur < 12) return 0.7;
  return 0.45;
}

/** "12 min ago", "3 h ago", "yesterday". */
export function geledenTekst(h: Pick<Hotspot, 'tijd'>, nu = Date.now()): string {
  const min = Math.round(urenGeleden(h, nu) * 60);
  if (min < 60) return `${Math.max(1, min)} min ago`;
  const uur = Math.round(min / 60);
  if (uur < 24) return `${uur} h ago`;
  return uur < 48 ? 'yesterday' : `${Math.round(uur / 24)} days ago`;
}

/** "± 375 m", "± 2 km". */
export function nauwkeurigTekst(km: number | null): string | null {
  if (km == null || km <= 0) return null;
  return km < 1 ? `± ${Math.round(km * 1000)} m` : `± ${Number(km.toFixed(1))} km`;
}

/** De titel van het ballonnetje: "Satellite hotspot · 3 h ago". */
export function hotspotTitel(h: Hotspot, nu = Date.now()): string {
  return `Satellite hotspot · ${geledenTekst(h, nu)}`;
}

/** De regel eronder: satelliet, nauwkeurigheid, aantal keer gezien. */
export function hotspotRegel(h: Hotspot): string {
  const sat = h.satelliet ? (h.sensor ? `${h.satelliet} (${h.sensor})` : h.satelliet) : null;
  return [
    sat,
    nauwkeurigTekst(h.nauwkeurigKm),
    h.keer > 1 ? `seen ${h.keer} times` : null,
    'Not every hotspot is a fire',
  ].filter(Boolean).join(' · ');
}

/**
 * Het gebied dat de kaart opvraagt: het beeld met een rand eromheen,
 * afgerond, zodat een klein stukje schuiven geen nieuwe vraag geeft.
 */
export function hotspotVak(regio: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }): string {
  const stap = regio.longitudeDelta > 8 ? 1 : regio.longitudeDelta > 2 ? 0.25 : 0.05;
  const rond = (v: number, omhoog: boolean) => (omhoog ? Math.ceil(v / stap) : Math.floor(v / stap)) * stap;
  const dLat = regio.latitudeDelta * 0.75;
  const dLon = regio.longitudeDelta * 0.75;
  const k = (v: number) => Number(v.toFixed(2));
  const minLon = Math.max(-180, rond(regio.longitude - dLon, false));
  const maxLon = Math.min(180, rond(regio.longitude + dLon, true));
  const minLat = Math.max(-90, rond(regio.latitude - dLat, false));
  const maxLat = Math.min(90, rond(regio.latitude + dLat, true));
  return [k(minLon), k(minLat), k(maxLon), k(maxLat)].join(',');
}
