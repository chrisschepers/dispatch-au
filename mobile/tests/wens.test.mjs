import assert from 'node:assert/strict';
import { test } from 'node:test';
import { magWensVragen, WENS, WENS_MIN_KEREN } from '../src/wensRegels.ts';

const DAG = 24 * 3600 * 1000;
const nu = Date.UTC(2026, 11, 17);
const open = (keren, dagen, recensie = null) => ({ keren, eerste: nu - dagen * DAG, gevraagd: recensie });

test('asks what people miss only once they really use the app', () => {
  assert.equal(magWensVragen(open(WENS_MIN_KEREN - 1, 30), { gevraagd: null }, nu), false);
  assert.equal(magWensVragen(open(WENS_MIN_KEREN, 4), { gevraagd: null }, nu), false);
  assert.equal(magWensVragen(open(WENS_MIN_KEREN, 5), { gevraagd: null }, nu), true);
});

test('not right after the rating question, then at most every 90 days', () => {
  assert.equal(magWensVragen(open(20, 30, nu - 1 * DAG), { gevraagd: null }, nu), false);
  assert.equal(magWensVragen(open(20, 30, nu - 4 * DAG), { gevraagd: null }, nu), true);
  assert.equal(magWensVragen(open(20, 300), { gevraagd: nu - 60 * DAG }, nu), false);
  assert.equal(magWensVragen(open(20, 300), { gevraagd: nu - 91 * DAG }, nu), true);
});

test('an idea goes by email, so Chris can write back', () => {
  assert.match(WENS.kaartTekst, /^Email me/);
  assert.match(WENS.mailOnderwerp, /Feature idea/);
  assert.match(WENS.mailBegin, /^Hi Chris/);
});
