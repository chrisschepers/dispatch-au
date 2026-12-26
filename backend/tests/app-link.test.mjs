import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IncidentStore } from '../store.mjs';
import { createServer } from '../server.mjs';
import { AppClicks } from '../app-link.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Safari';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome Mobile';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Safari';

void test('/app opens the right store and counts the tap', async () => {
  const s = new IncidentStore();
  const server = createServer(s);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const go = async (path, ua, method = 'GET') => {
    const r = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { 'User-Agent': ua },
    });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    return r.headers.get('location');
  };
  try {
    assert.match(await go('/app?from=bar', IPHONE), /^https:\/\/apps\.apple\.com\/au\//);
    const play = new URL(await go('/app?from=pin', ANDROID));
    assert.equal(play.host, 'play.google.com');
    assert.equal(play.searchParams.get('id'), 'com.chrisschepers.dispatchau');
    assert.equal(
      play.searchParams.get('referrer'),
      'utm_source=website&utm_medium=pin',
    );
    assert.equal(await go('/app', MAC), '/#download');
    // An unknown source is not kept, a crawler and a HEAD do not count.
    await go('/app?from=%3Cscript%3E', IPHONE);
    await go('/app', 'Googlebot/2.1 (iPhone)');
    await go('/app', IPHONE, 'HEAD');
    const stats = new AppClicks(s.db).stats();
    assert.deepEqual(stats, {
      today: 4,
      last7d: 4,
      bySource7d: { bar: 1, pin: 1, map: 0, link: 2 },
    });
    assert.match(await (await fetch(base + '/')).text(), /href="\/app\?from=bar"/);
    assert.equal((await fetch(base + '/app-ads.txt')).status, 200);
  } finally {
    server.close();
  }
});
