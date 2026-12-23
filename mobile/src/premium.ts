/**
 * What is free and what is Premium (19-11-2026, keuze Chris).
 *
 * Until now the whole app sat behind the subscription after a three-day
 * trial, while every official emergency app in Australia is free. Now the
 * safety part is free: the list, the map with the warning areas and alerts
 * for official warnings at your own place. Premium is everything that makes
 * the app better than the official ones.
 *
 * Free of react-native so the tests can run it (tests/premium.test.mjs).
 */

/** Extra places next to your own; the backend keeps the same number (MAX_PLACES). */
export const MAX_EXTRA_PLEKKEN = 5;

export interface Plek { naam: string; lat: number; lon: number }

/** Incidents you follow; the backend keeps the same number (MAX_FOLLOWS). */
export const MAX_GEVOLGD = 10;

/** Een incident dat je volgt. Titel en plaats erbij, voor als het uit de feed is. */
export interface Gevolgd { id: string; titel: string; plaats: string; sinds: string }

export type PremiumReden = 'intro' | 'reclame' | 'incidenten' | 'volgen' | 'plekken' | 'straal' | 'landelijk' | 'vliegtuigen' | 'wegen' | 'hotspots' | 'wind' | 'geluid' | 'verlopen';

export interface PremiumFunctie {
  sleutel: Exclude<PremiumReden, 'intro' | 'verlopen'>;
  /** Naam in iconen.ts. */
  icoon: 'geenReclame' | 'meldingen' | 'volgen' | 'plaats' | 'blusvliegtuig' | 'weg' | 'brand' | 'wind' | 'perDienst' | 'noodwaarschuwing';
  titel: string;
  tekst: string;
  /** Kleur van het icoonvlakje (13-12, wens Chris: kleurrijker). */
  kleur: string;
}

/**
 * The order is the order on the paywall: the strongest reason to keep paying
 * on top (12-12, keuze Chris), then following aircraft and boats, then no ads
 * (the ads in the free version are there to make Premium attractive, 20-11).
 */
export const PREMIUM_FUNCTIES: PremiumFunctie[] = [
  // Sinds 12-12 (keuze Chris) zijn de helikopters en blusvliegtuigen met hun
  // route gratis; ze zijn wat de app laat zien en delen. Bovenaan staat nu
  // waar mensen elk jaar voor blijven betalen: een melding bij elk incident.
  {
    sleutel: 'incidenten', icoon: 'meldingen', kleur: '#E5372C',
    titel: 'An alert for every incident',
    tekst: 'Fire trucks, crashes, storm damage and hazmat near you, often before there is an official warning.',
  },
  // Eén incident volgen (13-12, keuze Chris): nieuw, dus er gaat niets af
  // van de gratis versie, en het slotje staat op het drukste scherm.
  {
    sleutel: 'volgen', icoon: 'volgen', kleur: '#12A4B4',
    titel: 'Follow one incident',
    tekst: 'An alert at every change of a fire you care about: a higher warning, water bombing, under control. Wherever it is.',
  },
  {
    sleutel: 'vliegtuigen', icoon: 'blusvliegtuig', kleur: '#E85A16',
    titel: 'Follow the aircraft and rescue boats',
    // Kort gehouden (13-12): op de telefoon was dit blok twee keer zo hoog als
    // de rest. Dat kijken gratis is, staat al in de kop van het scherm.
    tekst: 'An alert when water bombing starts near you, every aircraft at a fire with its track, a week of flights, and rescue boats live.',
  },
  {
    sleutel: 'reclame', icoon: 'geenReclame', kleur: '#8E5BD9',
    titel: 'No ads',
    tekst: 'The whole app without ads, between the incidents and under them.',
  },
  {
    sleutel: 'plekken', icoon: 'plaats', kleur: '#2F7CF6',
    titel: `Watch ${MAX_EXTRA_PLEKKEN} extra places`,
    tekst: 'Home, the beach house, your parents, the farm. In any state, which the official apps cannot do.',
  },
  {
    sleutel: 'wegen', icoon: 'weg', kleur: '#F5B324',
    titel: 'Road closures on the map',
    tekst: 'Roads closed by fire, flood and crashes on the map, and the traffic impact of a crash near you. Roads closed at a warning stay free.',
  },
  // Satellietbranden (17-12): nieuw, dus er gaat niets af van de gratis versie.
  {
    sleutel: 'hotspots', icoon: 'brand', kleur: '#F07818',
    titel: 'Satellite hotspots on the map',
    tekst: 'Heat seen by satellite in the last 24 hours, often before a fire is reported, also where there is no official feed.',
  },
  // Het vlak onder de wind (23-12): nieuw; de wind zelf is gratis.
  {
    sleutel: 'wind', icoon: 'wind', kleur: '#1D4E89',
    titel: 'Downwind of a bushfire',
    tekst: 'Open a fire and see on the map which side is downwind, where smoke and embers are most likely to go. The wind itself is free.',
  },
  {
    sleutel: 'straal', icoon: 'perDienst', kleur: '#2FA868',
    titel: 'Your own distance per service',
    tekst: 'Bushfires from 100 km, road crashes only within 10. Fewer alerts, and none you did not want.',
  },
  {
    sleutel: 'landelijk', icoon: 'noodwaarschuwing', kleur: '#E0356F',
    titel: 'Emergency Warnings anywhere in Australia',
    tekst: 'Hear about the highest warning level wherever it is, also far from your own places.',
  },
];

/** The paywall list with the reason someone came for on top. */
export function functiesVoor(reden: PremiumReden | undefined): PremiumFunctie[] {
  const eerst = PREMIUM_FUNCTIES.find((f) => f.sleutel === reden);
  return eerst ? [eerst, ...PREMIUM_FUNCTIES.filter((f) => f !== eerst)] : PREMIUM_FUNCTIES;
}

export function titelVoor(reden: PremiumReden | undefined, heeftProef: boolean): string {
  if (reden === 'verlopen') return 'Your Premium has ended';
  if (reden === 'reclame') return 'Remove ads with Premium';
  const koppen = {
    volgen: 'Follow this incident',
    incidenten: 'Get local incident alerts',
    vliegtuigen: 'Follow aircraft and rescue boats',
    wegen: 'See road closures on the map',
    hotspots: 'Explore satellite hotspots',
    wind: 'See what is downwind of a fire',
    plekken: 'Watch the places you care about',
    straal: 'Choose a distance for each alert type',
    landelijk: 'Follow Emergency Warnings across Australia',
    geluid: 'Choose your alert sounds',
  };
  if (reden && reden !== 'intro') return koppen[reden];
  return heeftProef ? 'Try Premium free' : 'Get more with Premium';
}

/**
 * The services in diensten.ts, by key. Kept here as well because this file
 * stays free of react-native; tests/premium.test.mjs checks they match.
 */
export const ALLE_DIENSTSLEUTELS = ['Fire', 'Ambulance', 'Rescue', 'Storm', 'Hazmat', 'Other'];

/** The settings that count for alerts. */
export interface MeldingInstellingen {
  /** Which services you get alerts for; choosing them is Premium (25-11). */
  disciplines?: string[];
  alleenGroot: boolean;
  straalPerDienst: Record<string, number>;
  gripAlarm: boolean;
  blusvliegtuigen: boolean;
  verkeersongevallen: boolean;
  brandgevaarMelding: boolean;
  geluidPerDienst: Record<string, string>;
  extraPlekken: Plek[];
  /** Incidenten die je volgt (Premium, 13-12). Ontbreekt in oudere opslag. */
  gevolgd?: Gevolgd[];
}

/**
 * What goes to the server. Without Premium: official warnings only, for every
 * service (choosing services is Premium since 25-11, so a service switched off
 * during a trial must not silence its warnings), one radius, no extra places. The settings themselves stay as they were on the
 * phone, so everything is back the moment someone subscribes (again).
 */
export function effectief<T extends MeldingInstellingen>(inst: T, premium: boolean): T {
  if (premium) return { ...inst, extraPlekken: geldigePlekken(inst.extraPlekken), gevolgd: geldigGevolgd(inst.gevolgd) };
  return {
    ...inst,
    alleenGroot: true,
    ...(inst.disciplines ? { disciplines: [...ALLE_DIENSTSLEUTELS] } : {}),
    straalPerDienst: {},
    gripAlarm: false,
    blusvliegtuigen: false,
    verkeersongevallen: false,
    geluidPerDienst: {},
    extraPlekken: [],
    gevolgd: [],
  };
}

export function geldigGevolgd(lijst: unknown): Gevolgd[] {
  if (!Array.isArray(lijst)) return [];
  const gezien = new Set<string>();
  const uit: Gevolgd[] = [];
  for (const g of lijst) {
    if (!g || typeof g.id !== 'string' || !g.id || g.id.length > 160 || gezien.has(g.id)) continue;
    gezien.add(g.id);
    uit.push({
      id: g.id,
      titel: typeof g.titel === 'string' ? g.titel.slice(0, 120) : '',
      plaats: typeof g.plaats === 'string' ? g.plaats.slice(0, 120) : '',
      sinds: typeof g.sinds === 'string' ? g.sinds : '',
    });
  }
  return uit.slice(0, MAX_GEVOLGD);
}

/**
 * Een incident erbij, nieuwste bovenaan. Null als de lijst vol is: dan moet
 * de gebruiker eerst iets loslaten, want stil het oudste laten vallen zou
 * de meldingen van een brand die nog woedt ongemerkt stoppen.
 */
export function metGevolgd(lijst: unknown, nieuw: Gevolgd): Gevolgd[] | null {
  const schoon = geldigGevolgd(lijst);
  if (schoon.some((g) => g.id === nieuw.id)) return schoon;
  if (schoon.length >= MAX_GEVOLGD) return null;
  return geldigGevolgd([nieuw, ...schoon]);
}

export function zonderGevolgd(lijst: unknown, id: string): Gevolgd[] {
  return geldigGevolgd(lijst).filter((g) => g.id !== id);
}

export function geldigePlekken(plekken: unknown): Plek[] {
  if (!Array.isArray(plekken)) return [];
  return plekken
    .filter((p): p is Plek => !!p && typeof p.naam === 'string' && !!p.naam.trim()
      && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)
    .map((p) => ({ naam: p.naam.trim().slice(0, 40), lat: p.lat, lon: p.lon }))
    .slice(0, MAX_EXTRA_PLEKKEN);
}

/** Add a place: no doubles (same name or within about 500 m), never more than the maximum. */
export function metPlek(plekken: Plek[], nieuw: Plek): Plek[] {
  const schoon = geldigePlekken(plekken);
  const [n] = geldigePlekken([nieuw]);
  if (!n) return schoon;
  const dubbel = schoon.some((p) => p.naam.toLowerCase() === n.naam.toLowerCase()
    || (Math.abs(p.lat - n.lat) < 0.005 && Math.abs(p.lon - n.lon) < 0.005));
  if (dubbel || schoon.length >= MAX_EXTRA_PLEKKEN) return schoon;
  return [...schoon, n];
}

/**
 * Premium while the store has not answered yet? Yes when it was active last
 * time: a paying user must not see locks flash at every start, and the alert
 * filter must not be cut back for a moment.
 */
export function isPremium(vereist: boolean, toegang: string, wasActief: boolean): boolean {
  if (!vereist) return true;
  if (toegang === 'actief') return true;
  return toegang === 'onbekend' && wasActief;
}
