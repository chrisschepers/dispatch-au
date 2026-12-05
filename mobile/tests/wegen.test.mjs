import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWegen, wegSoortVoor, wegZin, wegNaam, uniekeWegen } from '../src/wegData.ts';
import { schoneKeuze, standaardKeuze } from '../src/kaartFilter.ts';

const voorbeeld = {
  roads: [
    {
      id: 'vic:road:vr-1', region: 'vic', source: 'VicTraffic', lat: -36.27, lon: 143.35,
      line: [[-36.27, 143.35], [-36.28, '143.36'], ['x', 1]],
      cause: 'flood', closure: 'road', title: 'Road closed both directions due to flood.',
      road: 'CALDER HIGHWAY', place: 'Charlton', direction: 'Both directions', lanes: null,
      advice: [], delay: null, diversion: false, started: '2026-12-03T00:00:00Z', longTerm: false,
    },
    { id: 'nsw:road:lt-2', region: 'nsw', source: 'Live Traffic NSW', lat: '-33.7', lon: 150.3, cause: 'crash', closure: 'lanes', title: 'Crash', road: 'Great Western Highway', place: 'Katoomba', direction: 'Westbound', lanes: '1 of 2 lanes closed', advice: ['Exercise caution'], delay: 'Expect delays', diversion: true, km: 0.4 },
    { id: 'kapot', lat: 0, lon: 0 },
    { lat: -30, lon: 150 },
  ],
};

void test('roads: checked, broken rows left out', () => {
  const w = parseWegen(voorbeeld);
  assert.equal(w.length, 2);
  assert.equal(w[0].lijn.length, 2); // the 'x' point is dropped
  assert.equal(w[1].lat, -33.7); // text becomes a number
  assert.equal(w[1].km, 0.4);
  assert.deepEqual(parseWegen(null), []);
  assert.deepEqual(parseWegen({ roads: 'x' }), []);
});

void test('roads: the sentence and the name', () => {
  const [flood, crash] = parseWegen(voorbeeld);
  assert.equal(wegZin(flood), 'Closed both directions due to flooding');
  assert.equal(uniekeWegen([flood, { ...flood, id: 'x' }, crash]).length, 2);
  assert.equal(wegNaam(flood), 'Calder Highway, Charlton');
  assert.equal(wegZin(crash), '1 of 2 lanes closed westbound · Expect delays, diversion in place');
});

void test('which roads belong to an incident', () => {
  assert.equal(wegSoortVoor({ discipline: 'Fire', title: 'Bushfire' }), 'fire');
  assert.equal(wegSoortVoor({ discipline: 'Fire', title: 'Structure fire' }), null);
  assert.equal(wegSoortVoor({ discipline: 'Fire', title: 'Vehicle fire' }), null);
  assert.equal(wegSoortVoor({ discipline: 'Storm', title: 'Severe thunderstorm' }), 'flood');
  assert.equal(wegSoortVoor({ discipline: 'Other', title: 'Flood Watch and Act' }), 'flood');
  assert.equal(wegSoortVoor({ discipline: 'Rescue', title: 'Road crash' }), 'crash');
  assert.equal(wegSoortVoor({ discipline: 'Other', kind: 'warning', title: 'Watch and Act', status: 'Moderate', location: 'Loddon River Loddon Weir to Kerang' }), 'flood');
  assert.equal(wegSoortVoor({ discipline: 'Other', kind: 'warning', title: 'Advice', status: 'Smoke', location: 'Melbourne' }), null);
  assert.equal(wegSoortVoor({ discipline: 'Ambulance', title: 'Medical' }), null);
});

void test('the roads layer is on by default and kept', () => {
  assert.equal(standaardKeuze(['Fire']).wegen, true);
  assert.equal(schoneKeuze({ wegen: false }, ['Fire']).wegen, false);
  assert.equal(schoneKeuze({ wegen: 'ja' }, ['Fire']).wegen, true);
});
