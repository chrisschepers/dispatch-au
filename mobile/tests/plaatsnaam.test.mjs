import { test } from 'node:test';
import assert from 'node:assert/strict';

const { nettePlaats } = await import('../src/plaatsnaam.ts');

void test('places: title case, state codes in capitals, no trailing state and postcode (audit 05-12)', () => {
  assert.equal(nettePlaats('PRINCES ST, MARRICKVILLE, NSW 2204'), 'Princes St, Marrickville');
  assert.equal(nettePlaats('Reconciliation Rise, Pemulwuy, NSW 2145'), 'Reconciliation Rise, Pemulwuy');
  assert.equal(nettePlaats('HIGH ST, BATEMANS BAY 2536'), 'High St, Batemans Bay');
  assert.equal(nettePlaats('M4 WESTERN (WESTBOUND) MTWY, EASTERN CREEK 2766'), 'M4 Western (Westbound) Mtwy, Eastern Creek');
  assert.equal(nettePlaats('STRATFORD'), 'Stratford');
  assert.equal(nettePlaats('NSW/VIC BORDER, ALBURY'), 'NSW/VIC Border, Albury');
  assert.equal(nettePlaats('Gomgetters Gorge'), 'Gomgetters Gorge');
  // A house number is no postcode.
  assert.equal(nettePlaats('12 Smith St'), '12 Smith St');
  assert.equal(nettePlaats(''), null);
  assert.equal(nettePlaats(null), null);
});
