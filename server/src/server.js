const path = require('node:path');
const Redis = require('ioredis');
const { createServer } = require('node:http');
const pool = require('./config/db');
const createApp = require('./app');

// The database configuration loads server/.env before we read these settings.
const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const host = process.env.API_HOST || '127.0.0.1';
const cache = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, {
  enableOfflineQueue: false, maxRetriesPerRequest: 1, commandTimeout: 750,
}) : null;
cache?.on('error', () => {}); // Requests fall back to PostgreSQL until Redis reconnects.
cache?.on('close', () => console.warn('Report cache disconnected. Using PostgreSQL.'));
const app = createApp({
  db: pool, cache, clientOrigin: process.env.CLIENT_ORIGIN,
  clientDir: process.env.SERVE_CLIENT === 'true' ? path.resolve(__dirname, '../../client/dist') : null,
});
const server = createServer(app);

pool.on('error', (error) => {
  console.error('Idle PostgreSQL connection failed.', error.code);
});

async function closePool() {
  cache?.disconnect();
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
server.listen(port, host, () => {
  if (process.env.LOCAL_COMPOSE === 'true') console.log(`Open Sweety at ${process.env.CLIENT_ORIGIN}`);
  else console.log(`Sweety API health check at http://127.0.0.1:${port}/api/health`);
});
