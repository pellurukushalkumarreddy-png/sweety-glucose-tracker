import { useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { api } from './api';

export function Logo() {
  return <span className="logo"><img src="/drop.svg" alt="" width="34" height="38" />Sweety</span>;
}

export default function Auth({ onLogin, notice }) {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  const [info, setInfo] = useState('');

  function switchMode(message = '') {
    setSignup(!signup);
    setError('');
    setVisible(false);
    setInfo(message);
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const credentials = { email: email.trim(), password: form.get('password') };
    setBusy(true);
    setInfo('');
    setError('');
    try {
      if (signup) {
        await api('/auth/register', 'POST', { ...credentials, name: form.get('name').trim() });
        switchMode('Account created. Sign in with your new password.');
      } else {
        const result = await api('/auth/login', 'POST', credentials);
        onLogin(result.user);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <section className="welcome">
        <Logo />
        <div className="intro">
          <h2>Track your glucose,<br /><em>one day at a time.</em></h2>
          <p>Record daily readings and see your patterns through the month.</p>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-content">
          <h1>{signup ? 'Create an account' : 'Welcome back'}</h1>
          <p>{signup ? 'Start your personal glucose log.' : 'Sign in to your Sweety account.'}</p>
          {info && <div role="status" className="success">{info}</div>}
          <form key={signup ? 'register' : 'login'} onSubmit={submit}>
            {signup && (
              <label>Full name
                <span className="input-icon">
                  <UserRound /><input name="name" autoComplete="name" placeholder="Your name" required />
                </span>
              </label>
            )}
            <label>Email address
              <span className="input-icon">
                <Mail /><input name="email" type="email" autoComplete="username" placeholder="you@example.com"
                  value={email} onChange={e => setEmail(e.target.value)} required />
              </span>
            </label>
            <div>
              <label htmlFor="password">Password</label>
              <span className="input-icon">
                <LockKeyhole />
                <input id="password" name="password" type={visible ? 'text' : 'password'}
                  autoComplete={signup ? 'new-password' : 'current-password'}
                  placeholder={signup ? 'At least 8 characters' : 'Enter your password'} required />
                <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'}
                  onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</button>
              </span>
            </div>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <ArrowRight />
            </button>
          </form>
          <p className="switch-mode">{signup ? 'Already have an account?' : 'New to Sweety?'}{' '}
            <button className="text-button" onClick={() => switchMode()} disabled={busy}>
              {signup ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </div>
      </section>
    </main>
  );
}
