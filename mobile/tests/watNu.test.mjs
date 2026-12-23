import assert from 'node:assert/strict';
import { test } from 'node:test';
import { watNu } from '../src/watNu.ts';
import { statenBij, vertraagdBij } from '../src/bronVertraagd.ts';

test('what to do now: only from Watch and Act, SES only for storm and flood', () => {
  assert.equal(watNu(0, 'Fire'), null);
  assert.equal(watNu(1, 'Storm'), null);
  assert.deepEqual(watNu(3, 'Fire').bellen.map((b) => b.nummer), ['000']);
  assert.deepEqual(watNu(2, 'Storm').bellen.map((b) => b.nummer), ['000', '132 500']);
  assert.match(watNu(3, 'Fire').uitleg, /highest level/);
});

test('the state of a place, both sides near a border', () => {
  const een = { Melbourne: [-37.81, 144.96, 'vic'], Sydney: [-33.87, 151.21, 'nsw'], Dubbo: [-32.24, 148.6, 'nsw'],
    Brisbane: [-27.47, 153.03, 'qld'], Cairns: [-16.92, 145.77, 'qld'], MountIsa: [-20.73, 139.49, 'qld'],
    Adelaide: [-34.93, 138.6, 'sa'], Perth: [-31.95, 115.86, 'wa'], Hobart: [-42.88, 147.33, 'tas'],
    Launceston: [-41.44, 147.14, 'tas'], Bendigo: [-36.76, 144.28, 'vic'], Wagga: [-35.11, 147.37, 'nsw'],
    Bairnsdale: [-37.83, 147.63, 'vic'], BrokenHill: [-31.95, 141.47, 'nsw'], Bega: [-36.67, 149.84, 'nsw'] };
  for (const [naam, [lat, lon, staat]] of Object.entries(een)) assert.deepEqual(statenBij(lat, lon), [staat], naam);
  assert.deepEqual(statenBij(-36.08, 146.92).sort(), ['nsw', 'vic']); // Albury-Wodonga
  assert.ok(statenBij(-35.28, 149.13).includes('act'));
  assert.deepEqual(statenBij(-12.46, 130.84), []); // Darwin
});

test('says a source is late only for your state and only after a real gap', () => {
  const nu = Date.parse('2026-12-23T10:00:00Z');
  const bron = (region, minuten) => ({ region, ready: true, fetchedAt: new Date(nu - minuten * 60_000).toISOString() });
  const sydney = { lat: -33.87, lon: 151.21 };
  assert.equal(vertraagdBij([bron('nsw', 10), bron('vic', 500)], sydney, nu), null);
  assert.equal(vertraagdBij([bron('nsw', 41)], sydney, nu).staat, 'New South Wales');
  assert.equal(vertraagdBij([{ region: 'nsw', ready: false, fetchedAt: null }], sydney, nu).sinds, null);
  assert.equal(vertraagdBij(undefined, sydney, nu), null);
  assert.equal(vertraagdBij([bron('nsw', 41)], null, nu), null);
});
