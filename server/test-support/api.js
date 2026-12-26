const { test } = require('node:test');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const createApp = require('../src/app');
const inTransaction = require('./transaction');

// Inject the same transaction into every request so even failed tests roll back.
function apiTest(name, run, cache) {
  test(name, inTransaction(async (db) => {
    const server = createApp({ db, cache }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api`;

    async function request(path, { method = 'GET', body, cookie, origin, account } = {}) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      if (origin) headers.Origin = origin;
      if (account) headers['X-Sweety-Account'] = String(account);
      const response = await fetch(base + path, { method, headers, body: JSON.stringify(body) });
      const setCookie = response.headers.get('set-cookie');
      return {
        status: response.status,
        headers: response.headers,
        cookie: setCookie?.split(';')[0],
        data: response.status === 204 ? null : await response.json(),
      };
    }

    const post = (path, body, options) => request(path, { method: 'POST', body, ...options });

    async function signIn() {
      const account = makeAccount();
      const registered = await post('/auth/register', account);
      assert.equal(registered.status, 201);
      const login = await post('/auth/login', account);
      assert.equal(login.status, 200);
      assert.ok(login.cookie);
      return { user: login.data.user, cookie: login.cookie };
    }

    try {
      await run({ db, request, post, signIn });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }));
}

function makeAccount() {
  return { name: 'Test User', email: `sweety-${randomUUID()}@example.test`, password: randomUUID() };
}

module.exports = { apiTest, makeAccount };
