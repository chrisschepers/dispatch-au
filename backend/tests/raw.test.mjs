import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNSW, parseQLD } from '../regional.mjs';

const pt = { type: 'Point', coordinates: [153.5, -28.3] };

void test('NSW: the RFS line, size and council (05-12-2026)', () => {
  const r = parseNSW({
    type: 'FeatureCollection',
    features: [{
      type: 'Feature', geometry: pt,
      properties: {
        title: '*REIGNITION** PACIFIC HWY, CLOTHIERS CREEK', category: 'Advice',
        guid: 'https://incidents.rfs.nsw.gov.au/api/v1/incidents/688227',
        description: 'ALERT LEVEL: Advice <br />LOCATION: PACIFIC HWY, CLOTHIERS CREEK 2484 <br />COUNCIL AREA: Tweed <br />STATUS: Under control <br />TYPE: Grass Fire <br />FIRE: Yes <br />SIZE: 5 ha <br />UPDATED: 5 Dec 2026 11:20',
      },
    }],
  });
  const x = r.incidents[0];
  assert.equal(x.raw, 'Grass Fire - *REIGNITION** PACIFIC HWY, CLOTHIERS CREEK');
  assert.equal(x.sizeText, '5 ha');
  assert.equal(x.council, 'Tweed');
});

void test('QLD: type, details and place; a warning keeps its whole text', () => {
  const r = parseQLD({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', geometry: pt, properties: { UniqueID: 'QF7-1', Incident_Type: 'FIRE BUSHFIRE', MIN_Details: 'GRASS FIRE', Location_Name: 'LONGTON STN', Locality: 'PENTLAND', Location: 'Unknown', GroupedType: 'FIRE VEGETATION', CurrentStatus: 'Going', VehiclesAssigned: 2 } },
      { type: 'Feature', geometry: pt, properties: { UniqueID: 'WARN-1', WarningTitle: 'AVOID SMOKE - Howard', WarningLevel: 'Advice', WarningText: `Thick smoke.\r\n\r\nWhat you should do:\r\n\r\n- Stay inside.${' x'.repeat(400)}`, Header: 'Thick smoke.', ItemExpiryDateTimeLocal_ISO: '2099-01-01T00:00:00+10:00' } },
    ],
  });
  assert.equal(r.incidents[0].raw, 'FIRE BUSHFIRE - GRASS FIRE - LONGTON STN - PENTLAND');
  assert.equal(r.warnings[0].raw, 'AVOID SMOKE - Howard');
  assert.match(r.warnings[0].text, /^Thick smoke\.\n\nWhat you should do:\n\n- Stay inside\./);
  assert.ok(r.warnings[0].text.length > 500);
});
