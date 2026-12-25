const { after, before, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const pool = require('../src/config/db');

const NOT_NULL = '23502';
const FOREIGN_KEY = '23503';
const UNIQUE = '23505';
const CHECK = '23514';

const loopbackAddresses = ['127.0.0.1', '::1'];
const databaseName = 'sweety_db';
const targetError = 'Schema tests require a local sweety_db database.';

before(() => {
  const localHosts = ['localhost', ...loopbackAddresses];
  if (process.env.PGDATABASE !== databaseName || !localHosts.includes(process.env.PGHOST)) {
    throw new Error(targetError);
  }
});

after(() => pool.end());

function inTransaction(runTest) {
  return async () => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Verify the actual connection before allowing any test writes.
      const { rows } = await client.query(`
        SELECT current_database() AS db, host(inet_server_addr()) AS address
      `);
      if (rows[0].db !== databaseName || !loopbackAddresses.includes(rows[0].address)) {
        throw new Error(targetError);
      }

      await runTest(client);
    } finally {
      try {
        await client.query('ROLLBACK');
      } catch (error) {
        // Discard the connection if its transaction state is uncertain.
        client.release(error);
        throw error;
      }
      client.release();
    }
  };
}

async function createUser(client, overrides = {}) {
  const {
    name = 'Schema Test User',
    email = `sweety-${randomUUID()}@example.test`,
    passwordHash = 'synthetic-test-hash',
  } = overrides;

  const { rows } = await client.query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, created_at, updated_at`,
    [name, email, passwordHash]
  );
  return rows[0];
}

async function createReading(client, userId, overrides = {}) {
  const {
    date = '2025-01-15',
    slot = 'morning_fasting',
    value = 100,
  } = overrides;

  const { rows } = await client.query(
    `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
     VALUES ($1, $2, $3, $4)
     RETURNING id, user_id, to_char(reading_date, 'YYYY-MM-DD') AS reading_date,
               time_slot, glucose_value, created_at, updated_at`,
    [userId, date, slot, value]
  );
  return rows[0];
}

function assertGeneratedFields(row) {
  assert.ok(Number.isInteger(row.id) && row.id > 0);
  for (const timestamp of [row.created_at, row.updated_at]) {
    assert.ok(timestamp instanceof Date && Number.isFinite(timestamp.getTime()));
  }
}

test('creates a user and reading with generated IDs and timestamps', inTransaction(async (client) => {
  const user = await createUser(client);
  const reading = await createReading(client, user.id);

  assertGeneratedFields(user);
  assertGeneratedFields(reading);
  assert.equal(reading.user_id, user.id);
  assert.equal(reading.reading_date, '2025-01-15');
  assert.equal(reading.time_slot, 'morning_fasting');
  assert.equal(reading.glucose_value, 100);
}));

test('rejects a missing name', inTransaction(async (client) => {
  await assert.rejects(createUser(client, { name: null }), {
    code: NOT_NULL, column: 'name',
  });
}));

test('rejects a missing email', inTransaction(async (client) => {
  await assert.rejects(createUser(client, { email: null }), {
    code: NOT_NULL, column: 'email',
  });
}));

test('rejects a missing password hash', inTransaction(async (client) => {
  await assert.rejects(createUser(client, { passwordHash: null }), {
    code: NOT_NULL, column: 'password_hash',
  });
}));

test('rejects an empty name', inTransaction(async (client) => {
  await assert.rejects(createUser(client, { name: '' }), { code: CHECK });
}));

test('rejects an empty password hash', inTransaction(async (client) => {
  await assert.rejects(createUser(client, { passwordHash: '' }), { code: CHECK });
}));

test('rejects a duplicate email', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createUser(client, { email: user.email }), {
    code: UNIQUE, constraint: 'users_email_lower_idx',
  });
}));

test('rejects a duplicate email with different casing', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createUser(client, { email: user.email.toUpperCase() }), {
    code: UNIQUE, constraint: 'users_email_lower_idx',
  });
}));

test('accepts all four time slots and glucose values 40 and 600', inTransaction(async (client) => {
  const user = await createUser(client);
  const slots = ['morning_fasting', 'after_breakfast', 'after_lunch', 'after_dinner'];
  for (const slot of slots) {
    for (const [date, value] of [['2025-01-15', 40], ['2025-01-16', 600]]) {
      const reading = await createReading(client, user.id, { date, slot, value });
      assert.equal(reading.time_slot, slot);
      assert.equal(reading.glucose_value, value);
    }
  }
}));

test('rejects a glucose value of 39', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createReading(client, user.id, { value: 39 }), { code: CHECK });
}));

test('rejects a glucose value of 601', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createReading(client, user.id, { value: 601 }), { code: CHECK });
}));

test('rejects an invalid time slot', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createReading(client, user.id, { slot: 'before_lunch' }), { code: CHECK });
}));

test('rejects a missing reading date', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createReading(client, user.id, { date: null }), {
    code: NOT_NULL, column: 'reading_date',
  });
}));

test('rejects a missing time slot', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createReading(client, user.id, { slot: null }), {
    code: NOT_NULL, column: 'time_slot',
  });
}));

test('rejects a missing glucose value', inTransaction(async (client) => {
  const user = await createUser(client);
  await assert.rejects(createReading(client, user.id, { value: null }), {
    code: NOT_NULL, column: 'glucose_value',
  });
}));

test('rejects a missing user ID', inTransaction(async (client) => {
  await assert.rejects(createReading(client, null), {
    code: NOT_NULL, column: 'user_id',
  });
}));

test('rejects a nonexistent user ID', inTransaction(async (client) => {
  // The users identity column generates positive IDs.
  await assert.rejects(createReading(client, -1), { code: FOREIGN_KEY });
}));

test('rejects a duplicate reading for the same user, date and slot', inTransaction(async (client) => {
  const user = await createUser(client);
  await createReading(client, user.id);
  await assert.rejects(createReading(client, user.id, { value: 120 }), {
    code: UNIQUE, constraint: 'unique_user_date_slot',
  });
}));

test('allows the same user and slot on different dates', inTransaction(async (client) => {
  const user = await createUser(client);
  const first = await createReading(client, user.id, { date: '2025-01-15' });
  const second = await createReading(client, user.id, { date: '2025-01-16' });

  assert.equal(first.time_slot, second.time_slot);
  assert.notEqual(first.reading_date, second.reading_date);
  assert.notEqual(first.id, second.id);
}));

test('allows different users to share a date and slot', inTransaction(async (client) => {
  const firstUser = await createUser(client);
  const secondUser = await createUser(client);
  const first = await createReading(client, firstUser.id);
  const second = await createReading(client, secondUser.id);

  assert.notEqual(first.user_id, second.user_id);
  assert.equal(first.reading_date, second.reading_date);
  assert.equal(first.time_slot, second.time_slot);
}));

test('updates updated_at on both tables while preserving created_at', inTransaction(async (client) => {
  const user = await createUser(client);
  const reading = await createReading(client, user.id);

  // JavaScript dates only distinguish timestamps at millisecond precision.
  await client.query('SELECT pg_sleep(0.02)');
  const updatedUser = await client.query(
    'UPDATE users SET name = $1 WHERE id = $2 RETURNING created_at, updated_at',
    ['Updated Test User', user.id]
  );
  const updatedReading = await client.query(
    'UPDATE glucose_readings SET glucose_value = $1 WHERE id = $2 RETURNING created_at, updated_at',
    [125, reading.id]
  );

  assert.ok(updatedUser.rows[0].updated_at > user.updated_at);
  assert.deepEqual(updatedUser.rows[0].created_at, user.created_at);
  assert.ok(updatedReading.rows[0].updated_at > reading.updated_at);
  assert.deepEqual(updatedReading.rows[0].created_at, reading.created_at);
}));
