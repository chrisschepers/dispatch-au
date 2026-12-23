/**
 * Roads closed in Tasmania (23-12-2026, wish Chris). There is no keyed API
 * as in the other states: Tasmania Police keeps a list of emergency closures
 * on its Community Alerts page, in words only. The shape of each road comes
 * from the LIST Transport Segments (State of Tasmania, CC BY 3.0 AU), so the
 * closed stretch can be drawn on the map.
 *
 * A closure that cannot be placed with certainty is left out, never guessed:
 * there are, for example, two roads called Prossers Road.
 */
import { distanceKm } from "./places.mjs";

export const TAS_POLICE_URL = "https://www.police.tas.gov.au/community-alerts/";
const SEGMENTS =
  "https://services.thelist.tas.gov.au/arcgis/rest/services/Public/OpenDataWFS/MapServer/42/query";
const KEEP_MS = 7 * 86_400_000;
const KEEP_NONE_MS = 6 * 3_600_000;
const JUNCTION_KM = 0.15;
const GAP_KM = 0.2;
/** Longer than this without known ends: a point, not a line. */
const MAX_WHOLE_KM = 25;

const ENTITIES = { amp: "&", nbsp: " ", quot: '"', apos: "'", lt: "<", gt: ">" };
const text = (h) =>
  String(h ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => {
      const c = parseInt(n, x ? 16 : 10);
      return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : " ";
    })
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);

/** The list on the page. Throws when the page no longer has the list. */
export function parseTasClosures(html) {
  if (!/class="road-closures\b/.test(html))
    throw Error("Road list missing on the Tasmania Police page");
  return String(html)
    .split(/class="accordion-item road-accordion__item"/)
    .slice(1, 301)
    .map((block) => {
      const fields = {};
      for (const m of block.matchAll(
        /road-accordion-content__label">([\s\S]*?)<\/span>[\s\S]*?road-accordion-content__value">([\s\S]*?)<\/span>/g,
      ))
        fields[text(m[1]).replace(/:$/, "").toLowerCase()] = text(m[2]);
      const head = text(
        /road-accordion__title">([\s\S]*?)<\/div>/.exec(block)?.[1],
      );
      return {
        name: head.replace(/\s+[–-]\s+[^–]*$/, ""),
        status: fields.status ?? "",
        location: fields["affected location"] ?? "",
        reason: fields.reason ?? "",
        reviewed: fields["date reviewed"] ?? "",
      };
    });
}

const TYPES = {
  rd: "Road",
  hwy: "Highway",
  st: "Street",
  dr: "Drive",
  ave: "Avenue",
  ln: "Lane",
};
const ROAD =
  /\b((?:[A-Z][A-Za-z']*\s+){1,4}?)(Road|Rd|Highway|Hwy|Street|St|Drive|Dr|Avenue|Ave|Lane|Ln|Track|Esplanade|Parade|Way)\b/g;

/** Every road named in a text, written out in full. */
export function roadNames(s) {
  return [...String(s ?? "").matchAll(ROAD)].map(
    (m) =>
      `${m[1].trim().replace(/\s+/g, " ")} ${TYPES[m[2].toLowerCase()] ?? m[2]}`,
  );
}

/** Which road is closed, and the roads that mark the ends of the stretch. */
export function stretchOf(c) {
  const inPlace = roadNames(c.location);
  const main = roadNames(c.name)[0] ?? inPlace[0] ?? null;
  // "Five Mile Jim Road to Wingaroo": the last word stands for a road too.
  const loose = /\b(?:to|and)\s+((?:[A-Z][A-Za-z']*\s*){1,3})[.,]?$/.exec(
    c.location ?? "",
  )?.[1];
  if (loose && !roadNames(loose).length) inPlace.push(`${loose.trim()} Road`);
  return { main, ends: [...new Set(inPlace.filter((n) => n !== main))] };
}

function edits(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = row;
  }
  return prev[b.length];
}

/** The one name at most two letters off (the list has typing errors), or null. */
export function closestName(name, names) {
  const scored = [...new Set(names)]
    .map((n) => [edits(name.toUpperCase(), n.toUpperCase()), n])
    .filter(([d]) => d <= 2)
    .sort((a, b) => a[0] - b[0]);
  if (!scored.length || scored[0][0] === scored[1]?.[0]) return null;
  return scored[0][1];
}

const key = (p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

/** The road as a graph of its own points, split into connected parts. */
function graphOf(lines) {
  const pts = new Map();
  const near = new Map();
  const link = (a, b) => {
    const [ka, kb] = [key(a), key(b)];
    if (ka === kb) return;
    const km = distanceKm(a, b);
    near.get(ka).push([kb, km]);
    near.get(kb).push([ka, km]);
  };
  for (const l of lines)
    for (const p of l)
      if (!pts.has(key(p))) {
        pts.set(key(p), p);
        near.set(key(p), []);
      }
  for (const l of lines) for (let i = 1; i < l.length; i++) link(l[i - 1], l[i]);
  // A bridge or roundabout with its own name leaves a small gap.
  const tips = lines.flatMap((l) => [l[0], l.at(-1)]);
  for (let i = 0; i < tips.length; i++)
    for (let j = i + 1; j < tips.length; j++)
      if (distanceKm(tips[i], tips[j]) <= GAP_KM) link(tips[i], tips[j]);
  const parts = [];
  const seen = new Set();
  for (const start of pts.keys()) {
    if (seen.has(start)) continue;
    const part = [];
    const todo = [start];
    seen.add(start);
    while (todo.length) {
      const k = todo.pop();
      part.push(k);
      for (const [n] of near.get(k))
        if (!seen.has(n)) {
          seen.add(n);
          todo.push(n);
        }
    }
    parts.push(part);
  }
  return { pts, near, parts };
}

/** Distances along the road from one point (binary heap Dijkstra). */
function walk({ near }, from) {
  const dist = new Map([[from, 0]]);
  const back = new Map();
  const heap = [[0, from]];
  const swap = (i, j) => ([heap[i], heap[j]] = [heap[j], heap[i]]);
  while (heap.length) {
    const [d, k] = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let m = i;
        for (const c of [2 * i + 1, 2 * i + 2])
          if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
        if (m === i) break;
        swap(i, m);
        i = m;
      }
    }
    if (d > dist.get(k)) continue;
    for (const [n, km] of near.get(k)) {
      const t = d + km;
      if (t >= (dist.get(n) ?? Infinity)) continue;
      dist.set(n, t);
      back.set(n, k);
      heap.push([t, n]);
      for (let i = heap.length - 1; i > 0; ) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        swap(i, up);
        i = up;
      }
    }
  }
  return { dist, back };
}

function pathTo(g, { back }, to) {
  const out = [];
  for (let k = to; k; k = back.get(k)) out.push(g.pts.get(k));
  return out.reverse();
}

const farthest = ({ dist }) =>
  [...dist].reduce((a, b) => (b[1] > a[1] ? b : a));

/**
 * The closed stretch as [lat, lon] points: between two side roads when both
 * are found, else the whole road; one point when only one end of a long road
 * is known; null when the place is not certain.
 */
export function locate(lines, ends) {
  if (!lines.length) return null;
  const g = graphOf(lines);
  const partOf = new Map();
  g.parts.forEach((part, i) => part.forEach((k) => partOf.set(k, i)));
  // Per side road: the nearest point on each part it touches.
  const junctions = ends
    .map((cross) => {
      const best = new Map();
      const cp = cross.flat();
      for (const [k, p] of g.pts)
        for (const c of cp) {
          if (Math.abs(c[0] - p[0]) > 0.002 || Math.abs(c[1] - p[1]) > 0.003)
            continue;
          const km = distanceKm(p, c);
          const i = partOf.get(k);
          if (km <= JUNCTION_KM && km < (best.get(i)?.km ?? Infinity))
            best.set(i, { k, km });
        }
      return best;
    })
    .filter((b) => b.size);
  let line = null;
  let shortest = Infinity;
  for (let a = 0; a < junctions.length; a++)
    for (let b = a + 1; b < junctions.length; b++)
      for (const [part, { k }] of junctions[a]) {
        const to = junctions[b].get(part)?.k;
        if (!to || to === k) continue;
        const w = walk(g, k);
        if (w.dist.get(to) < shortest) {
          shortest = w.dist.get(to);
          line = pathTo(g, w, to);
        }
      }
  if (line) return line;
  const touched = [...new Set(junctions.flatMap((j) => [...j.keys()]))];
  if (touched.length > 1) return null;
  let part = touched[0];
  if (part === undefined) {
    // No side road to go by: certain only when the road is in one place.
    const all = [...g.pts.values()];
    if (all.some((p) => distanceKm(p, all[0]) > MAX_WHOLE_KM)) return null;
    part = g.parts.reduce(
      (best, p, i) => (p.length > g.parts[best].length ? i : best),
      0,
    );
    const main = g.parts[part].map((k) => g.pts.get(k));
    const apart = g.parts.some(
      (p, i) =>
        i !== part &&
        !p.some((k) => main.some((m) => distanceKm(m, g.pts.get(k)) < 2)),
    );
    if (apart) return null;
  }
  const [end] = farthest(walk(g, g.parts[part][0]));
  const w = walk(g, end);
  const [other, km] = farthest(w);
  if (km > MAX_WHOLE_KM)
    return junctions.length ? [g.pts.get(junctions[0].get(part).k)] : null;
  return pathTo(g, w, other);
}

export class TasRoads {
  constructor({ fetcher = fetch, now = () => Date.now() } = {}) {
    this.fetcher = fetcher;
    this.now = now;
    this.cache = new Map();
  }

  async #query(params) {
    const q = new URLSearchParams({ f: "geojson", outSR: "4326", ...params });
    const res = await this.fetcher(`${SEGMENTS}?${q}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Dispatch/0.1 (public incident feed)",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw Error(`LIST HTTP ${res.status}`);
    const d = await res.json();
    if (!Array.isArray(d?.features)) throw Error("LIST gave no features");
    return d.features;
  }

  async #exact(name) {
    const n = name.toUpperCase().replace(/'/g, "''");
    const features = await this.#query({
      where: `(UPPER(PRI_NAME)='${n}' OR UPPER(SEC_NAME)='${n}') AND TRANS_TYPE='Road'`,
      outFields: "PRI_NAME",
      geometryPrecision: "6",
    });
    return features
      .flatMap((f) =>
        f.geometry?.type === "LineString"
          ? [f.geometry.coordinates]
          : f.geometry?.type === "MultiLineString"
            ? f.geometry.coordinates
            : [],
      )
      .map((l) => l.map(([lon, lat]) => [lat, lon]))
      .filter((l) => l.length > 1);
  }

  /** The segments of a road by name; [] when the state has no such road. */
  async lines(name) {
    const hit = this.cache.get(name);
    if (hit && hit.until > this.now()) return hit.lines;
    let lines = await this.#exact(name);
    let real = name;
    if (!lines.length && name.length >= 10) {
      const type = name.split(" ").at(-1).toUpperCase();
      const start = name.slice(0, 2).toUpperCase().replace(/'/g, "''");
      const names = await this.#query({
        where: `UPPER(PRI_NAME) LIKE '${start}% ${type}'`,
        outFields: "PRI_NAME",
        returnDistinctValues: "true",
        returnGeometry: "false",
      });
      real =
        closestName(
          name,
          names.map((f) => f.properties?.PRI_NAME).filter(Boolean),
        ) ?? name;
      if (real !== name) lines = await this.#exact(real);
    }
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(name, {
      name: real,
      lines,
      until: this.now() + (lines.length ? KEEP_MS : KEEP_NONE_MS),
    });
    return lines;
  }

  /** Closures with the road name and its points; what cannot be placed is out. */
  async place(closures) {
    const out = [];
    for (const c of closures) {
      const { main, ends } = stretchOf(c);
      try {
        const lines = main ? await this.lines(main) : [];
        const cross = [];
        for (const e of ends.slice(0, 4)) cross.push(await this.lines(e));
        const points = locate(lines, cross);
        if (points) out.push({ ...c, road: this.cache.get(main)?.name ?? main, points });
        else
          console.warn(
            JSON.stringify({ roads: "tas", unplaced: c.name, at: c.location }),
          );
      } catch (e) {
        console.warn(
          JSON.stringify({ roads: "tas", road: main, error: String(e?.message ?? e).slice(0, 160) }),
        );
      }
    }
    return out;
  }
}
