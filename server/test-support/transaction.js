const { before, after } = require('node:test');
const pool = require('../src/config/db');

const loopbackAddresses = ['127.0.0.1', '::1'];
const databaseName = 'sweety_db';
const targetError = 'Database tests require a local sweety_db database.';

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

module.exports = inTransaction;
