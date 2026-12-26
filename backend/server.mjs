import { activePlaces, regionsLive, memo } from './site-data.mjs';
import { incidentView, incidentPage } from './incident-view.mjs';
import http from "node:http";
import { gzipSync, brotliCompressSync, constants as zlib } from "node:zlib";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { fetchSource, sources } from "./feeds.mjs";
import {
  allSources,
  optionalSources,
  activeSources,
} from "./source-config.mjs";
import { skippedByRegion } from "./skipped.mjs";
import { appConfig } from "./app-config.mjs";
import { IncidentStore } from "./store.mjs";
import { PushService, apnsConfigured, fcmConfigured } from "./push.mjs";
import { renderSite, STATES } from "./site.mjs";
import { SITE } from "./site-layout.mjs";
import {
  AircraftService,
  isLandscapeFire,
  trackingOn,
  warningFires,
} from "./aircraft.mjs";
import { VesselService } from "./vessels.mjs";
import { Articles } from "./articles.mjs";
import { mapAircraft, mapData } from "./site-map.mjs";
import { places } from "./places.mjs";
import { Dashboard } from "./dashboard.mjs";
import { AppClicks, appTarget } from "./app-link.mjs";
import { DASHBOARD_CSP, DASHBOARD_HTML } from "./dashboard-page.mjs";
import { FireDangerService, fireDangerOn, TICK_MS } from "./fire-danger.mjs";
import { MediaNews, mediaNewsOn, REFRESH_MS } from "./media-news.mjs";
import { RoadService, roadSourcesOn, ROADS_TICK_MS } from "./roads.mjs";
import { WindService, inAustralia, windOn } from "./wind.mjs";
import {
  HotspotService,
  hotspotsOn,
  hotspotQuery,
} from "./hotspots.mjs";

// Device routes for push alerts (docs/PUSH-API.md). Small JSON bodies only.
function readJson(req, limit = 8192) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new RangeError("Body too large"));
        req.destroy();
        return;
      }
      parts.push(c);
    });
    req.on("end", () => {
      try {
        resolve(
          parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {},
        );
      } catch {
        reject(new SyntaxError("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

async function deviceRoute(req, url, push, send) {
  if (url.pathname === "/v1/devices/register" && req.method === "POST") {
    const body = await readJson(req);
    return send(200, { data: push.register(body) });
  }
  const m = url.pathname.match(/^\/v1\/devices\/([0-9a-f-]{36})\/filter$/);
  if (m && req.method === "PATCH") {
    if (!push.authorised(m[1], req.headers["x-install-token"]))
      return send(401, { error: "Unknown device" });
    const body = await readJson(req);
    return push.setFilter(m[1], body)
      ? send(200, { ok: true })
      : send(404, { error: "Unknown device" });
  }
  return send(404, { error: "Not found" });
}

/**
 * The encoding a client accepts: Brotli, gzip or none. "br;q=0" means not
 * acceptable, so the q-values count.
 */
export function chooseEncoding(header) {
  const accepted = new Map();
  for (const part of String(header || "").split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";");
    if (!name) continue;
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    accepted.set(name, q ? Number(q.slice(2)) : 1);
  }
  const ok = (n) => (accepted.get(n) ?? accepted.get("*") ?? 0) > 0;
  return ok("br") ? "br" : ok("gzip") ? "gzip" : null;
}

const encoders = {
  br: (buf) =>
    brotliCompressSync(buf, { params: { [zlib.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: (buf) => gzipSync(buf, { level: 6 }),
};

/**
 * gzip or Brotli for text responses over 1 KB when the client accepts it.
 * The app's feed is up to 3 MB of JSON, the pages tens of KB of HTML; both
 * shrink to about a tenth to a fifth. Brotli at quality 5 keeps it fast.
 * Sets the headers also for HEAD (then without a body). `memo` (optional)
 * keeps the compressed bytes per encoding for the same body.
 */
function encode(req, res, body, memo = null) {
  res.setHeader("Vary", "Accept-Encoding");
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  const enc =
    buf.length >= 1024 ? chooseEncoding(req.headers["accept-encoding"]) : null;
  if (enc) res.setHeader("Content-Encoding", enc);
  if (req.method === "HEAD") return undefined;
  if (!enc) return buf;
  if (!memo) return encoders[enc](buf);
  memo[enc] ??= encoders[enc](buf);
  return memo[enc];
}

/** Rendered pages for a minute, so a crawler going through hundreds of places costs little. */
const PAGE_CACHE_MS = 60_000;
/**
 * The app's feed, serialised and compressed, until the next accepted update
 * and at most 15 s (its max-age): "stale" in it depends on the clock too.
 */
const FEED_CACHE_MS = 15_000;

export function createServer(
  store,
  push = null,
  aircraft = null,
  articles = null,
  vessels = null,
  dashboard = null,
  fireDanger = null,
  mediaNews = null,
  roads = null,
  hotspots = null,
  wind = null,
) {
  const news = articles ?? new Articles(store.db);
  const appClicks = new AppClicks(store.db);
  const pageCache = new Map();
  const feedCache = new Map();
  return http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Access-Control-Allow-Origin", "*");
    const send = (status, body) => {
      // Encode first: it sets headers, which must happen before writeHead.
      const out = encode(req, res, JSON.stringify(body));
      res.writeHead(status);
      res.end(out);
    };
    if (req.method === "OPTIONS") {
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, HEAD, POST, PATCH, OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, x-install-token",
      );
      res.writeHead(204);
      return res.end();
    }
    const url = new URL(req.url, "http://localhost");
    if (push && url.pathname.startsWith("/v1/devices")) {
      res.setHeader("Cache-Control", "no-store");
      deviceRoute(req, url, push, send).catch((error) => {
        send(
          error instanceof RangeError || error instanceof SyntaxError
            ? 400
            : 500,
          { error: "Invalid request" },
        );
      });
      return;
    }
    if (!["GET", "HEAD"].includes(req.method))
      return send(405, { error: "Method not allowed" });
    try {
      // One address per page: www. goes to the main domain. Google found the
      // whole site twice (Search Console, 26-12-2026). The API stays where it
      // is, for anything that calls it on www.
      if (
        /^www\.emergenciesnearme\.online(:\d+)?$/i.test(req.headers.host ?? "") &&
        !url.pathname.startsWith("/v1/") &&
        !url.pathname.startsWith("/health")
      ) {
        res.setHeader(
          "Location",
          SITE + url.pathname.replace(/^\/+/, "/") + url.search,
        );
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.writeHead(301);
        return res.end();
      }
      if (url.pathname === '/v1/archive-places') {
        if (!store.history) return send(503,{});
        res.setHeader('Cache-Control', 'public, max-age=300');
        return send(200, memo(store, 'app-archive', 300000, () => regionsLive(STATES).flatMap(region =>
          activePlaces(store,region,90).map(p=>[p.info.name,region,p.place,p.n]))));
      }
      if (url.pathname === '/v1/areas') {
        const id = url.searchParams.get('id');
        if (!store.history || !id || id.length > 160) return send(404,{});
        const areas = store.db.prepare(`SELECT a.at,a.shape FROM area_samples a JOIN history h ON h.id=a.id
          WHERE a.id=? AND h.private=0 ORDER BY a.at DESC LIMIT 12`).all(id);
        return send(200,areas.reverse().map(a=>({at:a.at,shape:JSON.parse(a.shape)})));
      }
      if (url.pathname === '/v1/timeline' || url.pathname === '/incident') {
        res.setHeader('Cache-Control', 'no-store');
        const id = url.searchParams.get('id');
        const data = incidentView(store,id);
        if (url.pathname === '/v1/timeline') return data
          ? send(200,{ timeline:data.timeline, sharePath:'/incident?id='+encodeURIComponent(id) })
          : send(404,{error:'No public history'});
        if (!data) { res.writeHead(302,{Location:'/incidents'}); return res.end(); }
        const body = incidentPage(store,'/incident?id='+encodeURIComponent(id),data);
        res.setHeader('Content-Type','text/html; charset=utf-8');
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      if (url.pathname === "/health") return send(200, { ok: true });
      // Owner dashboard (dashboard.mjs): a page without data, and the counts.
      // Open, without a key; neither is for other websites to read.
      if (
        url.pathname === "/dashboard" ||
        url.pathname === "/v1/stats" ||
        url.pathname === "/v1/admin/stats"
      ) {
        if (!dashboard) return send(404, { error: "Not found" });
        res.removeHeader("Access-Control-Allow-Origin");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.setHeader("Referrer-Policy", "no-referrer");
        if (url.pathname === "/dashboard") {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.setHeader("Content-Security-Policy", DASHBOARD_CSP);
          res.setHeader("X-Frame-Options", "DENY");
          const out = encode(req, res, DASHBOARD_HTML);
          res.writeHead(200);
          return res.end(out);
        }
        const stats = dashboard.stats();
        return stats
          ? send(200, { ...stats, website: appClicks.stats() })
          : send(503, { error: "Statistics unavailable" });
      }
      // Firefighting, rescue, police and medical aircraft (aircraft.mjs).
      // Every call counts as someone looking at the layer, so never cached.
      if (url.pathname === "/v1/aircraft") {
        res.setHeader("Cache-Control", "no-store");
        if (!aircraft)
          return send(503, { error: "Aircraft layer unavailable" });
        return send(200, aircraft.request());
      }
      // Flights of one aircraft, and the firefighting aircraft working on an
      // incident (flights.mjs). Reading these does not count as viewing.
      const air = url.pathname.match(
        /^\/v1\/(?:aircraft\/([0-9a-f]{6})\/flights|incidents\/([^/]{1,160})\/aircraft)$/,
      );
      if (air) {
        if (!aircraft)
          return send(503, { error: "Aircraft layer unavailable" });
        res.setHeader("Cache-Control", "public, max-age=30");
        if (air[2]) {
          let id;
          try {
            id = decodeURIComponent(air[2]);
          } catch {
            return send(400, { error: "Invalid incident" });
          }
          return send(200, aircraft.incidentAircraft(id));
        }
        const flights = aircraft.flightsOf(air[1]);
        return flights
          ? send(200, flights)
          : send(404, { error: "Unknown aircraft" });
      }
      // Rescue, police and fire vessels (vessels.mjs). The list counts as
      // someone looking at the layer, so it is never cached.
      if (url.pathname.startsWith("/v1/vessels")) {
        if (!vessels) return send(503, { error: "Vessel layer unavailable" });
        if (url.pathname === "/v1/vessels") {
          res.setHeader("Cache-Control", "no-store");
          return send(200, vessels.request());
        }
        const m = url.pathname.match(/^\/v1\/vessels\/(\d{9})\/trips$/);
        const trips = m && vessels.tripsOf(Number(m[1]));
        if (!trips) return send(404, { error: "Not found" });
        res.setHeader("Cache-Control", "public, max-age=30");
        return send(200, trips);
      }
      // Fire Danger Ratings and Total Fire Bans per district (fire-danger.mjs),
      // only with FIRE_DANGER_ENABLED on. With lat and lon: the district that
      // point lies in; without: every district.
      if (url.pathname === "/v1/fire-danger") {
        if (!fireDanger) return send(503, { error: "Fire danger unavailable" });
        res.setHeader("Cache-Control", "public, max-age=300");
        const q = url.searchParams;
        if (!q.has("lat") && !q.has("lon")) return send(200, fireDanger.all());
        const lat = Number(q.get("lat") || NaN);
        const lon = Number(q.get("lon") || NaN);
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180
        )
          return send(400, { error: "Invalid lat or lon" });
        return send(200, fireDanger.at(lat, lon));
      }
      if (url.pathname === "/v1/config") {
        res.setHeader("Cache-Control", "public, max-age=300");
        return send(200, appConfig());
      }
      // Emergency news from news sites for the app's News tab
      // (media-news.mjs). With lat and lon the answer also names the state
      // the user is in, so the app can show that state first.
      // Only items linked to an incident in the app (wish Chris 17-12-2026):
      // a story without one is news, not something the app can show you.
      if (url.pathname === "/v1/news") {
        const all = mediaNews
          ? mediaNews.list()
          : { items: [], sources: [], updated: new Date().toISOString() };
        const body = { ...all, items: all.items.filter((i) => i.incident) };
        const lat = Number(url.searchParams.get("lat"));
        const lon = Number(url.searchParams.get("lon"));
        const here =
          url.searchParams.has("lat") &&
          url.searchParams.has("lon") &&
          Number.isFinite(lat) &&
          Number.isFinite(lon) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lon) <= 180;
        res.setHeader("Cache-Control", "public, max-age=60");
        return send(
          200,
          here
            ? {
                ...body,
                region:
                  places().within(null, lat, lon, 80)[0]?.place.state ?? null,
              }
            : body,
        );
      }
      // Roads closed by fire, flood or a crash (roads.mjs), from the state
      // road agencies; only for the states whose key is set. /v1/roads gives
      // all (or one state's, ?region=) for the map; /v1/roads/near the ones
      // that belong to an incident: ?lat&lon&kind=fire|flood|storm|crash.
      if (url.pathname === "/v1/roads" || url.pathname === "/v1/roads/near") {
        res.setHeader("Cache-Control", "public, max-age=60");
        if (!roads)
          return send(200, { roads: [], updated: new Date().toISOString() });
        if (url.pathname === "/v1/roads") {
          const region = url.searchParams.get("region");
          if (region && !/^[a-z]{2,3}$/.test(region))
            return send(400, { error: "Invalid region" });
          return send(200, {
            roads: roads.all(region),
            updated: new Date().toISOString(),
          });
        }
        const lat = Number(url.searchParams.get("lat") ?? NaN);
        const lon = Number(url.searchParams.get("lon") ?? NaN);
        const kind = url.searchParams.get("kind");
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180
        )
          return send(400, { error: "Invalid lat or lon" });
        if (!["fire", "flood", "storm", "crash"].includes(kind))
          return send(400, { error: "Invalid kind" });
        return send(200, {
          roads: roads.near({ lat, lon, kind }),
          updated: new Date().toISOString(),
        });
      }
      // Wind for the next 24 hours (wind.mjs), only with MET_USER_AGENT set:
      // /v1/wind?lat&lon for one place, /v1/wind/fires?bbox=w,s,e,n for the
      // fires in that part of the map.
      if (url.pathname === "/v1/wind" || url.pathname === "/v1/wind/fires") {
        res.setHeader("Cache-Control", "public, max-age=300");
        if (!wind) return send(200, { enabled: false, wind: null, fires: [] });
        let answer;
        if (url.pathname === "/v1/wind") {
          const lat = Number(url.searchParams.get("lat") ?? NaN);
          const lon = Number(url.searchParams.get("lon") ?? NaN);
          if (!inAustralia(lat, lon))
            return send(400, { error: "Invalid lat or lon" });
          answer = wind.place(lat, lon);
        } else {
          const box = (url.searchParams.get("bbox") ?? "").split(",").map(Number);
          if (
            box.length !== 4 ||
            !box.every(Number.isFinite) ||
            box[0] >= box[2] ||
            box[1] >= box[3]
          )
            return send(400, { error: "Invalid bbox" });
          answer = wind.map(box);
        }
        return void answer.then(
          (body) => send(200, body),
          () => send(502, { error: "Wind unavailable" }),
        );
      }
      // Satellite hotspots (hotspots.mjs), only with HOTSPOTS_ENABLED on:
      // one point per grid cell in ?bbox= (or around ?lat&lon&km), for the
      // last ?hours (default 24). Off: an empty answer that says so.
      if (url.pathname === "/v1/hotspots") {
        res.setHeader("Cache-Control", "public, max-age=300");
        if (!hotspots) return send(200, { enabled: false, hotspots: [] });
        const q = hotspotQuery(url.searchParams);
        if (q.error) return send(400, { error: q.error });
        return send(200, hotspots.query(q));
      }
      // The website's map (site-map.mjs): active and recently ended incidents.
      if (url.pathname === "/v1/map") {
        const hours = Number(url.searchParams.get("hours") || 24);
        if (![24, 72].includes(hours))
          return send(400, { error: "Invalid time window" });
        res.setHeader("Cache-Control", "public, max-age=30");
        return send(200, mapData(store, news, hours));
      }
      if (url.pathname === "/v1/map/aircraft") {
        if (!aircraft)
          return send(503, { error: "Aircraft layer unavailable" });
        res.setHeader("Cache-Control", "public, max-age=10");
        return send(200, mapAircraft(aircraft.snapshot()));
      }
      // One address per page: no trailing slash, lower case, no double
      // slashes. The last also keeps a path that normalises to "//host"
      // ("/a/..//evil.com/") from becoming a redirect to another site.
      if (!url.pathname.startsWith("/v1/") && url.pathname !== "/") {
        const clean =
          url.pathname
            .replace(/\/{2,}/g, "/")
            .replace(/\/+$/, "")
            .toLowerCase() || "/";
        if (clean !== url.pathname) {
          res.setHeader("Location", clean + url.search);
          res.setHeader("Cache-Control", "public, max-age=3600");
          res.writeHead(301);
          return res.end();
        }
      }
      // The app buttons of the website: to the right store (app-link.mjs).
      if (url.pathname === "/app") {
        const ua = req.headers["user-agent"];
        const target = appTarget(ua, url.searchParams.get("from"));
        if (req.method === "GET") {
          try {
            appClicks.add(target, ua);
          } catch (error) {
            // The visitor goes to the store, counted or not.
            console.warn("App tap not counted", error.message);
          }
        }
        res.setHeader("Location", target.url);
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Vary", "User-Agent");
        res.setHeader("X-Robots-Tag", "noindex");
        res.writeHead(302);
        return res.end();
      }
      const cached = pageCache.get(url.pathname);
      const site =
        cached && Date.now() - cached.at < PAGE_CACHE_MS
          ? cached.site
          : renderSite(url.pathname, store, news);
      if (site) {
        if (!cached || cached.site !== site) {
          pageCache.set(url.pathname, { at: Date.now(), site });
          if (pageCache.size > 800)
            pageCache.delete(pageCache.keys().next().value);
        }
        res.setHeader("Content-Type", site.type);
        res.setHeader("Cache-Control", site.cache);
        const text = /^(text|application\/(xml|json))/.test(site.type);
        // Compressed bytes are kept with the cached page.
        site.encoded ??= {};
        const body = text
          ? encode(req, res, site.body, site.encoded)
          : req.method === "HEAD"
            ? undefined
            : site.body;
        res.writeHead(site.status);
        return res.end(body);
      }
      if (url.pathname === "/v1/status" || url.pathname === "/health/ready") {
        const checkedAt = new Date().toISOString();
        const health = Object.keys(sources).map((r) => ({
          ...store.health(r, Date.parse(checkedAt)),
          // Records the last snapshot skipped instead of failing the state.
          skipped: skippedByRegion.get(r) ?? null,
        }));
        const ok = health.every((s) => !s.stale);
        // Optional sources: every switch and whether it is on, and the
        // health of the ones that are. They never decide `ok`: a road feed
        // that is down must not make the service look down.
        const on = store.optional ?? [];
        res.setHeader("Cache-Control", "no-store");
        return send(url.pathname === "/health/ready" && !ok ? 503 : 200, {
          ok,
          checkedAt,
          sources: health,
          optionalSources: Object.keys(optionalSources).map((key) => ({
            source: key,
            name: optionalSources[key].name,
            switch: optionalSources[key].switch,
            enabled: on.includes(key),
            ...(on.includes(key)
              ? {
                  ...store.health(key, Date.parse(checkedAt)),
                  skipped: skippedByRegion.get(key) ?? null,
                }
              : {}),
          })),
          // Only whether each push route has a usable key, never the key
          // itself: so a wrong FCM_SERVICE_ACCOUNT shows up here (15-11-2026).
          push: { apns: apnsConfigured(), fcm: fcmConfigured() },
          // Fire danger per district; does not count towards `ok`, so a new
          // optional source cannot take readiness down.
          fireDanger: {
            enabled: !!fireDanger,
            sources: fireDanger ? fireDanger.status() : [],
          },
          roads: { enabled: !!roads, sources: roads ? roads.status() : [] },
          wind: wind ? { enabled: true, ...wind.status() } : { enabled: false },
          hotspots: hotspots
            ? { enabled: true, ...hotspots.status() }
            : { enabled: false },
        });
      }
      if (url.pathname !== "/v1/feed") return send(404, { error: "Not found" });
      const region = url.searchParams.get("region") || "vic";
      const hours = Number(url.searchParams.get("hours") || 24);
      if (
        (region !== "au" &&
          !Object.hasOwn(sources, region) &&
          !store.extraRegions?.includes(region)) ||
        ![24, 72, 168].includes(hours)
      )
        return send(400, { error: "Invalid region or time window" });
      // `extra=wa`: new states in the national feed, for apps that know
      // them. Unknown or switched-off names are ignored, never an error.
      const asked = (url.searchParams.get("extra") || "").split(",");
      const extra =
        region === "au"
          ? (store.extraRegions ?? []).filter((r) => asked.includes(r))
          : [];
      const key = `${region}|${hours}|${extra.join(",")}`;
      let hit = feedCache.get(key);
      if (
        !hit ||
        hit.version !== store.version ||
        Date.now() - hit.at > FEED_CACHE_MS
      ) {
        const result = store.feed(region, hours, Date.now(), { extra });
        if (!result)
          return send(503, {
            error: "Waiting for the first valid source update",
          });
        hit = {
          version: store.version,
          at: Date.now(),
          json: Buffer.from(JSON.stringify(result)),
          encoded: {},
        };
        feedCache.set(key, hit);
      }
      res.setHeader("Cache-Control", "public, max-age=15");
      const out = encode(req, res, hit.json, hit.encoded);
      res.writeHead(200);
      return res.end(out);
    } catch {
      return send(500, { error: "Feed temporarily unavailable" });
    }
  });
}

async function main() {
  const path = process.env.DATABASE_PATH || "./data/incidents.sqlite";
  mkdirSync(dirname(path), { recursive: true });
  const store = new IncidentStore(path);
  const push = new PushService(store.db);
  // News articles for significant incidents (articles.mjs), checked every
  // five minutes and once at start.
  const articles = new Articles(store.db);
  const refreshArticles = () => {
    try {
      const created = articles.refresh({
        placeName: (region, slug) =>
          (slug ? places().get(region, slug)?.name : null) ?? null,
        tz: (region) => STATES[region]?.tz ?? "Australia/Sydney",
        started: store.history?.started() ?? null,
      });
      if (created)
        console.log(JSON.stringify({ articles: "created", n: created }));
    } catch (error) {
      console.warn(
        JSON.stringify({
          articles: "failed",
          error: String(error).slice(0, 160),
        }),
      );
    }
  };
  refreshArticles();
  setInterval(refreshArticles, 5 * 60_000).unref();
  const aircraft = new AircraftService({
    db: store.db,
    // With the later states (WA, Tasmania) too: without `extra` the national
    // feed leaves them out, and with them every helitak at work there.
    activeFires: () =>
      (
        store.feed("au", 24, Date.now(), { extra: store.extraRegions })
          ?.incidents ?? []
      ).filter((i) => i.listed),
    activeWarnings: () =>
      store.feed("au", 24, Date.now(), { extra: store.extraRegions })
        ?.warnings ?? [],
    // Flights, fire links and take-offs (flights.mjs); AIRCRAFT_TRACKING=off
    // goes back to polling only while someone looks.
    tracking: trackingOn(),
    // Large air tanker on its way: only sent with AIR_TANKER_PUSH on.
    // Water bombing started at a fire: same switch and same choice.
    onEvent: (event) =>
      event.type === "air-tanker"
        ? push.airTanker(event)
        : event.type === "water-bombing"
          ? push.waterBombing(event)
          : null,
  });
  // Rescue and police vessels; also polls slowly when nobody looks, for trips.
  const vessels = new VesselService({ db: store.db });
  setInterval(() => void vessels.tick(), 30_000).unref();
  void vessels.tick();
  // Owner dashboard: the day's figures go to daily_stats at start and every
  // hour, so the history survives devices that are removed later.
  const dashboard = new Dashboard(store.db, { store });
  const snapshot = () => {
    try {
      dashboard.snapshot();
    } catch (error) {
      console.warn(
        JSON.stringify({
          dashboard: "snapshot failed",
          error: String(error).slice(0, 160),
        }),
      );
    }
  };
  snapshot();
  setInterval(snapshot, 3600_000).unref();
  // Fire Danger Ratings and Total Fire Bans (fire-danger.mjs): off unless
  // FIRE_DANGER_ENABLED is on. The sources are asked every 30 minutes.
  const fireDanger = fireDangerOn() ? new FireDangerService() : null;
  if (fireDanger) {
    // After each round: the evening and morning alerts (push.mjs).
    const round = async () => {
      await fireDanger.refresh();
      await push.fireDangerAlerts(fireDanger);
    };
    void round().catch(() => {});
    setInterval(() => void round().catch(() => {}), TICK_MS).unref();
  }
  // Emergency news from news sites (media-news.mjs), read every ten minutes.
  // MEDIA_NEWS=off leaves the News tab empty.
  let mediaNews = null;
  if (mediaNewsOn()) {
    try {
      mediaNews = new MediaNews(store.db);
    } catch (error) {
      // Without the history tables there is nothing to put under the news.
      console.warn(
        JSON.stringify({
          news: "unavailable",
          error: String(error).slice(0, 160),
        }),
      );
    }
  }
  if (mediaNews) {
    const round = async () => {
      try {
        const r = await mediaNews.refresh();
        if (r.added || r.linked || r.failed.length)
          console.log(JSON.stringify({ news: "read", ...r }));
      } catch (error) {
        console.warn(
          JSON.stringify({
            news: "failed",
            error: String(error).slice(0, 160),
          }),
        );
      }
    };
    // A little after start, so the incident feeds go first.
    setTimeout(() => void round(), 20_000).unref();
    setInterval(() => void round(), REFRESH_MS).unref();
  }
  // Roads closed by fire, flood or a crash (roads.mjs): only the states
  // whose road key is set; read every five minutes.
  const roads = roadSourcesOn().length ? new RoadService() : null;
  if (roads) {
    setTimeout(() => void roads.refresh(), 30_000).unref();
    setInterval(() => void roads.refresh(), ROADS_TICK_MS).unref();
  }
  // Satellite hotspots (hotspots.mjs): off unless HOTSPOTS_ENABLED is on;
  // the last 72 hours in memory, new rows every ten minutes.
  const hotspots = hotspotsOn() ? new HotspotService() : null;
  if (hotspots) {
    setTimeout(() => void hotspots.refresh(), 40_000).unref();
    setInterval(() => void hotspots.refresh(), 60_000).unref();
  }
  // Wind at the fires (wind.mjs): asked only when an app asks.
  const wind = windOn()
    ? new WindService({
        fires: () => [
          ...warningFires(aircraft.activeWarnings()).map((f) => ({
            ...f,
            warning: true,
          })),
          ...aircraft.activeFires().filter(isLandscapeFire),
        ],
      })
    : null;
  const server = createServer(
    store,
    push,
    aircraft,
    articles,
    vessels,
    dashboard,
    fireDanger,
    mediaNews,
    roads,
    hotspots,
    wind,
  );
  // Keeps the rhythm while someone has the layer open (every 10 s with
  // adsb.fi first). A tick that is not due returns at once.
  setInterval(() => void aircraft.tick(), 5_000).unref();
  // Rebuilds the fleet from NAFC and the aircraft lists once a day.
  setInterval(() => void aircraft.refreshFleetIfDue(), 15 * 60_000).unref();
  let stopping = false;
  const timers = new Set();
  const collect = async (region) => {
    try {
      let feed = await fetchSource(region);
      // A crash a fire service in the same state already lists is left out.
      if (allSources[region].traffic && !stopping)
        feed = store.withoutDuplicates(region, feed);
      // Victoria lists one call several times; the repeats are left out.
      if (!stopping) feed = store.withoutTwins(region, feed);
      skippedByRegion.set(
        region,
        feed.skipped ? { ...feed.skipped, at: new Date().toISOString() } : null,
      );
      if (!stopping) {
        const accepted = store.ingest(region, feed);
        // Alerts after a successful ingest. A push failure must never stop
        // the collector, so it is logged and left.
        if (accepted) {
          await push.process(region, feed).catch((error) => {
            console.warn(
              JSON.stringify({
                region,
                push: "failed",
                error: String(error).slice(0, 160),
              }),
            );
          });
        }
        console.log(
          JSON.stringify({
            region,
            accepted,
            incidents: feed.incidents.length,
            warnings: feed.warnings.length,
            skipped: feed.skipped?.count || 0,
            at: new Date().toISOString(),
          }),
        );
      }
    } catch (error) {
      if (!stopping) {
        const reason =
          error instanceof Error
            ? error.message.slice(0, 160)
            : "Source unavailable";
        store.fail(region, reason);
        console.warn(
          JSON.stringify({
            region,
            error: reason,
            at: new Date().toISOString(),
          }),
        );
      }
    } finally {
      if (!stopping) {
        const timer = setTimeout(() => {
          timers.delete(timer);
          void collect(region);
        }, allSources[region].interval);
        timers.add(timer);
      }
    }
  };
  server.listen(Number(process.env.PORT || 8080), "0.0.0.0");
  for (const region of activeSources()) void collect(region);
  const stop = () => {
    stopping = true;
    for (const timer of timers) clearTimeout(timer);
    server.close(() => {
      store.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 20000).unref();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  void main();
