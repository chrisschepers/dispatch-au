/**
 * Wind at a fire (23-12-2026, wish Chris): the forecast for the next 24
 * hours, for one place (an incident) and for the fires on the map.
 *
 * Source: MET Norway Locationforecast 2.0 (outside the Nordics that is the
 * ECMWF model at ±9 km), NLOD 2.0 / CC BY 4.0, commercial use allowed. Its
 * terms, and how they are kept here:
 *  - every request names the app and a way to reach its maker: MET_USER_AGENT.
 *    Without it the service is off, so nobody runs it unidentified;
 *  - no repeat before `Expires`, then with If-Modified-Since;
 *  - well under 20 requests a second: at most CONCURRENT at a time, and at
 *    most MAX_NEW places per ten minutes;
 *  - phones ask us, never MET Norway, and places are rounded to 0.1 degree.
 *
 * There are no gusts for Australia in this source, so none are shown.
 */
import { distanceKm } from "./places.mjs";

const HOURS = 25;
const MIN_KEEP_MS = 30 * 60_000;
const RETRY_MS = 5 * 60_000;
const MAX_CELLS = 2000;
const MAX_NEW = 300;
const WINDOW_MS = 10 * 60_000;
const CONCURRENT = 4;
const MAX_FIRES = 40;

export const windSource = {
  url: "https://api.met.no/weatherapi/locationforecast/2.0/compact",
  attribution: "Based on data from MET Norway, CC BY 4.0.",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
};

export const windOn = (env = process.env) =>
  !!env.MET_USER_AGENT?.trim() &&
  !/^(off|false|0)$/i.test(env.WIND_ENABLED ?? "");

export const inAustralia = (lat, lon) =>
  lat >= -44.5 && lat <= -9 && lon >= 112 && lon <= 154.5;

/** Hourly [time, from°, km/h] rows; the six-hourly tail is left out. */
export function parseForecast(raw) {
  const rows = [];
  for (const t of raw?.properties?.timeseries ?? []) {
    const at = Date.parse(t?.time ?? "");
    const d = t?.data?.instant?.details ?? {};
    if (
      !Number.isFinite(at) ||
      !Number.isFinite(d.wind_speed) ||
      !Number.isFinite(d.wind_from_direction)
    )
      continue;
    if (rows.length && at - rows.at(-1).at !== 3_600_000) break;
    rows.push({
      at,
      from: Math.round(d.wind_from_direction) % 360,
      kmh: Math.round(d.wind_speed * 3.6),
    });
  }
  if (!rows.length) throw Error("No wind in the forecast");
  return rows;
}

/** From this hour on, at most 25 hours; null when the forecast has run out. */
export function hoursFrom(rows, now) {
  const i = rows.findLastIndex((r) => r.at <= now);
  const first = i < 0 ? 0 : i;
  if (now - rows[first].at >= 3_600_000 || rows[first].at - now > 3_600_000)
    return null;
  return rows.slice(first, first + HOURS);
}

/**
 * The fires that get an arrow in this part of the map: warnings first, and
 * never two within a tenth of its width (one arrow says enough there).
 */
export function pickFires(fires, [west, south, east, north]) {
  const gap = Math.max(5, (east - west) * 9);
  const out = [];
  for (const f of [...fires].sort((a, b) => (b.warning ? 1 : 0) - (a.warning ? 1 : 0))) {
    const [lat, lon] = f.point;
    if (lat < south || lat > north || lon < west || lon > east) continue;
    if (out.some((o) => distanceKm(o.point, f.point) < gap)) continue;
    out.push(f);
    if (out.length >= MAX_FIRES) break;
  }
  return out;
}

export class WindService {
  constructor({
    userAgent = process.env.MET_USER_AGENT ?? "",
    fires = () => [],
    fetcher = fetch,
    now = () => Date.now(),
  } = {}) {
    this.userAgent = userAgent;
    this.fires = fires;
    this.fetcher = fetcher;
    this.now = now;
    this.cells = new Map();
    this.busy = 0;
    this.queue = [];
    this.windowAt = 0;
    this.asked = 0;
    this.pausedUntil = 0;
    this.error = null;
    this.fireList = { at: -Infinity, list: [] };
  }

  async #slot(run) {
    if (this.busy >= CONCURRENT) await new Promise((r) => this.queue.push(r));
    else this.busy++;
    try {
      return await run();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.busy--;
    }
  }

  #mayAsk() {
    const now = this.now();
    if (now < this.pausedUntil) return false;
    if (now - this.windowAt > WINDOW_MS) {
      this.windowAt = now;
      this.asked = 0;
    }
    return this.asked++ < MAX_NEW;
  }

  async #fetchCell(cell, lat, lon) {
    try {
      const res = await this.fetcher(
        `${windSource.url}?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": this.userAgent,
            ...(cell.modified ? { "If-Modified-Since": cell.modified } : {}),
          },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (res.status !== 304) {
        // Asked to slow down, or refused: leave them alone for a while.
        if (res.status === 429 || res.status === 403)
          this.pausedUntil = this.now() + 30 * 60_000;
        if (!res.ok) throw Error(`HTTP ${res.status}`);
        cell.rows = parseForecast(await res.json());
        cell.modified = res.headers.get("last-modified");
      }
      const expires = Date.parse(res.headers.get("expires") ?? "");
      cell.until = Math.max(
        this.now() + MIN_KEEP_MS,
        Number.isFinite(expires) ? expires : 0,
      );
      this.error = null;
    } catch (e) {
      cell.until = this.now() + RETRY_MS;
      this.error = String(e?.message ?? e).slice(0, 120);
      console.warn(JSON.stringify({ wind: "failed", error: this.error }));
    }
  }

  /** The hours at a place, or null when there is no forecast. */
  async at(lat, lon) {
    const [la, lo] = [Math.round(lat * 10) / 10, Math.round(lon * 10) / 10];
    const key = `${la},${lo}`;
    let cell = this.cells.get(key);
    if (!cell) {
      cell = { rows: null, until: 0, modified: null, pending: null };
      if (this.cells.size >= MAX_CELLS)
        this.cells.delete(this.cells.keys().next().value);
      this.cells.set(key, cell);
    }
    if (!cell.pending && this.now() >= cell.until && this.#mayAsk())
      cell.pending = this.#slot(() => this.#fetchCell(cell, la, lo)).finally(
        () => {
          cell.pending = null;
        },
      );
    if (cell.pending) await cell.pending;
    return cell.rows && hoursFrom(cell.rows, this.now());
  }

  #answer(extra) {
    return {
      enabled: true,
      ...extra,
      source: windSource.attribution,
      licenseUrl: windSource.licenseUrl,
    };
  }

  async place(lat, lon) {
    return this.#answer({ wind: wire(await this.at(lat, lon)) });
  }

  async map(bbox) {
    if (this.now() - this.fireList.at > 60_000)
      this.fireList = { at: this.now(), list: this.fires() };
    const picked = pickFires(this.fireList.list, bbox);
    const winds = await Promise.all(
      picked.map(async (f) => ({
        id: f.id,
        lat: f.point[0],
        lon: f.point[1],
        wind: wire(await this.at(...f.point)),
      })),
    );
    return this.#answer({ fires: winds.filter((w) => w.wind) });
  }

  status() {
    return { places: this.cells.size, error: this.error };
  }
}

/** Short on the wire: when it starts, and per hour where from and how hard. */
const wire = (rows) =>
  rows && {
    start: new Date(rows[0].at).toISOString(),
    hours: rows.map((r) => [r.from, r.kmh]),
  };
