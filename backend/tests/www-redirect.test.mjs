import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { IncidentStore } from '../store.mjs';
import { createServer } from '../server.mjs';

// fetch() does not let a caller set Host, so a plain request.
const get = (port, path, host) =>
  new Promise((ok, fail) =>
    http
      .get({ host: '127.0.0.1', port, path, headers: { Host: host } }, (r) => {
        r.resume();
        ok({ status: r.statusCode, to: r.headers.location });
      })
      .on('error', fail),
  );

void test('www goes to the main domain, the API and the main domain do not', async () => {
  const server = createServer(new IncidentStore());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const www = 'www.emergenciesnearme.online';
  try {
    assert.deepEqual(await get(port, '/', www), {
      status: 301,
      to: 'https://emergenciesnearme.online/',
    });
    assert.deepEqual(await get(port, '/incidents/nsw?a=1', www), {
      status: 301,
      to: 'https://emergenciesnearme.online/incidents/nsw?a=1',
    });
    assert.equal((await get(port, '/health', www)).status, 200);
    assert.notEqual((await get(port, '/v1/config', www)).status, 301);
    assert.equal((await get(port, '/', 'emergenciesnearme.online')).status, 200);
    assert.equal((await get(port, '/', 'x.up.railway.app')).status, 200);
    // Never to another site.
    assert.match((await get(port, '//evil.com/', www)).to, /^https:\/\/emergenciesnearme\.online\//);
  } finally {
    server.close();
  }
});
