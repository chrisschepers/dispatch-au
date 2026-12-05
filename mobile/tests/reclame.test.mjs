import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  reclameOnderMelding, magPersonaliseren, magTussendoor, bewaarGetoond,
  TUSSENDOOR_PAUZE_MS, TUSSENDOOR_PER_DAG, ALERT_RUST_MS,
} from '../src/reclameRegels.ts';

test('personalised only with every yes that applies', () => {
  // Australia on an iPhone: only Apple's tracking question counts.
  assert.equal(magPersonaliseren({ ios: true, gdpr: false, eersteKeuze: null, att: 'granted' }), true);
  assert.equal(magPersonaliseren({ ios: true, gdpr: false, eersteKeuze: null, att: 'denied' }), false);
  assert.equal(magPersonaliseren({ ios: true, gdpr: false, eersteKeuze: null, att: null }), false);
  // Australia on Android: no extra question (the phone's own ad settings apply).
  assert.equal(magPersonaliseren({ ios: false, gdpr: false, eersteKeuze: null, att: null }), true);
  // Europe: the consent message as well.
  assert.equal(magPersonaliseren({ ios: false, gdpr: true, eersteKeuze: true, att: null }), true);
  assert.equal(magPersonaliseren({ ios: false, gdpr: true, eersteKeuze: false, att: null }), false);
  assert.equal(magPersonaliseren({ ios: true, gdpr: true, eersteKeuze: true, att: 'denied' }), false);
  assert.equal(magPersonaliseren({ ios: true, gdpr: true, eersteKeuze: null, att: 'granted' }), false);
  // Unknown consent info: non-personalised.
  assert.equal(magPersonaliseren({ ios: false, gdpr: null, eersteKeuze: null, att: null }), false);
});

test('under an incident only when it is no warning and did not open from an alert', () => {
  assert.equal(reclameOnderMelding(0, false), true);
  assert.equal(reclameOnderMelding(1, false), true);
  assert.equal(reclameOnderMelding(2, false), false);
  assert.equal(reclameOnderMelding(3, false), false);
  assert.equal(reclameOnderMelding(0, true), false);
});

const NU = Date.UTC(2026, 11, 5, 9, 0, 0);
const MIN = 60_000;
const basis = { nu: NU, openingen: 3, niveau: 0, vanAlert: false, laatsteAlert: null, getoond: [] };

test('full-screen ad on going back from an ordinary incident', () => {
  assert.equal(magTussendoor(basis), true);
  assert.equal(magTussendoor({ ...basis, niveau: 1 }), true); // Advice is ordinary
});

test('no full-screen ad in the first session', () => {
  assert.equal(magTussendoor({ ...basis, openingen: 1 }), false);
  assert.equal(magTussendoor({ ...basis, openingen: 2 }), true);
});

test('never after a warning or an alert', () => {
  assert.equal(magTussendoor({ ...basis, niveau: 2 }), false);
  assert.equal(magTussendoor({ ...basis, niveau: 3 }), false);
  assert.equal(magTussendoor({ ...basis, vanAlert: true }), false);
  // Shortly after an alert opened an incident: also not for the next one.
  assert.equal(magTussendoor({ ...basis, laatsteAlert: NU - ALERT_RUST_MS + 1000 }), false);
  assert.equal(magTussendoor({ ...basis, laatsteAlert: NU - ALERT_RUST_MS }), true);
});

test('at most one per five minutes and three a day', () => {
  assert.equal(TUSSENDOOR_PAUZE_MS, 5 * MIN);
  assert.equal(TUSSENDOOR_PER_DAG, 3);
  assert.equal(magTussendoor({ ...basis, getoond: [NU - 4 * MIN] }), false);
  assert.equal(magTussendoor({ ...basis, getoond: [NU - 5 * MIN] }), true);
  const drie = [NU - 3 * 60 * MIN, NU - 2 * 60 * MIN, NU - 60 * MIN];
  assert.equal(magTussendoor({ ...basis, getoond: drie }), false);
  // A day later the oldest no longer counts.
  assert.equal(magTussendoor({ ...basis, getoond: [NU - 25 * 60 * MIN, ...drie.slice(1)] }), true);
});

test('the stored list keeps only the last 24 hours', () => {
  assert.deepEqual(bewaarGetoond([NU - 25 * 60 * MIN, NU - 60 * MIN], NU), [NU - 60 * MIN, NU]);
});
