import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pushBeschikbaarOp } from '../src/pushRegels.ts';

// Android zonder google-services.json heeft geen push: dan geen belofte en geen
// toestemmingsvraag (controle 01-11-2026). iOS heeft altijd push.
test('push is promised only where the build can deliver it', () => {
  assert.equal(pushBeschikbaarOp('ios', undefined), true);
  assert.equal(pushBeschikbaarOp('ios', { androidPushConfigured: false }), true);
  assert.equal(pushBeschikbaarOp('android', { androidPushConfigured: true }), true);
  for (const extra of [undefined, null, {}, { androidPushConfigured: false }, { androidPushConfigured: 'true' }, { androidPushConfigured: 1 }]) {
    assert.equal(pushBeschikbaarOp('android', extra), false, JSON.stringify(extra));
  }
});

// Noodalarm (17-12-2026): wat er naar de server gaat.
import { kritiekVelden, iosKritiekInBuild } from '../src/pushRegels.ts';
test('the Emergency Warning alarm asks for critical alerts only where iOS allows them', () => {
  assert.deepEqual(kritiekVelden(false, 'ios', true), { critical: false, criticalAlerts: false });
  assert.deepEqual(kritiekVelden(true, 'android', true), { critical: true, criticalAlerts: false });
  assert.deepEqual(kritiekVelden(true, 'ios', false), { critical: true, criticalAlerts: false });
  assert.deepEqual(kritiekVelden(true, 'ios', true), { critical: true, criticalAlerts: true });
  assert.equal(iosKritiekInBuild({ iosCriticalAlerts: true }), true);
  for (const extra of [undefined, null, {}, { iosCriticalAlerts: 'true' }, { iosCriticalAlerts: 1 }]) {
    assert.equal(iosKritiekInBuild(extra), false, JSON.stringify(extra));
  }
});
