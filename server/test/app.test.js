const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const createApp = require('../src/app');

// Use a real HTTP listener and a test double for the database. No fixed port required.
async function serve(t, options = {}) {
  const app = createApp({ db: { query: async () => {} }, ...options });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('health checks PostgreSQL and returns a fresh result', async (t) => {
  const query = t.mock.fn(async () => {});
  const url = await serve(t, { db: { query } });
  const response = await fetch(url + '/api/health');

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'ok', database: 'connected' });
  assert.equal(query.mock.callCount(), 1);
  assert.equal(query.mock.calls[0].arguments[0], 'SELECT 1');
});

test('health reports a database outage without exposing its cause', async (t) => {
  const db = { query: async () => { throw new Error('Internal connection details'); } };
  const url = await serve(t, { db });
  const response = await fetch(url + '/api/health');

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'error', database: 'unavailable' });
});

test('unknown routes return a JSON 404', async (t) => {
  const url = await serve(t);
  const response = await fetch(url + '/api/missing');
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Route not found.' });
});

test('malformed JSON is rejected without echoing the payload', async (t) => {
  const url = await serve(t);
  const response = await fetch(url + '/api/health', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"private":',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Invalid JSON.' });
});

test('oversized JSON requests return 413', async (t) => {
  const url = await serve(t);
  const response = await fetch(url + '/api/health', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: 'x'.repeat(101 * 1024) }),
  });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: 'Request body too large.' });
});

test('CORS preflight allows the configured client origin', async (t) => {
  const clientOrigin = 'http://localhost:4321';
  const url = await serve(t, { clientOrigin });
  const response = await fetch(url + '/api/health', {
    method: 'OPTIONS',
    headers: { Origin: clientOrigin, 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), clientOrigin);
});

test('CORS does not grant access to other origins', async (t) => {
  const url = await serve(t);
  const response = await fetch(url + '/api/health', {
    headers: { Origin: 'https://other.example' },
  });
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  await response.json();
});
