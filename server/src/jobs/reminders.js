const { today } = require('../dates');

async function logReminders(db, date = today(), log = console.log) {
  const { rows } = await db.query(
    `SELECT u.id, count(r.id)::int AS logged
       FROM users u
       LEFT JOIN glucose_readings r ON r.user_id = u.id AND r.reading_date = $1
      WHERE NOT EXISTS (SELECT 1 FROM doctors WHERE user_id = u.id)
      GROUP BY u.id
     HAVING count(r.id) < 4
      ORDER BY u.id`, [date]
  );
  for (const { id, logged } of rows) {
    log(`Reminder ${date} for patient #${id} (${logged}/4 logged).`);
  }
  return rows.length;
}

module.exports = logReminders;
