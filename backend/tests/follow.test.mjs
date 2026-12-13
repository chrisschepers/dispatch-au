import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { PushService, followMessage, MAX_FOLLOWS } from '../push.mjs';

const PERTH = { lat: -31.95, lon: 115.86 };
const T0 = Date.parse('2026-12-13T01:00:00Z');
const MIN = 60_000;
const fire = (over = {}) => ({
  id: 'nsw:incident:77',
  title: 'Bush Fire',
  status: 'Out of control',
  category: 'fire',
  location: 'Wedderburn Rd, St Helens Park',
  point: [-34.106, 150.812],
  level: 'Advice',
  created: '2026-12-12T20:00:00Z',
  ...over,
});

function service(env = {}) {
  const sent = [];
  const push = new PushService(new DatabaseSync(':memory:'), {
    env,
    send: async (items) => {
      sent.push(...items);
      return [];
    },
  });
  const device = (deviceId, filter = {}, place = PERTH) => {
    const { id } = push.register({ deviceId, pushToken: `ExponentPushToken[${deviceId}]`, ...place });
    push.setFilter(id, { notificationsEnabled: true, radiusKm: 20, ...filter });
    return id;
  };
  return { push, sent, device };
}

void test('the alert says what changed on a followed incident', () => {
  assert.deepEqual(followMessage(fire({ level: 'Watch and Act' }), 'up'), {
    title: 'Now Watch and Act: Bush Fire in St Helens Park',
    body: 'Wedderburn Rd · You follow this incident',
    data: { incidentId: 'nsw:incident:77' },
  });
  assert.equal(followMessage(fire({ level: 'Advice' }), 'down').title, 'Downgraded to Advice: Bush Fire in St Helens Park');
  assert.equal(followMessage(fire({ level: null }), 'down').title, 'Warning lifted: Bush Fire in St Helens Park');
  const status = followMessage(fire({ status: 'Being controlled' }), 'status');
  assert.equal(status.title, 'Update: Bush Fire in St Helens Park');
  assert.equal(status.body, 'Now Being controlled · Wedderburn Rd · You follow this incident');
  assert.equal(followMessage(fire({ status: 'Safe' }), 'status').title, 'Safe: Bush Fire in St Helens Park');
  const ended = followMessage(fire(), 'ended');
  assert.equal(ended.title, 'Ended: Bush Fire in St Helens Park');
  assert.match(ended.body, /No longer listed by the agency/);
  assert.equal(followMessage(fire(), 'active').title, 'Active again: Bush Fire in St Helens Park');
});

void test('a follower hears every change, wherever the incident is; nobody else does', async () => {
  const { push, sent, device } = service();
  // In Perth, 3,300 km from the fire, and with warnings only.
  const follower = device('device-follows', { follows: ['nsw:incident:77'], warningsOnly: true });
  device('device-other', {});
  const feed = (row) => ({ incidents: [fire({ id: 'nsw:incident:1', level: null, point: [-33.9, 151.2] }), row] });

  // First sight: only the state is stored.
  await push.process('nsw', feed(fire()), T0);
  await push.process('nsw', feed(fire()), T0 + 5 * MIN);
  assert.equal(sent.length, 0);

  await push.process('nsw', feed(fire({ level: 'Watch and Act' })), T0 + 10 * MIN);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].device, follower);
  assert.equal(sent[0].msg.title, 'Now Watch and Act: Bush Fire in St Helens Park');
  assert.equal(sent[0].critical, false);

  // Nothing new: nothing sent.
  await push.process('nsw', feed(fire({ level: 'Watch and Act' })), T0 + 15 * MIN);
  assert.equal(sent.length, 1);

  await push.process('nsw', feed(fire({ level: 'Watch and Act', status: 'Being controlled' })), T0 + 20 * MIN);
  assert.equal(sent.at(-1).msg.title, 'Update: Bush Fire in St Helens Park');
  await push.process('nsw', feed(fire({ level: 'Advice', status: 'Being controlled' })), T0 + 25 * MIN);
  assert.equal(sent.at(-1).msg.title, 'Downgraded to Advice: Bush Fire in St Helens Park');
  assert.equal(sent.length, 3);
});

void test('a followed incident that leaves the feed ends once, after a while', async () => {
  const { push, sent, device } = service();
  device('device-follows', { follows: ['nsw:incident:77'] });
  const other = fire({ id: 'nsw:incident:1', level: null });
  await push.process('nsw', { incidents: [other, fire()] }, T0);
  // Gone for ten minutes: could be a hiccup of the feed.
  await push.process('nsw', { incidents: [other] }, T0 + 10 * MIN);
  assert.equal(sent.length, 0);
  // Another region never ends it.
  await push.process('vic', { incidents: [] }, T0 + 40 * MIN);
  assert.equal(sent.length, 0);
  await push.process('nsw', { incidents: [other] }, T0 + 25 * MIN);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].msg.title, 'Ended: Bush Fire in St Helens Park');
  await push.process('nsw', { incidents: [other] }, T0 + 60 * MIN);
  assert.equal(sent.length, 1);
  // Back in the feed: one alert, and it can end again later.
  await push.process('nsw', { incidents: [other, fire()] }, T0 + 90 * MIN);
  assert.equal(sent.at(-1).msg.title, 'Active again: Bush Fire in St Helens Park');
  assert.equal(sent.length, 2);
});

void test('follows are kept small, and an older app does not wipe them', () => {
  const { push, device } = service();
  const many = Array.from({ length: 14 }, (_, i) => `nsw:incident:${i}`);
  const id = device('device-follows', { follows: [...many, many[0], 7, '', 'x'.repeat(200)] });
  const follows = () => push.devices().find((d) => d.id === id).filter.follows;
  assert.equal(follows().length, MAX_FOLLOWS);
  assert.deepEqual(follows(), many.slice(0, MAX_FOLLOWS));
  // A filter without `follows` (an app from before 13-12) leaves them alone.
  push.setFilter(id, { radiusKm: 30 });
  assert.equal(follows().length, MAX_FOLLOWS);
  push.setFilter(id, { follows: [] });
  assert.deepEqual(follows(), []);
});

void test('with alerts switched off a follower hears nothing', async () => {
  const { push, sent, device } = service();
  device('device-follows', { follows: ['nsw:incident:77'], notificationsEnabled: false });
  await push.process('nsw', { incidents: [fire()] }, T0);
  await push.process('nsw', { incidents: [fire({ level: 'Emergency Warning' })] }, T0 + 5 * MIN);
  assert.equal(sent.length, 0);
});

void test('water bombing at a followed fire reaches the follower far away', async () => {
  const { push, sent, device } = service({ AIR_TANKER_PUSH: 'on' });
  const follower = device('device-follows', { follows: ['nsw:incident:77'] });
  device('device-other', {});
  const event = { type: 'water-bombing', flightId: 'x-1', hex: '7c445a', name: 'Helitak 270', rotor: true, fire: fire() };
  assert.equal((await push.waterBombing(event, T0)).sent, 1);
  assert.equal(sent[0].device, follower);
});

void test('a follower whose own filter already alerts gets one alert, not two', async () => {
  const { push, sent, device } = service();
  // Lives 2 km from the fire and follows it too.
  device('device-near', { follows: ['nsw:incident:77'] }, { lat: -34.12, lon: 150.82 });
  const other = fire({ id: 'nsw:incident:1', level: null });
  await push.process('nsw', { incidents: [other, fire({ level: null })] }, T0);
  await push.process('nsw', { incidents: [other, fire({ level: null })] }, T0 + 5 * MIN);
  await push.process('nsw', { incidents: [other, fire({ level: 'Watch and Act' })] }, T0 + 10 * MIN);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].msg.title, 'Watch and Act: Bush Fire in St Helens Park');
  // Down again: only followers hear that.
  await push.process('nsw', { incidents: [other, fire({ level: 'Advice' })] }, T0 + 15 * MIN);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].msg.title, 'Downgraded to Advice: Bush Fire in St Helens Park');
});
