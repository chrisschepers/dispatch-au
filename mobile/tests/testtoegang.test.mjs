import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { codeKlopt, normaliseer, sha256Hex, TESTCODE_GELDIG_TOT, TESTCODE_HASH, TESTTOEGANG_DUUR_MS, toegangTot } from '../src/testtoegang.ts';

test('SHA-256 matches Node, also over several blocks', () => {
  for (const t of ['', 'abc', 'X'.repeat(55), 'X'.repeat(56), 'ABCDEFGHJKLMNPQR'.repeat(5)]) {
    assert.equal(sha256Hex(t), createHash('sha256').update(t).digest('hex'));
  }
});

test('a right code works until the end date, a wrong one never', () => {
  const hash = sha256Hex(normaliseer('TEST-CODE-2026'));
  const nu = Date.parse('2027-01-01');
  assert.equal(codeKlopt('test code 2026', nu, hash, TESTCODE_GELDIG_TOT), true);
  assert.equal(codeKlopt('TEST-CODE-2027', nu, hash, TESTCODE_GELDIG_TOT), false);
  assert.equal(codeKlopt('test code 2026', TESTCODE_GELDIG_TOT + 1, hash, TESTCODE_GELDIG_TOT), false);
  assert.equal(codeKlopt('', nu), false);
  assert.equal(codeKlopt('tést-códe-2026', nu), false);
});

test('only a hash is in the app and access lasts 30 days', () => {
  assert.match(TESTCODE_HASH, /^[0-9a-f]{64}$/);
  assert.equal(toegangTot(0), TESTTOEGANG_DUUR_MS);
  assert.equal(TESTTOEGANG_DUUR_MS, 30 * 86_400_000);
});
