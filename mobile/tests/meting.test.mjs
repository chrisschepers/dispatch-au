import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  regioVan, inEuropa, meetBijStart, meetNaToestemming, aankoopEvent,
} from '../src/meetRegels.ts';

const AAN = { aan: true, toestemming: true };
const UIT = { aan: false, toestemming: false };

test('region from the phone locale', () => {
  assert.equal(regioVan('en_AU'), 'AU');
  assert.equal(regioVan('en-AU'), 'AU');
  assert.equal(regioVan('nl_NL'), 'NL');
  assert.equal(regioVan('zh-Hans-CN'), 'CN');
  assert.equal(regioVan('nl-NL@rg=auzzzz'), 'NL');
  assert.equal(regioVan('en'), null);
  assert.equal(regioVan(''), null);
  assert.equal(regioVan(undefined), null);
});

test('Europe, the UK, Switzerland and an unknown region wait for consent', () => {
  for (const r of ['NL', 'DE', 'GB', 'CH', 'NO', null]) assert.equal(inEuropa(r), true, String(r));
  for (const r of ['AU', 'NZ', 'US']) assert.equal(inEuropa(r), false, r);
});

test('at launch: Australia measures, Europe waits', () => {
  assert.deepEqual(meetBijStart('AU'), AAN);
  assert.deepEqual(meetBijStart('NL'), UIT);
  assert.deepEqual(meetBijStart(null), UIT);
});

test('after the consent message', () => {
  // GDPR applies: only with a yes to personalised ads.
  assert.deepEqual(meetNaToestemming('NL', { gdpr: true, eersteKeuze: true }), AAN);
  assert.deepEqual(meetNaToestemming('NL', { gdpr: true, eersteKeuze: false }), UIT);
  assert.deepEqual(meetNaToestemming('NL', { gdpr: true, eersteKeuze: null }), UIT);
  // An Australian phone in Europe: Google's answer wins over the region.
  assert.deepEqual(meetNaToestemming('AU', { gdpr: true, eersteKeuze: false }), UIT);
  // No GDPR (also a Dutch phone in Australia).
  assert.deepEqual(meetNaToestemming('NL', { gdpr: false, eersteKeuze: null }), AAN);
  // Unknown: the launch decision stays.
  assert.deepEqual(meetNaToestemming('AU', { gdpr: null, eersteKeuze: null }), AAN);
  assert.deepEqual(meetNaToestemming('NL', { gdpr: null, eersteKeuze: null }), UIT);
});

test('a trial and a paid start are separate events', () => {
  assert.equal(aankoopEvent('OTHER'), 'purchase_unknown');
  assert.equal(aankoopEvent('TRIAL'), 'start_trial');
  assert.equal(aankoopEvent('NORMAL'), 'subscribe');
  assert.equal(aankoopEvent('INTRO'), 'subscribe');
  assert.equal(aankoopEvent(undefined), 'purchase_unknown');
});

test('collection is off until the app decides (firebase.json)', () => {
  const fj = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'))['react-native'];
  assert.equal(fj.analytics_auto_collection_enabled, false);
  assert.equal(fj.analytics_default_allow_ad_user_data, false);
  assert.equal(fj.google_analytics_registration_with_ad_network_enabled, true);
});

test('FirebaseApp.configure() goes in with the scene delegate, once', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { join } = await import('node:path');
  const scene = (await import('../plugins/with-scene-delegate.cjs')).default;
  const fb = (await import('../plugins/with-firebase-ios.cjs')).default;
  const mobiel = fileURLToPath(new URL('..', import.meta.url));
  const sjabloon = execFileSync(
    'tar',
    ['-xzOf', join(mobiel, 'node_modules/expo/template.tgz'), 'package/ios/HelloWorld/AppDelegate.swift'],
    { encoding: 'utf8' },
  );
  // Either order: the scene plugin still finds its window block.
  for (const uit of [
    scene.removeWindowFromAppDelegate(fb.voegConfigureToe(sjabloon)),
    fb.voegConfigureToe(scene.removeWindowFromAppDelegate(sjabloon)),
  ]) {
    assert.match(uit, /import FirebaseCore\n/);
    assert.equal(uit.split('FirebaseApp.configure()').length, 2);
    assert.ok(uit.indexOf('FirebaseApp.configure()') < uit.indexOf('let delegate = ReactNativeDelegate()'));
    assert.equal(fb.voegConfigureToe(uit), uit);
  }
});

test('Google Mobile Ads builds as a static framework next to Firebase', async () => {
  const fb = (await import('../plugins/with-firebase-ios.cjs')).default;
  const uit = fb.adsStatisch("require 'json'\n");
  assert.match(uit, /^# .*\n# .*\n\$RNGoogleMobileAdsAsStaticFramework = true\n/);
  assert.equal(fb.adsStatisch(uit), uit);
});

test('Firebase is iPhone only: Android stays out of autolinking', async () => {
  const cfg = (await import('../react-native.config.js')).default;
  for (const p of ['@react-native-firebase/app', '@react-native-firebase/analytics']) {
    assert.equal(cfg.dependencies[p].platforms.android, null, p);
  }
});
