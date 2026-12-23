import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  VOORSTELLEN, passend, telPerAfstand, aantalTekst, veldenVoor, actiefVoorstel, eersteAfstand,
} from '../src/voorstel.ts';
import { effectief, ALLE_DIENSTSLEUTELS } from '../src/premium.ts';

const NU = Date.parse('2026-12-23T00:00:00Z');
const plek = { lat: -32.25, lon: 148.6 };
/** Een melding op `km` ten noorden van de plek. */
const m = (km, extra = {}) => ({
  timestamp: '2026-12-22T00:00:00Z', priority: 'Responding', level: null, discipline: 'Fire',
  lat: plek.lat + km / 111.19, lon: plek.lon, ...extra,
});
const keer = (n, maak) => Array.from({ length: n }, (_, i) => maak(i));

test('a quiet place gets a wider distance, a busy one a smaller', () => {
  assert.deepEqual(passend([m(45, { level: 'Advice' })], plek, 'waarschuwingen', NU), { km: 50, perWeek: 1 });
  assert.equal(passend(keer(60, () => m(12)), plek, 'branden', NU).km, 10);
  // Even the smallest distance is busy: then that one, with the honest number.
  assert.deepEqual(passend(keer(100, () => m(2)), plek, 'branden', NU), { km: 5, perWeek: 100 });
});

test('no warnings but a busy city: the distance stays at 20 km', () => {
  // It is also the distance for Nearby and, with Premium, for every incident.
  assert.equal(passend(keer(400, () => m(25)), plek, 'waarschuwingen', NU).km, 20);
});

test('counts what the server would send', () => {
  const vlak = { type: 'Polygon', coordinates: [[[148, -33], [149, -33], [149, -32], [148, -32], [148, -33]]] };
  const lijst = [
    m(3), m(3, { discipline: 'Storm' }), m(3, { discipline: 'Storm', level: 'Watch and Act' }),
    m(3, { discipline: 'Rescue', bron: { sleutel: 'nsw-traffic' } }),
    m(3, { timestamp: '2026-12-10T00:00:00Z' }),
    m(300, { level: 'Advice', geometry: vlak }),
    m(3, { level: 'Advice', geoPrecision: 'area' }),
  ];
  assert.deepEqual(telPerAfstand(lijst, plek, 'waarschuwingen', [5], NU), [2]);
  assert.deepEqual(telPerAfstand(lijst, plek, 'branden', [5], NU), [3]);
  assert.deepEqual(telPerAfstand(lijst, plek, 'alles', [5], NU), [4]);
});

test('what a choice saves is recognised as that choice', () => {
  for (const v of VOORSTELLEN) assert.equal(actiefVoorstel(veldenVoor(v.sleutel, 20, true), true), v.sleutel);
  const eigen = { ...veldenVoor('alles', 20, true), straalPerDienst: { Fire: 40 } };
  assert.equal(actiefVoorstel(eigen, true), null);
  assert.equal(actiefVoorstel({ ...eigen, notificaties: false }, true), null);
});

test('without Premium only the distance changes, so a later subscription gets incidents', () => {
  assert.deepEqual(veldenVoor('waarschuwingen', 50, false), { notificaties: true, straalKm: 50 });
  assert.equal(VOORSTELLEN[0].premium, false);
  const e = effectief({ ...veldenVoor('branden', 10, true), extraPlekken: [] }, false);
  assert.deepEqual(e.disciplines, ALLE_DIENSTSLEUTELS);
  assert.equal(e.alleenGroot, true);
});

test('the text says how many, also when there were none', () => {
  assert.equal(aantalTekst(0), 'none in the last week');
  assert.equal(aantalTekst(3), 'about 3 a week');
  assert.equal(aantalTekst(35), 'about 5 a day');
});

test('all quiet: the first distance where something happened', () => {
  assert.equal(eersteAfstand([m(42)], plek, 20, []), 50);
  assert.equal(eersteAfstand([m(42)], plek, 20, ['Rescue']), null);
  assert.equal(eersteAfstand([m(10), m(140)], plek, 20, []), null);
  assert.equal(eersteAfstand([], plek, 20, []), null);
});
