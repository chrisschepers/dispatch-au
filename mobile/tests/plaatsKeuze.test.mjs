import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plaatsenUit } from '../src/plaatsKeuze.ts';

const r = (lat, address) => ({ lat: String(lat), lon: '147.1', address });

void test('a suburb keeps its own name, with the state', () => {
  assert.deepEqual(plaatsenUit([
    r(-33.813, { suburb: 'Parramatta', state: 'New South Wales' }),
    r(-33.806, { city: 'Sydney', municipality: 'City of Parramatta Council', state: 'New South Wales' }),
  ], 'Parramatta').map((p) => p.naam), ['Parramatta, NSW']);
  assert.deepEqual(plaatsenUit([
    r(-38.145, { suburb: 'Frankston', city: 'Melbourne', state: 'Victoria' }),
    r(-38.142, { suburb: 'Frankston', city: 'Melbourne', state: 'Victoria' }),
  ], 'frankston').map((p) => p.naam), ['Frankston, VIC']);
});

void test('the same name in two states gives two choices; a farm with that name gives none', () => {
  assert.deepEqual(plaatsenUit([
    r(-41.436, { suburb: 'Trevallyn', city: 'Launceston', state: 'Tasmania' }),
    r(-32.481, { hamlet: 'Trevallyn', state: 'New South Wales' }),
    r(-29.618, { town: 'Delungra', state: 'New South Wales' }),
  ], 'Trevallyn').map((p) => p.naam), ['Trevallyn, TAS', 'Trevallyn, NSW']);
});

void test('a postcode still finds its place; rows without a name or point are skipped', () => {
  assert.deepEqual(plaatsenUit([r(-38.1, { suburb: 'Frankston', state: 'Victoria' })], '3199').map((p) => p.naam), ['Frankston, VIC']);
  assert.deepEqual(plaatsenUit([r(-38.1, { state: 'Victoria' }), { address: { town: 'Yass' } }], 'Yass'), []);
});
