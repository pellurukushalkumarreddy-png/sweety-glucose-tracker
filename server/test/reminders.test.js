const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const inTransaction = require('../test-support/transaction');
const logReminders = require('../src/jobs/reminders');
const { slots } = require('../src/readings/validation');

test('the daily check includes patients with 0–3 readings, excludes full days and doctors',
  inTransaction(async db => {
    const date = '2025-01-02';
    const ids = [];
    for (let count = 0; count <= 5; count++) {
      const { rows: [user] } = await db.query(
        "INSERT INTO users (name, email, password_hash) VALUES ('Sample', $1, 'test') RETURNING id",
        [randomUUID() + '@example.test']
      );
      ids.push(user.id);
      if (count === 5) {
        await db.query('INSERT INTO doctors (user_id) VALUES ($1)', [user.id]);
        continue;
      }
      await db.query(
        `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
         SELECT $1, $2, unnest($3::varchar[]), 135`, [user.id, date, slots.slice(0, count)]
      );
    }
    await db.query(
      `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
       VALUES ($1, '2025-01-01', 'after_lunch', 135)`, [ids[0]]
    );
    const messages = [];
    await logReminders(db, date, line => messages.push(line));
    ids.forEach((id, count) => {
      const own = messages.filter(line => line.includes('#' + id + ' '));
      assert.deepEqual(own, count < 4 ? [`Reminder ${date} for patient #${id} (${count}/4 logged).`] : []);
    });
  }));
