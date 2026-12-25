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

async function run(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [target] } = await client.query(
      'SELECT current_database() AS name, host(inet_server_addr()) AS address'
    );
    if (process.env.NODE_ENV === 'production' || target.name !== 'sweety_db' ||
        !['127.0.0.1', '::1'].includes(target.address)) {
      throw new Error('Demo setup requires a local sweety_db development database.');
    }
    const demo = await seedDemo(client);
    await client.query('COMMIT');
    if (!demo) {
      console.log('The demo email is already registered. No account or readings were changed.');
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
