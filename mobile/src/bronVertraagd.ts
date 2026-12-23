/**
 * Eerlijk zijn als een bron stilligt (23-12-2026): een rustige lijst mag niet
 * lezen als "er is niets" terwijl de gegevens van je staat achterlopen. Alleen
 * voor de staat waar je naar kijkt, en pas als het echt lang duurt; een
 * gemiste ronde is geen nieuws.
 *
 * Zonder react-native, zodat de tests het kunnen draaien.
 */
import { bronVan, type BronRegio } from './bronnen.ts';

interface BronStand { region: string; ready: boolean; fetchedAt: string | null }

/** De bronnen worden elke 1 tot 5 minuten opgehaald; hierna is het een storing. */
export const VERTRAAGD_MS = 40 * 60_000;

// De Murray, van de grens met South Australia tot Cape Howe: [lon, lat].
const MURRAY: Array<[number, number]> = [
  [141, -34.02], [142.16, -34.17], [142.75, -34.6], [143.56, -35.33], [144.75, -36.12],
  [145.65, -35.91], [146.92, -36.09], [148, -36.05], [148.2, -36.8], [149.98, -37.51],
];

function staatOp(lat: number, lon: number): BronRegio | null {
  if (lat < -39.2) return 'tas';
  if (lon < 129) return 'wa';
  if (lon < 138 && lat > -26) return null; // Northern Territory
  if (lon < 141) return lat > -26 ? 'qld' : 'sa';
  if (lat > (lon < 149 ? -29 : lon < 152 ? -28.8 : -28.2)) return 'qld';
  if (lat < -35.1 && lat > -35.95 && lon > 148.75 && lon < 149.4) return 'act';
  for (let i = 1; i < MURRAY.length; i++) {
    const [x1, y1] = MURRAY[i - 1]!, [x2, y2] = MURRAY[i]!;
    if (lon <= x2) return lat < y1 + ((lon - x1) / (x2 - x1)) * (y2 - y1) ? 'vic' : 'nsw';
  }
  return 'nsw';
}

/** De staat van een plek, met de buurstaat erbij als de grens dichtbij is. */
export function statenBij(lat: number, lon: number): BronRegio[] {
  const m = 0.3; // ongeveer 30 km, ruim de standaardstraal
  const uit = new Set<BronRegio>();
  for (const [dy, dx] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]] as const) {
    const s = staatOp(lat + dy, lon + dx);
    if (s) uit.add(s);
  }
  return [...uit];
}

export interface Vertraging { regio: BronRegio; staat: string; naam: string; url: string; sinds: string | null }

/** De eerste bron rond deze plek die echt achterloopt, of null. */
export function vertraagdBij(
  bronnen: readonly BronStand[] | undefined, plek: { lat: number; lon: number } | null, nu = Date.now(),
): Vertraging | null {
  if (!plek || !bronnen) return null;
  for (const regio of statenBij(plek.lat, plek.lon)) {
    const s = bronnen.find((b) => b.region === regio);
    const bron = bronVan(regio);
    if (!s || !bron) continue;
    const t = Date.parse(s.fetchedAt ?? '');
    if (Number.isFinite(t) && nu - t <= VERTRAAGD_MS) continue;
    return { regio, staat: bron.staat, naam: bron.naam, url: bron.url, sinds: Number.isFinite(t) ? s.fetchedAt : null };
  }
  return null;
}
