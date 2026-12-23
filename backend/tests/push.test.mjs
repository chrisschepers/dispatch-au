import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  PushService,
  apnsPayload,
  warningEndMessage,
  apnsLevel,
  fits,
  hasArea,
  insideArea,
  levelRank,
  messageFor,
  matchedPlace,
  placesOf,
  fireDangerMoment,
  fireDangerSerious,
  fireDangerMessage,
} from '../push.mjs';

const MELBOURNE = { lat: -37.81, lon: 144.96 };
const now = Date.parse('2026-10-19T10:00:00Z');
const row = (over = {}) => ({
  id: 'act:incident:1',
  title: 'Grass fire',
  status: 'Responding',
  category: 'fire',
  location: 'Lancefield Rd, Kilmore',
  point: [-37.3, 144.95],
  level: null,
  created: '2026-10-19T09:55:00Z',
  ...over,
});

function service() {
  const sent = [];
  const push = new PushService(new DatabaseSync(':memory:'), {
    send: async (items) => {
      sent.push(...items);
      return [];
    },
  });
  return { push, sent };
}

function device(push, filter) {
  const { id } = push.register({
    deviceId: 'dispatch-test-1',
    pushToken: 'a'.repeat(64),
    ...MELBOURNE,
  });
  push.setFilter(id, { notificationsEnabled: true, ...filter });
  return id;
}

void test('warning levels rank Advice < Watch and Act < Emergency Warning', () => {
  assert.equal(levelRank(null), 0);
  assert.equal(levelRank('Advice'), 1);
  assert.equal(levelRank('Watch and Act'), 2);
  assert.equal(levelRank('Emergency Warning'), 3);
});

void test('first round only learns, a new incident inside the radius is sent once', async () => {
  const { push, sent } = service();
  device(push, { radiusKm: 80 });
  await push.process(
    'act',
    { incidents: [row({ id: 'act:incident:0' })], warnings: [] },
    now,
  );
  assert.equal(sent.length, 0);
  await push.process(
    'act',
    { incidents: [row({ id: 'act:incident:0' }), row()], warnings: [] },
    now,
  );
  assert.equal(sent.length, 1);
  assert.equal(sent[0].msg.title, 'Grass fire in Kilmore');
  assert.deepEqual(sent[0].msg.data, { incidentId: 'act:incident:1' });
  await push.process(
    'act',
    { incidents: [row({ id: 'act:incident:0' }), row()], warnings: [] },
    now,
  );
  assert.equal(sent.length, 1, 'no second alert for the same incident');
});

void test('outside the radius, switched-off service or old incident: no alert', async () => {
  const d = {
    lat: MELBOURNE.lat,
    lon: MELBOURNE.lon,
    filter: {
      notificationsEnabled: true,
      radiusKm: 20,
      services: [],
      radiusPerService: {},
    },
  };
  assert.equal(fits(d, row()), false, '57 km away with 20 km radius');
  assert.equal(
    fits(
      { ...d, filter: { ...d.filter, radiusPerService: { Fire: 100 } } },
      row(),
    ),
    true,
  );
  assert.equal(
    fits(
      { ...d, filter: { ...d.filter, radiusKm: 100, services: ['Rescue'] } },
      row(),
    ),
    false,
  );
  assert.equal(
    fits(
      {
        ...d,
        filter: { ...d.filter, radiusKm: 100, notificationsEnabled: false },
      },
      row(),
    ),
    false,
  );
  assert.equal(
    fits(
      { ...d, filter: { ...d.filter, radiusKm: 100, warningsOnly: true } },
      row(),
    ),
    false,
  );
});

void test('warnings from a service that is off arrive only when asked for', () => {
  const at = (filter) => ({
    lat: -37.3,
    lon: 144.95,
    filter: { radiusKm: 100, services: ['Rescue'], notificationsEnabled: true, ...filter },
  });
  const warning = row({ level: 'Advice' });
  assert.equal(fits(at({}), warning), false);
  assert.equal(fits(at({ warningsAllServices: true }), warning), true);
  assert.equal(fits(at({ warningsAllServices: true }), row({ level: null })), false);
});

void test('Emergency Warnings anywhere reach devices with alerts off', () => {
  const d = {
    lat: -33.8,
    lon: 151.2,
    filter: { notificationsEnabled: false, emergencyWarningsAnywhere: true },
  };
  assert.equal(fits(d, row({ level: 'Emergency Warning' })), true);
  assert.equal(fits(d, row({ level: 'Watch and Act' })), false);
});

void test('a higher warning level is sent as an upgrade', async () => {
  const { push, sent } = service();
  device(push, { radiusKm: 80 });
  await push.process('act', { incidents: [row()], warnings: [] }, now);
  await push.process(
    'act',
    { incidents: [row({ level: 'Watch and Act' })], warnings: [] },
    now,
  );
  assert.equal(sent.length, 1);
  assert.match(sent[0].msg.title, /^Watch and Act: Grass fire in Kilmore/);
});

void test('filter changes need the installation token', () => {
  const { push } = service();
  const { id, installationToken } = push.register({
    deviceId: 'dispatch-test-2',
    pushToken: '',
  });
  assert.equal(push.authorised(id, installationToken), true);
  assert.equal(push.authorised(id, 'wrong'), false);
  assert.ok(
    messageFor(row(), { lat: -37.81, lon: 144.96 }).body.includes('km'),
  );
});

void test('Android FCM tokens go to FCM v1 with the sound channel, and unregistered tokens are dropped', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = {
    project_id: 'demo-project',
    client_email: 'push@demo-project.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
  const push = new PushService(new DatabaseSync(':memory:'), {
    env: { FCM_SERVICE_ACCOUNT: JSON.stringify(sa) },
  });
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href =
      typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    calls.push({ url: href, body: init?.body });
    if (href.includes('oauth2'))
      return new Response(JSON.stringify({ access_token: 'tok' }));
    const token = JSON.parse(init.body).message.token;
    return token === 'gone:APA91'
      ? new Response(
          '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}',
          { status: 404 },
        )
      : new Response('{"name":"ok"}');
  };
  try {
    const msg = {
      title: 'Grass fire in Kilmore',
      body: 'Lancefield Rd',
      data: { incidentId: 'vic:1' },
    };
    const dead = await push.send([
      { token: 'live:APA91', msg, sound: 'pager' },
      { token: 'gone:APA91', msg, sound: null },
    ]);
    assert.deepEqual(dead, ['gone:APA91']);
    const sent = calls.filter((c) => c.url.includes('fcm.googleapis.com'));
    assert.equal(sent.length, 2);
    assert.match(sent[0].url, /projects\/demo-project\/messages:send/);
    const m = JSON.parse(sent[0].body).message;
    assert.equal(m.android.notification.channel_id, 'dispatch_snd_pager');
    assert.equal(m.data.incidentId, 'vic:1');
  } finally {
    globalThis.fetch = realFetch;
  }
});

// A square around Melbourne, as GeoJSON ([lon, lat]).
const AREA = {
  type: 'Polygon',
  coordinates: [
    [
      [144.5, -38.1],
      [145.4, -38.1],
      [145.4, -37.5],
      [144.5, -37.5],
      [144.5, -38.1],
    ],
  ],
};

void test('area check: inside, outside, holes, multi-polygons and collections', () => {
  const { lat, lon } = MELBOURNE;
  assert.equal(insideArea(AREA, lat, lon), true);
  assert.equal(insideArea(AREA, -33.8, 151.2), false, 'Sydney');
  const hole = [
    [144.9, -37.9],
    [145.0, -37.9],
    [145.0, -37.7],
    [144.9, -37.7],
    [144.9, -37.9],
  ];
  const holed = { type: 'Polygon', coordinates: [AREA.coordinates[0], hole] };
  assert.equal(
    insideArea(holed, lat, lon),
    false,
    'Melbourne sits in the hole',
  );
  assert.equal(
    insideArea(
      {
        type: 'MultiPolygon',
        coordinates: [holed.coordinates, AREA.coordinates],
      },
      lat,
      lon,
    ),
    true,
  );
  assert.equal(
    insideArea(
      {
        type: 'GeometryCollection',
        geometries: [{ type: 'Point', coordinates: [151.2, -33.8] }, AREA],
      },
      lat,
      lon,
    ),
    true,
  );
  assert.equal(hasArea({ type: 'Point', coordinates: [lon, lat] }), false);
  assert.equal(
    hasArea({ type: 'GeometryCollection', geometries: [AREA] }),
    true,
  );
  assert.equal(insideArea(null, lat, lon), false);
});

void test('a warning without a pin reaches devices inside its area, not outside', async () => {
  const { push, sent } = service();
  device(push, { radiusKm: 5 });
  // Queensland warnings carry only their area.
  const warning = row({
    id: 'qld:warning:WARN-1',
    sourceFeed: 'qld',
    sourceId: 'WARN-1',
    title: 'Bushfire',
    point: null,
    geometry: AREA,
    level: 'Watch and Act',
    created: null,
    updated: '2026-10-19T09:58:00Z',
  });
  await push.process(
    'qld',
    { incidents: [row({ id: 'qld:incident:0' })], warnings: [] },
    now,
  );
  await push.process(
    'qld',
    { incidents: [row({ id: 'qld:incident:0' })], warnings: [warning] },
    now,
  );
  assert.equal(sent.length, 1, 'inside the area, although 5 km radius');
  assert.equal(sent[0].critical, false, 'not asked for');
  const sydney = {
    lat: -33.8,
    lon: 151.2,
    filter: { notificationsEnabled: true, radiusKm: 20, services: [] },
  };
  assert.equal(fits(sydney, warning), false);
  assert.equal(
    fits(
      { ...sydney, lat: MELBOURNE.lat, lon: MELBOURNE.lon },
      { ...warning, level: null },
    ),
    false,
    'an incident area without a warning level is not a warning area',
  );
});

void test('an NSW incident and its mirrored warning give one alert', async () => {
  const { push, sent } = service();
  device(push, {
    notificationsEnabled: false,
    emergencyWarningsAnywhere: true,
  });
  const fire = (level) =>
    row({ id: 'nsw:incident:7', sourceFeed: 'nsw', sourceId: '7', level });
  const mirror = row({
    id: 'nsw:warning:7',
    sourceFeed: 'nsw',
    sourceId: '7',
    point: null,
    geometry: null,
    level: 'Emergency Warning',
  });
  await push.process('nsw', { incidents: [fire(null)], warnings: [] }, now);
  await push.process(
    'nsw',
    { incidents: [fire('Emergency Warning')], warnings: [mirror] },
    now,
  );
  assert.equal(sent.length, 1);
  assert.match(sent[0].msg.title, /^Emergency Warning: Grass fire in Kilmore/);
  assert.equal(
    sent[0].critical,
    false,
    'anywhere alerts never break through silent mode',
  );
});

void test('critical only for an Emergency Warning at your own place, when asked', async () => {
  const { push, sent } = service();
  device(push, { radiusKm: 80, critical: true });
  await push.process(
    'act',
    { incidents: [row({ id: 'act:incident:0' })], warnings: [] },
    now,
  );
  await push.process(
    'act',
    {
      incidents: [
        row({ id: 'act:incident:0' }),
        row({ level: 'Watch and Act' }),
        row({ id: 'act:incident:2', level: 'Emergency Warning' }),
      ],
      warnings: [],
    },
    now,
  );
  assert.deepEqual(
    Object.fromEntries(sent.map((s) => [s.msg.data.incidentId, s.critical])),
    { 'act:incident:1': false, 'act:incident:2': true },
  );
});

void test('a critical APNs alert asks for full volume through silent mode', () => {
  const msg = {
    title: 'Emergency Warning: Bushfire in Kilmore',
    body: 'Leave now',
    data: { incidentId: 'vic:1' },
  };
  assert.equal(apnsPayload(msg, 'pager').aps.sound, 'pager.wav');
  assert.equal(apnsPayload(msg, 'pager').aps['interruption-level'], undefined);
  const p = apnsPayload(msg, 'pager', true);
  assert.deepEqual(p.aps.sound, { critical: 1, name: 'pager.wav', volume: 1 });
  assert.equal(p.aps['interruption-level'], 'critical');
  assert.equal(p.incidentId, 'vic:1');
});

// 17-12-2026: without Apple's Critical Alerts entitlement iOS gets a
// time-sensitive alert; only an app that says it may, gets a critical one.
void test('time-sensitive on iOS unless the app has critical alerts', async () => {
  const msg = { title: 'Emergency Warning: Bushfire', body: 'Leave now', data: {} };
  const ts = apnsPayload(msg, 'pager', 'time-sensitive');
  assert.equal(ts.aps.sound, 'pager.wav');
  assert.equal(ts.aps['interruption-level'], 'time-sensitive');
  assert.equal(apnsPayload(msg, 'pager', 'critical').aps['interruption-level'], 'critical');
  assert.equal(apnsLevel(false, { criticalAlerts: true }), false);
  assert.equal(apnsLevel(true, {}), 'time-sensitive');
  assert.equal(apnsLevel(true, { criticalAlerts: true }), 'critical');

  for (const [filter, want] of [
    [{ radiusKm: 80, critical: true }, 'time-sensitive'],
    [{ radiusKm: 80, critical: true, criticalAlerts: true }, 'critical'],
  ]) {
    const { push, sent } = service();
    device(push, filter);
    await push.process('act', { incidents: [row({ id: 'act:incident:0' })], warnings: [] }, now);
    await push.process(
      'act',
      {
        incidents: [
          row({ id: 'act:incident:0' }),
          row({ level: 'Watch and Act' }),
          row({ id: 'act:incident:2', level: 'Emergency Warning' }),
        ],
        warnings: [],
      },
      now,
    );
    assert.deepEqual(
      Object.fromEntries(sent.map((s) => [s.msg.data.incidentId, s.apns])),
      { 'act:incident:1': false, 'act:incident:2': want },
    );
  }
});

// 19-11-2026: more than one watched place (a holiday house, a parent's home).
void test('an extra place gets the alert, named, with the distance from that place', () => {
  const d = {
    lat: -37.81, lon: 144.96,
    filter: { notificationsEnabled: true, radiusKm: 20, places: [{ name: 'Beach house', lat: -37.3, lon: 144.96 }] },
  };
  assert.equal(placesOf(d).length, 2);
  // 57 km from Melbourne, about 1 km from the beach house.
  assert.equal(matchedPlace(d, row()).name, 'Beach house');
  assert.equal(fits(d, row()), true);
  assert.match(messageFor(row(), d).body, /km from Beach house|m from Beach house/);
  // Without the extra place the same device hears nothing.
  assert.equal(fits({ ...d, filter: { ...d.filter, places: [] } }, row()), false);
  // Near the phone itself: no name in the text.
  const dichtbij = row({ point: [-37.82, 144.97] });
  assert.equal(matchedPlace(d, dichtbij).name, null);
  assert.doesNotMatch(messageFor(dichtbij, d).body, /from/);
});

void test('a device with only extra places and no place of its own still gets alerts', () => {
  const d = { lat: null, lon: null, filter: { notificationsEnabled: true, radiusKm: 20, places: [{ name: 'Mum', lat: -37.3, lon: 144.96 }] } };
  assert.equal(fits(d, row()), true);
});

void test('setFilter keeps at most five valid, named places', () => {
  const { push } = service();
  const id = device(push, {});
  const geldig = (i) => ({ name: `Place ${i}`, lat: -30 - i, lon: 140 + i });
  push.setFilter(id, { places: [1, 2, 3, 4, 5, 6, 7].map(geldig) });
  assert.equal(push.devices().find((x) => x.id === id).filter.places.length, 5);
  push.setFilter(id, { places: [{ name: '', lat: -30, lon: 140 }, { name: 'Bad', lat: 200, lon: 140 }, { name: ' Shack ', lat: -35, lon: 138.5 }, 'x', null] });
  assert.deepEqual(push.devices().find((x) => x.id === id).filter.places, [{ name: 'Shack', lat: -35, lon: 138.5 }]);
  // Not sent: the places stay as they are.
  push.setFilter(id, { radiusKm: 30 });
  assert.equal(push.devices().find((x) => x.id === id).filter.places.length, 1);
});

// 19-11-2026: crashes from a road authority's feed are opt-in.
void test('a crash from a road feed is only pushed to a device that asked', () => {
  const verkeer = row({ sourceFeed: 'nsw-traffic', category: 'rescue', point: [-37.82, 144.97] });
  const brandweer = row({ sourceFeed: 'nsw', category: 'rescue', point: [-37.82, 144.97] });
  const d = (roadCrashes) => ({ ...MELBOURNE, filter: { notificationsEnabled: true, radiusKm: 20, roadCrashes } });
  assert.equal(fits(d(false), verkeer), false);
  assert.equal(fits(d(undefined), verkeer), false);
  assert.equal(fits(d(true), verkeer), true);
  // A rescue from the fire service itself is not affected.
  assert.equal(fits(d(false), brandweer), true);
  const { push } = service();
  const id = device(push, { roadCrashes: true });
  assert.equal(push.devices().find((x) => x.id === id).filter.roadCrashes, true);
});

// 19-11-2026: "Tomorrow: Total Fire Ban" in the evening.
const SYDNEY_EVENING = Date.parse('2026-11-19T07:00:00Z'); // 6 pm AEDT
const districtFor = (tomorrow, today = { date: '2026-11-19', rating: 'Moderate', totalFireBan: false }) => ({
  at: () => ({
    district: { district: 'Greater Sydney Region', districtId: 'nsw:4', today, tomorrow, stale: false },
  }),
});

void test('fire danger alerts go out in the evening and the morning, never at night', () => {
  assert.equal(fireDangerMoment(SYDNEY_EVENING), 'tomorrow');
  assert.equal(fireDangerMoment(Date.parse('2026-11-19T20:00:00Z')), 'today'); // 7 am
  assert.equal(fireDangerMoment(Date.parse('2026-11-19T13:00:00Z')), null); // midnight
  assert.equal(fireDangerMoment(Date.parse('2026-11-19T02:00:00Z')), null); // 1 pm
  assert.equal(fireDangerSerious({ rating: 'High', totalFireBan: false }), false);
  assert.equal(fireDangerSerious({ rating: 'High', totalFireBan: true }), true);
  assert.equal(fireDangerSerious({ rating: 'Catastrophic', totalFireBan: false }), true);
  assert.equal(fireDangerSerious(null), false);
  const d = { district: 'Greater Sydney Region', districtId: 'nsw:4' };
  assert.deepEqual(
    fireDangerMessage(d, { rating: 'Extreme', totalFireBan: true }, 'tomorrow', 'Beach house'),
    { title: 'Tomorrow: Total Fire Ban', body: 'Greater Sydney Region · Extreme fire danger · for Beach house', data: { fireDanger: 'nsw:4' } },
  );
  assert.equal(fireDangerMessage(d, { rating: 'Extreme', totalFireBan: false }, 'today').title, 'Today: Extreme fire danger');
});

void test('one fire danger alert per device, district and date, only for who asked', async () => {
  const { push, sent } = service();
  const id = device(push, { fireDanger: true });
  const ban = { date: '2026-11-20', rating: 'Extreme', totalFireBan: true };
  assert.equal((await push.fireDangerAlerts(districtFor(ban), SYDNEY_EVENING)).sent, 1);
  assert.equal(sent[0].msg.title, 'Tomorrow: Total Fire Ban');
  // Later that evening, and the next morning for the same date: not again.
  assert.equal((await push.fireDangerAlerts(districtFor(ban), SYDNEY_EVENING + 3600_000)).sent, 0);
  const morning = Date.parse('2026-11-19T20:00:00Z');
  assert.equal((await push.fireDangerAlerts(districtFor(null, ban), morning)).sent, 0);
  // A moderate day, the middle of the night, or a device that did not ask: nothing.
  push.setFilter(id, { fireDanger: false });
  const other = { date: '2026-11-21', rating: 'Catastrophic', totalFireBan: false };
  assert.equal((await push.fireDangerAlerts(districtFor(other), SYDNEY_EVENING)).sent, 0);
  push.setFilter(id, { fireDanger: true });
  assert.equal((await push.fireDangerAlerts(districtFor({ date: '2026-11-21', rating: 'High', totalFireBan: false }), SYDNEY_EVENING)).sent, 0);
  assert.equal((await push.fireDangerAlerts(districtFor(other), Date.parse('2026-11-19T13:00:00Z'))).sent, 0);
  assert.equal((await push.fireDangerAlerts(districtFor(other), SYDNEY_EVENING)).sent, 1);
});

// The end of a warning (23-12-2026): quiet, only for who was alerted to it.
const MIN = 60_000;
const warning = (over = {}) => row({ id: 'act:warning:1', sourceId: 'w1', title: 'Bushfire', location: 'Kilmore', point: [-37.8, 144.95], level: 'Watch and Act', ...over });
const other = row({ id: 'act:incident:9', point: [-20, 140] });
async function warned(filter = { warningEnds: true }) {
  const s = service();
  const id = device(s.push, filter);
  await s.push.process('act', { incidents: [other] }, now);
  await s.push.process('act', { incidents: [other], warnings: [warning()] }, now + MIN);
  assert.equal(s.sent.length, 1);
  assert.equal(s.sent[0].quiet, undefined);
  s.sent.length = 0;
  const round = (minute, warnings) => s.push.process('act', { incidents: [other], warnings }, now + minute * MIN);
  return { ...s, id, round };
}

void test('a lowered warning is told once, quietly, and only when it lasts', async () => {
  const { sent, round } = await warned();
  await round(2, [warning({ level: 'Advice' })]);
  await round(5, [warning()]); // corrected: nothing happened
  await round(6, [warning({ level: 'Advice' })]);
  assert.equal(sent.length, 0);
  await round(17, [warning({ level: 'Advice' })]);
  await round(30, [warning({ level: 'Advice' })]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].quiet, true);
  assert.equal(sent[0].msg.title, 'Downgraded to Advice: Bushfire in Kilmore');
});

void test('a warning that goes back up alerts again, with sound', async () => {
  const { sent, round } = await warned();
  await round(2, [warning({ level: 'Advice' })]);
  await round(13, [warning({ level: 'Advice' })]);
  await round(40, [warning()]);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].quiet, undefined);
  assert.match(sent[1].msg.title, /^Watch and Act: /);
  await round(60, [warning({ level: 'Emergency Warning' })]);
  assert.equal(sent.length, 3); // the ordinary upgrade, not twice
});

void test('a warning off the list is told after 20 minutes, not after a gap', async () => {
  const { sent, round } = await warned();
  await round(10, []);
  await round(15, [warning()]);
  await round(30, []);
  assert.equal(sent.length, 0);
  await round(36, []);
  await round(60, []);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].msg.title, 'Warning no longer listed: Bushfire in Kilmore');
});

void test('replaced by another warning nearby: not called over', async () => {
  const { sent, round } = await warned();
  const next = warning({ id: 'act:warning:2', sourceId: 'w2', level: 'Advice' });
  await round(5, [next]);
  await round(40, [next]);
  assert.equal(sent.filter((i) => i.quiet).length, 0);
});

void test('lifted, then gone: one alert; followers and older apps get none', async () => {
  const a = await warned();
  await a.round(2, [warning({ level: null })]);
  await a.round(13, [warning({ level: null })]);
  await a.round(60, []);
  assert.deepEqual(a.sent.map((i) => i.msg.title), ['Warning lifted: Bushfire in Kilmore']);
  const b = await warned({});
  await b.round(40, []);
  assert.equal(b.sent.length, 0);
  const c = await warned({ warningEnds: true, follows: ['act:warning:1'] });
  await c.round(40, []);
  assert.equal(c.sent.filter((i) => i.quiet).length, 0);
});

void test('quiet alerts have no sound; a level is not repeated as the title', () => {
  const msg = warningEndMessage(warning({ title: 'Watch and Act', level: 'Advice' }), 'down');
  assert.equal(msg.title, 'Downgraded to Advice: Kilmore');
  const p = apnsPayload(msg, 'zacht', 'quiet');
  assert.equal(p.aps.sound, undefined);
  assert.equal(p.aps['interruption-level'], 'passive');
});
