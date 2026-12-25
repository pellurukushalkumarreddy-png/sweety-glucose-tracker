const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const bcrypt = require('bcrypt');
const { apiTest, makeAccount } = require('../test-support/api');

apiTest('registration stores a bcrypt hash and returns only public fields', async ({ db, post }) => {
  const account = makeAccount();
  const result = await post('/auth/register', { ...account, name: '  Test User  ' });
  assert.equal(result.status, 201);
  const { rows: [saved] } = await db.query(
    'SELECT id, password_hash FROM users WHERE email = $1', [account.email]
  );
  assert.equal(await bcrypt.compare(account.password, saved.password_hash), true);
  assert.deepEqual(result.data, { user: { id: saved.id, name: account.name, email: account.email } });
  assert.equal(result.headers.get('cache-control'), 'no-store');
});

apiTest('registration rejects a duplicate email regardless of case or surrounding spaces', async ({ post }) => {
  const account = makeAccount();
  assert.equal((await post('/auth/register', account)).status, 201);
  const duplicate = { ...account, email: ` ${account.email.toUpperCase()} ` };
  assert.equal((await post('/auth/register', duplicate)).status, 409);
});

apiTest('invalid registration fields return clear client errors', async ({ post }) => {
  const account = makeAccount();
  for (const invalid of [
    { name: '   ' }, { name: 42 }, { email: 'missing-domain' }, { email: null },
    { password: 'short' }, { password: ['invalid'] }, { password: '         ' },
  ]) {
    const result = await post('/auth/register', { ...account, ...invalid });
    assert.equal(result.status, 400);
    assert.ok(result.data.error);
  }
});

apiTest('bcrypt input limits are measured in bytes, including Unicode', async ({ post }) => {
  const account = { ...makeAccount(), password: 'é'.repeat(36) };
  assert.equal((await post('/auth/register', account)).status, 201);
  const overLimit = { ...account, password: account.password + 'x' };
  assert.equal((await post('/auth/register', overLimit)).status, 400);
  assert.equal((await post('/auth/login', overLimit)).status, 400);
});

apiTest('login accepts mixed-case email and keeps session secrets out of JSON and storage', async ({ db, post }) => {
  const account = makeAccount();
  const created = await post('/auth/register', account);
  const login = await post('/auth/login', {
    email: account.email.toUpperCase(), password: account.password,
  });
  assert.equal(login.status, 200);
  assert.deepEqual(login.data, created.data);
  const header = login.headers.get('set-cookie');
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=Strict/i);
  assert.match(header, /Path=\/api/);
  const token = login.cookie.split('=')[1];
  const { rows } = await db.query('SELECT token_hash FROM user_sessions WHERE user_id = $1', [login.data.user.id]);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].token_hash, createHash('sha256').update(token).digest());
});

apiTest('unknown email and incorrect password get the same login error', async ({ post }) => {
  const account = makeAccount();
  await post('/auth/register', account);
  const wrong = await post('/auth/login', { ...account, password: 'incorrect-password' });
  const missing = await post('/auth/login', makeAccount());
  assert.equal(wrong.status, 401);
  assert.equal(missing.status, 401);
  assert.deepEqual(wrong.data, missing.data);
  assert.equal(wrong.cookie, undefined);
  assert.equal(missing.cookie, undefined);
});

apiTest('profile requires a valid session', async ({ request }) => {
  assert.equal((await request('/auth/me')).status, 401);
  assert.equal((await request('/auth/me', { cookie: 'sweety_session=invalid' })).status, 401);
});

apiTest('profile follows the session even if a different user ID is supplied', async ({ request, signIn }) => {
  const first = await signIn();
  const second = await signIn();
  const profile = await request(`/auth/me?user_id=${second.user.id}`, { cookie: first.cookie });
  assert.equal(profile.status, 200);
  assert.deepEqual(profile.data, { user: first.user });
});

apiTest('an expired session no longer grants access', async ({ db, request, signIn }) => {
  const { cookie, user } = await signIn();
  await db.query("UPDATE user_sessions SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1", [user.id]);
  assert.equal((await request('/auth/me', { cookie })).status, 401);
});

apiTest('logout revokes the session on the server and clears its cookie', async ({ post, request, signIn }) => {
  const { cookie } = await signIn();
  const logout = await post('/auth/logout', {}, { cookie });
  assert.equal(logout.status, 204);
  assert.equal(logout.cookie, 'sweety_session=');
  assert.equal((await request('/auth/me', { cookie })).status, 401);
});

apiTest('browser requests can sign in only from allowed origins', async ({ post }) => {
  const rejected = await post('/auth/login', {}, { origin: 'https://other.example' });
  assert.equal(rejected.status, 403);
  const accepted = await post('/auth/login', {}, { origin: 'http://localhost:5173' });
  assert.equal(accepted.status, 400); // Reached credential validation.
  assert.equal(accepted.headers.get('access-control-allow-credentials'), 'true');
});

apiTest('repeated invalid sign-in requests are rate limited', async ({ post }) => {
  for (let i = 0; i < 30; i++) {
    assert.equal((await post('/auth/login', {})).status, 400);
  }
  const limited = await post('/auth/login', {});
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));
});
