const { randomBytes } = require('node:crypto');
const { writeFileSync } = require('node:fs');
const path = require('node:path');

// Compose uses a separate local database, independent of server/.env.
const target = path.resolve(__dirname, '../../../.env');
const password = () => randomBytes(24).toString('hex');
try {
  writeFileSync(target, `POSTGRES_PASSWORD=${password()}\nSWEETY_DB_PASSWORD=${password()}\n`,
    { flag: 'wx', mode: 0o600 });
  console.log('Created local Compose credentials in the ignored root .env file.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Root .env already exists. Left it unchanged.');
}
