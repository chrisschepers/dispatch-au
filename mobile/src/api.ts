import { langsReis } from './reis';
import { safeGeometry } from './domain/incidents.ts';
/**
 * Data layer for Dispatch. The screens were built for 112 Meldingen and speak
 * in "meldingen" (incidents) with a discipline, a place and a coordinate. The
 * Australian feed service (backend/, run by the feed collector) delivers
 * incidents per state. This file is the adapter between the two: it fetches
 * the national feed once, keeps it for a short while, and filters it on the
 * device by distance and service.
 *
 * Push registration talks to the device endpoints described in
 * docs/PUSH-API.md. Until the backend serves them, registration fails quietly
 * and the app keeps working as a live list and map.
 */
import Constants from 'expo-constants';
import { leesNieuws, nieuwsPad, type Nieuws } from './nieuws';
import { Platform } from 'react-native';
import { parseFeed, type Feed, type Incident } from './feed-model';
import type { Geometry } from 'geojson';
import { vensters } from './diensten';
import { binnenGebied, middenVan } from './gebied';
import { leesBrandgevaar, type Brandgevaar } from './brandgevaar';
import { niveauVan } from './kaartFilter';

const BASE = String(Constants.expoConfig?.extra?.feedApiUrl || '').replace(/\/$/, '');
let installToken: string | null = null;
export function zetInstallToken(t: string | null): void { installToken = t; }

async function verzoek(url: string, opties: RequestInit, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(url, { ...opties, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}

export interface Melding {
  id: string;
  timestamp: string;
  /** Warning level or status as published by the agency. */
  priority: string;
  /** Service key from diensten.ts: Fire, Ambulance, Rescue, Storm, Hazmat, Other. */
  discipline: string;
  city?: string | null;
  location?: string | null;
  rawMessage?: string | null;
  /** The agency's own line, unchanged ("Grass Fire - *REIGNITION** PACIFIC HWY, CLOTHIERS CREEK"); shown raw in the list (05-12-2026). */
  ruw?: string | null;
  /** A warning's full message: what is happening and what to do. */
  tekst?: string | null;
  /** Size as published ("5 ha", "Small"). */
  grootte?: string | null;
  /** Council area (NSW). */
  gemeente?: string | null;
  lat?: number | null;
  lon?: number | null;
  /** Some screens accept either name for longitude. */
  lng?: number | null;
  geoPrecision?: string | null;
  /** Australian extras. */
  title?: string;
  status?: string;
  agency?: string;
  officialUrl?: string;
  /** Wie deze rij publiceert, als de feed dat per rij zegt (feed-model.ts, Credit). */
  bron?: { naam: string; vermelding: string; licentieUrl: string; sleutel: string } | null;
  updated?: string | null;
  resources?: number | null;
  kind?: 'incident' | 'warning';
  level?: string | null;
  action?: string | null;
  /** The area the agency published (a warning area or a fire ground), if any. */
  geometry?: Geometry | null;
  sourceRegion?: string;
  /**
   * Still on the agency's official list? False = ended (kaartFilter.ts): the
   * list shows it without a card behind it, the map only with a longer period.
   */
  listed?: boolean;
  /** First and last time the feed service saw it in the source. */
  firstSeen?: string;
  lastSeen?: string;
  /** Kept for screen compatibility; Australian feeds have no escalation ladder. */
  escalationLevel?: number | null;
  escalationCategory?: string | null;
  escalatedAt?: string | null;
  escalationHistory?: { ordinal: number; label: string; at: string }[] | null;
}

export interface Voertuig {
  vehicleId?: string | null;
  stationName?: string | null;
  description?: string | null;
  vehicleType?: string | null;
  etaSeconds?: number | null;
  eta?: { status?: string; totalSeconds?: number } | null;
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
  if (installToken) h['x-install-token'] = installToken;
  return h;
}

// ── Feed ────────────────────────────────────────────────────────────────────

const DIENST_VAN_CATEGORIE: Record<string, string> = {
  fire: 'Fire',
  planned: 'Fire',
  ambulance: 'Ambulance',
  rescue: 'Rescue',
  storm: 'Storm',
  hazmat: 'Hazmat',
  other: 'Other',
};

/** "Buckley St, Stratford" → street "Buckley St", suburb "Stratford". */
function splitsPlek(locatie: string): { straat: string | null; plaats: string | null } {
  // "Princes St, Marrickville, NSW 2204": state and postcode are no place;
  // without this the suburb ended up in the street (05-12).
  const schoon = locatie
    .trim()
    .replace(/,?\s*(?:\b(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)\s*)?\b\d{4}$/i, '')
    .replace(/,\s*(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT)$/i, '');
  const delen = schoon.split(',').map((d) => d.trim()).filter(Boolean);
  if (delen.length === 0) return { straat: null, plaats: null };
  if (delen.length === 1) return { straat: null, plaats: delen[0] };
  return { straat: delen.slice(0, -1).join(', '), plaats: delen[delen.length - 1] };
}

// Agency codes as the feeds publish them → names people recognise.
const INSTANTIE: Array<[RegExp, string]> = [
  [/CFA/i, 'Country Fire Authority (CFA)'],
  [/FRV|MFB/i, 'Fire Rescue Victoria (FRV)'],
  [/ESTA/i, 'Triple Zero Victoria (ESTA)'],
  [/VICSES|\bSES\b/i, 'State Emergency Service (SES)'],
  [/RFS/i, 'NSW Rural Fire Service'],
  [/QFD|QFES|QFR/i, 'Queensland Fire Department'],
  [/CFS/i, 'SA Country Fire Service'],
  [/ACTAS/i, 'ACT Ambulance Service'],
  [/ACTF|ACTRS|ESA/i, 'ACT Emergency Services Agency'],
];
function instantieNaam(code: string | undefined): string | undefined {
  if (!code) return code;
  for (const [re, naam] of INSTANTIE) if (re.test(code)) return naam;
  return code;
}

function naarMelding(i: Incident, region: string): Melding {
  const { straat, plaats } = splitsPlek(i.location || '');
  // Only an area and no pin (Queensland and SA warnings): the pin goes in the
  // middle, so the warning is on the map and in the list at all.
  const midden = i.point ? null : middenVan(i.geometry);
  const [lat, lon] = i.point ?? midden ?? [null, null];
  return {
    id: i.id,
    timestamp: i.created ?? i.firstSeen ?? i.updated ?? new Date().toISOString(),
    priority: i.level ?? i.status ?? '',
    discipline: DIENST_VAN_CATEGORIE[i.category] ?? 'Other',
    city: plaats,
    location: straat,
    rawMessage: [i.title, i.status].filter(Boolean).join(' · '),
    ruw: i.raw ?? null,
    tekst: i.text ?? null,
    // "0 ha" says nothing (NSW publishes it for a fresh fire).
    grootte: i.sizeText && !/^0+(?:\.0+)?\s*ha\.?$/i.test(i.sizeText.trim()) ? i.sizeText : null,
    gemeente: i.council ?? null,
    lat, lon,
    geoPrecision: i.point ? 'street' : midden ? 'area' : 'none',
    title: i.title,
    status: i.status,
    agency: instantieNaam(i.agency),
    officialUrl: i.officialUrl,
    bron: i.credit
      ? { naam: i.credit.name, vermelding: i.credit.attribution, licentieUrl: i.credit.licenseUrl, sleutel: i.credit.sourceFeed }
      : null,
    updated: i.updated,
    resources: i.resources,
    kind: i.kind,
    level: i.level,
    action: i.action,
    geometry: i.geometry,
    sourceRegion: region,
    listed: i.listed,
    firstSeen: i.firstSeen,
    lastSeen: i.lastSeen,
  };
}

// One request covers the whole country; the list, the map and the detail
// screen all read from it. Kept for 30 s so switching tabs does not refetch.
const BEWAAR_MS = 30_000;
const cache = new Map<number, { op: number; meldingen: Melding[]; feed: Feed }>();
const bezig = new Map<number, Promise<{ meldingen: Melding[]; feed: Feed }>>();

/** The feed service only knows 24, 72 and 168 hours. */
function vensterUren(uren: number): 24 | 72 | 168 {
  return uren <= 24 ? 24 : uren <= 72 ? 72 : 168;
}

export async function haalFeed(uren = 24): Promise<{ meldingen: Melding[]; feed: Feed }> {
  const h = vensterUren(uren);
  const c = cache.get(h);
  if (c && Date.now() - c.op < BEWAAR_MS) return c;
  const lopend = bezig.get(h);
  if (lopend) return lopend;
  const p = (async () => {
    if (!/^https:\/\//.test(BASE)) throw new Error('Feed service unavailable');
    // extra=wa,tas: Western Australia en Tasmanië erbij zodra de backend ze
    // aan heeft; een oudere versie van de app kent die staten niet en vraagt
    // er dus niet om.
    const res = await verzoek(`${BASE}/v1/feed?region=au&hours=${h}&extra=wa,tas`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`feed → ${res.status}`);
    const feed = parseFeed(await res.json(), 'au');
    const meldingen = [...feed.incidents, ...feed.warnings]
      .map((i) => naarMelding(i, (i.id.split(':')[0] || 'au')))
      .sort((a, b) => +new Date(b.timestamp) - +new Date(a.timestamp));
    const uit = { op: Date.now(), meldingen, feed };
    cache.set(h, uit);
    return uit;
  })();
  bezig.set(h, p);
  try { return await p; } finally { bezig.delete(h); }
}

export function afstandKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Incidents around a point, filtered on the device. */
export async function haalMeldingen(opts: {
  lat: number; lon: number; radiusKm: number;
  disciplines?: string[]; limit?: number; vanaf?: Date; voor?: Date;
}): Promise<Melding[]> {
  const uren = opts.vanaf ? (Date.now() - opts.vanaf.getTime()) / 3600_000 : 168;
  const { meldingen } = await haalFeed(uren);
  return meldingen.filter((m) => {
    if (opts.disciplines?.length && !opts.disciplines.includes(m.discipline)) return false;
    const t = +new Date(m.timestamp);
    if (opts.vanaf && t < opts.vanaf.getTime()) return false;
    if (opts.voor && t >= opts.voor.getTime()) return false;
    // A warning you are inside of belongs in your list, however far away its
    // pin is (same rule as the alerts, backend/push.mjs).
    if (niveauVan(m) >= 1 && binnenGebied(m.geometry, opts.lat, opts.lon)) return true;
    if (m.lat == null || m.lon == null) return false;
    return afstandKm(opts.lat, opts.lon, m.lat, m.lon) <= opts.radiusKm;
  }).slice(0, opts.limit ?? 200);
}

/**
 * Incidents with each service's own look-back window and radius (diensten.ts),
 * merged and newest first. Same contract as in 112 Meldingen.
 */
export async function haalMeldingenPerVenster(opts: {
  lat: number; lon: number; radiusKm: number;
  disciplines: string[];
  straalPerDienst?: Record<string, number>;
  extraKm?: number;
  limietPerVenster?: number;
  strikt?: boolean;
  zonderVenster?: boolean;
  voor?: Date;
  terugblikUren?: Record<string, number>;
}): Promise<Melding[]> {
  const nu = Date.now();
  const delen = await Promise.all(
    vensters(opts.disciplines, opts.radiusKm, opts.straalPerDienst ?? {}, opts.terugblikUren).map((v) => haalMeldingen({
      lat: opts.lat, lon: opts.lon,
      radiusKm: v.straalKm + (opts.extraKm ?? 0),
      disciplines: v.diensten,
      vanaf: opts.zonderVenster ? new Date(nu - 168 * 3600_000) : new Date(nu - v.uren * 3600_000),
      voor: opts.voor,
      limit: opts.limietPerVenster ?? 200,
    }).catch((error) => { if (opts.strikt) throw error; return [] as Melding[]; })),
  );
  const gezien = new Set<string>();
  const uit: Melding[] = [];
  for (const m of delen.flat()) {
    if (gezien.has(m.id)) continue;
    gezien.add(m.id);
    uit.push(m);
  }
  uit.sort((a, b) => +new Date(b.timestamp) - +new Date(a.timestamp));
  return uit;
}

/** Free-text search over the last week: every word must appear somewhere. */
export async function zoekMeldingen(
  vraag: string,
  filter?: { lat: number; lon: number; radiusKm: number; disciplines?: string[] },
  stops: readonly {lat:number;lon:number}[] = [],
): Promise<Melding[]> {
  const { meldingen } = await haalFeed(168);
  const woorden = vraag.toLowerCase().split(/\s+/).filter(Boolean);
  return meldingen.filter((m) => {
    if (stops.length && (m.listed === false || m.lat == null || m.lon == null ||
      !langsReis({lat:m.lat,lon:m.lon},stops))) return false;
    const tekst = [m.title, m.ruw, m.status, m.location, m.city, m.agency, m.discipline].join(' ').toLowerCase();
    if (!woorden.every((w) => tekst.includes(w))) return false;
    if (filter?.disciplines?.length && !filter.disciplines.includes(m.discipline)) return false;
    if (filter && m.lat != null && m.lon != null) {
      return afstandKm(filter.lat, filter.lon, m.lat, m.lon) <= filter.radiusKm;
    }
    return true;
  }).slice(0, 60);
}

export async function haalMelding(id: string): Promise<Melding> {
  for (const uren of [24, 168]) {
    const { meldingen } = await haalFeed(uren);
    const m = meldingen.find((x) => x.id === id);
    if (m) return m;
  }
  throw new Error('Incident no longer in the feed');
}

/** Australian feeds publish a resource count, not individual vehicles. */
export async function haalVoertuigen(_id: string): Promise<Voertuig[]> {
  return [];
}

export type VerloopRegel = {
  at: string;
  soort: 'alarmering' | 'opschaling' | 'afsluiting' | 'intrekking';
  kop?: string;
  tekst: string;
};

/** Timeline built from what the feed tells us: reported, last update, status. */
export async function haalVerloop(id: string): Promise<VerloopRegel[]> {
  try {
    const res = await verzoek(`${BASE}/v1/timeline?id=${encodeURIComponent(id)}`, { headers:{Accept:'application/json'} }, 4500);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.timeline) && data.timeline.length > 1 && data.timeline.every((e: VerloopRegel) =>
        e && Number.isFinite(Date.parse(e.at)) && typeof e.tekst === 'string' && typeof e.kop === 'string')) return data.timeline;
    }
  } catch { /* Older servers and private incidents use the local summary. */ }
  const m = await haalMelding(id);
  const regels: VerloopRegel[] = [{
    at: m.timestamp, soort: 'alarmering', kop: 'Reported',
    tekst: `${m.title ?? 'Incident'} reported${m.agency ? ` by ${m.agency}` : ''}.`,
  }];
  if (m.updated && m.updated !== m.timestamp) {
    const klaar = /safe|complete|closed|under control/i.test(m.status ?? '');
    regels.push({
      at: m.updated, soort: klaar ? 'afsluiting' : 'opschaling', kop: m.status || 'Update',
      tekst: m.action ? m.action : `Status: ${m.status || 'updated'}${m.resources ? ` · ${m.resources} resources assigned` : ''}.`,
    });
  }
  // Off the official list: that is when it ended, whatever the last status said.
  if (m.listed === false && m.lastSeen && m.lastSeen !== m.updated) {
    regels.push({
      at: m.lastSeen, soort: 'afsluiting', kop: 'No longer listed',
      tekst: 'No longer on the agency\'s list of current incidents.',
    });
  }
  return regels;
}

// ── Push (see docs/PUSH-API.md) ─────────────────────────────────────────────

function appVersieVelden(): { appVersion?: string; appBuild?: number } {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const app = require('expo-application');
    const bouw = Number(app.nativeBuildVersion);
    return {
      appVersion: app.nativeApplicationVersion ?? undefined,
      appBuild: Number.isFinite(bouw) && bouw > 0 ? bouw : undefined,
    };
  } catch {
    return {};
  }
}

export async function registreerGebruiker(opts: {
  deviceId: string; fcmToken: string; lat?: number; lon?: number;
}): Promise<{ id: string; installationToken?: string }> {
  const res = await verzoek(`${BASE}/v1/devices/register`, {
    method: 'POST', headers: headers(),
    body: JSON.stringify({
      deviceId: opts.deviceId, pushToken: opts.fcmToken, platform: Platform.OS,
      lat: opts.lat, lon: opts.lon,
      ...appVersieVelden(),
    }),
  });
  if (!res.ok) throw new Error(`register → ${res.status}`);
  const j = await res.json();
  return j.data ?? j;
}

export async function zetPushFilter(userId: string, filter: {
  lat?: number; lon?: number; radius: number;
  radiusPerDienst?: Record<string, number>;
  disciplines: string[]; priorityLevel: 'all' | 'p1';
  geluid?: string;
  geluidPerDienst?: Record<string, string>;
  notificationsEnabled: boolean;
  gripOnly?: boolean;
  /** Melding als een groot blusvliegtuig opstijgt naar een brand binnen je eigen filter. */
  airTankers?: boolean;
  /** Meldingen voor ongevallen uit de feed van een wegbeheerder. */
  roadCrashes?: boolean;
  /** Melding bij een Total Fire Ban of brandgevaar Extreme en hoger. */
  fireDanger?: boolean;
  /** Officiële waarschuwingen ook van diensten die uit staan. */
  warningsAllServices?: boolean;
  /** Stille melding als een waarschuwing die je kreeg voorbij is. */
  warningEnds?: boolean;
  /** Noodalarm: een Emergency Warning voor je eigen plek mag door stil heen. */
  critical?: boolean;
  /** Alleen iOS: Apple's Critical Alerts mogen (entitlement + toestemming). */
  criticalAlerts?: boolean;
  /** Extra plekken (Premium); altijd meesturen, ook leeg, zodat weghalen aankomt. */
  places?: Array<{ name: string; lat: number; lon: number }>;
  /** Incidenten die je volgt (Premium); altijd meesturen, ook leeg, zodat loslaten aankomt. */
  follows?: string[];
}): Promise<void> {
  const res = await verzoek(`${BASE}/v1/devices/${userId}/filter`, {
    method: 'PATCH', headers: headers(),
    body: JSON.stringify({
      lat: filter.lat, lon: filter.lon,
      radiusKm: filter.radius,
      radiusPerService: filter.radiusPerDienst ?? {},
      services: filter.disciplines,
      warningsOnly: filter.priorityLevel === 'p1',
      emergencyWarningsAnywhere: filter.gripOnly ?? false,
      sound: filter.geluid,
      notificationsEnabled: filter.notificationsEnabled,
      airTankers: filter.airTankers ?? false,
      places: filter.places ?? [],
      follows: filter.follows ?? [],
      roadCrashes: filter.roadCrashes ?? false,
      fireDanger: filter.fireDanger ?? false,
      warningsAllServices: filter.warningsAllServices ?? false,
      warningEnds: filter.warningEnds ?? false,
      critical: filter.critical ?? false,
      criticalAlerts: filter.criticalAlerts ?? false,
    }),
  });
  if (!res.ok) throw new Error(`filter → ${res.status}`);
}

/**
 * Fire Danger Rating and Total Fire Ban for the district around a point.
 * Null when the place is not covered or the route is not there: the row then
 * simply does not show.
 */
export async function haalBrandgevaar(lat: number, lon: number): Promise<Brandgevaar | null> {
  try {
    if (!/^https:\/\//.test(BASE)) return null;
    const res = await verzoek(`${BASE}/v1/fire-danger?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return leesBrandgevaar(await res.json());
  } catch {
    return null;
  }
}

/**
 * Emergency news from news sites for the News tab (nieuws.ts). The position
 * goes along rounded to one decimal, only so the backend can name the state.
 * Throws when the request fails; the screen shows that.
 */
export async function haalNieuws(plek: { lat: number; lon: number } | null): Promise<Nieuws> {
  if (!/^https:\/\//.test(BASE)) throw new Error('Feed service unavailable');
  const res = await verzoek(`${BASE}${nieuwsPad(plek)}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`news → ${res.status}`);
  return leesNieuws(await res.json());
}

export const API_BASE = BASE;

export async function deelPad(id: string): Promise<string | null> {
  try {
    const res = await verzoek(BASE + '/v1/timeline?id=' + encodeURIComponent(id), {headers:{Accept:'application/json'}}, 2500);
    const path = '/incident?id=' + encodeURIComponent(id);
    return res.ok && (await res.json()).sharePath === path ? path : null;
  } catch { return null; }
}

export async function haalGebieden(id: string) {
  const res = await verzoek(BASE + '/v1/areas?id=' + encodeURIComponent(id), {headers:{Accept:'application/json'}});
  if (!res.ok) return [];
  const items: unknown = await res.json();
  if (!Array.isArray(items)) return [];
  return items.slice(-12).flatMap(item => {
    const shape = safeGeometry(item?.shape);
    return shape && ['Polygon','MultiPolygon'].includes(shape.type) && typeof item.at === 'string' && Number.isFinite(Date.parse(item.at))
      ? [{at:String(item.at),shape}] : [];
  });
}

export type ArchiefPlaats = {naam:string; pad:string; aantal:number};
let plaatsenCache: {tijd:number; plaatsen:ArchiefPlaats[]} | undefined;
export async function archiefPlaatsen(): Promise<ArchiefPlaats[]> {
  if (plaatsenCache && Date.now() - plaatsenCache.tijd < 300000) return plaatsenCache.plaatsen;
  const res = await verzoek(BASE+'/v1/archive-places',{headers:{Accept:'application/json'}});
  if (!res.ok) throw new Error('Archive unavailable');
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Invalid archive');
  const plaatsen = data.flatMap(r => {
    if (!Array.isArray(r) || typeof r[0] !== 'string' || !/^[a-z]{2,3}$/.test(r[1]) ||
        !/^[a-z0-9-]{1,80}$/.test(r[2]) || !Number.isInteger(r[3])) return [];
    return [{naam:r[0]+', '+String(r[1]).toUpperCase(),pad:'/incidents/'+r[1]+'/'+r[2],aantal:Number(r[3])}];
  });
  plaatsenCache={tijd:Date.now(),plaatsen};
  return plaatsen;
}
