const bcrypt = require('bcrypt');
const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');
const { startSession, requireUser, endSession } = require('./session');

const BCRYPT_COST = 12;

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validateCredentials(req, res, next) {
  const email = text(req.body?.email);
  const password = req.body?.password;
  if (email.length > 254 || !/^[^\s@\0]+@[^\s@.\0]+(?:\.[^\s@.\0]+)+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (typeof password !== 'string' || !password.trim()) {
    return res.status(400).json({ error: 'Enter a password.' });
  }
  // bcrypt only uses the first 72 bytes. Reject longer input before hashing or comparing.
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Password exceeds the 72-byte limit.' });
  }
  req.body.email = email;
  next();
}

function createAuthRouter(db) {
  const router = Router();
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' },
  });

  router.post('/register', limit, validateCredentials, async (req, res) => {
    const { email, password } = req.body;
    const name = text(req.body.name);
    if (!name || name.includes('\0') || name.length > 100) {
      return res.status(400).json({ error: 'Enter a name of up to 100 characters.' });
    }
    if ([...password].length < 8) {
      return res.status(400).json({ error: 'Use at least 8 characters for your password.' });
    }
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (LOWER(email)) DO NOTHING
       RETURNING id, name, email`,
      [name, email, hash]
    );
    if (!rows.length) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    res.status(201).json({ user: rows[0] });
  });

  router.post('/login', limit, validateCredentials, async (req, res) => {
    const { email, password } = req.body;
    const { rows: [account] } = await db.query(
      `SELECT id, name, email, password_hash,
              EXISTS (SELECT 1 FROM doctors WHERE user_id = users.id) AS doctor
         FROM users WHERE LOWER(email) = LOWER($1)`,
      [email]
    );
    // Do comparable work even when the email is unknown.
    if (!account) await bcrypt.hash(password, BCRYPT_COST);
    if (!account || !(await bcrypt.compare(password, account.password_hash))) {
      return res.status(401).json({ error: 'Incorrect email or password.' });
    }
    const { id, name, email: savedEmail } = account;
    await startSession(db, req, res, id);
    const user = { id, name, email: savedEmail };
    if (account.doctor) user.role = 'doctor';
    res.json({ user });
  });

  router.get('/me', requireUser(db), (req, res) => {
    res.json({ user: req.user });
  });

  router.post('/logout', requireUser(db), async (req, res) => {
    await endSession(db, req, res);
    res.status(204).end();
  });

  return router;
}

module.exports = createAuthRouter;
