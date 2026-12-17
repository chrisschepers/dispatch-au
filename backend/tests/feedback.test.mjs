import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FeedbackBox, FEEDBACK_MAX } from '../feedback.mjs';
import { createServer } from '../server.mjs';
import { IncidentStore } from '../store.mjs';

const KEY = 'k'.repeat(24);

void test('feedback: stores a clean text, refuses too short and too long', () => {
  const store = new IncidentStore();
  const logs = [];
  const box = new FeedbackBox(store.db, { env: {}, log: (l) => logs.push(l) });
  assert.deepEqual(box.add({ text: '  Show  road\u0007 closures in WA  ', app: '1.5.1 (32)', platform: 'ios' }, '1.2.3.4'), { ok: true });
  assert.equal(box.add({ text: 'ok' }, '1.2.3.4').status, 400);
  assert.equal(box.add({ text: 'x'.repeat(FEEDBACK_MAX + 1) }, '1.2.3.4').status, 400);
  assert.equal(box.add({}, '1.2.3.4').status, 400);
  const { total, items } = box.list();
  assert.equal(total, 1);
  assert.equal(items[0].text, 'Show  road  closures in WA');
  assert.equal(items[0].kind, 'feature');
  assert.equal(items[0].platform, 'ios');
  assert.equal(items[0].app, '1.5.1 (32)');
  assert.match(logs[0], /road/);
  // No column for a device, token or address.
  const cols = store.db.prepare('PRAGMA table_info(feedback)').all().map((c) => c.name);
  assert.deepEqual(cols, ['id', 'created', 'kind', 'text', 'app', 'platform']);
  store.close();
});

void test('feedback: five an hour per address, then again after an hour', () => {
  const store = new IncidentStore();
  let now = Date.parse('2026-12-17T10:00:00Z');
  const box = new FeedbackBox(store.db, { now: () => now, env: {}, log: () => {} });
  for (let i = 0; i < 5; i++) assert.ok(box.add({ text: `idea ${i}` }, 'a').ok);
  assert.equal(box.add({ text: 'idea 6' }, 'a').status, 429);
  assert.ok(box.add({ text: 'other person' }, 'b').ok);
  now += 3600_001;
  assert.ok(box.add({ text: 'idea 7' }, 'a').ok);
  store.close();
});

void test('feedback: the key needs 16+ characters and must match exactly', () => {
  const store = new IncidentStore();
  assert.equal(new FeedbackBox(store.db, { env: {} }).keyOk(''), false);
  assert.equal(new FeedbackBox(store.db, { env: { FEEDBACK_READ_KEY: 'short' } }).keyOk('short'), false);
  const box = new FeedbackBox(store.db, { env: { FEEDBACK_READ_KEY: KEY } });
  assert.equal(box.keyOk(KEY), true);
  assert.equal(box.keyOk(KEY + 'x'), false);
  assert.equal(box.keyOk(undefined), false);
  store.close();
});

void test('/v1/feedback stores, /v1/admin/feedback only with the key', async () => {
  const store = new IncidentStore();
  const box = new FeedbackBox(store.db, { env: { FEEDBACK_READ_KEY: KEY }, log: () => {} });
  const server = createServer(store, null, null, null, null, null, null, null, null, null, box);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body) => fetch(`${base}/v1/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  try {
    const ok = await post(JSON.stringify({ text: 'A widget for the home screen', platform: 'android' }));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true });
    assert.equal((await post('{nope')).status, 400);
    assert.equal((await post(JSON.stringify({ text: '' }))).status, 400);
    assert.equal((await fetch(`${base}/v1/admin/feedback`)).status, 404);
    assert.equal((await fetch(`${base}/v1/admin/feedback`, { headers: { 'x-feedback-key': 'wrong' } })).status, 404);
    const r = await fetch(`${base}/v1/admin/feedback`, { headers: { 'x-feedback-key': KEY } });
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.total, 1);
    assert.equal(d.items[0].text, 'A widget for the home screen');
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  } finally {
    await new Promise((r) => server.close(r));
    store.close();
  }
});
