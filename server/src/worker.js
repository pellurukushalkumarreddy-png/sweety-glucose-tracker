const { Queue, Worker } = require('bullmq');
const Redis = require('ioredis');
const pool = require('./config/db');
const logReminders = require('./jobs/reminders');

const queueName = 'sweety-reminders';
const jobOptions = { attempts: 3, backoff: { type: 'exponential', delay: 5000 },
  removeOnComplete: 30, removeOnFail: 30 };

async function main() {
  if (!process.env.REDIS_URL) throw new Error('Set REDIS_URL to run the reminder queue.');
  const enqueue = process.argv.includes('--enqueue');
  const connection = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: enqueue ? 1 : null,
    retryStrategy: attempt => enqueue && attempt > 2 ? null : Math.min(1000 * attempt, 10000),
  });
  const onError = () => console.error('Reminder queue connection error.');
  connection.on('error', onError);
  const queue = new Queue(queueName, { connection });
  queue.on('error', onError);
  let worker;
  async function stop() {
    await worker?.close();
    await queue.close();
    connection.disconnect();
    await pool.end();
  }
  try {
    if (enqueue) {
      await queue.add('manual-check', {}, jobOptions);
      console.log('Reminder check queued.');
      return await stop();
    }
    // A stable scheduler ID prevents duplicates when the worker restarts.
    await queue.upsertJobScheduler('daily-india', {
      pattern: '0 20 * * *', tz: 'Asia/Kolkata',
    }, { name: 'daily-check', opts: jobOptions });
    worker = new Worker(queueName, async () => logReminders(pool), { connection });
    worker.on('error', onError);
    worker.on('failed', () => console.error('Reminder check failed.'));
    worker.on('completed', (_job, count) => console.log(`Reminder check completed for ${count} patient${count === 1 ? '' : 's'}.`));
    await worker.waitUntilReady();
    console.log('Reminder worker ready. Daily check at 20:00 India time.');
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    await stop();
    throw error;
  }
}

main().catch(() => {
  console.error('Could not start the reminder queue. Check REDIS_URL and the Redis service.');
  process.exitCode = 1;
});
