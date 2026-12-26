const assert = require('node:assert/strict');
const { apiTest } = require('../test-support/api');

apiTest('a stale tab cannot act as the account that replaced it', async ({ signIn, request, post }) => {
  const a = await signIn();
  const b = await signIn();
  const stale = { cookie: b.cookie, account: a.user.id };
  const reading = { date: '2025-01-10', timeSlot: 'after_lunch', value: 151 };
  for (const path of ['/auth/me', '/reports', '/readings']) {
    const result = await request(path, stale);
    assert.equal(result.status, 401);
    assert.equal(result.cookie, undefined);
  }
  assert.equal((await post('/readings', reading, stale)).status, 401);
  assert.equal((await post('/auth/logout', {}, stale)).status, 401);
  const current = { cookie: b.cookie, account: b.user.id };
  assert.deepEqual((await request('/readings', current)).data.readings, []);
  assert.equal((await post('/readings', reading, current)).status, 201);
});
