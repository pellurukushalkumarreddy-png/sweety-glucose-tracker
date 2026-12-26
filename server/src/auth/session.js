const { createHash, randomBytes } = require('node:crypto');

// Cookies are shared across ports on localhost. Keep the container demo separate.
const COOKIE = process.env.LOCAL_COMPOSE === 'true' ? 'sweety_compose_session' : 'sweety_session';
const LIFETIME_MS = 8 * 60 * 60 * 1000;

function options(req) {
  return {
    path: '/api',
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure || process.env.NODE_ENV === 'production',
  };
}

function digest(token) {
  return createHash('sha256').update(token).digest();
}

function currentDigest(req) {
  const token = req.cookies[COOKIE];
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) ? digest(token) : null;
}

async function startSession(db, req, res, userId) {
  const token = randomBytes(32).toString('hex');
  // Rotate any prior session in this browser and prune expired sessions on login.
  await db.query(
    `WITH removed AS (
       DELETE FROM user_sessions WHERE expires_at <= NOW() OR token_hash = $1
     )
     INSERT INTO user_sessions (token_hash, user_id, expires_at)
     VALUES ($2, $3, NOW() + $4 * INTERVAL '1 millisecond')`,
    [currentDigest(req), digest(token), userId, LIFETIME_MS]
  );
  res.cookie(COOKIE, token, { ...options(req), maxAge: LIFETIME_MS });
}

function requireUser(db) {
  return async (req, res, next) => {
    const hash = currentDigest(req);
    if (hash) {
      const { rows } = await db.query(
        `SELECT u.id, u.name, u.email,
                EXISTS (SELECT 1 FROM doctors WHERE user_id = u.id) AS doctor
           FROM user_sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
        [hash]
      );
      if (rows.length) {
        // A shared browser cookie may have switched while an older tab was open.
        // The header is a precondition only. It never grants access to an account.
        const expected = req.get('X-Sweety-Account');
        if (expected !== undefined && expected !== String(rows[0].id)) {
          return res.status(401).json({ error: 'Your session changed. Please sign in again.' });
        }
        const { doctor, ...profile } = rows[0];
        req.user = doctor ? { ...profile, role: 'doctor' } : profile;
        return next();
      }
    }
    res.status(401).json({ error: 'Please sign in.' });
  };
}

function requirePatient(req, res, next) {
  if (req.user.role === 'doctor') {
    return res.status(403).json({ error: 'Use the assigned patient reports.' });
  }
  next();
}

async function endSession(db, req, res) {
  const hash = currentDigest(req);
  if (hash) await db.query('DELETE FROM user_sessions WHERE token_hash = $1', [hash]);
  res.clearCookie(COOKIE, options(req));
}

module.exports = { startSession, requireUser, requirePatient, endSession };
