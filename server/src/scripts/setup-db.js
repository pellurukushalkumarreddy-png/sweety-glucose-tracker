const { readFile } = require('node:fs/promises');
const path = require('node:path');
const pool = require('../config/db');

async function setupDatabase() {
  const schemaPath = path.join(__dirname, '../database/schema.sql');
  const schema = await readFile(schemaPath, 'utf8');

  // Every query in a transaction must use the same connection.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(schema);
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      console.error('Could not confirm the transaction rollback.');
    }
    throw error;
  } finally {
    client.release();
  }
}

setupDatabase()
  .finally(() => pool.end())
  .then(() => console.log('Sweety database schema is ready.'))
  .catch((error) => {
    const reason = error.code || 'Check the database connection and schema file.';
    console.error('Database setup failed:', reason);
    process.exitCode = 1;
  });
