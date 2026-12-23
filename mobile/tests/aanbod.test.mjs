import assert from 'node:assert/strict';
import { test } from 'node:test';
import { magAanbod } from '../src/aanbodRegels.ts';

const DAG = 24 * 3600_000, nu = 100 * DAG;
const s = (over = {}) => ({ nu, openingen: 5, eersteOpening: 0, laatst: nu - 3 * DAG, keren: 0, niveau: 0, vanAlert: false, laatsteAlert: null, recensie: null, ...over });

test('Premium comes back after 3, 7, 14 and then every 30 days', () => {
  for (const [keren, dagen] of [[0, 3], [1, 7], [2, 14], [3, 30], [9, 30]]) {
    assert.equal(magAanbod(s({ keren, laatst: nu - dagen * DAG })), true, `${keren}`);
    assert.equal(magAanbod(s({ keren, laatst: nu - dagen * DAG + 1 })), false, `${keren}`);
  }
  assert.equal(magAanbod(s({ laatst: null, eersteOpening: nu - DAG })), false);
  assert.equal(magAanbod(s({ laatst: null, eersteOpening: nu - 4 * DAG })), true);
});

test('never around a warning or an alert, early on, or next to the review question', () => {
  assert.equal(magAanbod(s({ niveau: 2 })), false);
  assert.equal(magAanbod(s({ niveau: 3 })), false);
  assert.equal(magAanbod(s({ vanAlert: true })), false);
  assert.equal(magAanbod(s({ laatsteAlert: nu - 60_000 })), false);
  assert.equal(magAanbod(s({ openingen: 2 })), false);
  assert.equal(magAanbod(s({ recensie: nu - DAG / 2 })), false);
});
