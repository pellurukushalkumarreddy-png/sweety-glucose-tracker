const assert = require('node:assert/strict');
const { apiTest, makeAccount } = require('../test-support/api');
const seedDemo = require('../src/scripts/seed-demo');

apiTest('a seeded user can log in and see data in all three reports', async ({ db, post, request }) => {
  const email = makeAccount().email;
  const date = '2025-01-15';
  const demo = await seedDemo(db, { email, date });
  assert.equal(demo.count, 138);
  const login = await post('/auth/login', { email, password: demo.password });
  assert.equal(login.status, 200);
  const response = await request('/reports?date=' + date, { cookie: login.cookie });
  assert.equal(response.status, 200);
  const { daily, monthToDate, monthly } = response.data.reports;
  assert.deepEqual(daily.readings.map((r) => r.timeSlot), ['morning_fasting', 'after_breakfast']);
  assert.equal(monthToDate.count, 58);
  assert.equal(monthly.count, 80);
});

apiTest('running demo setup twice preserves the original password and data', async ({ db, post, request }) => {
  const email = makeAccount().email;
  const demo = await seedDemo(db, { email });
  assert.equal(await seedDemo(db, { email }), null);
  const login = await post('/auth/login', { email, password: demo.password });
  assert.equal(login.status, 200);
  const result = await request('/readings', { cookie: login.cookie });
  assert.equal(result.data.readings.length, demo.count);
});

apiTest('demo setup never adds sample data to an existing account', async ({ db, signIn, request }) => {
  const { user, cookie } = await signIn();
  assert.equal(await seedDemo(db, { email: user.email.toUpperCase() }), null);
  const result = await request('/readings', { cookie });
  assert.deepEqual(result.data.readings, []);
});
