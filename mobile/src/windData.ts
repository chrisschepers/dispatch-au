/**
 * De wind bij een brand (23-12-2026, wens Chris): de vorm van /v1/wind
 * (backend/wind.mjs) en de zinnen erbij. Los van react-native, zodat
 * tests/wind.test.mjs het zonder toestel naloopt.
 *
 * Alleen bij de brand waar je op tikte, en alleen de wind van nu (keuze
 * Chris 23-12): geen pijlen over de hele kaart en geen verwachting.
 *
 * benedenwinds() is geen voorspelling van het vuur. Het is de kant waar rook
 * en vonken het eerst heen gaan, met opzet breed, kort en vast van maat;
 * terrein, brandstof en blussen bepalen de rest.
 */
import type { Geometry } from 'geojson';
import { omvang, vlakken } from './gebied.ts';

export interface WindUur { /** Graden waar de wind vandaan komt. */ van: number; kmh: number }

export interface Wind { /** Begin van het eerste uur, in ms. */ begin: number; uren: WindUur[] }

export const WIND_BRON = 'Based on data from MET Norway, CC BY 4.0.';
export const WIND_UITLEG =
  'From a weather model, not measured on site. Gusts are not included and can be much stronger, and hills and the fire itself change the wind.';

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

/** De wind van dit uur; null als de cijfers te oud zijn. */
export function windNu(w: Wind, nu = Date.now()): WindUur | null {
  return w.uren[Math.max(0, Math.floor((nu - w.begin) / 3_600_000))] ?? null;
}

const STREKEN = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
const achtste = (graden: number) => Math.round((((graden % 360) + 360) % 360) / 45) % 8;

export const streek = (graden: number): string => STREKEN[achtste(graden)]!;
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

/** Onder 10 km/u draait de wind te makkelijk om een kant aan te wijzen: dan rondom. */
const RICHTING_VANAF = 10;
/** Zo ver (km) loopt het vlak door, naar de kracht van de wind. */
const bereik = (kmh: number) => (kmh >= 50 ? 7 : kmh >= 30 ? 5 : kmh >= RICHTING_VANAF ? 3 : 2);
/** Halve hoek van het vlak: ruim, want de wind schommelt en draait om heuvels. */
const HOEK = 35;
/** Groter dan dit (km, hoek tot hoek) zegt een gebied niet waar de brand is. */
const GEBIED_MAX = 40;
const KM_PER_GRAAD = 111.2;

type Punt = { latitude: number; longitude: number };

/**
 * De kant onder de wind van een brand, als omtrek voor de kaart. Hij begint
 * bij het gebied dat de dienst publiceerde, en anders bij een cirkel om de
 * pin (groter als de pin bij benadering is). Hoe harder de
 * wind, hoe verder hij doorloopt; bij weinig wind gaat hij rondom (23-12).
 * Null bij een te groot gebied.
 */
export function benedenwinds(
  lat: number, lon: number, u: WindUur, gebied: Geometry | null | undefined, onnauwkeurig: boolean,
): Punt[] | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const perLon = KM_PER_GRAAD * Math.cos((lat * Math.PI) / 180);
  const doos = omvang(gebied);
  // Rekenen in kilometers rond de pin.
  let rand: [number, number][];
  if (doos) {
    if (Math.hypot((doos[2] - doos[0]) * KM_PER_GRAAD, (doos[3] - doos[1]) * perLon) > GEBIED_MAX) return null;
    rand = vlakken(gebied).flatMap((r) => r[0]!.map(([x, y]): [number, number] => [(x! - lon) * perLon, (y! - lat) * KM_PER_GRAAD]));
  } else {
    const r = onnauwkeurig ? 2 : 0.5;
    rand = Array.from({ length: 24 }, (_, i) => [r * Math.sin((i * Math.PI) / 12), r * Math.cos((i * Math.PI) / 12)]);
  }
  const ver = bereik(u.kmh);
  const hoek = u.kmh < RICHTING_VANAF ? 180 : HOEK;
  const punten = [...rand];
  for (let h = -hoek; h <= hoek; h += hoek / (hoek > HOEK ? 12 : 4)) {
    const g = ((naar(u) + h) * Math.PI) / 180;
    for (const [x, y] of rand) punten.push([x + ver * Math.sin(g), y + ver * Math.cos(g)]);
  }
  return omhulsel(punten).map(([x, y]) => ({ latitude: lat + y / KM_PER_GRAAD, longitude: lon + x / perLon }));
}

/** Het kleinste bolle vlak om de punten (Andrew's monotone chain). */
function omhulsel(p: [number, number][]): [number, number][] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const helft = (rij: [number, number][]) => {
    const uit: [number, number][] = [];
    for (const c of rij) {
      while (uit.length >= 2) {
        const a = uit[uit.length - 2]!, b = uit[uit.length - 1]!;
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
        uit.pop();
      }
      uit.push(c);
    }
    return uit.slice(0, -1);
  };
  return [...helft(s), ...helft(s.reverse())];
}

/** Het beeld waar al deze punten in passen, met een rand eromheen. */
export function beeldOm(punten: Punt[]): Punt & { latitudeDelta: number; longitudeDelta: number } {
  const la = punten.map((q) => q.latitude), lo = punten.map((q) => q.longitude);
  const z = Math.min(...la), n = Math.max(...la), w = Math.min(...lo), o = Math.max(...lo);
  return {
    latitude: (z + n) / 2, longitude: (w + o) / 2,
    latitudeDelta: Math.max(0.02, (n - z) * 1.3), longitudeDelta: Math.max(0.02, (o - w) * 1.3),
  };
}

/** De uitleg onder het vlak; bij weinig wind wijst het geen kant op. */
export function vlakUitleg(u: WindUur): string {
  const kant = u.kmh < RICHTING_VANAF
    ? 'The wind is light and can turn, so the dashed area goes all the way around the fire. Smoke and embers can travel further.'
    : 'The dashed area is downwind of the fire: smoke and embers are most likely to go that way, and can travel further.';
  return `${kant} It does not predict where the fire will spread, and outside it is not always safe. Follow the official warnings.`;
}
