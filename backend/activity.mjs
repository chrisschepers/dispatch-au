// What a firefighting aircraft is doing at a fire, read from its track (wish
// Chris 12-12-2026: "a stronger link between the bushfires and the bombers").
//
// Measured on the flights of 6 to 12 December 2026 (St Helens Park NSW,
// 52 flights of 9 aircraft; a grass fire in SA, 4 SEATs). With adsb.fi a
// track has about one point a minute, enough to see three patterns:
// - a helicopter water bombing shuttles between one fixed spot where it is
//   low and slow (the water pick-up: the same point within a few hundred
//   metres every time) and a drop point that moves along the fire edge.
//   HELITAK 270 made about 12 round trips in 75 minutes; others 4 to 22;
// - a fixed-wing bomber comes in, makes its run and flies 10 to 15 km out
//   to turn or reload, then comes back: each new entry is a run;
// - an aircraft circling over the fire for a long time without pick-ups
//   (HELITAK 203: 40 minutes at 1,500 to 2,100 ft) is supervising or
//   mapping. The app only says it is circling over the fire.
// Counts are estimates (a point a minute can miss a round), so the app says
// "about". Nothing here names the water source.
//
// Pure functions on a flight track [[unix seconds, lat, lon, alt ft]].

export const SPOT_KM = 0.4;
export const AWAY_KM = 0.6;
export const SLOW_KTS = 35;
/** Pick-ups at one spot before a helicopter counts as water bombing. */
export const MIN_PICKUPS = 3;
/** A fixed-wing run: in within this of the fire pin (as the link, flights.mjs) after being out beyond EXIT. */
export const RUN_KM = 5;
export const EXIT_KM = 9;
export const CIRCLE_MIN_S = 15 * 60;
export const CIRCLE_DEG = 720;
/** Around a link: what the aircraft did just before and after counts too. */
export const MARGIN_S = 20 * 60;

function km(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function bearing(a, b) {
  const r = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * r) * Math.cos(b.lat * r);
  const x =
    Math.cos(a.lat * r) * Math.sin(b.lat * r) -
    Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lon - a.lon) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}

/** Track points with the speed since the point before (knots, null for the first). */
function points(track) {
  const out = [];
  for (const row of Array.isArray(track) ? track : []) {
    const [t, lat, lon, alt] = row ?? [];
    if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lon))
      continue;
    const prev = out.at(-1);
    const dt = prev ? t - prev.t : 0;
    out.push({
      t,
      lat,
      lon,
      alt: Number.isFinite(alt) ? alt : null,
      kts:
        prev && dt > 0 ? (km(prev, { lat, lon }) / dt) * 3600 / 1.852 : null,
    });
  }
  return out;
}

/** Separate visits to a spot: in within SPOT_KM after having been beyond AWAY_KM. */
function visits(pts, spot) {
  const at = [];
  let away = true;
  for (const p of pts) {
    const d = km(p, spot);
    if (d <= SPOT_KM && away) {
      at.push(p.t);
      away = false;
    } else if (d > AWAY_KM) away = true;
  }
  return at;
}

/**
 * Helicopter water pick-ups: the spot where it was low and slow most often,
 * with the time of each separate visit. Null below MIN_PICKUPS. A point on
 * the ground (altitude 0) is a landing, not a pick-up.
 */
export function pickups(track) {
  const pts = points(track);
  const slow = pts.filter(
    (p) => p.kts != null && p.kts < SLOW_KTS && p.alt !== 0,
  );
  let best = null;
  const tried = [];
  for (const c of slow) {
    // A candidate close to one already tried gives about the same answer.
    if (tried.some((t) => km(c, t) <= SPOT_KM / 2)) continue;
    tried.push(c);
    const v = visits(pts, c);
    if (!best || v.length > best.times.length)
      best = { spot: { lat: c.lat, lon: c.lon }, times: v };
  }
  return best && best.times.length >= MIN_PICKUPS ? best : null;
}

/** Fixed-wing runs at a fire: each entry within RUN_KM (plus its radius). */
export function runs(track, fire, radiusKm = 0) {
  const pts = points(track);
  const at = [];
  let out = true;
  for (const p of pts) {
    const d = km(p, fire);
    if (d <= RUN_KM + radiusKm && out && p.alt !== 0) {
      at.push(p.t);
      out = false;
    } else if (d > EXIT_KM + radiusKm) out = true;
  }
  return at;
}

/** Long and turning over the fire: at least CIRCLE_MIN_S and two full turns. */
export function circling(track, fire, radiusKm = 0) {
  const pts = points(track).filter(
    (p) => km(p, fire) <= RUN_KM + radiusKm && p.alt !== 0,
  );
  if (pts.length < 6 || pts.at(-1).t - pts[0].t < CIRCLE_MIN_S) return false;
  let turn = 0;
  let last = null;
  for (let i = 1; i < pts.length; i++) {
    if (km(pts[i - 1], pts[i]) < 0.05) continue;
    const b = bearing(pts[i - 1], pts[i]);
    if (last != null) turn += Math.abs(((b - last + 540) % 360) - 180);
    last = b;
  }
  return turn >= CIRCLE_DEG;
}

/**
 * What one flight did at one fire: `{ kind: 'bombing', runs, lastRunAt }`,
 * `{ kind: 'circling' }` or null. `link` has `since` and `lastNear` (ms);
 * `fire` is `{ lat, lon }` or null (then only helicopter pick-ups count);
 * `rotor` true for a helicopter.
 */
export function activityAt(track, link, fire, rotor, radiusKm = 0) {
  const from = Math.round((link?.since ?? 0) / 1000) - MARGIN_S;
  const to = Math.round((link?.lastNear ?? Date.now()) / 1000) + MARGIN_S;
  const part = (Array.isArray(track) ? track : []).filter(
    (r) => r?.[0] >= from && r[0] <= to,
  );
  if (part.length < 3) return null;
  const iso = (s) => new Date(s * 1000).toISOString();
  if (rotor) {
    const p = pickups(part);
    if (p)
      return { kind: 'bombing', runs: p.times.length, lastRunAt: iso(p.times.at(-1)) };
  } else if (fire) {
    const r = runs(part, fire, radiusKm);
    if (r.length)
      return { kind: 'bombing', runs: r.length, lastRunAt: iso(r.at(-1)) };
  }
  if (fire && circling(part, fire, radiusKm)) return { kind: 'circling' };
  return null;
}

/**
 * The summary on a fire: bombing aircraft now, runs in the last day, the
 * last run. `rows` are the incident's aircraft with `activity` and `working`.
 */
export function fireSummary(rows) {
  let runsTotal = 0;
  let last = null;
  const now = new Set();
  for (const r of rows) {
    const a = r.activity;
    if (a?.kind !== 'bombing') continue;
    runsTotal += a.runs;
    if (!last || a.lastRunAt > last) last = a.lastRunAt;
    if (r.working) now.add(r.hex);
  }
  if (!runsTotal) return null;
  return { bombingNow: now.size, runs: runsTotal, lastRunAt: last };
}
