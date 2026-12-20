import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PREMIUM_FUNCTIES, functiesVoor, titelVoor, effectief, geldigePlekken, metPlek, isPremium, MAX_EXTRA_PLEKKEN,
  geldigGevolgd, metGevolgd, zonderGevolgd, MAX_GEVOLGD,
  ALLE_DIENSTSLEUTELS,
} from '../src/premium.ts';
import { readFileSync } from 'node:fs';

const inst = {
  alleenGroot: false, straalPerDienst: { Fire: 100 }, gripAlarm: true, blusvliegtuigen: true, verkeersongevallen: true, brandgevaarMelding: true,
  geluidPerDienst: { Fire: 'sirene' }, extraPlekken: [{ naam: 'Beach house', lat: -38.3, lon: 144.3 }],
  straalKm: 20,
};

test('without Premium only official warnings at your own place go to the server', () => {
  const e = effectief(inst, false);
  assert.equal(e.alleenGroot, true);
  assert.deepEqual(e.straalPerDienst, {});
  assert.equal(e.gripAlarm, false);
  assert.equal(e.blusvliegtuigen, false);
  assert.equal(e.verkeersongevallen, false);
  // Free: an official warning, like the warning levels.
  assert.equal(e.brandgevaarMelding, true);
  assert.deepEqual(e.extraPlekken, []);
  assert.equal(e.straalKm, 20);
  // The settings on the phone are untouched: they come back with Premium.
  assert.equal(inst.alleenGroot, false);
  assert.equal(inst.extraPlekken.length, 1);
});

test('with Premium everything goes as set', () => {
  const e = effectief(inst, true);
  assert.equal(e.alleenGroot, false);
  assert.deepEqual(e.straalPerDienst, { Fire: 100 });
  assert.equal(e.extraPlekken.length, 1);
});

test('without Premium the warnings come for every service; with Premium your own choice', () => {
  const metKeuze = { ...inst, disciplines: ['Storm'] };
  assert.deepEqual(effectief(metKeuze, false).disciplines, ALLE_DIENSTSLEUTELS);
  assert.deepEqual(effectief(metKeuze, true).disciplines, ['Storm']);
  assert.deepEqual(metKeuze.disciplines, ['Storm']);
});

test('the service keys match diensten.ts', () => {
  // diensten.ts imports the theme (react-native), so read the source.
  const bron = readFileSync(new URL('../src/diensten.ts', import.meta.url), 'utf8');
  const sleutels = [...bron.matchAll(/\{ key: '([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(sleutels, ALLE_DIENSTSLEUTELS);
});

test('places: valid, named, no doubles, at most five', () => {
  assert.deepEqual(geldigePlekken([{ naam: ' Mum ', lat: -35, lon: 149 }, { naam: '', lat: 1, lon: 1 }, { naam: 'x', lat: 200, lon: 1 }, null]),
    [{ naam: 'Mum', lat: -35, lon: 149 }]);
  let p = [];
  for (let i = 0; i < 8; i++) p = metPlek(p, { naam: `Place ${i}`, lat: -30 - i, lon: 140 });
  assert.equal(p.length, MAX_EXTRA_PLEKKEN);
  assert.equal(metPlek([{ naam: 'Mum', lat: -35, lon: 149 }], { naam: 'mum', lat: -20, lon: 130 }).length, 1);
  assert.equal(metPlek([{ naam: 'Mum', lat: -35, lon: 149 }], { naam: 'Other name', lat: -35.001, lon: 149.001 }).length, 1);
  assert.equal(metPlek([{ naam: 'Mum', lat: -35, lon: 149 }], { naam: 'Shack', lat: -42, lon: 147 }).length, 2);
});

test('the paywall puts the reason someone came for on top', () => {
  assert.equal(functiesVoor('plekken')[0].sleutel, 'plekken');
  assert.equal(functiesVoor('plekken').length, PREMIUM_FUNCTIES.length);
  // Sinds 12-12: de helikopters zien is gratis, dus de meldingen bovenaan,
  // dan volgen (vliegtuigen en boten), dan geen reclame.
  assert.equal(functiesVoor(undefined)[0].sleutel, 'incidenten');
  assert.equal(functiesVoor(undefined)[1].sleutel, 'volgen');
  assert.equal(functiesVoor(undefined)[2].sleutel, 'vliegtuigen');
  assert.equal(functiesVoor(undefined)[3].sleutel, 'reclame');
  assert.equal(titelVoor('reclame', true), 'Remove ads with Premium');
  assert.match(titelVoor('plekken', true), /Watch the places you care about/);
  assert.equal(titelVoor('intro', true), 'Try Premium free');
  assert.equal(titelVoor('intro', false), 'Get more with Premium');
  assert.equal(titelVoor('verlopen', false), 'Your Premium has ended');
});

test('a paying user keeps Premium while the store has not answered', () => {
  assert.equal(isPremium(false, 'geen', false), true);   // no store in this build
  assert.equal(isPremium(true, 'actief', false), true);
  assert.equal(isPremium(true, 'onbekend', true), true);
  assert.equal(isPremium(true, 'onbekend', false), false);
  assert.equal(isPremium(true, 'geen', true), false);
  assert.equal(isPremium(true, 'wacht', true), false);
});

test('RevenueCat paywall: only when it could not be shown does the own wall open', async () => {
  const { rcUitkomst } = await import('../src/abonnementRegels.ts');
  for (const r of ['CANCELLED', 'PURCHASED', 'RESTORED']) assert.equal(rcUitkomst(r), 'getoond');
  assert.equal(rcUitkomst('NOT_PRESENTED'), 'heeft');
  for (const r of ['ERROR', undefined, null, 'iets nieuws']) assert.equal(rcUitkomst(r), 'niet');
});

test('following an incident: no doubles, a full list says so, and free follows nothing', () => {
  const g = (n) => ({ id: `nsw:incident:${n}`, titel: 'Bush Fire', plaats: 'Appin', sinds: '2026-12-13T01:00:00Z' });
  const een = metGevolgd([], g(1));
  assert.equal(een.length, 1);
  assert.equal(metGevolgd(een, g(1)).length, 1);
  // The newest on top.
  assert.equal(metGevolgd(een, g(2))[0].id, 'nsw:incident:2');
  const vol = Array.from({ length: MAX_GEVOLGD }, (_, i) => g(i));
  assert.equal(metGevolgd(vol, g(99)), null);
  assert.equal(zonderGevolgd(vol, 'nsw:incident:3').length, MAX_GEVOLGD - 1);
  assert.deepEqual(geldigGevolgd([{ id: 7 }, null, { id: '' }, g(1), g(1)]).map((x) => x.id), ['nsw:incident:1']);
  assert.deepEqual(geldigGevolgd(undefined), []);
  const inst = { disciplines: ['Fire'], alleenGroot: false, straalPerDienst: {}, gripAlarm: false, blusvliegtuigen: false,
    verkeersongevallen: false, brandgevaarMelding: false, geluidPerDienst: {}, extraPlekken: [], gevolgd: [g(1), g(2)] };
  assert.equal(effectief(inst, true).gevolgd.length, 2);
  assert.deepEqual(effectief(inst, false).gevolgd, []);
});

test('Premium screen opens by itself only with a product that really loaded', async () => {
  const { aanbodBesluit } = await import('../src/abonnementRegels.ts');
  const basis = { vereist: true, premium: false, toegang: 'geen', productGeladen: true, heeftProduct: true };
  assert.equal(aanbodBesluit(basis), 'toon');
  // Store did not answer or the product was not found (Apple review 20-12-2026):
  // no screen with a store error right after launch.
  assert.equal(aanbodBesluit({ ...basis, heeftProduct: false }), 'niet');
  // Still loading: wait, do not decide yet.
  assert.equal(aanbodBesluit({ ...basis, productGeladen: false, heeftProduct: false }), 'wacht');
  assert.equal(aanbodBesluit({ ...basis, toegang: 'onbekend' }), 'wacht');
  // Premium, or a build without a store: never.
  assert.equal(aanbodBesluit({ ...basis, premium: true }), 'niet');
  assert.equal(aanbodBesluit({ ...basis, vereist: false }), 'niet');
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /aanbodBesluit\(\{/);
  assert.match(app, /heeftProduct: abonnement\.product != null/);
});
