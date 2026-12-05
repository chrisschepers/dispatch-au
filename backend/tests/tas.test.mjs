import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTASWarnings } from '../extra-sources.mjs';
import { extraRegions, optionalSources } from '../source-config.mjs';

const xml = readFileSync(new URL('./fixtures/tasalert-cap-2026-12-06.xml', import.meta.url), 'utf8');
const NOW = '2026-12-05T16:00:00.000Z';

void test('TasALERT: warnings with a level, the area and the centre', () => {
  const r = parseTASWarnings(xml, NOW);
  assert.equal(r.incidents.length, 0);
  // Storm Advice and Bushfire Watch and Act; the smoke alert and the grants
  // notice have no level and stay out.
  assert.equal(r.warnings.length, 2);
  const fire = r.warnings.find((w) => w.level === 'Watch and Act');
  assert.ok(fire);
  assert.match(fire.id, /^tas:warning:/);
  assert.equal(fire.category, 'fire');
  assert.equal(fire.agency, 'Parks and Wildlife Service');
  assert.match(fire.location, /Wingaroo/);
  assert.equal(fire.geometry?.type, 'Polygon');
  const [lat, lon] = fire.areaPoint;
  assert.ok(lat < -39 && lat > -44 && lon > 143 && lon < 149, 'centre in Tasmania');
  const storm = r.warnings.find((w) => w.level === 'Advice');
  assert.equal(storm.category, 'storm');
  assert.equal(r.sourceUpdated, '2026-12-05T15:03:03.000Z');
});

void test('TasALERT: expired and cancelled alerts drop out, nonsense throws', () => {
  assert.equal(parseTASWarnings(xml, '2027-01-01T00:00:00.000Z').warnings.length, 0);
  const cancelled = xml.replaceAll('<msgType>Alert</msgType>', '<msgType>Cancel</msgType>');
  assert.equal(parseTASWarnings(cancelled, NOW).warnings.length, 0);
  assert.throws(() => parseTASWarnings('<html></html>', NOW));
  assert.throws(() => parseTASWarnings('<!DOCTYPE x><EDXLDistribution/>', NOW));
});

void test('Tasmania only with TAS_ENABLED, as an extra state, with the TFS disclaimer', () => {
  assert.deepEqual(extraRegions({}), []);
  assert.deepEqual(extraRegions({ TAS_ENABLED: 'on' }), ['tas']);
  assert.match(optionalSources.tas.attribution, /ABC Local Radio/);
  assert.ok(optionalSources.tas.attribution.length < 200);
  assert.match(optionalSources.tas.attribution, /CC BY 4\.0/);
});
