// Push alerts for the mobile app (contract: docs/PUSH-API.md).
//
// Three parts:
//  1. devices: register a device and keep its filter (place, radius per
//     service, warnings only, Emergency Warnings anywhere, large air
//     tankers);
//  2. matching: after every successful ingest, compare the feed rows with
//     what we saw before. A new incident with a location, or a higher warning
//     level, is sent to every device whose filter it fits;
//  3. sending: straight to Apple (APNs, token auth with a .p8 key from the
//     environment) for iOS device tokens, or through the Expo push service for
//     Expo tokens. No Expo account is needed for the APNs route.
//
// Everything lives in the same SQLite database as the incidents.
import { optionalSources } from './source-config.mjs';
import http2 from 'node:http2';
import crypto from 'node:crypto';
import { canonicalVIC } from './regional.mjs';

const SERVICE_OF_CATEGORY = {
  fire: 'Fire',
  planned: 'Fire',
  ambulance: 'Ambulance',
  rescue: 'Rescue',
  storm: 'Storm',
  hazmat: 'Hazmat',
  other: 'Other',
};
const NATIONWIDE_KM = 5000;
// Only incidents that started recently get an alert; a feed that suddenly
// lists something from yesterday is not news.
const FRESH_MS = 2 * 3600_000;

/** Worth an alert: a Total Fire Ban, or Extreme fire danger and up. */
export function fireDangerSerious(day) {
  return (
    day?.totalFireBan === true ||
    day?.rating === 'Extreme' ||
    day?.rating === 'Catastrophic'
  );
}

/**
 * Which day to alert about at this moment: tomorrow in the evening (4 pm to
 * 9 pm, once the agencies have issued it), today in the morning (5 am to
 * 10 am, for a ban declared overnight). Otherwise null: no alerts at night.
 */
export function fireDangerMoment(now, timeZone = 'Australia/Sydney') {
  const hour = Number(
    new Intl.DateTimeFormat('en-AU', {
      timeZone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(new Date(now)),
  );
  if (hour >= 16 && hour < 21) return 'tomorrow';
  if (hour >= 5 && hour < 10) return 'today';
  return null;
}

export function fireDangerMessage(district, day, when, placeName = null) {
  const ban = day.totalFireBan === true;
  const rated = day.rating && day.rating !== 'No Rating';
  const dayName = when === 'tomorrow' ? 'Tomorrow' : 'Today';
  const what = ban ? 'Total Fire Ban' : String(day.rating) + ' fire danger';
  const title = dayName + ': ' + what;
  const body = [
    district.district,
    ban && rated ? `${String(day.rating)} fire danger` : null,
    placeName ? 'for ' + String(placeName) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return { title, body, data: { fireDanger: district.districtId } };
}

/** A row from a road authority's feed, not from a fire or rescue service. */
export function isRoadCrash(row) {
  return optionalSources[row?.sourceFeed]?.traffic === true;
}

export function serviceOf(row) {
  return SERVICE_OF_CATEGORY[row.category] ?? 'Other';
}

/** 0 none, 1 Advice, 2 Watch and Act, 3 Emergency Warning. */
export function levelRank(level) {
  const l = String(level ?? '').toLowerCase();
  if (l.includes('emergency')) return 3;
  if (l.includes('watch')) return 2;
  if (l.includes('advice')) return 1;
  return 0;
}

export function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(s));
}

// Ray casting on GeoJSON rings ([lon, lat]): inside the outer ring and in
// none of its holes.
function inPolygon(rings, lat, lon) {
  if (!Array.isArray(rings) || !rings.length) return false;
  const inRing = (ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (
        yi > lat !== yj > lat &&
        lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
      )
        inside = !inside;
    }
    return inside;
  };
  return inRing(rings[0]) && !rings.slice(1).some(inRing);
}

/** Does the geometry contain a warning area (not just a pin or a line)? */
export function hasArea(geometry) {
  if (!geometry) return false;
  if (geometry.type === 'GeometryCollection')
    return (geometry.geometries ?? []).some(hasArea);
  return geometry.type === 'Polygon' || geometry.type === 'MultiPolygon';
}

/** Is this place inside one of the areas of the geometry? */
export function insideArea(geometry, lat, lon) {
  if (!geometry || lat == null || lon == null) return false;
  if (geometry.type === 'GeometryCollection')
    return (geometry.geometries ?? []).some((g) => insideArea(g, lat, lon));
  if (geometry.type === 'Polygon')
    return inPolygon(geometry.coordinates, lat, lon);
  if (geometry.type === 'MultiPolygon')
    return geometry.coordinates.some((p) => inPolygon(p, lat, lon));
  return false;
}

/** Does this incident belong in this device's alerts? */
export function fits(device, row, { upgrade = false } = {}) {
  if (device.filter.emergencyWarningsAnywhere && levelRank(row.level) === 3)
    return true;
  return fitsPlace(device, row, { upgrade });
}

/**
 * The filter without "Emergency Warnings anywhere": is this about the
 * device's own place? Only such alerts may break through silent mode.
 */
export function fitsPlace(device, row, opts = {}) {
  return matchedPlace(device, row, opts) !== null;
}

/**
 * The places a device watches: its own (where the phone is, or the fixed
 * place) and up to five extra ones, such as a holiday house or a parent's
 * home (19-11-2026). The official apps only watch inside their own state.
 */
export function placesOf(device) {
  const own =
    device.lat == null || device.lon == null
      ? []
      : [{ lat: device.lat, lon: device.lon, name: null }];
  const extra = Array.isArray(device.filter?.places) ? device.filter.places : [];
  return [...own, ...extra];
}

/** The first watched place this incident is about, or null. */
export function matchedPlace(device, row, opts = {}) {
  for (const place of placesOf(device))
    if (fitsAt(device, row, place, opts)) return place;
  return null;
}

function fitsAt(device, row, place, { upgrade = false } = {}) {
  const f = device.filter;
  const rank = levelRank(row.level);
  if (!f.notificationsEnabled) return false;
  const service = serviceOf(row);
  // A service that is switched off still lets its official warnings through
  // when the device asked for that (23-12-2026): whoever only wants fires
  // should not miss a flood warning.
  if (
    Array.isArray(f.services) &&
    f.services.length &&
    !f.services.includes(service) &&
    !(f.warningsAllServices === true && rank >= 1)
  )
    return false;
  if (f.warningsOnly && rank === 0) return false;
  // Crashes from a road authority's feed (Live Traffic NSW and the like):
  // dozens a day in a city, so only for who asked (19-11-2026).
  if (isRoadCrash(row) && f.roadCrashes !== true) return false;
  // A warning covers an area. Whoever is inside it must hear about it,
  // however far away its pin is, and also when it has no pin at all
  // (Queensland and SA warnings often only have the area).
  if (rank >= 1 && insideArea(row.geometry, place.lat, place.lon))
    return true;
  if (!row.point) return false;
  const radius = Number(f.radiusPerService?.[service] ?? f.radiusKm ?? 20);
  if (radius >= NATIONWIDE_KM) return true;
  // An upgrade to Watch and Act or higher reaches a bit further than the
  // radius: people just outside it want to know too.
  const reach = upgrade && rank >= 2 ? radius * 1.5 : radius;
  return distanceKm([place.lat, place.lon], row.point) <= reach;
}

function suburb(location) {
  const parts = String(location ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length ? parts[parts.length - 1] : null;
}

export function messageFor(row, device, { upgrade = false } = {}) {
  const place = suburb(row.location);
  const title =
    upgrade && row.level
      ? `${row.level}: ${row.title}${place ? ` in ${place}` : ''}`
      : `${row.title}${place ? ` in ${place}` : ''}`;
  // Distance from the place this alert is for; an extra place is named, so
  // "3.2 km" is never read as 3.2 km from where you are now.
  const watched =
    (device.filter ? matchedPlace(device, row, { upgrade }) : null) ??
    placesOf(device)[0];
  const km =
    row.point && watched
      ? distanceKm([watched.lat, watched.lon], row.point)
      : null;
  const from = watched?.name ? ` from ${watched.name}` : '';
  const body = [
    row.location?.split(',').slice(0, -1).join(',').trim() || null,
    row.level || row.status || null,
    km != null
      ? km < 1
        ? `${Math.round(km * 1000)} m${from}`
        : `${km.toFixed(1)} km${from}`
      : watched?.name
        ? `near ${watched.name}`
        : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return { title, body, data: { incidentId: row.id } };
}

/**
 * Large air tanker alerts (flights.mjs) are sent only when AIR_TANKER_PUSH is
 * switched on in Railway. Off by default.
 */
export function airTankerPushOn(env = process.env) {
  return ['aan', 'on', 'true', '1'].includes(
    String(env.AIR_TANKER_PUSH ?? '')
      .trim()
      .toLowerCase(),
  );
}

/** "Large air tanker Bomber 210 airborne" / "Heading towards the fire near X". */
export function airTankerMessage(event) {
  const place = suburb(event.fire.location);
  const where = place ? `the fire near ${place}` : 'a fire';
  return {
    title: `Large air tanker ${event.name} airborne`,
    body:
      event.mode === 'working'
        ? `Working on ${where}`
        : `Heading towards ${where}`,
    data: { incidentId: event.fire.id, aircraft: event.hex },
  };
}

/**
 * Water bombing started at a fire (activity.mjs, 12-12-2026): "Water bombing
 * at the fire near X" / "Helitak 270 is water bombing it".
 */
export function waterBombingMessage(event) {
  const place = suburb(event.fire.location);
  return {
    title: place ? `Water bombing at the fire near ${place}` : 'Water bombing at a fire near you',
    body: event.rotor
      ? `${event.name} is water bombing the fire`
      : `${event.name} has made its first run over the fire`,
    data: { incidentId: event.fire.id, aircraft: event.hex },
  };
}

// ── APNs ────────────────────────────────────────────────────────────────────

export function apnsConfigured(env = process.env) {
  return Boolean(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);
}

let apnsJwt = { token: null, at: 0 };
function apnsToken(env) {
  // Apple wants a fresh token at most once every 20 minutes, at least hourly.
  if (apnsJwt.token && Date.now() - apnsJwt.at < 40 * 60_000)
    return apnsJwt.token;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'ES256', kid: env.APNS_KEY_ID })}.${b64({ iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) })}`;
  const key = env.APNS_KEY.includes('BEGIN')
    ? env.APNS_KEY
    : Buffer.from(env.APNS_KEY, 'base64').toString('utf8');
  const sig = crypto
    .sign('sha256', Buffer.from(head), { key, dsaEncoding: 'ieee-p1363' })
    .toString('base64url');
  apnsJwt = { token: `${head}.${sig}`, at: Date.now() };
  return apnsJwt.token;
}

/**
 * A critical alert plays at full volume through silent mode and Focus.
 * iOS only honours it when the app has Apple's Critical Alerts entitlement
 * and the user allowed it; otherwise it arrives as a normal alert.
 *
 * `level`: false (normal), true or 'critical' (critical alert), or
 * 'time-sensitive' (17-12-2026): breaks through Focus and the notification
 * summary, but not through the mute switch, with the normal sound. That is
 * what an app without the Critical Alerts entitlement gets.
 */
export function apnsPayload(msg, sound, level = false) {
  // Good news does not make a sound: it waits in Notification Centre.
  if (level === 'quiet')
    return {
      aps: { alert: { title: msg.title, body: msg.body }, 'interruption-level': 'passive' },
      ...msg.data,
    };
  const name = sound ? `${sound}.wav` : 'default';
  const critical = level === true || level === 'critical';
  const timeSensitive = level === 'time-sensitive';
  return {
    aps: {
      alert: { title: msg.title, body: msg.body },
      sound: critical ? { critical: 1, name, volume: 1 } : name,
      ...(critical ? { 'interruption-level': 'critical' } : {}),
      ...(timeSensitive ? { 'interruption-level': 'time-sensitive' } : {}),
    },
    ...msg.data,
  };
}

/**
 * How an alert that may break through silence goes out on iOS: a real
 * critical alert only for an app that says Apple and the user allowed it
 * (`filter.criticalAlerts`), otherwise time-sensitive.
 */
export function apnsLevel(critical, filter) {
  if (!critical) return false;
  return filter?.criticalAlerts === true ? 'critical' : 'time-sensitive';
}

/** Android channel without sound, made by the app (mobile/src/push.ts). */
const QUIET_CHANNEL = 'dispatch_rustig';

/** Sends one alert per token; returns tokens Apple says are gone. */
async function sendApns(items, env) {
  const host =
    env.APNS_ENV === 'sandbox'
      ? 'https://api.sandbox.push.apple.com'
      : 'https://api.push.apple.com';
  const topic = env.APNS_TOPIC || 'com.chrisschepers.dispatchau';
  const dead = [];
  const client = http2.connect(host);
  client.on('error', () => {});
  try {
    await Promise.all(
      items.map(
        ({ token, msg, sound, critical, apns, quiet }) =>
          new Promise((resolve) => {
            const req = client.request({
              ':method': 'POST',
              ':path': `/3/device/${token}`,
              authorization: `bearer ${apnsToken(env)}`,
              'apns-topic': topic,
              'apns-push-type': 'alert',
              'apns-priority': '10',
            });
            let status = 0;
            let body = '';
            req.setTimeout(10_000, () => {
              req.close();
              resolve();
            });
            req.on('response', (h) => {
              status = Number(h[':status']);
            });
            req.on('data', (d) => {
              body += d;
            });
            req.on('end', () => {
              if (status === 410 || /BadDeviceToken|Unregistered/.test(body))
                dead.push(token);
              else if (status !== 200)
                console.warn(
                  JSON.stringify({
                    push: 'apns',
                    status,
                    body: body.slice(0, 120),
                  }),
                );
              resolve();
            });
            req.on('error', () => resolve());
            req.end(
              JSON.stringify(apnsPayload(msg, sound, quiet ? 'quiet' : (apns ?? critical))),
            );
          }),
      ),
    );
  } finally {
    client.close();
  }
  return dead;
}

/** Expo tokens (ExponentPushToken[...]) go through Expo's push service. */
async function sendExpo(items) {
  const dead = [];
  for (let i = 0; i < items.length; i += 100) {
    const batch = items.slice(i, i + 100);
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(
          batch.map(({ token, msg, sound, quiet }) => ({
            to: token,
            title: msg.title,
            body: msg.body,
            data: msg.data,
            sound: quiet ? null : sound ? `${sound}.wav` : 'default',
            channelId: quiet ? QUIET_CHANNEL : `dispatch_snd_${sound || 'zacht'}`,
          })),
        ),
        signal: AbortSignal.timeout(15_000),
      });
      const j = await res.json().catch(() => ({}));
      (j.data ?? []).forEach((t, k) => {
        if (t?.details?.error === 'DeviceNotRegistered')
          dead.push(batch[k].token);
      });
    } catch (error) {
      console.warn(
        JSON.stringify({ push: 'expo', error: String(error).slice(0, 120) }),
      );
    }
  }
  return dead;
}

// ── FCM (Android) ───────────────────────────────────────────────────────────

/** Service account of the Firebase project, as JSON or base64 JSON. */
function fcmAccount(env) {
  const raw = env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    return JSON.parse(
      raw.trim().startsWith('{')
        ? raw
        : Buffer.from(raw, 'base64').toString('utf8'),
    );
  } catch {
    return null;
  }
}

export function fcmConfigured(env = process.env) {
  return Boolean(fcmAccount(env)?.private_key);
}

let fcmAuth = { token: null, at: 0 };
/** OAuth token through the service account (JWT bearer flow), kept 50 min. */
async function fcmAccessToken(sa) {
  if (fcmAuth.token && Date.now() - fcmAuth.at < 50 * 60_000)
    return fcmAuth.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = crypto
    .sign('sha256', Buffer.from(head), sa.private_key)
    .toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${head}.${sig}`,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error('FCM: no access token');
  fcmAuth = { token: j.access_token, at: Date.now() };
  return fcmAuth.token;
}

/** Native FCM tokens from the Android app; returns tokens Google says are gone. */
async function sendFcm(items, env) {
  const sa = fcmAccount(env);
  const dead = [];
  let auth;
  try {
    auth = await fcmAccessToken(sa);
  } catch (error) {
    console.warn(
      JSON.stringify({ push: 'fcm', error: String(error).slice(0, 120) }),
    );
    return dead;
  }
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  for (let i = 0; i < items.length; i += 20) {
    await Promise.all(
      items.slice(i, i + 20).map(async ({ token, msg, sound, critical, quiet }) => {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${auth}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              message: {
                token,
                notification: { title: msg.title, body: msg.body },
                // FCM data values must be strings.
                data: Object.fromEntries(
                  Object.entries(msg.data).map(([k, v]) => [k, String(v)]),
                ),
                android: {
                  priority: 'HIGH',
                  // The app that switches `critical` on also creates this
                  // channel (alarm audio, may bypass Do Not Disturb).
                  notification: quiet
                    ? { channel_id: QUIET_CHANNEL }
                    : {
                        channel_id: critical
                          ? 'dispatch_kritiek'
                          : `dispatch_snd_${sound || 'zacht'}`,
                        sound: sound || 'zacht',
                      },
                },
              },
            }),
            signal: AbortSignal.timeout(15_000),
          });
          if (res.ok) return;
          const body = await res.text();
          if (
            res.status === 404 ||
            /UNREGISTERED|registration-token-not-registered/.test(body)
          )
            dead.push(token);
          else
            console.warn(
              JSON.stringify({
                push: 'fcm',
                status: res.status,
                body: body.slice(0, 120),
              }),
            );
        } catch (error) {
          console.warn(
            JSON.stringify({ push: 'fcm', error: String(error).slice(0, 120) }),
          );
        }
      }),
    );
  }
  return dead;
}

// ── Store ───────────────────────────────────────────────────────────────────

const DEFAULT_FILTER = {
  radiusKm: 20,
  radiusPerService: {},
  services: [],
  warningsOnly: false,
  // Official warnings also from services that are not in `services`.
  warningsAllServices: false,
  // A quiet alert when a warning this device was alerted to is lowered,
  // lifted or gone (23-12-2026). Off unless the app asks for it: only an app
  // that sends this field has the quiet Android channel.
  warningEnds: false,
  emergencyWarningsAnywhere: false,
  sound: 'zacht',
  notificationsEnabled: false,
  // Emergency Warnings for the device's own place break through silent mode.
  critical: false,
  // iOS only (17-12-2026): the app has Apple's Critical Alerts entitlement
  // and the user allowed critical alerts. Without it `critical` goes out as
  // a time-sensitive alert.
  criticalAlerts: false,
  // A large air tanker on its way to a fire within the device's Fire radius.
  airTankers: false,
  // Extra watched places: [{ name, lat, lon }], at most MAX_PLACES.
  places: [],
  // Alerts for crashes from a road authority's feed. Off unless asked.
  roadCrashes: false,
  // An alert when tomorrow brings a Total Fire Ban or Extreme fire danger.
  fireDanger: false,
  // Incidents this device follows (13-12-2026): ids, at most MAX_FOLLOWS.
  // Every change of such an incident is sent, wherever it is.
  follows: [],
};
export const MAX_PLACES = 5;
export const MAX_FOLLOWS = 10;
/** A followed incident counts as ended once it has been out of the feed this long. */
const FOLLOW_ENDED_MS = 20 * 60_000;
/** Statuses that mean it is over (the same words the app uses). */
const OVER = /\b(safe|complete|completed|closed)\b/i;

/**
 * The alert for someone who follows this incident (13-12-2026). `kind` is
 * what changed: the warning level went 'up' or 'down', the 'status' changed,
 * it 'ended' (left the feed), or it is 'active' again.
 */
export function followMessage(row, kind) {
  const place = suburb(row.location);
  const what = `${row.title}${place ? ` in ${place}` : ''}`;
  const title =
    kind === 'up'
      ? `Now ${row.level}: ${what}`
      : kind === 'down'
        ? row.level
          ? `Downgraded to ${row.level}: ${what}`
          : `Warning lifted: ${what}`
        : kind === 'ended'
          ? `Ended: ${what}`
          : kind === 'active'
            ? `Active again: ${what}`
            : OVER.test(row.status ?? '')
              ? `${row.status}: ${what}`
              : `Update: ${what}`;
  const street = row.location?.split(',').slice(0, -1).join(',').trim() || null;
  const body = [
    kind === 'status' && !OVER.test(row.status ?? '') ? `Now ${row.status}` : null,
    street,
    kind === 'ended' ? 'No longer listed by the agency' : null,
    'You follow this incident',
  ]
    .filter(Boolean)
    .join(' · ');
  return { title, body, data: { incidentId: row.id } };
}

/** A lower level must last this long before we say so: agencies correct themselves. */
const LOWER_MS = 10 * 60_000;
/** Another warning this close is about the same event, for the "ended" alert. */
const SAME_EVENT_KM = 10;

const sourceKey = (row, region) => `${row.sourceFeed ?? region}|${row.sourceId ?? row.id}`;

/** The pin, or the middle of the published area. */
function centreOf(row) {
  if (row.point) return row.point;
  let s = 90, n = -90, w = 180, e = -180;
  const walk = (v) => {
    if (!Array.isArray(v)) return;
    if (typeof v[0] === 'number' && typeof v[1] === 'number') {
      s = Math.min(s, v[1]); n = Math.max(n, v[1]);
      w = Math.min(w, v[0]); e = Math.max(e, v[0]);
    } else v.forEach(walk);
  };
  const shape = (g) => {
    if (!g || typeof g !== 'object') return;
    walk(g.coordinates);
    if (Array.isArray(g.geometries)) g.geometries.forEach(shape);
  };
  shape(row.geometry);
  return n >= s && e >= w ? [(s + n) / 2, (w + e) / 2] : null;
}

/**
 * "Downgraded to Advice: Grass fire in Dereel" for someone who was alerted to
 * the warning. It repeats what the agency's list says and never calls a place
 * safe: `kind` is 'down' (lower level), 'lifted' (listed without a level) or
 * 'ended' (no longer on the list).
 */
export function warningEndMessage(row, kind) {
  const place = suburb(row.location);
  // Victoria and WA name the row after its level ("Watch and Act", "Bushfire
  // Advice"): the old level must not stand next to the new one.
  const event = String(row.title ?? '')
    .replace(/\b(emergency warning|watch (?:and|&) act|advice)\b/gi, '')
    .replace(/^[\s:·-]+|[\s:·-]+$/g, '');
  const what = [event, place].filter(Boolean).join(' in ');
  const start =
    kind === 'down'
      ? `Downgraded to ${row.level}`
      : kind === 'lifted'
        ? 'Warning lifted'
        : 'Warning no longer listed';
  return {
    title: what ? `${start}: ${what}` : start,
    body:
      kind === 'down'
        ? 'The agency lowered the warning level. Keep following its advice.'
        : 'Check the official advice before you go back.',
    data: { incidentId: row.id },
  };
}

export class PushService {
  constructor(db, { env = process.env, send } = {}) {
    this.db = db;
    this.env = env;
    this.sendOverride = send;
    db.exec(`
      CREATE TABLE IF NOT EXISTS devices(
        id TEXT PRIMARY KEY, device_id TEXT UNIQUE NOT NULL, push_token TEXT, platform TEXT,
        install_hash TEXT NOT NULL, lat REAL, lon REAL, filter TEXT NOT NULL,
        app_version TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_seen(incident_id TEXT PRIMARY KEY, region TEXT NOT NULL, rank INTEGER NOT NULL, seen_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_sent(device TEXT NOT NULL, incident_id TEXT NOT NULL, rank INTEGER NOT NULL, sent_at TEXT NOT NULL, PRIMARY KEY(device, incident_id, rank));
      CREATE TABLE IF NOT EXISTS push_air(flight_id TEXT PRIMARY KEY, sent_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_warned(device TEXT NOT NULL, incident_id TEXT NOT NULL, region TEXT NOT NULL, source_key TEXT NOT NULL, rank INTEGER NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, lat REAL, lon REAL, seen_at TEXT NOT NULL, lower_since TEXT, PRIMARY KEY(device, incident_id));
      CREATE TABLE IF NOT EXISTS push_follow(incident_id TEXT PRIMARY KEY, region TEXT NOT NULL, level TEXT NOT NULL, status TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, seen_at TEXT NOT NULL, ended INTEGER NOT NULL DEFAULT 0);
    `);
  }

  register({ deviceId, pushToken, platform, lat, lon, appVersion }) {
    if (
      typeof deviceId !== 'string' ||
      deviceId.length < 8 ||
      deviceId.length > 100
    )
      throw new RangeError('deviceId');
    const token =
      typeof pushToken === 'string' && pushToken.length <= 300
        ? pushToken.trim() || null
        : null;
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT id FROM devices WHERE device_id=?')
      .get(deviceId);
    const place = validPlace(lat, lon);
    if (existing) {
      this.db
        .prepare(`UPDATE devices SET push_token=COALESCE(?,push_token), platform=COALESCE(?,platform),
        lat=COALESCE(?,lat), lon=COALESCE(?,lon), app_version=COALESCE(?,app_version), updated_at=? WHERE id=?`)
        .run(
          token,
          platform ?? null,
          place?.lat ?? null,
          place?.lon ?? null,
          appVersion ?? null,
          now,
          existing.id,
        );
      return { id: existing.id };
    }
    const id = crypto.randomUUID();
    const installationToken = crypto.randomBytes(32).toString('hex');
    this.db
      .prepare(`INSERT INTO devices(id,device_id,push_token,platform,install_hash,lat,lon,filter,app_version,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(
        id,
        deviceId,
        token,
        platform ?? null,
        hash(installationToken),
        place?.lat ?? null,
        place?.lon ?? null,
        JSON.stringify(DEFAULT_FILTER),
        appVersion ?? null,
        now,
        now,
      );
    return { id, installationToken };
  }

  authorised(id, installationToken) {
    const d = this.db
      .prepare('SELECT install_hash FROM devices WHERE id=?')
      .get(id);
    if (!d || typeof installationToken !== 'string') return false;
    const a = Buffer.from(d.install_hash);
    const b = Buffer.from(hash(installationToken));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  setFilter(id, body) {
    const d = this.db.prepare('SELECT filter FROM devices WHERE id=?').get(id);
    if (!d) return false;
    const f = { ...DEFAULT_FILTER, ...JSON.parse(d.filter) };
    const num = (v, lo, hi) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.min(hi, Math.max(lo, v))
        : undefined;
    if (num(body.radiusKm, 1, NATIONWIDE_KM) !== undefined)
      f.radiusKm = num(body.radiusKm, 1, NATIONWIDE_KM);
    if (body.radiusPerService && typeof body.radiusPerService === 'object') {
      f.radiusPerService = Object.fromEntries(
        Object.entries(body.radiusPerService)
          .filter(
            ([k, v]) =>
              typeof k === 'string' &&
              k.length < 20 &&
              num(v, 1, NATIONWIDE_KM) !== undefined,
          )
          .slice(0, 10)
          .map(([k, v]) => [k, num(v, 1, NATIONWIDE_KM)]),
      );
    }
    if (Array.isArray(body.services))
      f.services = body.services
        .filter((s) => typeof s === 'string')
        .slice(0, 10);
    for (const k of [
      'warningsOnly',
      'warningsAllServices',
      'warningEnds',
      'emergencyWarningsAnywhere',
      'notificationsEnabled',
      'critical',
      'criticalAlerts',
      'airTankers',
      'roadCrashes',
      'fireDanger',
    ]) {
      if (typeof body[k] === 'boolean') f[k] = body[k];
    }
    if (Array.isArray(body.places))
      f.places = body.places
        .map((p) => {
          const at = validPlace(p?.lat, p?.lon);
          const name =
            typeof p?.name === 'string' ? p.name.trim().slice(0, 40) : '';
          return at && name ? { name, lat: at.lat, lon: at.lon } : null;
        })
        .filter(Boolean)
        .slice(0, MAX_PLACES);
    // Only when the app sends it: an older app knows no follows and must
    // not wipe them.
    if (Array.isArray(body.follows))
      f.follows = [
        ...new Set(
          body.follows.filter(
            (v) => typeof v === 'string' && v.length > 0 && v.length <= 160,
          ),
        ),
      ].slice(0, MAX_FOLLOWS);
    if (typeof body.sound === 'string' && /^[a-z]{2,12}$/.test(body.sound))
      f.sound = body.sound;
    const place = validPlace(body.lat, body.lon);
    this.db
      .prepare(
        'UPDATE devices SET filter=?, lat=COALESCE(?,lat), lon=COALESCE(?,lon), updated_at=? WHERE id=?',
      )
      .run(
        JSON.stringify(f),
        place?.lat ?? null,
        place?.lon ?? null,
        new Date().toISOString(),
        id,
      );
    return true;
  }

  devices() {
    return this.db
      .prepare(
        `SELECT id, push_token, lat, lon, filter FROM devices WHERE push_token IS NOT NULL`,
      )
      .all()
      .map((d) => ({
        ...d,
        filter: { ...DEFAULT_FILTER, ...JSON.parse(d.filter) },
      }));
  }

  /**
   * After a successful ingest: find new incidents and higher warning levels,
   * and send them. The first round for a region only learns what is there.
   */
  async process(region, feed, now = Date.now()) {
    const rows = [...(feed.incidents ?? []), ...(feed.warnings ?? [])].map(
      (r) => (region === 'vic' ? { ...r, id: canonicalVIC(r) } : r),
    );
    const known = this.db
      .prepare('SELECT count(*) AS n FROM push_seen WHERE region=?')
      .get(region).n;
    const getSeen = this.db.prepare(
      'SELECT rank FROM push_seen WHERE incident_id=?',
    );
    const putSeen = this.db.prepare(`INSERT INTO push_seen VALUES (?,?,?,?)
      ON CONFLICT(incident_id) DO UPDATE SET rank=MAX(rank, excluded.rank)`);
    const events = [];
    const at = new Date(now).toISOString();
    for (const row of rows) {
      const rank = levelRank(row.level);
      const seen = getSeen.get(row.id);
      putSeen.run(row.id, region, rank, at);
      if (!known) continue;
      if (!seen) {
        const started = Date.parse(row.created ?? row.updated ?? at);
        if (Number.isFinite(started) && now - started > FRESH_MS) continue;
        if (!row.point && !(rank >= 1 && hasArea(row.geometry)) && rank < 3)
          continue;
        events.push({ row, upgrade: false, rank });
      } else if (rank > seen.rank && rank >= 1) {
        events.push({ row, upgrade: true, rank });
      }
    }
    // Forget incidents that left the feed a week ago.
    this.db
      .prepare('DELETE FROM push_seen WHERE region=? AND seen_at<?')
      .run(region, new Date(now - 7 * 86400_000).toISOString());
    this.db
      .prepare('DELETE FROM push_sent WHERE sent_at<?')
      .run(new Date(now - 7 * 86400_000).toISOString());
    // Followed incidents have their own alerts, apart from the filter.
    // Whoever already gets the ordinary alert for a higher level (it fits
    // their own filter) does not get a second one for following it.
    const ordinary = new Map(events.map((ev) => [ev.row.id, ev]));
    await this.followUpdates(region, rows, now, ordinary).catch((error) => {
      console.warn(JSON.stringify({ push: 'follow failed', region, error: String(error?.message ?? error) }));
    });
    await this.warningEnds(region, rows, now, ordinary).catch((error) => {
      console.warn(JSON.stringify({ push: 'warning ends failed', region, error: String(error?.message ?? error) }));
    });
    if (!events.length) return { events: 0, sent: 0 };

    // One event, one alert. NSW lists a Watch and Act twice: as the incident
    // with its pin and as a warning row without any place. Keep the highest
    // level, and on a tie the row that knows where it is.
    const placed = (r) => !!r.point || hasArea(r.geometry);
    const better = (a, b) =>
      a.rank !== b.rank ? a.rank > b.rank : placed(a.row) && !placed(b.row);
    const unique = new Map();
    for (const ev of events) {
      const key = `${ev.row.sourceFeed ?? region}|${ev.row.sourceId ?? ev.row.id}`;
      const kept = unique.get(key);
      if (!kept || better(ev, kept)) unique.set(key, ev);
    }

    const devices = this.devices();
    const markSent = this.db.prepare(
      'INSERT INTO push_sent VALUES (?,?,?,?) ON CONFLICT DO NOTHING',
    );
    const items = [];
    for (const ev of unique.values()) {
      for (const d of devices) {
        if (!fits(d, ev.row, { upgrade: ev.upgrade })) continue;
        if (markSent.run(d.id, ev.row.id, ev.rank, at).changes === 0) continue;
        if (ev.rank >= 1 && d.filter.warningEnds === true)
          this.rememberWarned(d.id, region, ev.row, ev.rank, at);
        // Never for "Emergency Warnings anywhere": only an Emergency
        // Warning for your own place may wake you up.
        const critical =
          d.filter.critical === true &&
          ev.rank === 3 &&
          fitsPlace(d, ev.row, { upgrade: ev.upgrade });
        items.push({
          device: d.id,
          token: d.push_token,
          sound: d.filter.sound,
          critical,
          apns: apnsLevel(critical, d.filter),
          msg: messageFor(ev.row, d, ev),
        });
      }
    }
    if (!items.length) return { events: events.length, sent: 0 };
    const dead = await this.send(items);
    if (dead.length) {
      const clear = this.db.prepare(
        'UPDATE devices SET push_token=NULL WHERE push_token=?',
      );
      for (const t of dead) clear.run(t);
    }
    console.log(
      JSON.stringify({
        push: 'sent',
        region,
        events: events.length,
        alerts: items.length,
        dead: dead.length,
      }),
    );
    return { events: events.length, sent: items.length };
  }

  rememberWarned(device, region, row, rank, at) {
    const [lat, lon] = centreOf(row) ?? [null, null];
    this.db
      .prepare(`INSERT INTO push_warned VALUES (?,?,?,?,?,?,?,?,?,?,NULL)
        ON CONFLICT(device, incident_id) DO UPDATE SET rank=excluded.rank, title=excluded.title,
          location=excluded.location, lat=excluded.lat, lon=excluded.lon,
          seen_at=excluded.seen_at, lower_since=NULL`)
      .run(device, row.id, region, sourceKey(row, region), rank, row.title ?? '', row.location ?? '', lat, lon, at);
  }

  /**
   * The end of a warning (23-12-2026): whoever was alerted to it hears,
   * quietly, that the agency lowered it, lifted it or took it off its list.
   * When the level goes back up afterwards the device is alerted again with
   * the normal sound; push_seen only knows the highest level ever, so
   * without that a fire that flares up after "Downgraded" would stay silent.
   */
  async warningEnds(region, rows, now = Date.now(), ordinary = new Map()) {
    const warned = this.db.prepare('SELECT * FROM push_warned WHERE region=?').all(region);
    if (!warned.length) return { sent: 0 };
    const at = new Date(now).toISOString();
    const devices = new Map(this.devices().map((d) => [d.id, d]));
    const forget = this.db.prepare('DELETE FROM push_warned WHERE device=? AND incident_id=?');
    const seen = this.db.prepare('UPDATE push_warned SET seen_at=?, lower_since=? WHERE device=? AND incident_id=?');
    // The same warning can be listed twice (NSW: with and without a pin), so
    // the highest level under one source id counts.
    const byKey = new Map();
    for (const row of rows) {
      const key = sourceKey(row, region);
      const kept = byKey.get(key);
      if (!kept || levelRank(row.level) > levelRank(kept.level)) byKey.set(key, row);
    }
    const active = [...byKey.values()].filter((r) => levelRank(r.level) >= 1);
    const items = [];
    for (const w of warned) {
      const d = devices.get(w.device);
      const f = d?.filter;
      if (!d || f.warningEnds !== true || !(f.notificationsEnabled || f.emergencyWarningsAnywhere)) {
        forget.run(w.device, w.incident_id);
        continue;
      }
      // Following it already brings every change.
      const follows = f.notificationsEnabled && f.follows.includes(w.incident_id);
      const quiet = (row, kind) => {
        if (!follows)
          items.push({ device: d.id, token: d.push_token, sound: f.sound, critical: false, quiet: true, msg: warningEndMessage(row, kind) });
      };
      const row = byKey.get(w.source_key);
      if (!row) {
        // A short gap in the list is not the end.
        if (now - Date.parse(String(w.seen_at)) < FOLLOW_ENDED_MS) continue;
        forget.run(w.device, w.incident_id);
        // Already told that it was lifted.
        if (w.rank === 0) continue;
        // Agencies also replace a warning by a new one with another id. As
        // long as one is active here, "no longer listed" would mislead.
        const replaced = active.some((r) => {
          const c = centreOf(r);
          return (
            (c && w.lat != null && distanceKm([w.lat, w.lon], c) <= SAME_EVENT_KM) ||
            placesOf(d).some((p) => insideArea(r.geometry, p.lat, p.lon))
          );
        });
        if (!replaced)
          quiet({ id: w.incident_id, title: w.title, location: w.location, level: null }, 'ended');
        continue;
      }
      const rank = levelRank(row.level);
      if (rank < w.rank) {
        const since = w.lower_since ?? at;
        if (now - Date.parse(String(since)) < LOWER_MS) {
          seen.run(at, since, w.device, w.incident_id);
          continue;
        }
        const told = { ...row, id: w.incident_id };
        this.rememberWarned(d.id, region, { ...told, sourceId: row.sourceId ?? row.id }, rank, at);
        quiet(told, rank === 0 ? 'lifted' : 'down');
      } else if (rank > w.rank) {
        this.rememberWarned(d.id, region, { ...row, id: w.incident_id, sourceId: row.sourceId ?? row.id }, rank, at);
        // A level it never had before is an ordinary alert (process).
        if (ordinary.has(row.id) || ordinary.has(w.incident_id) || follows) continue;
        if (!fits(d, row, { upgrade: true })) continue;
        const critical = f.critical === true && rank === 3 && fitsPlace(d, row, { upgrade: true });
        items.push({
          device: d.id, token: d.push_token, sound: f.sound, critical,
          apns: apnsLevel(critical, f), msg: messageFor(row, d, { upgrade: true }),
        });
      } else seen.run(at, null, w.device, w.incident_id);
    }
    if (!items.length) return { sent: 0 };
    const dead = await this.send(items);
    const clear = this.db.prepare('UPDATE devices SET push_token=NULL WHERE push_token=?');
    for (const t of dead) clear.run(t);
    console.log(JSON.stringify({ push: 'warning ends', region, alerts: items.length, dead: dead.length }));
    return { sent: items.length };
  }

  /**
   * Followed incidents (13-12-2026): every change of an incident someone
   * follows goes to that device, wherever the incident is and whatever its
   * filter says. A change is a higher or lower warning level, another
   * status, leaving the feed, or coming back. The first time an incident is
   * seen here only its state is stored: following something is not news.
   */
  async followUpdates(region, rows, now = Date.now(), ordinary = new Map()) {
    const followers = new Map();
    for (const d of this.devices()) {
      if (d.filter.notificationsEnabled !== true) continue;
      for (const id of d.filter.follows ?? []) {
        if (!followers.has(id)) followers.set(id, []);
        followers.get(id).push(d);
      }
    }
    // Nobody follows it any more, or it ended a week ago: forget it.
    this.db
      .prepare('DELETE FROM push_follow WHERE seen_at<?')
      .run(new Date(now - 7 * 86400_000).toISOString());
    if (!followers.size) return { events: 0, sent: 0 };

    const at = new Date(now).toISOString();
    const get = this.db.prepare('SELECT * FROM push_follow WHERE incident_id=?');
    const put = this.db.prepare(`INSERT INTO push_follow VALUES (?,?,?,?,?,?,?,0)
      ON CONFLICT(incident_id) DO UPDATE SET region=excluded.region, level=excluded.level,
        status=excluded.status, title=excluded.title, location=excluded.location,
        seen_at=excluded.seen_at, ended=0`);
    const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
    const events = [];
    const inFeed = new Set();
    for (const row of rows) {
      if (!followers.has(row.id) || inFeed.has(row.id)) continue;
      inFeed.add(row.id);
      const prev = get.get(row.id);
      put.run(row.id, region, row.level ?? '', row.status ?? '', row.title ?? '', row.location ?? '', at);
      if (!prev) continue;
      const was = levelRank(prev.level);
      const is = levelRank(row.level);
      if (prev.ended) events.push({ row, kind: 'active' });
      else if (is !== was) events.push({ row, kind: is > was ? 'up' : 'down' });
      else if (row.status && !same(row.status, prev.status)) events.push({ row, kind: 'status' });
    }
    // Out of this region's feed for a while: it is over. A short gap is not.
    const end = this.db.prepare('UPDATE push_follow SET ended=1 WHERE incident_id=?');
    for (const id of followers.keys()) {
      if (inFeed.has(id)) continue;
      const prev = get.get(id);
      if (!prev || prev.region !== region || prev.ended) continue;
      if (now - Date.parse(String(prev.seen_at)) < FOLLOW_ENDED_MS) continue;
      end.run(id);
      events.push({
        row: { id, title: prev.title, location: prev.location, level: prev.level || null, status: prev.status || null },
        kind: 'ended',
      });
    }
    if (!events.length) return { events: 0, sent: 0 };

    const items = [];
    for (const ev of events) {
      const msg = followMessage(ev.row, ev.kind);
      const usual = ev.kind === 'up' ? ordinary.get(ev.row.id) : null;
      for (const d of followers.get(ev.row.id) ?? []) {
        if (usual && fits(d, usual.row, { upgrade: usual.upgrade })) continue;
        items.push({ device: d.id, token: d.push_token, sound: d.filter.sound, critical: false, msg });
      }
    }
    if (!items.length) return { events: events.length, sent: 0 };
    const dead = await this.send(items);
    if (dead.length) {
      const clear = this.db.prepare('UPDATE devices SET push_token=NULL WHERE push_token=?');
      for (const t of dead) clear.run(t);
    }
    console.log(JSON.stringify({ push: 'follow', region, events: events.length, alerts: items.length, dead: dead.length }));
    return { events: events.length, sent: items.length };
  }

  /**
   * A large air tanker took off towards a fire (event from flights.mjs). Only
   * with AIR_TANKER_PUSH on, only to devices that asked for it
   * (`airTankers`) and whose own filter fits that fire, and once per flight:
   * the flight is claimed here before anything is sent.
   */
  /**
   * Fire danger alerts (19-11-2026): "Tomorrow: Total Fire Ban" in the
   * evening, for every place a device watches. One alert per device,
   * district and date: a ban that was announced in the evening is not sent
   * again the next morning, and a ban declared overnight still arrives.
   * `fireDanger` is the FireDangerService; call after each of its refreshes.
   */
  async fireDangerAlerts(fireDanger, now = Date.now()) {
    const when = fireDangerMoment(now);
    if (!when) return { sent: 0, reason: 'not now' };
    const at = new Date(now).toISOString();
    const markSent = this.db.prepare(
      'INSERT INTO push_sent VALUES (?,?,?,?) ON CONFLICT DO NOTHING',
    );
    const items = [];
    for (const d of this.devices()) {
      if (d.filter.fireDanger !== true || !d.filter.notificationsEnabled)
        continue;
      for (const place of placesOf(d)) {
        const district = fireDanger.at(place.lat, place.lon)?.district;
        const day = district?.[when];
        if (!district || district.stale || !fireDangerSerious(day)) continue;
        const id = `firedanger:${String(district.districtId)}:${String(day.date)}`;
        if (markSent.run(d.id, id, 0, at).changes === 0) continue;
        items.push({
          device: d.id,
          token: d.push_token,
          sound: d.filter.sound,
          critical: false,
          msg: fireDangerMessage(district, day, when, place.name),
        });
      }
    }
    if (!items.length) return { sent: 0, reason: 'nobody' };
    const dead = await this.send(items);
    const clear = this.db.prepare(
      'UPDATE devices SET push_token=NULL WHERE push_token=?',
    );
    for (const t of dead) clear.run(t);
    console.log(
      JSON.stringify({ push: 'fire danger', when, alerts: items.length }),
    );
    return { sent: items.length };
  }

  async airTanker(event, now = Date.now()) {
    if (!airTankerPushOn(this.env)) return { sent: 0, reason: 'off' };
    if (!event?.flightId || !event.fire?.id)
      return { sent: 0, reason: 'invalid' };
    const at = new Date(now).toISOString();
    this.db
      .prepare('DELETE FROM push_air WHERE sent_at<?')
      .run(new Date(now - 7 * 86400_000).toISOString());
    const claimed = this.db
      .prepare('INSERT INTO push_air VALUES (?,?) ON CONFLICT DO NOTHING')
      .run(event.flightId, at);
    if (claimed.changes === 0) return { sent: 0, reason: 'already sent' };
    const msg = airTankerMessage(event);
    const items = [];
    for (const d of this.devices()) {
      if (d.filter.airTankers !== true || !fitsPlace(d, event.fire)) continue;
      items.push({
        device: d.id,
        token: d.push_token,
        sound: d.filter.sound,
        critical: false,
        msg,
      });
    }
    if (!items.length) return { sent: 0, reason: 'nobody' };
    const dead = await this.send(items);
    const clear = this.db.prepare(
      'UPDATE devices SET push_token=NULL WHERE push_token=?',
    );
    for (const t of dead) clear.run(t);
    console.log(
      JSON.stringify({
        push: 'air tanker',
        flight: event.flightId,
        incident: event.fire.id,
        alerts: items.length,
        dead: dead.length,
      }),
    );
    return { sent: items.length };
  }
  /**
   * Water bombing started at a fire (event from flights.mjs). Same switch and
   * same choice as the air tankers (`airTankers`, shown in the app as "Water
   * bombers"), only to devices whose filter fits the fire, and once per fire
   * in 12 hours: claimed here before anything is sent.
   */
  async waterBombing(event, now = Date.now()) {
    if (!airTankerPushOn(this.env)) return { sent: 0, reason: 'off' };
    if (!event?.fire?.id) return { sent: 0, reason: 'invalid' };
    const key = `water:${event.fire.id}`;
    const row = this.db
      .prepare('SELECT sent_at FROM push_air WHERE flight_id=?')
      .get(key);
    if (row && now - Date.parse(String(row.sent_at)) < 12 * 3_600_000)
      return { sent: 0, reason: 'already sent' };
    this.db
      .prepare(
        'INSERT INTO push_air VALUES (?,?) ON CONFLICT(flight_id) DO UPDATE SET sent_at=excluded.sent_at',
      )
      .run(key, new Date(now).toISOString());
    const msg = waterBombingMessage(event);
    const items = [];
    for (const d of this.devices()) {
      // Also for whoever follows this fire, wherever they are (13-12-2026).
      const follows =
        d.filter.notificationsEnabled === true &&
        (d.filter.follows ?? []).includes(event.fire.id);
      if (!follows && (d.filter.airTankers !== true || !fitsPlace(d, event.fire)))
        continue;
      items.push({
        device: d.id,
        token: d.push_token,
        sound: d.filter.sound,
        critical: false,
        msg,
      });
    }
    if (!items.length) return { sent: 0, reason: 'nobody' };
    const dead = await this.send(items);
    const clear = this.db.prepare(
      'UPDATE devices SET push_token=NULL WHERE push_token=?',
    );
    for (const t of dead) clear.run(t);
    console.log(
      JSON.stringify({
        push: 'water bombing',
        incident: event.fire.id,
        alerts: items.length,
        dead: dead.length,
      }),
    );
    return { sent: items.length };
  }

  async send(items) {
    if (this.sendOverride) return this.sendOverride(items);
    const expo = items.filter((i) => i.token.startsWith('ExponentPushToken'));
    const apns = items.filter((i) => /^[0-9a-f]{64,200}$/i.test(i.token));
    // Everything else is a native FCM token from the Android app.
    const fcm = items.filter(
      (i) =>
        !i.token.startsWith('ExponentPushToken') &&
        !/^[0-9a-f]{64,200}$/i.test(i.token),
    );
    const dead = [];
    if (fcm.length) {
      if (fcmConfigured(this.env)) dead.push(...(await sendFcm(fcm, this.env)));
      else
        console.warn(
          JSON.stringify({
            push: 'fcm',
            skipped: fcm.length,
            reason: 'FCM_SERVICE_ACCOUNT not configured',
          }),
        );
    }
    if (expo.length) dead.push(...(await sendExpo(expo)));
    if (apns.length) {
      if (apnsConfigured(this.env))
        dead.push(...(await sendApns(apns, this.env)));
      else
        console.warn(
          JSON.stringify({
            push: 'apns',
            skipped: apns.length,
            reason: 'APNS_KEY not configured',
          }),
        );
    }
    return dead;
  }
}

function hash(t) {
  return crypto.createHash('sha256').update(t).digest('hex');
}

function validPlace(lat, lon) {
  if (typeof lat !== 'number' || typeof lon !== 'number') return null;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    return null;
  return { lat, lon };
}
