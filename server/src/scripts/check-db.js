const pool = require('../config/db');

async function checkDatabase() {
  try {
    const result = await pool.query('SELECT current_database(), current_user, NOW();');
    console.log('Connected to PostgreSQL.');
    console.table(result.rows);
  } finally {
    await pool.end();
  }
}

checkDatabase().catch((error) => {
  const reason = error.code || 'Check the connection settings in server/.env.';
  console.error('PostgreSQL check failed:', reason);
  process.exitCode = 1;
});
