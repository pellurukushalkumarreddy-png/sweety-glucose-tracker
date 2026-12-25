const { createServer } = require('node:http');
const pool = require('./config/db');
const createApp = require('./app');

// The database configuration loads server/.env before we read these settings.
const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const app = createApp({ db: pool, clientOrigin: process.env.CLIENT_ORIGIN });
const server = createServer(app);

pool.on('error', (error) => {
  console.error('Idle PostgreSQL connection failed.', error.code);
});

async function closePool() {
  try {
    await pool.end();
  } catch {
    console.error('Could not close the PostgreSQL pool.');
    process.exitCode = 1;
  }
}

server.once('error', (error) => {
  console.error('Could not start the Sweety API.', error.code);
  process.exitCode = 1;
  closePool();
});

function shutdown() {
  if (server.listening) server.close(closePool);
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
server.listen(port, '127.0.0.1', () => {
  console.log(`Sweety API health check at http://127.0.0.1:${port}/api/health`);
});
