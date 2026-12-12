import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  MIN_PICKUPS,
  activityAt,
  circling,
  fireSummary,
  pickups,
  runs,
} from '../activity.mjs';
import { FlightTracker } from '../flights.mjs';
import { PushService, waterBombingMessage } from '../push.mjs';

// Public ADS-B tracks of 12-12-2026 (see the fixture's note).
const d = JSON.parse(
  readFileSync(new URL('./fixtures/activity-tracks.json', import.meta.url)),
);
const whole = (t) => ({ since: t[0][0] * 1000, lastNear: t.at(-1)[0] * 1000 });

void test('a helicopter shuttling to one water spot is water bombing', () => {
  const p = pickups(d.helitak270);
  assert.ok(p);
  // About a dozen round trips in 75 minutes; a point a minute can miss or
  // split one, so a range.
  assert.ok(p.times.length >= 10 && p.times.length <= 22, String(p.times.length));
  const a = activityAt(d.helitak270, whole(d.helitak270), d.fire, true);
  assert.equal(a.kind, 'bombing');
  assert.equal(a.runs, p.times.length);
  assert.match(a.lastRunAt, /^2026-12-12T/);
});

void test('circling high over the fire without pick-ups is circling, not bombing', () => {
  assert.equal(pickups(d.helitak203), null);
  assert.equal(circling(d.helitak203, d.fire), true);
  assert.deepEqual(activityAt(d.helitak203, whole(d.helitak203), d.fire, true), {
    kind: 'circling',
  });
});

void test('a fixed-wing bomber: every new entry after flying out is a run', () => {
  const r = runs(d.bomber288, d.fire);
  assert.ok(r.length >= 6 && r.length <= 14, String(r.length));
  const a = activityAt(d.bomber288, whole(d.bomber288), d.fire, false);
  assert.equal(a.kind, 'bombing');
  assert.equal(a.runs, r.length);
  // A SEAT flying 100 km to a grass fire: one run.
  assert.equal(runs(d.seat594, d.saFire).length, 1);
});

void test('no fire point: a fixed-wing aircraft has no activity, a helicopter still can', () => {
  assert.equal(activityAt(d.bomber288, whole(d.bomber288), null, false), null);
  assert.equal(activityAt(d.helitak270, whole(d.helitak270), null, true).kind, 'bombing');
});

void test('only the part of the flight around the link counts', () => {
  const t = d.helitak270;
  // A link of the first five minutes: too few pick-ups in that window.
  const early = { since: t[0][0] * 1000, lastNear: (t[0][0] + 60) * 1000 };
  const a = activityAt(t, early, d.fire, true);
  assert.ok(a == null || a.kind !== 'bombing' || a.runs < pickups(t).times.length);
});

void test('a track that stays on the ground or stands still is nothing', () => {
  const t0 = 1797000000;
  const parked = Array.from({ length: 30 }, (_, i) => [t0 + i * 60, -34.1, 150.8, 0]);
  assert.equal(pickups(parked), null);
  assert.equal(activityAt(parked, whole(parked), d.fire, true), null);
  assert.equal(MIN_PICKUPS, 3);
});

void test('the fire summary adds runs and counts who is bombing now', () => {
  assert.equal(fireSummary([]), null);
  assert.equal(fireSummary([{ hex: 'a', working: true, activity: { kind: 'circling' } }]), null);
  assert.deepEqual(
    fireSummary([
      { hex: 'a', working: true, activity: { kind: 'bombing', runs: 12, lastRunAt: '2026-12-12T03:35:00.000Z' } },
      { hex: 'b', working: false, activity: { kind: 'bombing', runs: 4, lastRunAt: '2026-12-12T05:00:00.000Z' } },
      { hex: 'a', working: true, activity: { kind: 'bombing', runs: 3, lastRunAt: '2026-12-12T01:00:00.000Z' } },
      { hex: 'c', working: true, activity: null },
    ]),
    { bombingNow: 1, runs: 19, lastRunAt: '2026-12-12T05:00:00.000Z' },
  );
});

void test('the tracker reports water bombing once per fire, from the real track', () => {
  const tracker = new FlightTracker();
  const fire = {
    id: 'nsw:incident:689238',
    title: 'Bush Fire',
    location: 'WEDDERBURN RD, ST HELENS PARK',
    status: 'Being controlled',
    point: [d.fire.lat, d.fire.lon],
  };
  const a = { hex: '7c445a', role: 'helitak', rotor: true, callsign: 'HELITAK 270' };
  const events = [];
  let prev = null;
  for (const [t, lat, lon, alt] of d.helitak270) {
    const at = t * 1000;
    const gs = prev
      ? Math.max(25, (Math.hypot(lat - prev[1], (lon - prev[2]) * 0.83) * 111 / ((t - prev[0]) || 1)) * 3600 / 1.852)
      : 90;
    events.push(
      ...tracker.observe(a, { lat, lon, altFt: alt, gs, climbFpm: 0, onGround: false, seenAt: at }, [fire], at),
    );
    prev = [t, lat, lon];
  }
  const water = events.filter((e) => e.type === 'water-bombing');
  assert.equal(water.length, 1);
  assert.equal(water[0].fire.id, fire.id);
  assert.equal(water[0].rotor, true);
  const f = tracker.current('7c445a');
  assert.equal(tracker.activity(f, f.links[0]).kind, 'bombing');
});

void test('water bombing alert: same switch as the tankers, once per fire in 12 hours', async () => {
  const fire = {
    id: 'nsw:incident:1',
    title: 'Bush Fire',
    status: 'Being controlled',
    category: 'fire',
    location: 'Wedderburn Rd, St Helens Park',
    point: [-34.106, 150.812],
  };
  const event = { type: 'water-bombing', flightId: 'x-1', hex: '7c445a', name: 'Helitak 270', rotor: true, fire };
  assert.deepEqual(waterBombingMessage(event), {
    title: 'Water bombing at the fire near St Helens Park',
    body: 'Helitak 270 is water bombing the fire',
    data: { incidentId: fire.id, aircraft: '7c445a' },
  });
  assert.equal(
    waterBombingMessage({ ...event, rotor: false, name: 'Bomber 288' }).body,
    'Bomber 288 has made its first run over the fire',
  );
  const make = (env) => {
    const sent = [];
    const push = new PushService(new DatabaseSync(':memory:'), {
      env,
      send: async (items) => {
        sent.push(...items);
        return [];
      },
    });
    const device = (deviceId, filter) => {
      const { id } = push.register({ deviceId, pushToken: `ExponentPushToken[${deviceId}]`, lat: -34.12, lon: 150.82 });
      push.setFilter(id, { notificationsEnabled: true, radiusKm: 20, ...filter });
      return id;
    };
    return { push, sent, device };
  };
  const off = make({});
  off.device('device-wants', { airTankers: true });
  assert.deepEqual(await off.push.waterBombing(event), { sent: 0, reason: 'off' });
  const on = make({ AIR_TANKER_PUSH: 'on' });
  const wants = on.device('device-wants', { airTankers: true });
  on.device('device-default', {});
  const t = Date.parse('2026-12-12T03:00:00Z');
  assert.equal((await on.push.waterBombing(event, t)).sent, 1);
  assert.equal(on.sent[0].device, wants);
  // Another aircraft on the same fire an hour later: nothing.
  assert.equal((await on.push.waterBombing({ ...event, hex: 'b' }, t + 3_600_000)).sent, 0);
  // The next day: again.
  assert.equal((await on.push.waterBombing(event, t + 13 * 3_600_000)).sent, 1);
});
