const assert = require('node:assert/strict');
const { apiTest } = require('../test-support/api');
const { today } = require('../src/dates');

const endpoints = { daily: 'daily', monthToDate: 'month-to-date', monthly: 'monthly' };

function reportTest(name, run) {
  apiTest(name, async ({ request, post, signIn }) => {
    const { cookie } = await signIn();
    async function add(date, value, timeSlot = 'morning_fasting') {
      const result = await post('/readings', { date, timeSlot, value }, { cookie });
      assert.equal(result.status, 201);
      return result.data.reading;
    }
    async function get(path) {
      const response = await request('/reports' + path, { cookie });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return response.data;
    }
    const report = async (period, date) => (await get('/' + endpoints[period] + '?date=' + date)).report;
    await run({ add, get, report, request, cookie });
  });
}

function checkStats(report, count, lowest, highest, average) {
  assert.deepEqual(
    [report.count, report.lowest, report.highest, report.average],
    [count, lowest, highest, average]
  );
}

apiTest('a session is required for every report endpoint', async ({ request }) => {
  for (const path of ['', '/daily', '/month-to-date', '/monthly']) {
    const result = await request('/reports' + path + '?date=2025-10-15');
    assert.equal(result.status, 401);
  }
});

reportTest('omitting the date uses today in India and empty periods have no invented values', async ({ get }) => {
  const { date, reports } = await get('');
  assert.equal(date, today());
  assert.equal(reports.daily.startDate, date);
  for (const key of Object.keys(endpoints)) {
    checkStats(reports[key], 0, null, null, null);
    assert.match(reports[key].message, /no readings/i);
  }
  assert.deepEqual(reports.daily.readings, []);
});

reportTest('a daily report lists only that day in meal order and rounds a half tenth up', async ({ add, report }) => {
  const date = '2025-10-15';
  await add('2025-10-14', 40);
  await add('2025-10-16', 600);
  const dinner = await add(date, 101, 'after_dinner');
  const lunch = await add(date, 100, 'after_lunch');
  const fasting = await add(date, 100);
  const breakfast = await add(date, 100, 'after_breakfast');
  const daily = await report('daily', date);
  assert.equal(daily.startDate, date);
  assert.equal(daily.endDate, date);
  checkStats(daily, 4, 100, 101, 100.3);
  assert.deepEqual(daily.readings, [fasting, breakfast, lunch, dinner]);
});

reportTest('month-to-date includes the first and selected days and weights every reading equally', async ({ add, report }) => {
  await add('2025-09-30', 500);
  await add('2025-10-01', 40);
  await add('2025-10-15', 100);
  await add('2025-10-15', 160, 'after_lunch');
  await add('2025-10-15', 200, 'after_dinner');
  await add('2025-10-16', 600);
  const result = await report('monthToDate', '2025-10-15');
  assert.equal(result.startDate, '2025-10-01');
  assert.equal(result.endDate, '2025-10-15');
  checkStats(result, 4, 40, 200, 125);
});

reportTest('monthly covers the whole preceding calendar month', async ({ add, report }) => {
  await add('2025-08-31', 600);
  await add('2025-09-01', 80);
  await add('2025-09-15', 150);
  await add('2025-09-30', 122);
  await add('2025-10-01', 40);
  const result = await report('monthly', '2025-10-15');
  assert.equal(result.startDate, '2025-09-01');
  assert.equal(result.endDate, '2025-09-30');
  checkStats(result, 3, 80, 150, 117.3);
});

reportTest('January 1 includes only that day for month-to-date and all of December for monthly', async ({ add, get }) => {
  await add('2024-12-01', 40);
  await add('2024-12-31', 600);
  await add('2025-01-01', 125);
  await add('2025-01-02', 250);
  const { reports } = await get('?date=2025-01-01');
  assert.equal(reports.monthly.startDate, '2024-12-01');
  assert.equal(reports.monthly.endDate, '2024-12-31');
  checkStats(reports.monthly, 2, 40, 600, 320);
  checkStats(reports.monthToDate, 1, 125, 125, 125);
  checkStats(reports.daily, 1, 125, 125, 125);
});

reportTest('a March selection handles both leap years and ordinary February', async ({ add, report }) => {
  await add('2024-02-29', 133);
  await add('2025-02-28', 111);
  for (const [day, lastDay, value] of [['2024-03-31', '2024-02-29', 133], ['2025-03-01', '2025-02-28', 111]]) {
    const previous = await report('monthly', day);
    assert.equal(previous.endDate, lastDay);
    checkStats(previous, 1, value, value, value);
  }
});

reportTest('dates without readings can still have a populated month-to-date report', async ({ add, get }) => {
  await add('2025-07-01', 104);
  const { reports } = await get('?date=2025-07-02');
  checkStats(reports.daily, 0, null, null, null);
  assert.deepEqual(reports.daily.readings, []);
  checkStats(reports.monthToDate, 1, 104, 104, 104);
  assert.equal(reports.monthToDate.message, undefined);
});

reportTest('the combined response matches each standalone report', async ({ add, get, report }) => {
  await add('2025-01-31', 99);
  await add('2025-02-01', 103);
  const { reports } = await get('?date=2025-02-01');
  for (const key of Object.keys(endpoints)) {
    assert.deepEqual(reports[key], await report(key, '2025-02-01'));
  }
});

reportTest('malformed, repeated, impossible and future report dates return 400', async ({ request, cookie }) => {
  for (const date of ['', '10-01-2025', '2025-02-29', '9999-01-01', '2025-01-01&date=2025-01-02']) {
    const result = await request('/reports/daily?date=' + date, { cookie });
    assert.equal(result.status, 400);
    assert.ok(result.data.error);
  }
});

apiTest('reports use only the account from the session, even when a different ID is supplied', async ({ signIn, request, post }) => {
  const a = await signIn();
  const b = await signIn();
  for (const date of ['2025-09-30', '2025-10-15']) {
    for (const [account, value] of [[a, 85], [b, 500]]) {
      const saved = await post('/readings', { date, timeSlot: 'after_lunch', value }, account);
      assert.equal(saved.status, 201);
    }
  }
  const response = await request('/reports?date=2025-10-15&user_id=' + b.user.id, a);
  assert.equal(response.status, 200);
  const { reports } = response.data;
  for (const key of Object.keys(endpoints)) checkStats(reports[key], 1, 85, 85, 85);
  assert.deepEqual(reports.daily.readings.map((row) => row.value), [85]);
});

reportTest('moving and deleting a reading immediately updates its report periods', async ({ add, get, request, cookie }) => {
  const reading = await add('2025-10-15', 130);
  const path = '/readings/' + reading.id;
  const summary = async () => (await get('?date=2025-10-15')).reports;
  checkStats((await summary()).daily, 1, 130, 130, 130);
  const changed = await request(path, { cookie, method: 'PATCH', body: { date: '2025-09-30', value: 99 } });
  assert.equal(changed.status, 200);
  const moved = await summary();
  checkStats(moved.daily, 0, null, null, null);
  checkStats(moved.monthToDate, 0, null, null, null);
  checkStats(moved.monthly, 1, 99, 99, 99);
  assert.equal((await request(path, { cookie, method: 'DELETE' })).status, 204);
  checkStats((await summary()).monthly, 0, null, null, null);
});
