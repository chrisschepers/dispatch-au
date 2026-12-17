import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HotspotService,
  KEEP_HOURS,
  accuracyKm,
  cellDegrees,
  gridHotspots,
  hotspotQuery,
  hotspotUrl,
  hotspotsOn,
  parseHotspotCsv,
} from '../hotspots.mjs';
import { STATIC_HEAT, staticHeatSite } from '../staticHeat.mjs';
import { createServer } from '../server.mjs';
import { IncidentStore } from '../store.mjs';

// 200 real rows of the DEA Hotspots WFS (CSV) of 17-12-2026: 120 in NSW and
// Victoria, 80 from one area in the Gulf Country (QLD). Detections from
// 15-12 17:58 to 16-12 03:51 UTC; Himawari, NOAA 20/21 and Aqua.
const sample = readFileSync(
  new URL('./fixtures/dea-hotspots-2026-12-17.csv', import.meta.url),
  'utf8',
);
const NOW = Date.parse('2026-12-16T06:00:00Z');

void test('switch: hotspots are off unless HOTSPOTS_ENABLED is on', () => {
  assert.equal(hotspotsOn({}), false);
  assert.equal(hotspotsOn({ HOTSPOTS_ENABLED: 'off' }), false);
  assert.equal(hotspotsOn({ HOTSPOTS_ENABLED: ' On ' }), true);
  assert.equal(hotspotsOn({ HOTSPOTS_ENABLED: '1' }), true);
});

void test('csv: every real row parses, times are UTC, accuracy in km', () => {
  const { rows, skipped, lastLoad } = parseHotspotCsv(sample);
  assert.equal(rows.length, 200);
  assert.equal(skipped, 0);
  const first = rows[0];
  assert.equal(first.lat, -32.0654);
  assert.equal(first.lon, 149.0205);
  assert.equal(first.at, Date.parse('2026-12-15T17:58:28Z'));
  assert.equal(first.satellite, 'HIMAWARI-9');
  assert.equal(first.sensor, 'AHI');
  assert.equal(first.accuracyKm, 2);
  assert.ok(lastLoad >= Date.parse('2026-12-16T03:51:03Z'));
  assert.equal(accuracyKm('± 0.375km'), 0.375);
  assert.equal(accuracyKm('± 375 m'), 0.375);
  assert.equal(accuracyKm(''), null);
});

void test('csv: low confidence, broken places and times are skipped, quotes are read', () => {
  const head = 'FID,satellite,sensor,product,load_dt,latitude,longitude,datetime,power,confidence,accuracy';
  const csv = [
    head,
    'a,"NOAA 21",VIIRS,AFIMG,2026-12-16T01:00:00,-20,140,2026-12-16T00:50:00,3,30,± 0.375km',
    'b,NOAA 21,VIIRS,AFIMG,2026-12-16T01:00:00,x,140,2026-12-16T00:50:00,3,80,± 0.375km',
    'c,NOAA 21,VIIRS,AFIMG,2026-12-16T01:00:00,-20,140,,3,80,± 0.375km',
    'd,"Sat, quoted",VIIRS,AFIMG,2026-12-16T01:00:00,-20,140,2026-12-16T00:50:00,3,100,± 0.375km',
  ].join('\n');
  const { rows, skipped } = parseHotspotCsv(csv);
  assert.equal(skipped, 3);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].satellite, 'Sat, quoted');
  assert.throws(() => parseHotspotCsv('FID,foo\n1,2'), /without latitude/);
});

void test('csv: detections at a fixed heat source are left out, but move lastLoad on', () => {
  const head = 'FID,satellite,sensor,load_dt,latitude,longitude,datetime,confidence';
  const csv = [
    head,
    // The Karratha gas flares, 1 km from the centre of the site.
    'a,NOAA 20,VIIRS,2026-12-16T02:00:00,-20.603,116.768,2026-12-16T01:50:00,80',
    // Port Kembla steelworks.
    'b,NOAA 21,VIIRS,2026-12-16T01:00:00,-34.461,150.884,2026-12-16T00:50:00,100',
    // A real fire 15 km south of Karratha stays.
    'c,NOAA 21,VIIRS,2026-12-16T01:00:00,-20.75,116.8,2026-12-16T00:50:00,80',
  ].join('\n');
  const { rows, skipped, industrial, lastLoad } = parseHotspotCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lat, -20.75);
  assert.equal(industrial, 2);
  assert.equal(skipped, 0);
  assert.equal(lastLoad, Date.parse('2026-12-16T02:00:00Z'));
});

void test('static heat: inside the radius is a site, just outside is not', () => {
  const kembla = STATIC_HEAT.find((s) => /Kembla/.test(s.name));
  assert.equal(staticHeatSite(kembla.lat, kembla.lon), kembla);
  // 0.025° north ≈ 2.8 km: inside 3 km; 0.03° ≈ 3.3 km: outside.
  assert.equal(staticHeatSite(kembla.lat + 0.025, kembla.lon), kembla);
  assert.equal(staticHeatSite(kembla.lat + 0.03, kembla.lon), null);
  // Sydney CBD and Melbourne CBD are no site.
  assert.equal(staticHeatSite(-33.87, 151.21), null);
  assert.equal(staticHeatSite(-37.81, 144.96), null);
  for (const s of STATIC_HEAT) {
    assert.ok(s.km >= 2 && s.km <= 4, s.name);
    assert.ok(s.lat < -9 && s.lat > -44 && s.lon > 112 && s.lon < 155, s.name);
  }
});

void test('grid: one fire seen many times is one point, the latest, with the count', () => {
  const { rows } = parseHotspotCsv(sample);
  const g = gridHotspots(rows, { hours: 72, now: NOW });
  assert.ok(g.total < rows.length, 'repeats are merged');
  const counted = g.hotspots.reduce((n, h) => n + h.detections, 0);
  assert.equal(counted, rows.length, 'every detection is in exactly one cell');
  // Newest first.
  for (let i = 1; i < g.hotspots.length; i++)
    assert.ok(g.hotspots[i - 1].time >= g.hotspots[i].time);
  for (const h of g.hotspots) {
    assert.ok(h.first <= h.time);
    assert.ok(h.hoursAgo >= 0);
  }
});

void test('grid: time window, area and cap', () => {
  const { rows } = parseHotspotCsv(sample);
  const day = gridHotspots(rows, { hours: 72, now: NOW });
  const recent = gridHotspots(rows, { hours: 3, now: NOW });
  assert.ok(recent.total < day.total);
  assert.ok(recent.hotspots.every((h) => h.hoursAgo <= 3));
  // Only the Gulf Country block.
  const qld = gridHotspots(rows, { bbox: [141, -18, 143, -16], hours: 72, now: NOW });
  assert.ok(qld.total > 0);
  assert.ok(qld.hotspots.every((h) => h.lat > -18 && h.lat < -16 && h.lon > 141 && h.lon < 143));
  const capped = gridHotspots(rows, { hours: 72, now: NOW, max: 3 });
  assert.equal(capped.hotspots.length, 3);
  assert.equal(capped.truncated, day.total > 3);
});

void test('grid: around a point, with the distance', () => {
  const { rows } = parseHotspotCsv(sample);
  const near = gridHotspots(rows, { near: { lat: -32.0654, lon: 149.0205, km: 10 }, hours: 72, now: NOW });
  assert.ok(near.total >= 1);
  assert.ok(near.hotspots.every((h) => h.km <= 10));
});

void test('cell: 2 km zoomed in, coarser on a big area', () => {
  assert.equal(cellDegrees(null), 0.02);
  assert.equal(cellDegrees([150, -34, 150.5, -33.5]), 0.02);
  assert.equal(cellDegrees([112, -44, 154, -10]), 42 / 80);
});

void test('query string: bbox, point, hours and max are checked', () => {
  const q = (s) => hotspotQuery(new URLSearchParams(s));
  assert.deepEqual(q('bbox=140,-20,142,-18&hours=6'), { bbox: [140, -20, 142, -18], hours: 6, max: 400 });
  assert.deepEqual(q('lat=-33&lon=151&km=15'), { near: { lat: -33, lon: 151, km: 15 }, hours: 24, max: 400 });
  assert.equal(q('bbox=142,-20,140,-18').error, 'Invalid bbox');
  assert.equal(q('bbox=1,2,3').error, 'Invalid bbox');
  assert.equal(q('hours=100').error, 'Invalid hours');
  assert.equal(q('max=0').error, 'Invalid max');
  assert.equal(q('lat=-33&lon=151&km=500').error, 'Invalid km');
  assert.equal(q('lat=x&lon=151').error, 'Invalid lat or lon');
});

void test('url: the first round asks the window, later rounds only what was loaded since', () => {
  const first = new URL(hotspotUrl({ hours: KEEP_HOURS }));
  assert.equal(first.searchParams.get('outputFormat'), 'csv');
  assert.match(first.searchParams.get('CQL_FILTER'), /hours_since_hotspot<=72 AND confidence>=50/);
  const next = new URL(hotspotUrl({ since: '2026-12-16T03:51:03.000' }));
  assert.match(next.searchParams.get('CQL_FILTER'), /load_dt>'2026-12-16T03:51:03.000' AND confidence>=50/);
});

const csvResponse = (body, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'text/csv' } });

void test('service: first the window, then increments; a failure keeps what there is', async () => {
  let now = NOW;
  const asked = [];
  let answer = () => csvResponse(sample);
  const service = new HotspotService({
    now: () => now,
    fetcher: async (url) => {
      asked.push(new URL(url).searchParams.get('CQL_FILTER'));
      return answer();
    },
  });
  assert.equal(service.status().state, 'unavailable');
  await service.refresh();
  assert.equal(service.rows.length, 200);
  assert.match(asked[0], /hours_since_hotspot/);
  assert.equal(service.status().state, 'healthy');

  // Not due yet: nothing asked.
  await service.refresh();
  assert.equal(asked.length, 1);

  // Ten minutes on: only what was loaded since the newest row.
  now += 10 * 60_000;
  const head = sample.split('\n')[0];
  answer = () =>
    csvResponse(`${head}\nz,NOAA 21,VIIRS,AFIMG,2026-12-16T06:05:00.000,-25,135,2026-12-16T05:55:00,12,100,± 0.375km\n`);
  await service.refresh();
  assert.match(asked[1], /^load_dt>'2026-12-16T/);
  assert.equal(service.rows.length, 201);

  // The source fails: the rows stay, the failure shows.
  now += 10 * 60_000;
  answer = () => csvResponse('nope', 503);
  await service.refresh();
  assert.equal(service.rows.length, 201);
  assert.equal(service.status().consecutiveFailures, 1);
  assert.match(service.status().error, /503/);

  // GeoServer's XML exception with status 200 is a failure too.
  now += 4 * 60_000;
  answer = () => csvResponse('<?xml version="1.0"?><ows:ExceptionReport/>');
  await service.refresh();
  assert.equal(service.status().consecutiveFailures, 2);

  // Days on, the old rows fall out of the 72-hour window; with nothing left
  // the next round asks the whole window again.
  now += 100 * 3_600_000;
  answer = () => csvResponse(`${head}\n`);
  await service.refresh({ force: true });
  assert.equal(service.rows.length, 0);
  const out = service.query({ hours: 72 });
  assert.equal(out.hotspots.length, 0);
  now += 10 * 60_000;
  await service.refresh();
  assert.match(asked.at(-1), /hours_since_hotspot/);
  assert.match(out.attribution, /Geoscience Australia/);
  assert.match(out.disclaimer, /Not every hotspot is a fire/);
});

void test('route: /v1/hotspots says when it is off, and checks its query', async () => {
  const store = new IncidentStore();
  const service = new HotspotService({ now: () => NOW, fetcher: async () => csvResponse(sample) });
  await service.refresh();
  const off = createServer(store);
  const on = createServer(store, null, null, null, null, null, null, null, null, service);
  const ask = async (server, path) => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`);
      return { status: res.status, body: await res.json() };
    } finally {
      await new Promise((r) => server.close(r));
    }
  };
  const a = await ask(off, '/v1/hotspots?bbox=140,-20,142,-18');
  assert.equal(a.status, 200);
  assert.deepEqual(a.body.hotspots, []);
  assert.equal(a.body.enabled, false);
  const b = await ask(on, '/v1/hotspots?bbox=141,-18,143,-16&hours=72');
  assert.equal(b.status, 200);
  assert.equal(b.body.enabled, true);
  assert.ok(b.body.hotspots.length > 0);
  const c = await ask(on, '/v1/hotspots?bbox=bad');
  assert.equal(c.status, 400);
  const s = await ask(on, '/v1/status');
  assert.equal(s.body.hotspots.enabled, true);
  assert.equal(s.body.hotspots.state, 'healthy');
  const s2 = await ask(off, '/v1/status');
  assert.equal(s2.body.hotspots.enabled, false);
});
