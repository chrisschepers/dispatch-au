/**
 * Voorgestelde instellingen (23-12-2026, wens Chris: "net zoals er op P2000
 * suggestie-instellingen"). Drie kant-en-klare keuzes die de bestaande velden
 * vullen; er wordt niets nieuws bewaard en alles blijft daarna los te wijzigen.
 *
 * De afstand is het eigenlijke voorstel. Gemeten op een week feed (23-12): met
 * de standaard van 20 km krijgt 13 van de 20 steden nooit een officiële
 * waarschuwing, terwijl dezelfde 20 km in Melbourne 65 branden per dag geeft.
 * Eén standaard past dus nergens; hier kiest de drukte van je eigen plek.
 *
 * Zonder react-native, zodat tests/voorstel.test.mjs het kan draaien.
 */
import type { Geometry } from 'geojson';
import { ALLE_DIENSTSLEUTELS } from './premium.ts';
import { niveauVan } from './kaartFilter.ts';
import { binnenGebied } from './gebied.ts';

export type VoorstelSleutel = 'waarschuwingen' | 'branden' | 'alles';

/** Wat een voorstel nodig heeft van een melding (deel van Melding in api.ts). */
export interface TelMelding {
  timestamp: string;
  firstSeen?: string;
  priority: string;
  level?: string | null;
  discipline: string;
  lat?: number | null;
  lon?: number | null;
  geoPrecision?: string | null;
  geometry?: Geometry | null;
  bron?: { sleutel: string } | null;
}

export interface Voorstel {
  sleutel: VoorstelSleutel;
  titel: string;
  uitleg: string;
  /** Losse incidenten zijn Premium; officiële waarschuwingen gratis. */
  premium: boolean;
  /** Hoeveel per week het er hooguit worden als de afstand dat toelaat. */
  hooguit: number;
  kleinste: number;
}

export const VOORSTELLEN: readonly Voorstel[] = [
  {
    sleutel: 'waarschuwingen',
    titel: 'Official warnings',
    uitleg: 'Advice, Watch and Act and Emergency Warnings. No single incidents',
    premium: false,
    hooguit: 14,
    // Een waarschuwing gaat over een gebied; dichterbij dan de standaard van
    // 20 km gaan zou juist de waarschuwing vlak naast je weglaten.
    kleinste: 20,
  },
  {
    sleutel: 'branden',
    titel: 'Fires and official warnings',
    uitleg: 'Every fire near you, and warnings from all services',
    premium: true,
    hooguit: 35,
    kleinste: 5,
  },
  {
    sleutel: 'alles',
    titel: 'Everything near you',
    uitleg: 'Fires, rescues, storm damage, hazmat, and ambulance in the ACT',
    premium: true,
    hooguit: 70,
    kleinste: 5,
  },
];

export const voorstelVan = (s: VoorstelSleutel): Voorstel => VOORSTELLEN.find((v) => v.sleutel === s)!;

/** Verder dan 50 km is zelden nog "bij jou"; zelf kiezen kan tot 100. */
export const AFSTANDEN = [5, 10, 15, 20, 30, 40, 50] as const;

/**
 * De afstand geldt ook voor Nearby, en voor alle incidenten zodra iemand
 * Premium neemt. Rond een stad zonder waarschuwingen zou 50 km daar honderden
 * per dag geven, dus boven zoveel per week gaat het voorstel niet verder.
 */
const LIJST_HOOGUIT = 150;

const WEEK_MS = 7 * 86400_000;

function afstand(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const x = Math.sin(((bLat - aLat) * rad) / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(x));
}

function hoortBij(m: TelMelding, s: VoorstelSleutel): boolean {
  const niveau = niveauVan(m);
  if (s === 'waarschuwingen') return niveau >= 1;
  // Ongevallen van een wegbeheerder hebben hun eigen schakelaar.
  if (m.bron?.sleutel.endsWith('-traffic')) return false;
  return s === 'alles' || niveau >= 1 || m.discipline === 'Fire';
}

/** Hoeveel meldingen deze keuze de afgelopen week gaf, per afstand (zelfde regel als backend/push.mjs, fitsAt). */
export function telPerAfstand(
  meldingen: readonly TelMelding[], plek: { lat: number; lon: number }, s: VoorstelSleutel,
  afstanden: readonly number[] = AFSTANDEN, nu = Date.now(),
): number[] {
  const uit = afstanden.map(() => 0);
  for (const m of meldingen) {
    const t = Date.parse(m.firstSeen ?? m.timestamp);
    if (!(nu - t <= WEEK_MS) || !hoortBij(m, s)) continue;
    const binnen = niveauVan(m) >= 1 && binnenGebied(m.geometry, plek.lat, plek.lon);
    // Alleen een gebied, geen punt: dan telt de server de afstand ook niet.
    const km = binnen ? 0
      : m.lat == null || m.lon == null || m.geoPrecision === 'area' ? Infinity
        : afstand(plek.lat, plek.lon, m.lat, m.lon);
    afstanden.forEach((a, i) => { if (km <= a) uit[i] = uit[i]! + 1; });
  }
  return uit;
}

/** De ruimste afstand die niet te veel meldingen geeft, en hoeveel het er dan waren. */
export function passend(
  meldingen: readonly TelMelding[], plek: { lat: number; lon: number }, s: VoorstelSleutel, nu = Date.now(),
): { km: number; perWeek: number } {
  const v = voorstelVan(s);
  const kan = AFSTANDEN.filter((a) => a >= v.kleinste);
  const tel = telPerAfstand(meldingen, plek, s, kan, nu);
  const druk = s === 'alles' ? tel : telPerAfstand(meldingen, plek, 'alles', kan, nu);
  let i = 0;
  while (i + 1 < kan.length && tel[i + 1]! <= v.hooguit && druk[i + 1]! <= LIJST_HOOGUIT) i++;
  return { km: kan[i]!, perWeek: tel[i]! };
}

/**
 * De eerste ruimere afstand waar de afgelopen week wel iets was, voor "All
 * quiet nearby" in de lijst. Null als er tot 100 km niets is.
 */
export function eersteAfstand(
  meldingen: readonly TelMelding[], plek: { lat: number; lon: number }, nuKm: number, diensten: readonly string[],
): number | null {
  const mee = diensten.length ? meldingen.filter((m) => diensten.includes(m.discipline)) : meldingen;
  let dichtst = Infinity;
  for (const m of mee) {
    if (m.lat == null || m.lon == null) continue;
    const km = afstand(plek.lat, plek.lon, m.lat, m.lon);
    if (km > nuKm && km < dichtst) dichtst = km;
  }
  return [30, 50, 75, 100].find((a) => a > nuKm && a >= dichtst) ?? null;
}

/** "About 4 a day", "About 3 a week"; bij nul eerlijk dat het stil was. */
export function aantalTekst(perWeek: number): string {
  if (perWeek === 0) return 'none in the last week';
  if (perWeek < 14) return `about ${perWeek} a week`;
  return `about ${Math.round(perWeek / 7)} a day`;
}

/** De instellingen die een voorstel leest en schrijft. */
export interface VoorstelVelden {
  notificaties: boolean;
  alleenGroot: boolean;
  disciplines: string[];
  waarschuwingenAltijd: boolean;
  straalKm: number;
  straalPerDienst: Record<string, number>;
}

/**
 * Wat een keuze zet. De rest (extra plekken, noodalarm, blusvliegtuigen,
 * geluid, gevolgde incidenten) blijft zoals het is. Zonder Premium alleen de
 * afstand: de keuze voor losse incidenten blijft dan staan zoals hij stond,
 * anders kreeg wie later Premium neemt nog steeds alleen waarschuwingen.
 */
export function veldenVoor(s: VoorstelSleutel, km: number, premium: boolean): Partial<VoorstelVelden> {
  if (!premium) return { notificaties: true, straalKm: km };
  return {
    notificaties: true,
    alleenGroot: s === 'waarschuwingen',
    disciplines: s === 'branden' ? ['Fire'] : [...ALLE_DIENSTSLEUTELS],
    waarschuwingenAltijd: s === 'branden',
    straalKm: km,
    straalPerDienst: {},
  };
}

/** Welke keuze nu geldt, afgeleid uit de instellingen; null bij iets eigens of als meldingen uit staan. */
export function actiefVoorstel(inst: VoorstelVelden, premium: boolean): VoorstelSleutel | null {
  if (!inst.notificaties) return null;
  // Zonder Premium gelden alleen de officiële waarschuwingen (premium.ts, effectief).
  if (!premium) return 'waarschuwingen';
  if (Object.keys(inst.straalPerDienst).length > 0) return null;
  const alle = ALLE_DIENSTSLEUTELS.every((d) => inst.disciplines.includes(d));
  if (inst.alleenGroot) return alle ? 'waarschuwingen' : null;
  if (alle) return 'alles';
  return inst.disciplines.length === 1 && inst.disciplines[0] === 'Fire' && inst.waarschuwingenAltijd ? 'branden' : null;
}
