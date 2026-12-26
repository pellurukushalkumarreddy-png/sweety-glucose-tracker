const key = userId => `sweety:reports:v1:${userId}`;
const lifetime = 300;

async function clearReports(cache, userId) {
  if (!cache) return;
  try {
    await cache.del(key(userId));
  } catch {
    // The database revision already invalidated any inaccessible entries.
  }
}

async function cachedReports(db, cache, userId, date, load) {
  if (!cache) return load();
  const { rows: [version] } = await db.query(
    'SELECT revision FROM report_versions WHERE user_id = $1', [userId]
  );
  if (!version) return load();

  const account = key(userId);
  try {
    const saved = JSON.parse(await cache.hget(account, date));
    if (saved?.revision === version.revision) return saved.bundle;
  } catch {
    // Continue with the database during Redis outages.
    return load();
  }

  const bundle = await load();
  try {
    const entry = JSON.stringify({ revision: version.revision, bundle });
    await cache.multi().hset(account, date, entry).expire(account, lifetime).exec();
  } catch {
    // A failed cache fill must not turn a successful query into an HTTP error.
  }
  return bundle;
}

module.exports = { cachedReports, clearReports };
