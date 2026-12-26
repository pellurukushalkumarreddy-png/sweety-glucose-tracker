const assert = require('node:assert/strict');
const { apiTest } = require('../test-support/api');

apiTest('the page and total use the same filters and account', async ({ signIn, request, post }) => {
  const account = await signIn();
  const other = await signIn();
  const entry = { date: '2025-03-01', timeSlot: 'after_lunch', value: 107 };
  await post('/readings', entry, other);
  for (const extra of [{}, { timeSlot: 'after_dinner' }, { date: '2025-03-02' }]) {
    assert.equal((await post('/readings', { ...entry, ...extra }, account)).status, 201);
  }
  const get = async query => (await request('/readings?' + query, account)).data;
  const first = await get('page=1&limit=2');
  assert.deepEqual(first.pagination, { page: 1, limit: 2, total: 3, totalPages: 2 });
  assert.deepEqual(first.readings.map(r => r.date), ['2025-03-02', '2025-03-01']);
  const last = await get('page=2&limit=2');
  assert.deepEqual(last.readings.map(r => r.timeSlot), ['after_dinner']);
  const empty = await get('page=3&limit=2');
  assert.deepEqual(empty.readings, []);
  assert.equal(empty.pagination.total, 3);
  const filtered = await get('date=2025-03-01&timeSlot=after_lunch&page=1');
  assert.deepEqual(filtered.pagination, { page: 1, limit: 20, total: 1, totalPages: 1 });
  assert.equal(filtered.readings[0].id, first.readings[1].id);
  const noMatch = await get('limit=20&timeSlot=after_breakfast');
  assert.deepEqual(noMatch.pagination, { page: 1, limit: 20, total: 0, totalPages: 0 });
});

apiTest('bad page inputs are rejected before querying readings', async ({ request, signIn }) => {
  const account = await signIn();
  for (const query of ['page=0', 'page=-1', 'page=1.2', 'limit=0', 'limit=101', 'limit=',
    'page=1&page=2', 'limit=4&limit=8', 'page=999999999999', 'timeSlot=unknown']) {
    assert.equal((await request('/readings?' + query, account)).status, 400, query);
  }
});
