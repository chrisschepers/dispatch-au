import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseHotspots, hotspotStijl, gloedMaat, gloedDekking, geledenTekst, nauwkeurigTekst, hotspotTitel, hotspotRegel, hotspotVak, HOTSPOT_UITLEG,
} from '../src/hotspotData.ts';
import { schoneKeuze, standaardKeuze } from '../src/kaartFilter.ts';
import { PREMIUM_FUNCTIES, titelVoor } from '../src/premium.ts';

const NU = Date.parse('2026-12-17T08:00:00Z');
// The shape of /v1/hotspots (backend/hotspots.mjs), one real point and broken ones.
const antwoord = {
  enabled: true,
  hotspots: [
    { lat: -16.1395, lon: 142.848, time: '2026-12-17T04:33:19.000Z', detections: 25, satellite: 'NOAA 20', sensor: 'VIIRS', confidence: 100, accuracyKm: 0.375 },
    { lat: '-33.4', lon: 148.5, time: '2026-12-17T07:40:00Z', detections: 1, satellite: 'HIMAWARI-9', sensor: 'AHI', accuracyKm: 2 },
    { lat: 0, lon: 0, time: '2026-12-17T07:40:00Z' },
    { lat: -20, lon: 140, time: 'gisteren' },
    { lat: -20 },
  ],
  disclaimer: 'Hotspots are heat detected by satellite. Not every hotspot is a fire, and not every fire is detected.',
};

void test('hotspots: checked, broken points left out', () => {
  const b = parseHotspots(antwoord);
  assert.equal(b.aan, true);
  assert.equal(b.hotspots.length, 2);
  assert.equal(b.hotspots[1].lat, -33.4); // text becomes a number
  assert.equal(b.hotspots[0].keer, 25);
  assert.deepEqual(parseHotspots(null), { aan: false, hotspots: [], bron: b.bron, uitleg: HOTSPOT_UITLEG });
  // The server with the source off.
  assert.equal(parseHotspots({ enabled: false, hotspots: [] }).aan, false);
});

void test('hotspots: red when fresh, orange and fainter when older', () => {
  assert.deepEqual(hotspotStijl({ tijd: '2026-12-17T07:00:00Z' }, NU), { kleur: '#E5372C', dekking: 1 });
  assert.equal(hotspotStijl({ tijd: '2026-12-16T23:00:00Z' }, NU).dekking, 0.8);
  assert.equal(hotspotStijl({ tijd: '2026-12-16T10:00:00Z' }, NU).dekking, 0.5);
});

void test('hotspots: the words in the balloon', () => {
  const [oud, vers] = parseHotspots(antwoord).hotspots;
  assert.equal(geledenTekst(vers, NU), '20 min ago');
  assert.equal(geledenTekst(oud, NU), '3 h ago');
  assert.equal(geledenTekst({ tijd: '2026-12-16T06:00:00Z' }, NU), 'yesterday');
  assert.equal(nauwkeurigTekst(0.375), '± 375 m');
  assert.equal(nauwkeurigTekst(2), '± 2 km');
  assert.equal(nauwkeurigTekst(null), null);
  assert.equal(hotspotTitel(vers, NU), 'Satellite hotspot · 20 min ago');
  assert.equal(hotspotRegel(oud), 'NOAA 20 (VIIRS) · ± 375 m · seen 25 times · Not every hotspot is a fire');
  assert.equal(hotspotRegel(vers), 'HIMAWARI-9 (AHI) · ± 2 km · Not every hotspot is a fire');
});

void test('hotspots: the area asked is rounded, so a small pan asks nothing new', () => {
  const a = hotspotVak({ latitude: -33.86, longitude: 151.2, latitudeDelta: 0.5, longitudeDelta: 0.5 });
  const b = hotspotVak({ latitude: -33.87, longitude: 151.21, latitudeDelta: 0.5, longitudeDelta: 0.5 });
  assert.equal(a, b);
  const [minLon, minLat, maxLon, maxLat] = a.split(',').map(Number);
  assert.ok(minLon < 151.2 - 0.25 && maxLon > 151.2 + 0.25);
  assert.ok(minLat < -33.86 - 0.25 && maxLat > -33.86 + 0.25);
  // All of Australia: whole degrees, inside the world.
  const au = hotspotVak({ latitude: -27, longitude: 134, latitudeDelta: 40, longitudeDelta: 45 }).split(',').map(Number);
  assert.ok(au.every((n) => Number.isInteger(n)));
  assert.ok(au[0] >= -180 && au[3] <= 90);
});

void test('hotspots: on the map by default, a saved choice is kept', () => {
  const alle = ['Fire', 'Other'];
  assert.equal(standaardKeuze(alle).hotspots, true);
  assert.equal(schoneKeuze({ hotspots: false }, alle).hotspots, false);
  assert.equal(schoneKeuze({ hotspots: 'ja' }, alle).hotspots, true);
  // A choice saved before 17-12 has no hotspots: the default.
  assert.equal(schoneKeuze({ wegen: false }, alle).hotspots, true);
});

void test('hotspots: a Premium feature with its own line on the paywall', () => {
  const f = PREMIUM_FUNCTIES.find((x) => x.sleutel === 'hotspots');
  assert.ok(f);
  assert.equal(titelVoor('hotspots', true), 'Satellite hotspots on the map is part of Premium');
});

test('heatmap-gloed: maat volgt het zoomniveau, ouder is vager', () => {
  assert.equal(gloedMaat(44), 's');
  assert.equal(gloedMaat(4), 'm');
  assert.equal(gloedMaat(0.3), 'l');
  const NU2 = Date.parse('2026-12-17T08:00:00Z');
  assert.equal(gloedDekking({ tijd: '2026-12-17T07:00:00Z' }, NU2), 1);
  assert.equal(gloedDekking({ tijd: '2026-12-16T23:00:00Z' }, NU2), 0.7);
  assert.equal(gloedDekking({ tijd: '2026-12-16T10:00:00Z' }, NU2), 0.45);
});
