/**
 * Van een Nominatim-antwoord naar de plaatsen waaruit je kiest. Los van
 * react-native, voor tests/plaatsKeuze.test.mjs.
 *
 * In Australië zoek je op je suburb. Tot 23-12 telde alleen city/town: op
 * "Parramatta" kwam dan "Sydney" (de suburb zelf viel weg) en "Frankston"
 * heette "Melbourne". Nu gaat de suburb voor, met de staat erachter, want
 * namen als Newnham en Trevallyn bestaan in meer staten.
 */
export interface PlaatsKeuze { naam: string; lat: number; lon: number }

export interface Ruw {
  display_name?: string;
  lat?: string;
  lon?: string;
  address?: Record<string, string>;
}

const STAAT: Record<string, string> = {
  'New South Wales': 'NSW', Victoria: 'VIC', Queensland: 'QLD', 'South Australia': 'SA',
  'Western Australia': 'WA', Tasmania: 'TAS', 'Northern Territory': 'NT', 'Australian Capital Territory': 'ACT',
};

const MAX = 6;

export function plaatsenUit(data: Ruw[], vraag: string): PlaatsKeuze[] {
  const gezien = new Set<string>();
  const uit: Array<PlaatsKeuze & { past: boolean }> = [];
  const zoek = vraag.trim().toLowerCase().split(',')[0]!.trim();
  for (const item of data) {
    const a = item.address ?? {};
    const naam = a.suburb ?? a.town ?? a.village ?? a.hamlet ?? a.city ?? a.municipality ?? '';
    const lat = Number(item.lat), lon = Number(item.lon);
    if (!naam || !item.lat || !item.lon || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const staat = a.state ? STAAT[a.state] ?? a.state : '';
    const label = staat ? `${naam}, ${staat}` : naam;
    if (gezien.has(label.toLowerCase())) continue;
    gezien.add(label.toLowerCase());
    uit.push({ naam: label, lat, lon, past: naam.toLowerCase().includes(zoek) });
  }
  // Een boerderij die Trevallyn heet staat onder "Delungra": alleen tonen als
  // er niets is dat zelf zo heet.
  const passend = uit.filter((p) => p.past);
  return (passend.length > 0 ? passend : uit).slice(0, MAX).map(({ naam, lat, lon }) => ({ naam, lat, lon }));
}
