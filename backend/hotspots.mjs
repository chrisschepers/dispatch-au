/**
 * Satellite hotspots (17-12-2026, wish Chris): places where a satellite saw
 * unusual heat, often before there is an official incident, and in remote
 * country where there is no incident feed at all (the Top End, the
 * Kimberley).
 *
 * Source: Digital Earth Australia Hotspots, Geoscience Australia, read from
 * its public WFS (no key). Licence: Creative Commons Attribution 4.0
 * International, per the GA eCat records of the service and the dataset
 * (eCat 101800, 111881 and 70869, "resourceConstraints", read 17-12-2026);
 * data.gov.au lists the same records without a licence of their own.
 *
 * How it is read: once the last 72 hours, then every ten minutes only the
 * rows loaded since (`load_dt`), as CSV (a third of the GeoJSON). Kept in
 * memory, never stored: after a restart the window simply fills again.
 * Low-confidence detections (30 on the DEA scale, the "low" class of the
 * VIIRS algorithm) are left out at the source: they are mostly sun glint
 * and hot ground, and a map full of them would cry wolf.
 *
 * What the app gets: one point per grid cell (≈2 km near, coarser when the
 * asked area is large), the latest detection in it, with how many there were.
 * The same fire is seen by several satellites and by Himawari every ten
 * minutes; without the grid one fire is fifty dots.
 *
 * Fixed heat sources (gas flares, steelworks, smelters, landfills: see
 * staticHeat.mjs) are left out too: they are hot every day and never a fire.
 *
 * Off unless HOTSPOTS_ENABLED is on.
 */

import { staticHeatSite } from './staticHeat.mjs';

export const HOTSPOTS_TICK_MS = 10 * 60_000;
const RETRY_MS = 3 * 60_000;
const STALE_MS = 60 * 60_000;
export const KEEP_HOURS = 72;
const MAX_BODY = 40_000_000;
export const MIN_CONFIDENCE = 50;

export const hotspotSource = {
  id: 'dea-hotspots',
  name: 'Digital Earth Australia Hotspots (Geoscience Australia)',
  wfs: 'https://hotspots.dea.ga.gov.au/geoserver/public/wfs',
  layer: 'public:hotspots_three_days',
  infoUrl: 'https://hotspots.dea.ga.gov.au/',
  attribution:
    '© Commonwealth of Australia (Geoscience Australia), DEA Hotspots, CC BY 4.0.',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  disclaimer:
    'Hotspots are heat detected by satellite. Not every hotspot is a fire, and not every fire is detected.',
};

/** Hotspots are fetched and served only when HOTSPOTS_ENABLED is on. */
export function hotspotsOn(env = process.env) {
  return ['aan', 'on', 'true', '1'].includes(
    String(env.HOTSPOTS_ENABLED ?? '')
      .trim()
      .toLowerCase(),
  );
}

const FIELDS = [
  'latitude',
  'longitude',
  'datetime',
  'satellite',
  'sensor',
  'confidence',
  'power',
  'accuracy',
  'load_dt',
];

/** The WFS address: the last `hours`, or everything loaded after `since`. */
export function hotspotUrl({ since = null, hours = KEEP_HOURS } = {}, source = hotspotSource) {
  const filter = since
    ? `load_dt>'${String(since)}' AND confidence>=${MIN_CONFIDENCE}`
    : `hours_since_hotspot<=${hours} AND confidence>=${MIN_CONFIDENCE}`;
  const q = new URLSearchParams({
    service: 'WFS',
    version: '1.1.0',
    request: 'GetFeature',
    typeName: source.layer,
    outputFormat: 'csv',
    propertyName: FIELDS.join(','),
    CQL_FILTER: filter,
  });
  return `${source.wfs}?${q.toString()}`;
}

/** One CSV line into fields; GeoServer quotes a field only when it must. */
function csvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** GeoServer writes UTC times without a zone. */
const utc = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return NaN;
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
};

const short = (v, max = 40) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** "± 0.375km" → 0.375; null when there is no number. */
export function accuracyKm(v) {
  const m = /(\d+(?:\.\d+)?)\s*(km|m)\b/i.exec(String(v ?? ''));
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].toLowerCase() === 'm' ? n / 1000 : n;
}

/**
 * The WFS CSV into compact rows. A row without a valid place or time, or
 * with a confidence under the minimum, is skipped and counted. A row at a
 * fixed heat source is left out and counted as `industrial`; it still moves
 * `lastLoad` on, or the next round would ask for it again.
 */
export function parseHotspotCsv(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], skipped: 0, industrial: 0, lastLoad: null };
  const head = csvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const col = Object.fromEntries(head.map((h, i) => [h, i]));
  for (const f of ['latitude', 'longitude', 'datetime'])
    if (!(f in col)) throw Error(`Hotspot CSV without ${f}`);
  const rows = [];
  let skipped = 0;
  let industrial = 0;
  let lastLoad = null;
  for (const line of lines.slice(1)) {
    const v = csvLine(line);
    const lat = Number(v[col.latitude]);
    const lon = Number(v[col.longitude]);
    const at = utc(v[col.datetime]);
    const conf = Number(v[col.confidence]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 ||
      !Number.isFinite(at) ||
      (Number.isFinite(conf) && conf < MIN_CONFIDENCE)
    ) {
      skipped++;
      continue;
    }
    const load = utc(v[col.load_dt]);
    if (Number.isFinite(load) && (lastLoad == null || load > lastLoad)) lastLoad = load;
    if (staticHeatSite(lat, lon)) {
      industrial++;
      continue;
    }
    const power = Number(v[col.power]);
    rows.push({
      lat,
      lon,
      at,
      satellite: short(v[col.satellite]) || null,
      sensor: short(v[col.sensor]) || null,
      confidence: Number.isFinite(conf) ? conf : null,
      power: Number.isFinite(power) ? power : null,
      accuracyKm: accuracyKm(v[col.accuracy]),
    });
  }
  return { rows, skipped, industrial, lastLoad };
}

/**
 * The grid cell in degrees for an area: ≈2 km when zoomed in, and so coarse
 * on a big area that it has at most about 80 cells across.
 */
export function cellDegrees(bbox) {
  if (!bbox) return 0.02;
  const wide = Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]);
  return Math.max(0.02, wide / 80);
}

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function km(aLat, aLon, bLat, bLon) {
  const dLat = rad(bLat - aLat);
  const dLon = rad(bLon - aLon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * The rows in an area and time window, one per grid cell: the latest
 * detection of the cell, with the first time, how many, the highest
 * confidence and power and the best accuracy. Newest first, at most `max`.
 */
export function gridHotspots(rows, { bbox = null, near = null, hours = 24, now = Date.now(), max = 400 } = {}) {
  const from = now - hours * 3_600_000;
  const cell = near ? 0.02 : cellDegrees(bbox);
  const cells = new Map();
  for (const r of rows) {
    if (r.at < from || r.at > now + 3_600_000) continue;
    if (bbox && (r.lon < bbox[0] || r.lon > bbox[2] || r.lat < bbox[1] || r.lat > bbox[3])) continue;
    if (near && km(near.lat, near.lon, r.lat, r.lon) > near.km) continue;
    const key = `${Math.floor(r.lat / cell)}:${Math.floor(r.lon / cell)}`;
    const c = cells.get(key);
    if (!c) {
      cells.set(key, { last: r, first: r.at, n: 1, conf: r.confidence, power: r.power, acc: r.accuracyKm });
      continue;
    }
    c.n++;
    if (r.at > c.last.at) c.last = r;
    if (r.at < c.first) c.first = r.at;
    if (r.confidence != null && (c.conf == null || r.confidence > c.conf)) c.conf = r.confidence;
    if (r.power != null && (c.power == null || r.power > c.power)) c.power = r.power;
    if (r.accuracyKm != null && (c.acc == null || r.accuracyKm < c.acc)) c.acc = r.accuracyKm;
  }
  const all = [...cells.values()].sort((a, b) => b.last.at - a.last.at);
  const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;
  return {
    total: all.length,
    truncated: all.length > max,
    cellKm: round(cell * 111, 1),
    hotspots: all.slice(0, max).map((c) => ({
      lat: round(c.last.lat, 4),
      lon: round(c.last.lon, 4),
      time: new Date(c.last.at).toISOString(),
      first: new Date(c.first).toISOString(),
      hoursAgo: round(Math.max(0, now - c.last.at) / 3_600_000, 1),
      detections: c.n,
      satellite: c.last.satellite,
      sensor: c.last.sensor,
      confidence: c.conf,
      power: c.power == null ? null : round(c.power, 1),
      accuracyKm: c.acc,
      ...(near ? { km: round(km(near.lat, near.lon, c.last.lat, c.last.lon), 1) } : {}),
    })),
  };
}

/** Reads a body up to `max` bytes; more than that is an error, not a cut. */
async function readText(response, max = MAX_BODY) {
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > max) throw Error('Source answer too large');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error('Source answer too large');
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Keeps the last 72 hours of hotspots in memory. The first round reads the
 * whole window; after that only what DEA loaded since the newest row we have.
 * A failed round keeps what there is.
 */
export class HotspotService {
  constructor({ fetcher = fetch, now = () => Date.now(), source = hotspotSource } = {}) {
    this.fetcher = fetcher;
    this.now = now;
    this.source = source;
    this.rows = [];
    this.lastLoad = null;
    this.fetchedAt = null;
    this.lastAttemptAt = null;
    this.failures = 0;
    this.error = null;
    this.skipped = 0;
    this.industrial = 0;
    this.busy = false;
  }

  /** One round if it is due (or `force`). Never throws. */
  async refresh({ force = false } = {}) {
    if (this.busy) return;
    const since = this.now() - Date.parse(this.lastAttemptAt || '');
    const wait = this.failures ? RETRY_MS : HOTSPOTS_TICK_MS;
    if (!force && this.lastAttemptAt && since < wait - 5000) return;
    this.busy = true;
    const at = this.now();
    this.lastAttemptAt = new Date(at).toISOString();
    try {
      // Without a newest row (start, or the window ran empty) the whole window.
      const url = hotspotUrl(
        this.lastLoad != null && this.rows.length
          ? { since: new Date(this.lastLoad).toISOString().replace(/Z$/, '') }
          : { hours: KEEP_HOURS },
        this.source,
      );
      const response = await this.fetcher(url, {
        signal: AbortSignal.timeout(90_000),
        headers: { Accept: 'text/csv', 'User-Agent': 'Dispatch/0.1 (public incident feed)' },
      });
      if (!response.ok) throw Error(`Source HTTP ${response.status}`);
      const body = await readText(response);
      // GeoServer answers a bad filter with an XML exception and status 200.
      if (/^\s*</.test(body)) throw Error('Source sent an error document');
      const result = parseHotspotCsv(body);
      const from = at - KEEP_HOURS * 3_600_000;
      this.rows = [...this.rows, ...result.rows].filter((r) => r.at >= from);
      if (result.lastLoad != null && (this.lastLoad == null || result.lastLoad > this.lastLoad))
        this.lastLoad = result.lastLoad;
      this.skipped = result.skipped;
      this.industrial = result.industrial;
      this.fetchedAt = this.lastAttemptAt;
      this.failures = 0;
      this.error = null;
    } catch (error) {
      this.failures++;
      this.error = error instanceof Error ? error.message.slice(0, 160) : 'Source unavailable';
      console.warn(JSON.stringify({ hotspots: this.source.id, error: this.error, at: this.lastAttemptAt }));
    } finally {
      this.busy = false;
    }
  }

  #stale() {
    const fetched = Date.parse(this.fetchedAt || '');
    return !Number.isFinite(fetched) || this.now() - fetched > STALE_MS;
  }

  /** The grid for an area (`bbox`) or around a point (`near`), with the source. */
  query({ bbox = null, near = null, hours = 24, max = 400 } = {}) {
    const now = this.now();
    return {
      enabled: true,
      hours,
      ...gridHotspots(this.rows, { bbox, near, hours, now, max }),
      updated: this.fetchedAt,
      stale: this.#stale(),
      source: this.source.name,
      attribution: this.source.attribution,
      licenseUrl: this.source.licenseUrl,
      infoUrl: this.source.infoUrl,
      disclaimer: this.source.disclaimer,
    };
  }

  /** For /v1/status. */
  status() {
    const ready = !!this.fetchedAt;
    const stale = this.#stale();
    return {
      source: this.source.id,
      ready,
      stale,
      state: !ready ? 'unavailable' : stale ? 'delayed' : 'healthy',
      detections: this.rows.length,
      fetchedAt: this.fetchedAt,
      lastAttemptAt: this.lastAttemptAt,
      consecutiveFailures: this.failures,
      pollIntervalMs: HOTSPOTS_TICK_MS,
      error: this.error,
      skipped: this.skipped,
      industrial: this.industrial,
    };
  }
}

/**
 * The query string of /v1/hotspots: `bbox=minLon,minLat,maxLon,maxLat`, or
 * `lat`, `lon` and `km` (at most 100), with `hours` (1-72, default 24) and
 * `max` (1-1000, default 400). Returns `{ error }` when it does not add up.
 */
export function hotspotQuery(params) {
  const hours = params.has('hours') ? Number(params.get('hours')) : 24;
  if (!Number.isFinite(hours) || hours < 1 || hours > KEEP_HOURS) return { error: 'Invalid hours' };
  const max = params.has('max') ? Number(params.get('max')) : 400;
  if (!Number.isInteger(max) || max < 1 || max > 1000) return { error: 'Invalid max' };
  if (params.has('bbox')) {
    const b = String(params.get('bbox')).split(',').map(Number);
    if (
      b.length !== 4 ||
      b.some((n) => !Number.isFinite(n)) ||
      b[0] >= b[2] ||
      b[1] >= b[3] ||
      Math.abs(b[1]) > 90 ||
      Math.abs(b[3]) > 90 ||
      Math.abs(b[0]) > 180 ||
      Math.abs(b[2]) > 180
    )
      return { error: 'Invalid bbox' };
    return { bbox: b, hours, max };
  }
  if (params.has('lat') || params.has('lon')) {
    const lat = Number(params.get('lat') ?? NaN);
    const lon = Number(params.get('lon') ?? NaN);
    const radius = params.has('km') ? Number(params.get('km')) : 20;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
      return { error: 'Invalid lat or lon' };
    if (!Number.isFinite(radius) || radius <= 0 || radius > 100) return { error: 'Invalid km' };
    return { near: { lat, lon, km: radius }, hours, max };
  }
  return { hours, max };
}
