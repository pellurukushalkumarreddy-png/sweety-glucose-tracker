import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/dm-sans';
import { api } from './api';
import Auth from './Auth';
import Dashboard from './Dashboard';
import './styles.css';

function App() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api('/auth/me')
      .then(({ user }) => setProfile(user))
      .catch(error => {
        if (error.status !== 401) setNotice(error.message);
      })
      .finally(() => setLoading(false));
  }, []);

  function signedOut(message = '') {
    setProfile(null);
    setNotice(message);
  }

  if (loading) return <p className="loading" role="status">Opening Sweety…</p>;
  if (!profile) return <Auth onLogin={setProfile} notice={notice} />;
  return <Dashboard user={profile} onExit={signedOut} />;
}

createRoot(document.getElementById('root')).render(<App />);
