import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import { api } from './api';
import Auth from './Auth';
import Dashboard from './Dashboard';
import './styles.css';

// Send a change signal only. The signed-in identity comes from the server.
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sweety-session') : null;

function App() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [doctorRefresh, setDoctorRefresh] = useState(0);
  const generation = useRef(0);

  const signedOut = useCallback((message = '') => {
    generation.current++;
    setProfile(null);
    setNotice(message);
    setLoading(false);
    if (!message) channel?.postMessage('changed');
  }, []);

  function signedIn(user) {
    generation.current++;
    setProfile(user);
    channel?.postMessage('changed');
  }

  useEffect(() => {
    function changed() {
      signedOut('Your session changed in another tab. Please sign in again.');
    }
    async function check(initial = false) {
      if (!initial && (!profile || document.hidden)) return;
      const id = ++generation.current;
      try {
        const { user } = await api('/auth/me', 'GET', undefined, profile?.id);
        if (generation.current !== id) return;
        if (initial) setProfile(user);
        else if (user.id !== profile.id || user.role !== profile.role) changed();
        else if (user.role === 'doctor') setDoctorRefresh(n => n + 1);
      } catch (err) {
        if (generation.current !== id) return;
        if (initial) setNotice(err.status === 401 ? '' : err.message);
        else signedOut(err.status === 401 ? 'Your session expired. Please sign in again.' : err.message);
      } finally {
        if (initial && generation.current === id) setLoading(false);
      }
    }
    const recheck = () => check();
    if (loading) check(true);
    channel?.addEventListener('message', changed);
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      generation.current++;
      channel?.removeEventListener('message', changed);
      window.removeEventListener('focus', recheck);
      window.removeEventListener('pageshow', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [loading, profile, signedOut]);

  if (loading) return <p className="loading" role="status">Opening Sweety…</p>;
  if (!profile) return <Auth key={notice} onLogin={signedIn} notice={notice} />;
  return <Dashboard key={profile.id} user={profile} onExit={signedOut} doctorRefresh={doctorRefresh} />;
}

createRoot(document.getElementById('root')).render(<App />);
