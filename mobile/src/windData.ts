/**
 * De wind bij een brand (23-12-2026, wens Chris): de vorm van /v1/wind en
 * /v1/wind/fires (backend/wind.mjs) en de zinnen erbij. Los van
 * react-native, zodat tests/wind.test.mjs het zonder toestel naloopt.
 *
 * Wat hier bewust niet staat: waar het vuur heen gaat. We zeggen waar de wind
 * heen waait; terrein, brandstof en blussen bepalen de rest, en een
 * voorspelling van het vuur zou schijnzekerheid geven. Windstoten geeft de
 * bron voor Australië niet; dat staat eerlijk in de voet.
 *
 * Gratis bij de melding (veiligheidsinformatie), Premium op de kaart.
 */
import { plekVan } from './spoor.ts';

export interface WindUur { /** Graden waar de wind vandaan komt. */ van: number; kmh: number }

export interface Wind { /** Begin van het eerste uur, in ms. */ begin: number; uren: WindUur[] }

export interface WindBijBrand { id: string; lat: number; lon: number; wind: Wind }

export interface WindBeeld { aan: boolean; branden: WindBijBrand[]; bron: string }

export const WIND_BRON = 'Based on data from MET Norway, CC BY 4.0.';
export const WIND_UITLEG =
  'A forecast, not a measurement. Gusts are not included and can be much stronger, and hills and the fire itself change the wind.';

/** De stappen van de schuif op de kaart, in uren vooruit. */
export const WIND_STAP = 3;
export const WIND_MAX = 24;

/** De wind uit de backend, gecontroleerd; null als er niets bruikbaars in zit. */
export function parseWind(raw: unknown): Wind | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { start?: unknown; hours?: unknown };
  const begin = typeof r.start === 'string' ? Date.parse(r.start) : NaN;
  if (!Number.isFinite(begin) || !Array.isArray(r.hours)) return null;
  const uren: WindUur[] = [];
  for (const u of r.hours) {
    if (!Array.isArray(u) || !Number.isFinite(u[0]) || !Number.isFinite(u[1]) || u[1] < 0) break;
    uren.push({ van: ((u[0] % 360) + 360) % 360, kmh: Math.round(u[1]) });
  }
  return uren.length ? { begin, uren } : null;
}

export function parseWindKaart(raw: unknown): WindBeeld {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const branden = (Array.isArray(r.fires) ? r.fires : []).flatMap((f): WindBijBrand[] => {
    const plek = f && typeof f === 'object' ? plekVan(f.lat, f.lon) : null;
    const wind = plek ? parseWind(f.wind) : null;
    return plek && wind && typeof f.id === 'string' ? [{ id: f.id, lat: plek.lat, lon: plek.lon, wind }] : [];
  });
  return { aan: r.enabled === true, branden, bron: typeof r.source === 'string' ? r.source : WIND_BRON };
}

/** De wind zoveel uur vanaf nu; null als de verwachting zo ver niet loopt. */
export function windOver(w: Wind, uur: number, nu = Date.now()): WindUur | null {
  const i = Math.max(0, Math.floor((nu - w.begin) / 3_600_000)) + uur;
  return w.uren[i] ?? null;
}

const STREKEN = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const KORT = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const achtste = (graden: number) => Math.round((((graden % 360) + 360) % 360) / 45) % 8;

export const streek = (graden: number): string => STREKEN[achtste(graden)]!;
export const streekKort = (graden: number): string => KORT[achtste(graden)]!;
/** Waar de wind heen waait: daarheen wijst de pijl. */
export const naar = (u: WindUur): number => (u.van + 180) % 360;

/** Onder 6 km/u zegt een richting niets. */
const ZWAK = 6;

export function windTitel(u: WindUur): string {
  if (u.kmh < ZWAK) return `Light wind, ${u.kmh} km/h`;
  const s = `${streek(u.van)}erly`;
  return `${s[0]!.toUpperCase()}${s.slice(1)} wind, ${u.kmh} km/h`;
}

export function windRegel(u: WindUur): string {
  return u.kmh < ZWAK ? 'Hardly any direction' : `Blowing towards the ${streek(naar(u))}`;
}

const uren = (n: number) => (n === 1 ? 'in about an hour' : `in about ${n} hours`);
const verschil = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/**
 * De verandering die ertoe doet in de komende 12 uur: eerst een draai (een
 * windomslag maakt van de flank van een brand het front), dan aantrekken.
 */
export function windVerandering(w: Wind, nu = Date.now()): string | null {
  const eerst = windOver(w, 0, nu);
  if (!eerst || !windOver(w, 6, nu)) return null;
  let hardst = { uur: 0, kmh: eerst.kmh };
  for (let h = 1; h <= 12; h++) {
    const u = windOver(w, h, nu);
    if (!u) break;
    if (eerst.kmh >= ZWAK && u.kmh >= 15 && verschil(u.van, eerst.van) >= 60) {
      return `Expected to turn ${streek(u.van)}erly ${uren(h)}, ${u.kmh} km/h`;
    }
    if (u.kmh > hardst.kmh) hardst = { uur: h, kmh: u.kmh };
  }
  if (hardst.kmh >= eerst.kmh + 15) return `Expected to pick up to ${hardst.kmh} km/h ${uren(hardst.uur)}`;
  return null;
}

/** "Now", "In 6 hours": de stand van de schuif. */
export const overTekst = (uur: number): string => (uur === 0 ? 'Now' : `In ${uur} hours`);
