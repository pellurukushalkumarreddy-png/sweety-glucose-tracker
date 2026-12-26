const assert = require('node:assert/strict');
const { apiTest, makeAccount } = require('../test-support/api');
const { seedDoctor } = require('../src/scripts/seed-demo');

apiTest('public signup cannot grant doctor access', async ({ request, post }) => {
  const credentials = { ...makeAccount(), role: 'doctor' };
  await post('/auth/register', credentials);
  const result = await post('/auth/login', credentials);
  assert.equal(result.status, 200);
  assert.equal(result.data.user.role, undefined);
  for (const path of ['/doctor/patients', '/doctor/patients/1/reports']) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, result)).status, 403);
  }
});

apiTest('only assigned patients are visible and access ends as soon as it is revoked',
  async ({ db, request, post, signIn }) => {
    const other = await signIn();
    const params = { email: makeAccount().email, patientEmail: makeAccount().email };
    const demo = await seedDoctor(db, params);
    assert.equal(await seedDoctor(db, params), null);
    const doctor = await post('/auth/login', { email: demo.email, password: demo.password });
    assert.equal(doctor.data.user.role, 'doctor');
    assert.equal((await request('/auth/me', doctor)).data.user.role, 'doctor');
    const list = (await request('/doctor/patients', doctor)).data.patients;
    assert.equal(list.length, 1);
    assert.deepEqual(Object.keys(list[0]).sort(), ['id', 'name']);
    const url = id => '/doctor/patients/' + id + '/reports';
    const { id } = list[0];
    const result = await request(url(id) + '?trend=1', doctor);
    assert.equal(result.status, 200);
    assert.equal(result.data.reports.daily.count, 2);
    const { monthToDate, monthly } = result.data.reports;
    assert.equal(result.data.trend.length, monthToDate.count + monthly.count);
    assert.ok(monthly.count > 0);
    assert.equal((await request(url(other.user.id), doctor)).status, 404);
    assert.equal((await request(url('invalid'), doctor)).status, 400);
    assert.equal((await request(url(id) + '?date=2099-01-01', doctor)).status, 400);
    assert.equal((await request(url(id), { ...doctor, method: 'PUT' })).status, 404);
    assert.equal((await post('/readings', { userId: id }, doctor)).status, 403);
    assert.equal((await request('/readings', doctor)).status, 403);
    await db.query('DELETE FROM doctor_patients WHERE patient_id = $1', [id]);
    assert.equal((await request(url(id), doctor)).status, 404);
    assert.deepEqual((await request('/doctor/patients', doctor)).data.patients, []);
  });

apiTest('a pre-existing account cannot be promoted by the doctor demo', async ({ signIn, db }) => {
  const { user } = await signIn();
  assert.equal(await seedDoctor(db, { email: user.email, patientEmail: makeAccount().email }), null);
  assert.equal((await db.query('SELECT 1 FROM doctors WHERE user_id = $1', [user.id])).rowCount, 0);
});
