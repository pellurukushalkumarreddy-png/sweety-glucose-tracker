const assert = require('node:assert/strict');
const { apiTest } = require('../test-support/api');

function testCache() {
  const data = new Map();
  return {
    writes: 0,
    unavailable: false,
    hget(key, field) {
      if (this.unavailable) throw new Error('Offline');
      return data.get(key)?.get(field) ?? null;
    },
    multi() { return this; },
    hset(key, field, value) {
      if (!data.has(key)) data.set(key, new Map());
      data.get(key).set(field, value);
      this.writes++;
      return this;
    },
    expire() { return this; },
    exec() {},
    del(key) {
      if (this.unavailable) throw new Error('Offline');
      data.delete(key);
    },
  };
}

const cache = testCache();
apiTest('cached reports are shared by period, scoped to one patient and cleared on every write',
  async ({ signIn, request, post }) => {
    const a = await signIn();
    const b = await signIn();
    const entry = { date: '2025-01-15', timeSlot: 'after_lunch', value: 120 };
    const report = async who => (await request('/reports/daily?date=' + entry.date, who)).data.report;
    const key = 'sweety:reports:v1:' + a.user.id;
    const saved = await post('/readings', entry, a);
    const path = '/readings/' + saved.data.reading.id;
    await request('/reports?date=' + entry.date, a);
    assert.equal((await report(a)).average, 120);
    assert.equal(cache.writes, 1);
    await post('/readings', { ...entry, value: 210 }, b);
    assert.equal((await report(b)).average, 210);
    assert.equal((await report(a)).average, 120);
    assert.equal(cache.writes, 2);
    for (const [method, value] of [['PUT', 151], ['PATCH', 125]]) {
      await request(path, { ...a, method, body: { ...entry, value } });
      assert.equal(cache.hget(key, entry.date), null);
      assert.equal((await report(a)).average, value);
    }
    await request(path, { ...a, method: 'DELETE' });
    assert.equal(cache.hget(key, entry.date), null);
    assert.equal((await report(a)).count, 0);
    await post('/readings', entry, a);
    assert.equal(cache.hget(key, entry.date), null);
    assert.equal((await report(a)).count, 1);
  }, cache);

const flaky = testCache();
apiTest('an edit during a Redis outage cannot resurrect stale results when Redis reconnects',
  async ({ signIn, request, post }) => {
    const account = await signIn();
    const entry = { date: '2025-02-10', timeSlot: 'after_lunch', value: 111 };
    const saved = await post('/readings', entry, account);
    const report = async () => (await request('/reports/daily?date=' + entry.date, account)).data.report;
    assert.equal((await report()).average, 111);
    flaky.unavailable = true;
    const edited = await request('/readings/' + saved.data.reading.id,
      { ...account, method: 'PATCH', body: { value: 115 } });
    assert.equal(edited.status, 200);
    assert.equal((await report()).average, 115);
    flaky.unavailable = false;
    assert.equal((await report()).average, 115);
    assert.equal(flaky.writes, 2);
  }, flaky);
