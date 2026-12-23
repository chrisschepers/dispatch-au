/**
 * Roads closed by fire, flood and crashes (05-12-2026, wish Chris: what NDW
 * is for the Dutch app, the state road agencies are for this one; in
 * Australia a road closed by a bushfire or a flood matters most).
 *
 * Read from the same three keyed APIs as the crash sources in
 * source-config.mjs (Live Traffic NSW, QLDTraffic, Victorian unplanned road
 * disruptions). Kept in memory only: every round replaces the last. Off
 * until the key of a state is set, and `ROADS_ENABLED=off` turns it all off.
 *
 * Only what closes or blocks something, or what the agency itself files
 * under fire or flood: a pothole or planned roadworks is no emergency.
 *
 * ⚠ The NSW fire and flood layers and the Victorian feed were written from
 * the published API descriptions and the incident layer's shape (same
 * schema); check them against a live answer once a key is in.
 */
import { distanceKm } from "./places.mjs";
import { TAS_POLICE_URL, TasRoads, parseTasClosures } from "./roads-tas.mjs";

export const ROADS_TICK_MS = 5 * 60_000;
const STALE_MS = 20 * 60_000;
const MAX_LINE = 40;

const clean = (v, max = 300) =>
  typeof v === "string" || typeof v === "number"
    ? String(v).replace(/\s+/g, " ").trim().slice(0, max)
    : "";
const list = (v) => (Array.isArray(v) ? v : []);
const titleCase = (v) =>
  clean(v)
    .toLowerCase()
    .replace(/\b([a-z])/g, (x) => x.toUpperCase());
const iso = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v ?? "");
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

/** 'fire', 'flood', 'crash' or 'other', from whatever words the agency used. */
export function causeOf(text) {
  const t = String(text ?? "");
  // "Road closed … due to vehicle fire": the reason the agency gives wins
  // over the type field (05-12 live: a car fire at Inverleigh came out as a
  // flood).
  const due = /\bdue to ([^.;]+)/i.exec(t)?.[1];
  if (due) {
    const c = causeOfWords(due);
    if (c !== "other") return c;
  }
  return causeOfWords(t);
}

function causeOfWords(t) {
  // A burning car is a road incident, not a bushfire.
  if (/\b(?:vehicle|car|truck|bus|caravan) fire\b/i.test(t)) return "crash";
  if (/flood|water over|inundat|washed out|wash ?out/i.test(t)) return "flood";
  // "Fire access track closed" is about the track, not a fire.
  const words = t.replace(
    /fire (?:access )?(?:track|trail)s?|fire ?breaks?/gi,
    " ",
  );
  if (/fire|smoke|burn/i.test(words)) return "fire";
  if (/crash|collision|accident|rollover|mva/i.test(t)) return "crash";
  return "other";
}

const LONG_MS = 14 * 86_400_000;
const LONG_WORDS =
  /indefinitely|until further notice|(?:flood|bridge|road|storm|fire) damage|landslip|washed away|long[- ]term/i;

/**
 * Closed for weeks already, or for good (damage, landslip): still a closed
 * road on the map, but not news under a warning of today (05-12 live: 115 of
 * 167 Victorian flood closures were older than a month).
 */
export function isLongTerm(r, now = Date.now()) {
  // Tasmania gives no start, only the day the closure was last reviewed.
  const started = Date.parse(r.started ?? r.reviewed ?? "");
  return (
    (Number.isFinite(started) && now - started > LONG_MS) ||
    LONG_WORDS.test(r.title ?? "")
  );
}

/** 'road' (closed), 'lanes' (some lanes closed or blocked) or null. */
export function closureOf(text) {
  const t = String(text ?? "");
  if (
    /road closed|closed (?:in )?both directions|all lanes (?:closed|blocked)|carriageway closed|^closed$|\bclosure\b/i.test(
      t,
    )
  )
    return "road";
  if (
    /lanes? (?:closed|blocked)|(?:left|right|centre|middle) lane|lane closure|contraflow/i.test(
      t,
    )
  )
    return "lanes";
  return null;
}

/** [lat, lon] points of a GeoJSON geometry, at most MAX_LINE. */
function pointsOf(g) {
  const out = [];
  const add = (c) => {
    if (
      Array.isArray(c) &&
      Number.isFinite(c[0]) &&
      Number.isFinite(c[1]) &&
      Math.abs(c[1]) <= 90
    )
      out.push([c[1], c[0]]);
  };
  const walk = (x) => {
    if (!x) return;
    if (x.type === "Point") add(x.coordinates);
    else if (x.type === "LineString" || x.type === "MultiPoint")
      list(x.coordinates).forEach(add);
    else if (x.type === "MultiLineString")
      list(x.coordinates).forEach((l) => list(l).forEach(add));
    else if (x.type === "GeometryCollection") list(x.geometries).forEach(walk);
  };
  walk(g);
  if (out.length <= MAX_LINE) return out;
  const step = out.length / MAX_LINE;
  return Array.from({ length: MAX_LINE }, (_, i) =>
    i === MAX_LINE - 1 ? out.at(-1) : out[Math.floor(i * step)],
  );
}

function item(region, source, id, g, fields) {
  const pts = pointsOf(g);
  if (!id || !pts.length) return null;
  return {
    id: `${region}:road:${id}`,
    region,
    source,
    lat: pts[0][0],
    lon: pts[0][1],
    line: pts.length > 1 ? pts : null,
    ...fields,
  };
}

/** Keep it: something is closed or blocked, or it is a fire or a flood. */
const PLANNED =
  /\bplanned\b|special event|sporting|golf|festival|concert|parade|road ?works|maintenance|construction|market/i;
const worth = (x) =>
  !!x &&
  !(x.cause === "other" && PLANNED.test(x.title ?? "")) &&
  !!(x.closure || x.cause === "fire" || x.cause === "flood");

/**
 * Live Traffic NSW hazards (incident, fire or flood layer; one schema).
 * `layer` is the cause the layer itself stands for, or null.
 */
export function roadsFromLiveTraffic(raw, layer = null) {
  const out = [];
  for (const f of list(raw?.features)) {
    const p = f?.properties ?? {};
    if (p.ended === true) continue;
    const road = list(p.roads)[0] ?? {};
    const lanes = list(road.impactedLanes);
    const words = [
      p.mainCategory,
      p.displayName,
      p.headline,
      p.subCategoryA,
      p.adviceA,
      p.adviceB,
      p.adviceC,
      p.otherAdvice,
      ...lanes.map((l) => `${l.extent} ${l.description}`),
    ]
      .map((x) => clean(x))
      .join(" | ");
    const cause =
      layer ?? causeOf(`${p.mainCategory} ${p.displayName} ${p.headline}`);
    const closure =
      closureOf(lanes.map((l) => l.extent).join(" | ")) ?? closureOf(words);
    const lane = lanes.find((l) => /closed|blocked/i.test(l.extent ?? ""));
    const r = item(
      "nsw",
      "Live Traffic NSW",
      `lt-${clean(f?.id ?? p.id, 40)}`,
      f?.geometry,
      {
        cause,
        closure,
        title: clean(p.headline) || clean(p.displayName) || "Road incident",
        road: clean(road.mainStreet) || null,
        place: titleCase(road.suburb) || null,
        direction: clean(lane?.affectedDirection) || null,
        lanes:
          lane && Number(lane.closedLanes) > 0
            ? `${lane.closedLanes} of ${clean(lane.numberOfLanes) || "?"} lanes closed`
            : null,
        advice: [p.adviceA, p.adviceB, p.otherAdvice]
          .map((x) => clean(x))
          .filter(Boolean),
        delay: clean(p.expectedDelay) || clean(road.delay) || null,
        diversion:
          list(p.diversions).length > 0 || /divert|detour/i.test(words),
        started: iso(p.created),
        updated: iso(p.lastUpdated),
        url: "https://www.livetraffic.com/",
      },
    );
    if (worth(r)) out.push(r);
  }
  return out;
}

/** QLDTraffic /v2/events: floods, fires (hazards), crashes and closures. */
export function roadsFromQLDTraffic(raw) {
  const out = [];
  for (const f of list(raw?.features)) {
    const p = f?.properties ?? {};
    if (p.status === "Reopened" || p.status === "Cancelled") continue;
    if (
      /transport for nsw/i.test(
        `${p.source?.provided_by ?? ""} ${p.source?.provided_by_url ?? ""}`,
      )
    )
      continue;
    const type = clean(p.event_type);
    // Planned work and events are not emergencies, whatever they close.
    if (/roadworks|special event|congestion/i.test(type)) continue;
    const words = `${type} ${p.event_subtype ?? ""} ${p.event_due_to ?? ""} ${p.description ?? ""}`;
    const impact = `${p.impact?.impact_type ?? ""} ${p.impact?.impact_subtype ?? ""}`;
    const road = p.road_summary ?? {};
    const r = item("qld", "QLDTraffic", `qt-${clean(p.id, 40)}`, f?.geometry, {
      cause: /flooding/i.test(type) ? "flood" : causeOf(words),
      closure: closureOf(impact),
      title: clean(p.description) || clean(type) || "Road incident",
      road: clean(road.road_name) || null,
      place: titleCase(road.locality) || null,
      direction: clean(p.impact?.direction) || null,
      lanes: /lane/i.test(impact)
        ? clean(p.impact?.impact_subtype || p.impact?.impact_type)
        : null,
      advice: [p.advice, p.information].map((x) => clean(x)).filter(Boolean),
      delay:
        clean(p.impact?.delay) && !/no delays/i.test(p.impact.delay)
          ? clean(p.impact.delay)
          : null,
      diversion: /divert|detour/i.test(
        `${p.advice ?? ""} ${p.information ?? ""}`,
      ),
      started: iso(p.duration?.start) || iso(p.published),
      updated: iso(p.last_updated),
      url: "https://qldtraffic.qld.gov.au/",
    });
    if (worth(r)) out.push(r);
  }
  return out;
}

/** Victorian unplanned road disruptions v3: one record per closed stretch. */
export function roadsFromVicRoads(raw) {
  const out = [];
  for (const f of list(raw?.data?.features)) {
    const p = f?.properties ?? {};
    if (["Inactive", "Reopened"].includes(p.eventLocationStatus)) continue;
    const impact = `${p.impact?.impactType ?? ""} ${p.roadAccessType ?? ""}`;
    const ref = p.reference ?? {};
    const r = item(
      "vic",
      "VicTraffic",
      `vr-${clean(p.impactId || p.eventId || p.id, 60)}`,
      f?.geometry,
      {
        cause: causeOf(
          `${p.eventType} ${p.eventSubType} ${p.description ?? ""}`,
        ),
        closure: closureOf(impact),
        title: clean(p.description) || clean(p.eventSubType) || "Road incident",
        road:
          clean(p.closedRoadName || p.declaredRoadName || ref.localRoadName) ||
          null,
        place: titleCase(ref.startIntersectionLocality) || null,
        direction: clean(p.impact?.direction) || null,
        lanes:
          Number(p.numberLanesImpacted) > 0
            ? `${Number(p.numberLanesImpacted)} lane(s) closed`
            : null,
        advice: [],
        delay: null,
        diversion: /divert|detour/i.test(p.description ?? ""),
        started: iso(p.created),
        updated: iso(p.lastUpdated),
        url: "https://traffic.transport.vic.gov.au/",
      },
    );
    if (worth(r)) out.push(r);
  }
  return out;
}

/**
 * Tasmania Police, emergency closures (roads-tas.mjs): "No Access", or
 * "Authorised Access" when only locals may pass. Other states of a road
 * (open, caution) are no closure.
 */
export async function roadsFromTasPolice(html, geometry) {
  const closed = parseTasClosures(html).filter((c) =>
    /no access|authori[sz]ed access|closed/i.test(c.status),
  );
  const out = [];
  for (const c of await geometry.place(closed)) {
    const local = /authori[sz]ed access/i.test(c.status);
    const same = (a, b) => distanceKm(a, b) <= 0.5;
    const r = item(
      "tas",
      "Tasmania Police",
      `tp-${`${c.road} ${c.location}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 80)}`,
      {
        type: c.points.length > 1 ? "LineString" : "Point",
        coordinates:
          c.points.length > 1
            ? c.points.map(([lat, lon]) => [lon, lat])
            : [c.points[0][1], c.points[0][0]],
      },
      {
        cause: causeOf(c.reason),
        closure: "road",
        title: clean([c.location, c.reason].filter(Boolean).join(". ")),
        road: c.road,
        place: null,
        direction: null,
        lanes: null,
        advice: [c.location, c.reason].map((x) => clean(x)).filter(Boolean),
        delay: local ? "local access only" : null,
        diversion: false,
        started: null,
        reviewed: iso(`${c.reviewed} UTC`),
        updated: iso(`${c.reviewed} UTC`),
        url: TAS_POLICE_URL,
      },
    );
    // The page sometimes lists one stretch twice.
    const twice =
      r &&
      out.some((o) => {
        if (o.road !== r.road || !o.line || !r.line) return false;
        const [a, b, x, y] = [o.line[0], o.line.at(-1), r.line[0], r.line.at(-1)];
        return (same(a, x) && same(b, y)) || (same(a, y) && same(b, x));
      });
    if (!twice && worth(r)) out.push(r);
  }
  return out;
}

const NSW = "https://api.transport.nsw.gov.au/v1/live/hazards";
export const roadSources = {
  "nsw-incident": {
    key: "LIVETRAFFIC_API_KEY",
    url: () => `${NSW}/incident/open`,
    headers: (env) => ({ Authorization: `apikey ${env.LIVETRAFFIC_API_KEY}` }),
    parse: (raw) => roadsFromLiveTraffic(raw),
  },
  "nsw-fire": {
    key: "LIVETRAFFIC_API_KEY",
    url: () => `${NSW}/fire/open`,
    headers: (env) => ({ Authorization: `apikey ${env.LIVETRAFFIC_API_KEY}` }),
    parse: (raw) => roadsFromLiveTraffic(raw, "fire"),
  },
  "nsw-flood": {
    key: "LIVETRAFFIC_API_KEY",
    url: () => `${NSW}/flood/open`,
    headers: (env) => ({ Authorization: `apikey ${env.LIVETRAFFIC_API_KEY}` }),
    parse: (raw) => roadsFromLiveTraffic(raw, "flood"),
  },
  qld: {
    key: "QLDTRAFFIC_API_KEY",
    url: (env) =>
      `https://api.qldtraffic.qld.gov.au/v2/events?apikey=${encodeURIComponent(env.QLDTRAFFIC_API_KEY)}`,
    headers: () => ({}),
    parse: roadsFromQLDTraffic,
  },
  vic: {
    key: "VIC_ROADS_API_KEY",
    url: () =>
      "https://api.opendata.transport.vic.gov.au/api/opendata/roads/disruptions/unplanned/v3?page=1&limit=1000",
    headers: (env) => ({ KeyId: env.VIC_ROADS_API_KEY }),
    parse: roadsFromVicRoads,
  },
  // No key: a public page. `TAS_ROADS=off` turns it off.
  tas: {
    on: (env) => !/^(off|false|0)$/i.test(env.TAS_ROADS ?? ""),
    url: () => TAS_POLICE_URL,
    headers: () => ({ Accept: "text/html" }),
    read: (res) => res.text(),
    parse: (html, svc) => roadsFromTasPolice(html, svc.tas),
  },
};

/** Which road sources are on: they have their key, or need none. */
export function roadSourcesOn(env = process.env) {
  if (/^(off|false|0)$/i.test(env.ROADS_ENABLED ?? "")) return [];
  return Object.keys(roadSources).filter((k) =>
    roadSources[k].on ? roadSources[k].on(env) : !!env[roadSources[k].key],
  );
}

/** How far a road may be from an incident to belong to it, in km. */
const REACH = { fire: 25, flood: 25, crash: 1 };

/**
 * The roads that belong to an incident of this kind at this point: closures
 * by fire around a fire (25 km), by flood around a flood or storm (25 km),
 * and the crash itself on the road (1 km). Nearest first, at most 10.
 */
export function roadsNear(roads, { lat, lon, kind }, now = Date.now()) {
  const cause = kind === "storm" ? "flood" : kind;
  const reach = REACH[cause];
  if (!reach) return [];
  return roads
    .filter((r) => r.cause === cause && !(r.longTerm ?? isLongTerm(r, now)))
    .map((r) => {
      const pts = r.line ?? [[r.lat, r.lon]];
      const km = Math.min(...pts.map((p) => distanceKm([lat, lon], p)));
      return { ...r, km: Math.round(km * 10) / 10 };
    })
    .filter((r) => r.km <= reach)
    .sort((a, b) => a.km - b.km)
    .slice(0, 10);
}

export class RoadService {
  constructor({
    env = process.env,
    fetcher = fetch,
    now = () => Date.now(),
    keys = roadSourcesOn(env),
  } = {}) {
    this.env = env;
    this.fetcher = fetcher;
    this.now = now;
    this.tas = new TasRoads({ fetcher, now });
    this.state = new Map(
      keys.map((k) => [k, { roads: [], fetchedAt: null, error: null }]),
    );
  }

  /** Read every source once. Never throws; a failed source keeps its last answer. */
  async refresh() {
    await Promise.all(
      [...this.state.keys()].map(async (k) => {
        const s = this.state.get(k);
        const src = roadSources[k];
        try {
          const res = await this.fetcher(src.url(this.env), {
            headers: {
              Accept: "application/json",
              "User-Agent": "Dispatch/0.1 (public incident feed)",
              ...src.headers(this.env),
            },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) throw Error(`HTTP ${res.status}`);
          s.roads = await src.parse(
            await (src.read ? src.read(res) : res.json()),
            this,
          );
          s.fetchedAt = new Date(this.now()).toISOString();
          s.error = null;
        } catch (e) {
          s.error = String(e?.message ?? e).slice(0, 160);
          console.warn(JSON.stringify({ roads: k, error: s.error }));
        }
      }),
    );
  }

  /** Every fresh road, optionally of one state. */
  all(region = null) {
    const out = [];
    for (const s of this.state.values()) {
      if (!s.fetchedAt || this.now() - Date.parse(s.fetchedAt) > STALE_MS)
        continue;
      for (const r of s.roads)
        if (!region || r.region === region)
          out.push({ ...r, longTerm: isLongTerm(r, this.now()) });
    }
    return out;
  }

  near(q) {
    return roadsNear(this.all(), q, this.now());
  }

  status() {
    return [...this.state].map(([source, s]) => ({
      source,
      count: s.roads.length,
      fetchedAt: s.fetchedAt,
      error: s.error,
    }));
  }
}
