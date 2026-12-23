import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseWind, parseWindKaart, windOver, windTitel, windRegel, windVerandering, streek, naar, overTekst,
} from '../src/windData.ts';
import { schoneKeuze, standaardKeuze } from '../src/kaartFilter.ts';

const T0 = Date.parse('2026-12-23T08:00:00Z');
const wind = (hours) => parseWind({ start: '2026-12-23T08:00:00Z', hours });
const gelijk = (n, u) => Array.from({ length: n }, () => u);

void test('wind: checked; broken hours end the forecast', () => {
  assert.equal(wind([[350, 20], ['x', 3], [10, 10]]).uren.length, 1);
  assert.equal(wind([]), null);
  assert.equal(parseWind(null), null);
  const k = parseWindKaart({ enabled: true, fires: [
    { id: 'a', lat: -41.3, lon: 147.2, wind: { start: '2026-12-23T08:00:00Z', hours: [[10, 20]] } },
    { id: 'b', lat: -41.3, lon: 147.2, wind: null }, null,
  ] });
  assert.equal(k.branden.length, 1);
  assert.equal(parseWindKaart(null).aan, false);
});

void test('the hour follows the clock, not the start of the forecast', () => {
  const w = wind([[0, 10], [0, 20], [0, 30]]);
  assert.equal(windOver(w, 0, T0 + 65 * 60_000).kmh, 20);
  assert.equal(windOver(w, 1, T0 + 65 * 60_000).kmh, 30);
  assert.equal(windOver(w, 5, T0), null);
});

void test('words: from where, and where to', () => {
  const u = { van: 315, kmh: 35 };
  assert.equal(windTitel(u), 'North-westerly wind, 35 km/h');
  assert.equal(windRegel(u), 'Blowing towards the south-east');
  assert.equal(naar(u), 135);
  assert.equal(streek(359), 'north');
  assert.equal(windTitel({ van: 10, kmh: 3 }), 'Light wind, 3 km/h');
  assert.equal(overTekst(6), 'In 6 hours');
});

void test('change: a turn first, then picking up, else nothing', () => {
  assert.equal(
    windVerandering(wind([...gelijk(5, [330, 40]), ...gelijk(10, [220, 45])]), T0),
    'Expected to turn south-westerly in about 5 hours, 45 km/h',
  );
  assert.equal(
    windVerandering(wind([[0, 20], ...gelijk(12, [10, 38])]), T0),
    'Expected to pick up to 38 km/h in about an hour',
  );
  // Through north is a small turn, not a big one.
  assert.equal(windVerandering(wind([[350, 20], ...gelijk(12, [15, 22])]), T0), null);
});

void test('the layer is on by default and an old choice keeps working', () => {
  assert.equal(standaardKeuze(['Fire']).wind, true);
  assert.equal(schoneKeuze({ wegen: false }, ['Fire']).wind, true);
  assert.equal(schoneKeuze({ wind: false }, ['Fire']).wind, false);
});
