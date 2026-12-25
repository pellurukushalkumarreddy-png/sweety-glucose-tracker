const path = require('node:path');
const dotenv = require('dotenv');
const { Pool } = require('pg');

dotenv.config({
  path: path.resolve(__dirname, '../../.env'),
  quiet: true,
});

// pg reads the PostgreSQL connection settings from the PG environment variables.
const pool = new Pool({
  connectionTimeoutMillis: 5000,
});

module.exports = pool;
