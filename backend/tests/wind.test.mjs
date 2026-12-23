import { test } from "node:test";
import assert from "node:assert/strict";
import {
  WindService,
  hoursFrom,
  inAustralia,
  parseForecast,
  pickFires,
  windOn,
} from "../wind.mjs";

const T0 = Date.parse("2026-12-23T08:00:00Z");
const HOUR = 3_600_000;
const forecast = (n = 40) => ({
  properties: {
    timeseries: [
      ...Array.from({ length: n }, (_, i) => ({
        time: new Date(T0 + i * HOUR).toISOString(),
        data: { instant: { details: { wind_speed: 10, wind_from_direction: 359.8 } } },
      })),
      // From here every six hours.
      {
        time: new Date(T0 + (n + 5) * HOUR).toISOString(),
        data: { instant: { details: { wind_speed: 1, wind_from_direction: 10 } } },
      },
    ],
  },
});
const answer = (status, body, headers = {}) => ({
  ok: status === 200,
  status,
  headers: new Headers(headers),
  json: async () => body,
});

void test("forecast: hourly part only, km/h, direction stays below 360", () => {
  const rows = parseForecast(forecast());
  assert.equal(rows.length, 40);
  assert.deepEqual(rows[0], { at: T0, from: 0, kmh: 36 });
  assert.throws(() => parseForecast({}));
});

void test("hours start at the current hour; an old forecast gives nothing", () => {
  const rows = parseForecast(forecast());
  assert.equal(hoursFrom(rows, T0 + 2.5 * HOUR)[0].at, T0 + 2 * HOUR);
  assert.equal(hoursFrom(rows, T0).length, 25);
  assert.equal(hoursFrom(rows, T0 + 41 * HOUR), null);
  assert.equal(hoursFrom(rows, T0 - 5 * HOUR), null);
});

void test("off without a name to go by", () => {
  assert.equal(windOn({}), false);
  assert.equal(windOn({ MET_USER_AGENT: "a.example" }), true);
  assert.equal(windOn({ MET_USER_AGENT: "a.example", WIND_ENABLED: "off" }), false);
  assert.equal(inAustralia(-41.3, 147.2), true);
  assert.equal(inAustralia(52, 5), false);
  assert.equal(inAustralia(NaN, 147), false);
});

void test("arrows: warnings first, not on top of each other, only in view", () => {
  const f = (id, lat, lon, warning = false) => ({ id, point: [lat, lon], warning });
  const picked = pickFires(
    [f("a", -41.3, 147.1), f("b", -41.31, 147.12, true), f("c", -41, 148), f("d", -20, 130)],
    [146, -42, 149, -40],
  );
  assert.deepEqual(picked.map((x) => x.id), ["b", "c"]);
});

void test("one request per place until it expires, then conditional; 429 pauses", async () => {
  let now = T0;
  let next = answer(200, forecast(), {
    expires: new Date(T0 + HOUR).toUTCString(),
    "last-modified": "Wed, 23 Dec 2026 07:00:00 GMT",
  });
  const asked = [];
  const svc = new WindService({
    userAgent: "app.example",
    now: () => now,
    fetcher: async (url, o) => {
      asked.push([url, o.headers]);
      return next;
    },
    fires: () => [{ id: "x", point: [-41.34, 147.17] }],
  });
  const [a] = await Promise.all([svc.place(-41.34, 147.17), svc.place(-41.32, 147.21)]);
  assert.equal(asked.length, 1);
  assert.match(asked[0][0], /lat=-41\.3&lon=147\.2$/);
  assert.equal(asked[0][1]["User-Agent"], "app.example");
  assert.deepEqual(a.wind.hours[0], [0, 36]);
  assert.match(a.source, /MET Norway/);

  now = T0 + 1.1 * HOUR;
  next = answer(304, null, {});
  const m = await svc.map([146, -42, 149, -40]);
  assert.equal(asked.length, 2);
  assert.ok(asked[1][1]["If-Modified-Since"]);
  assert.equal(m.fires[0].id, "x");
  assert.equal(m.fires[0].wind.start, new Date(T0 + HOUR).toISOString());

  // A failure keeps the forecast there is; other places are not asked either.
  now = T0 + 2 * HOUR;
  next = answer(429, null, {});
  assert.ok((await svc.place(-41.34, 147.17)).wind);
  assert.equal((await svc.place(-35, 149)).wind, null);
  assert.equal(asked.length, 3);
});
