const { randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const { today } = require('../dates');

// The caller owns the transaction. Only populate an account we just created.
async function seedDemo(client, { email = 'demo@sweety.test', date = today() } = {}) {
  const password = randomBytes(12).toString('hex');
  const hash = await bcrypt.hash(password, 12);
  const { rows: [user] } = await client.query(
    `INSERT INTO users (name, email, password_hash) VALUES ('Demo User', $1, $2)
     ON CONFLICT (LOWER(email)) DO NOTHING RETURNING id`,
    [email, hash]
  );
  if (!user) return null;

  // Five weeks always reach the previous month. Leave two slots open today
  // so a reviewer can try adding a reading immediately.
  const result = await client.query(
    `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
     SELECT $1, $2::date - days.ago, sample.slot,
            sample.base + (days.ago * sample.step + sample.base) % 29 - 14
       FROM generate_series(0, 34) AS days(ago)
       CROSS JOIN (VALUES
         ('morning_fasting', 94, 11),
         ('after_breakfast', 129, 7),
         ('after_lunch', 141, 17),
         ('after_dinner', 132, 13)
       ) AS sample(slot, base, step)
      WHERE days.ago > 0 OR sample.slot IN ('morning_fasting', 'after_breakfast')`,
    [user.id, date]
  );
  return { email, password, count: result.rowCount };
}

// Only link two freshly generated demo accounts. Never grant access to an
// existing patient or promote an account that somebody else registered.
async function seedDoctor(client, {
  email = 'doctor@sweety.test', patientEmail = 'patient@sweety.test',
} = {}) {
  const password = randomBytes(12).toString('hex');
  const { rows: [doctor] } = await client.query(
    `INSERT INTO users (name, email, password_hash) VALUES ('Demo Doctor', $1, $2)
     ON CONFLICT (LOWER(email)) DO NOTHING RETURNING id`,
    [email, await bcrypt.hash(password, 12)]
  );
  if (!doctor) return null;
  const patient = await seedDemo(client, { email: patientEmail });
  if (!patient) throw new Error('The patient email is in use. No assignment was made.');
  await client.query('INSERT INTO doctors (user_id) VALUES ($1)', [doctor.id]);
  await client.query(
    `INSERT INTO doctor_patients (doctor_id, patient_id)
     SELECT $1, id FROM users WHERE email = $2`, [doctor.id, patient.email]
  );
  return { email, password, patient };
}

async function run(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [target] } = await client.query(
      'SELECT current_database() AS name, host(inet_server_addr()) AS address'
    );
    const localCompose = process.env.LOCAL_COMPOSE === 'true' && process.env.PGHOST === 'db';
    if (process.env.NODE_ENV === 'production' || target.name !== 'sweety_db' ||
        (!localCompose && !['127.0.0.1', '::1'].includes(target.address))) {
      throw new Error('Demo setup requires a local sweety_db development database.');
    }
    const pair = process.argv.includes('--doctor');
    const demo = pair ? await seedDoctor(client) : await seedDemo(client);
    await client.query('COMMIT');
    if (!demo) {
      console.log('The demo email is already registered. No account or readings were changed.');
      return;
    }
    if (pair) {
      console.log(`Doctor email: ${demo.email}`);
      console.log(`Doctor password (shown once): ${demo.password}`);
      console.log(`Patient email: ${demo.patient.email}`);
      console.log(`Patient password (shown once): ${demo.patient.password}`);
      return;
    }
    console.log(`Created a local demo with ${demo.count} sample readings.`);
    console.log(`Email: ${demo.email}`);
    console.log(`Demo password (shown once): ${demo.password}`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  const pool = require('../config/db');
  run(pool).catch((err) => {
    console.error('Demo setup failed.', err.code || err.message);
    process.exitCode = 1;
  }).finally(() => pool.end());
}

module.exports = seedDemo;
module.exports.seedDoctor = seedDoctor;
