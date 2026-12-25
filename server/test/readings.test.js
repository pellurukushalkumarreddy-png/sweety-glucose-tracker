const { test } = require('node:test');
const assert = require('node:assert/strict');
const { apiTest, makeAccount } = require('../test-support/api');
const { today, dateError } = require('../src/dates');

const sample = { date: '2025-01-15', timeSlot: 'morning_fasting', value: 105 };
const slots = ['morning_fasting', 'after_breakfast', 'after_lunch', 'after_dinner'];

function readingTest(name, run) {
  apiTest(name, async ({ request, signIn }) => {
    const { cookie } = await signIn();
    const send = (method, suffix = '', body) => request('/readings' + suffix, { method, body, cookie });
    async function add(overrides = {}) {
      const result = await send('POST', '', { ...sample, ...overrides });
      assert.equal(result.status, 201);
      return result.data.reading;
    }
    await run({ send, add });
  });
}

test('the date changes at midnight in India even when the host uses another time zone', () => {
  assert.equal(today(new Date('2025-12-31T18:29:59Z')), '2025-12-31');
  assert.equal(today(new Date('2025-12-31T18:30:00Z')), '2026-01-01');
});

test('calendar validation allows leap days only in leap years', () => {
  assert.equal(dateError('2024-02-29'), null);
  for (const date of ['2025-02-29', '2024-02-30', '0000-01-01', '2025-04-31']) {
    assert.ok(dateError(date));
  }
});

apiTest('all reading routes require a signed-in user', async ({ request }) => {
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const path = ['GET', 'POST'].includes(method) ? '/readings' : '/readings/1';
    assert.equal((await request(path, { method })).status, 401);
  }
  assert.equal((await request('/readings/1')).status, 401);
});

readingTest('new accounts start with an empty reading list', async ({ send }) => {
  const response = await send('GET');
  assert.equal(response.status, 200);
  assert.deepEqual(response.data, { readings: [] });
});

readingTest('both boundary values and today are accepted and returned without date shifts', async ({ add, send }) => {
  for (const [timeSlot, value] of [['after_dinner', 40], ['after_lunch', 600]]) {
    const body = { date: today(), timeSlot, value };
    const reading = await add(body);
    assert.ok(Number.isInteger(reading.id));
    assert.deepEqual(reading, { id: reading.id, ...body });
    const result = await send('GET', '/' + reading.id);
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.reading, reading);
  }
});

readingTest('lists newest days first and time slots in meal order within each day', async ({ add, send }) => {
  const dinner = await add({ timeSlot: 'after_dinner' });
  const lunch = await add({ timeSlot: 'after_lunch' });
  const breakfast = await add({ timeSlot: 'after_breakfast' });
  const fasting = await add();
  const later = await add({ date: '2025-01-16' });
  const ordered = [fasting, breakfast, lunch, dinner];
  assert.deepEqual((await send('GET')).data.readings, [later, ...ordered]);
  assert.deepEqual((await send('GET', '?date=' + sample.date)).data.readings, ordered);
  assert.deepEqual((await send('GET', '?date=2025-01-14')).data.readings, []);
});

readingTest('missing values, fractions, strings and out-of-range numbers are rejected', async ({ send }) => {
  for (const value of [undefined, null, '', '100', false, [], {}, 39, 600.1, 100.5, 601]) {
    const result = await send('POST', '', { ...sample, value });
    assert.equal(result.status, 400);
    assert.ok(result.data.error);
  }
  assert.deepEqual((await send('GET')).data.readings, []);
});

readingTest('rejects missing fields, invalid slots and impossible dates', async ({ send }) => {
  for (const changes of [
    { timeSlot: undefined }, { timeSlot: 'night' }, { timeSlot: ['after_lunch'] },
    { date: undefined }, { date: null }, { date: '15-01-2025' }, { date: '2025-02-30' },
  ]) {
    assert.equal((await send('POST', '', { ...sample, ...changes })).status, 400);
  }
});

readingTest('future dates are rejected for both creation and editing', async ({ send, add }) => {
  const reading = await add();
  const future = { ...sample, date: '9999-12-31' };
  for (const method of ['POST', 'PUT', 'PATCH']) {
    const res = await send(method, method === 'POST' ? '' : '/' + reading.id, future);
    assert.equal(res.status, 400);
    assert.equal(res.data.error, 'Date cannot be in the future.');
  }
  assert.deepEqual((await send('GET')).data.readings, [reading]);
});

readingTest('invalid or repeated date filters return 400', async ({ send }) => {
  for (const query of ['?date=', '?date=2025-02-29', '?date=2025-01-01&date=2025-01-02']) {
    assert.equal((await send('GET', query)).status, 400);
  }
});

readingTest('a duplicate slot returns 409 and preserves the original value', async ({ add, send }) => {
  const original = await add({ timeSlot: 'after_lunch' });
  const duplicate = await send('POST', '', { ...sample, timeSlot: 'after_lunch', value: 185 });
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.data.error, /After lunch/);
  assert.deepEqual((await send('GET')).data.readings, [original]);
});

readingTest('a fifth entry is refused while edits and the next day remain available', async ({ send, add }) => {
  const day = [];
  for (const timeSlot of slots) day.push(await add({ timeSlot }));
  const fifth = await send('POST', '', sample);
  assert.equal(fifth.status, 409);
  assert.match(fifth.data.error, /4 readings/);
  assert.equal((await send('PATCH', '/' + day[0].id, { value: 121 })).status, 200);
  const next = await add({ date: '2025-01-16' });
  assert.equal((await send('PATCH', '/' + next.id, { date: sample.date })).status, 409);
  assert.equal((await send('GET', '?date=' + sample.date)).data.readings.length, 4);
});

readingTest('PUT replaces all fields while keeping the reading ID', async ({ add, send }) => {
  const { id } = await add();
  const replacement = { date: '2024-02-29', timeSlot: 'after_dinner', value: 118 };
  assert.equal((await send('PUT', '/' + id, { value: 111 })).status, 400);
  const updated = await send('PUT', '/' + id, replacement);
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.data.reading, { id, ...replacement });
  assert.deepEqual((await send('GET')).data.readings, [updated.data.reading]);
});

readingTest('PATCH changes only the supplied fields and rejects invalid edits', async ({ add, send }) => {
  const current = await add();
  const path = '/' + current.id;
  for (const body of [{}, { timeSlot: null }, { date: '' }, { value: null }, { value: '125' }, { value: 601 }]) {
    assert.equal((await send('PATCH', path, body)).status, 400);
  }
  const result = await send('PATCH', path, { value: 125 });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.reading, { ...current, value: 125 });
});

readingTest('moving an entry into an occupied slot preserves both entries', async ({ send, add }) => {
  const first = await add();
  const second = await add({ timeSlot: 'after_dinner' });
  const result = await send('PATCH', '/' + second.id, { timeSlot: first.timeSlot });
  assert.equal(result.status, 409);
  assert.deepEqual((await send('GET')).data.readings, [first, second]);
});

readingTest('deleting a reading frees its slot and makes the old ID unavailable', async ({ add, send }) => {
  const { id } = await add();
  assert.equal((await send('DELETE', '/' + id)).status, 204);
  for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
    const body = method === 'PUT' || method === 'PATCH' ? sample : undefined;
    assert.equal((await send(method, '/' + id, body)).status, 404);
  }
  assert.notEqual((await add()).id, id);
});

readingTest('invalid and oversized reading IDs return 400', async ({ send }) => {
  for (const id of ['0', '-3', '1.5', '12abc', '2147483648']) {
    assert.equal((await send('GET', '/' + id)).status, 400);
  }
});

readingTest('the request body cannot override ownership', async ({ send, add }) => {
  assert.equal((await send('POST', '', { ...sample, user_id: 1 })).status, 400);
  const { id } = await add();
  assert.equal((await send('PATCH', '/' + id, { userId: 2, value: 51 })).status, 400);
});

apiTest('readings persist across logins but a logged-out session loses access', async ({ post, request }) => {
  const account = makeAccount();
  await post('/auth/register', account);
  const firstLogin = await post('/auth/login', account);
  const { cookie } = firstLogin;
  const created = await post('/readings', sample, { cookie });
  assert.equal(created.status, 201);
  assert.equal((await post('/auth/logout', {}, { cookie })).status, 204);
  assert.equal((await request('/readings', { cookie })).status, 401);
  const nextLogin = await post('/auth/login', account);
  const list = await request('/readings', { cookie: nextLogin.cookie });
  assert.deepEqual(list.data.readings, [created.data.reading]);
});

apiTest('one account cannot list, read, edit or delete another account’s entries', async ({ signIn, request, post }) => {
  const owner = await signIn();
  const other = await signIn();
  const created = await post('/readings', sample, owner);
  const { reading } = created.data;
  const path = '/readings/' + reading.id;
  const list = await request('/readings?user_id=' + owner.user.id, other);
  assert.deepEqual(list.data.readings, []);
  for (const method of ['GET', 'PUT', 'PATCH', 'DELETE']) {
    const body = ['PUT', 'PATCH'].includes(method) ? { ...sample, value: 555 } : undefined;
    const result = await request(path, { cookie: other.cookie, method, body });
    assert.equal(result.status, 404);
  }
  assert.equal((await post('/readings', sample, other)).status, 201);
  assert.deepEqual((await request(path, owner)).data.reading, reading);
});
