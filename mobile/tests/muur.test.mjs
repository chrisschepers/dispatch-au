import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groepNaIntro, muurGeldt, muurStand } from '../src/muurRegels.ts';

const s = (over = {}) => ({ geldt: true, vereist: true, premium: false, toegang: 'geen', productGeladen: true, heeftProduct: true, opgegeven: false, ...over });

test('only a new install with the switch on gets the full paywall', () => {
  assert.equal(groepNaIntro(true), 'vol');
  assert.equal(groepNaIntro(false), 'gratis');
  assert.equal(groepNaIntro(null), 'gratis');
});

test('who had the app keeps the free version; switching off opens it for all', () => {
  assert.equal(muurGeldt('gratis', true), false);
  assert.equal(muurGeldt('vol', true), true);
  assert.equal(muurGeldt('vol', null), true);
  assert.equal(muurGeldt('vol', false), false);
});

test('trial or subscription opens the app, without one the wall', () => {
  assert.equal(muurStand(s()), 'muur');
  assert.equal(muurStand(s({ premium: true, toegang: 'actief' })), 'open');
  assert.equal(muurStand(s({ toegang: 'wacht' })), 'muur');
  assert.equal(muurStand(s({ geldt: false })), 'open');
});

test('never a wall nobody can pay at', () => {
  assert.equal(muurStand(s({ vereist: false })), 'open');
  assert.equal(muurStand(s({ heeftProduct: false })), 'open');
  assert.equal(muurStand(s({ heeftProduct: false, productGeladen: false })), 'wacht');
  assert.equal(muurStand(s({ toegang: 'onbekend' })), 'wacht');
  assert.equal(muurStand(s({ toegang: 'onbekend', opgegeven: true })), 'open');
});
