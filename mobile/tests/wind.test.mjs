import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWind, windNu, windTitel, windRegel, streek, naar, benedenwinds, beeldOm, vlakUitleg } from '../src/windData.ts';

const T0 = Date.parse('2026-12-23T08:00:00Z');
const wind = (hours) => parseWind({ start: '2026-12-23T08:00:00Z', hours });

void test('wind: checked; broken hours end the list', () => {
  assert.equal(wind([[350, 20], ['x', 3], [10, 10]]).uren.length, 1);
  assert.equal(wind([]), null);
  assert.equal(parseWind(null), null);
});

void test('the hour follows the clock; numbers that are too old show nothing', () => {
  const w = wind([[0, 10], [0, 20], [0, 30]]);
  assert.equal(windNu(w, T0 + 65 * 60_000).kmh, 20);
  assert.equal(windNu(w, T0 + 5 * 3_600_000), null);
});

void test('words: from where, and where to', () => {
  const u = { van: 315, kmh: 35 };
  assert.equal(windTitel(u), 'North-westerly wind, 35 km/h');
  assert.equal(windRegel(u), 'Blowing towards the south-east');
  assert.equal(naar(u), 135);
  assert.equal(streek(359), 'north');
  assert.equal(windTitel({ van: 10, kmh: 3 }), 'Light wind, 3 km/h');
});

const LAT = -41.4, LON = 147.2;
const km = (p) => [(p.longitude - LON) * 111.2 * Math.cos((LAT * Math.PI) / 180), (p.latitude - LAT) * 111.2];
const uiterste = (v) => { const k = v.map(km); return {
  west: Math.min(...k.map((q) => q[0])), oost: Math.max(...k.map((q) => q[0])),
  zuid: Math.min(...k.map((q) => q[1])), noord: Math.max(...k.map((q) => q[1])) }; };

void test('downwind: the area lies where the wind blows to, short and broad', () => {
  const r = uiterste(benedenwinds(LAT, LON, { van: 270, kmh: 20 }, null, false)); // westerly: to the east
  assert.ok(Math.abs(r.oost - 3.5) < 0.05 && Math.abs(r.west + 0.5) < 0.05, JSON.stringify(r));
  assert.ok(r.noord > 2 && r.zuid < -2);
  const s = uiterste(benedenwinds(LAT, LON, { van: 0, kmh: 45 }, null, true)); // northerly: to the south
  assert.ok(Math.abs(s.zuid + 7) < 0.05 && Math.abs(s.noord - 2) < 0.05, JSON.stringify(s));
});

void test('downwind: starts at the published area; none with a huge area', () => {
  const vak = (g) => ({ type: 'Polygon', coordinates: [[[LON - g, LAT - g], [LON + g, LAT - g], [LON + g, LAT + g], [LON - g, LAT + g], [LON - g, LAT - g]]] });
  const v = benedenwinds(LAT, LON, { van: 270, kmh: 20 }, vak(0.05), true);
  const r = uiterste(v);
  assert.ok(Math.abs(r.noord - 0.05 * 111.2 - 3 * Math.sin((35 * Math.PI) / 180)) < 0.05);
  assert.ok(r.oost > 0.05 * 83 + 2.9);
  assert.equal(benedenwinds(LAT, LON, { van: 270, kmh: 40 }, vak(0.3), true), null);
  const b = beeldOm(v);
  assert.ok(v.every((p) => Math.abs(p.latitude - b.latitude) < b.latitudeDelta / 2 && Math.abs(p.longitude - b.longitude) < b.longitudeDelta / 2));
});

void test('downwind: light wind goes all the way around; stronger wind reaches further', () => {
  const r = uiterste(benedenwinds(LAT, LON, { van: 270, kmh: 6 }, null, false));
  for (const x of [r.oost, -r.west, r.noord, -r.zuid]) assert.ok(Math.abs(x - 2.5) < 0.05, JSON.stringify(r));
  const oost = (kmh) => uiterste(benedenwinds(LAT, LON, { van: 270, kmh }, null, false)).oost;
  assert.ok(oost(20) < oost(35) && oost(35) < oost(60));
  assert.match(vlakUitleg({ van: 270, kmh: 6 }), /all the way around/);
  assert.match(vlakUitleg({ van: 270, kmh: 20 }), /downwind/);
});
