import { useEffect, useState } from 'react';
import {
  BookOpen, CalendarDays, ChartNoAxesColumn, Check, ChevronLeft, ChevronRight,
  LayoutGrid, LogOut, Plus,
} from 'lucide-react';
import { api } from './api';
import { Logo } from './Auth';
import { formatDate, offsetDate, today } from './readings';
import Logbook from './Logbook';
import ReadingDialog from './ReadingDialog';
import { Overview, Reports } from './Reports';

const pages = { Overview: LayoutGrid, Logbook: BookOpen, Reports: ChartNoAxesColumn };

function Header({ user, page, onNavigate, onLogout }) {
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  return (
    <header>
      <div className="container topbar">
        <Logo />
        {user.role !== 'doctor' && <nav aria-label="Main">
          {Object.entries(pages).map(([label, Icon]) => (
            <button key={label} aria-current={label === page ? 'page' : undefined}
              onClick={() => onNavigate(label)}><Icon />{label}</button>
          ))}
        </nav>}
        <div className="account">
          <span className="avatar" aria-hidden="true">{initials}</span>
          <span title={user.email}>{user.name}</span>
          <button onClick={onLogout} className="icon-button" title="Sign out" aria-label="Sign out">
            <LogOut />
          </button>
        </div>
      </div>
    </header>
  );
}

function DatePicker({ date, max, onChange }) {
  const [invalid, setInvalid] = useState(false);
  function pick(next) {
    if (next.length !== 10 || next < '0001-01-01' || next > max) return setInvalid(true);
    setInvalid(false);
    onChange(next);
  }
  return (
    <div className="choose-date">
      {date !== max && <button className="text-button" onClick={() => pick(max)}>Today</button>}
      <div className="date-picker">
        <button className="icon-button" aria-label="Previous day" disabled={date === '0001-01-01'}
          onClick={() => pick(offsetDate(date, -1))}><ChevronLeft /></button>
        <label>
          <CalendarDays />{formatDate(date)}
          <input aria-label="Selected date" type="date" min="0001-01-01" max={max}
            value={date} onChange={e => pick(e.target.value)} />
        </label>
        <button className="icon-button" aria-label="Next day" disabled={date >= max}
          onClick={() => pick(offsetDate(date, 1))}><ChevronRight /></button>
      </div>
      {invalid && <small role="alert">Choose today or an earlier date.</small>}
    </div>
  );
}

export default function Dashboard({ user, onExit, doctorRefresh = 0 }) {
  const doctor = user.role === 'doctor';
  const [assignments, setAssignments] = useState(null);
  const [patient, setPatient] = useState('');
  const [page, setPage] = useState(doctor ? 'Patient reports' : 'Overview');
  const [current, setCurrent] = useState(today);
  const [selected, setSelected] = useState('');
  const date = selected || current;
  const [data, setData] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [filters, setFilters] = useState({ date: '', slot: '' });
  const [overviewChart, setOverviewChart] = useState({ range: 'week', slot: '' });
  const [reportChart, setReportChart] = useState({ range: 'monthToDate', slot: '' });

  function selectDate(next) {
    setSelected(next === current ? '' : next);
  }

  function retry() {
    setError('');
    setRevision(n => n + 1);
  }

  useEffect(() => {
    const clock = setInterval(() => setCurrent(today()), 30000);
    return () => clearInterval(clock);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 2700);
    return () => clearTimeout(timer);
  }, [message]);

  const logbook = page === 'Logbook';
  // On return, recheck assignments before requesting or displaying any patient report.
  const patients = assignments?.refresh === doctorRefresh && assignments.revision === revision
    ? assignments.patients : null;
  const reportPath = doctor ? (patients && patient && '/doctor/patients/' + patient + '/reports') : '/reports';

  useEffect(() => {
    if (!doctor) return;
    let active = true;
    setError('');
    api('/doctor/patients', 'GET', undefined, user.id).then(({ patients }) => {
      if (!active) return;
      setAssignments({ patients, refresh: doctorRefresh, revision });
      setPatient(previous => patients.some(p => String(p.id) === previous)
        ? previous : String(patients[0]?.id ?? ''));
    }).catch(err => {
      if (!active) return;
      if (err.status === 401) onExit(err.message);
      else setError(err.message);
    });
    return () => { active = false; };
  }, [doctor, doctorRefresh, user.id, revision, onExit]);

  useEffect(() => {
    if (logbook || !reportPath) {
      setData(null);
      return;
    }
    let active = true;
    setError('');
    api(reportPath + '?date=' + date + '&trend=1', 'GET', undefined, user.id)
      .then(({ reports, trend }) => {
        if (active) setData({ reportPath, date, reports, readings: trend });
      })
      .catch(err => {
        if (!active) return;
        if (err.status === 401) onExit('Your session expired. Please sign in again.');
        else setError(err.message);
      });
    return () => { active = false; };
  }, [reportPath, logbook, date, revision, onExit, user.id]);

  function open(action, initial) {
    setDialog({ action, initial });
  }

  async function save(fields) {
    const { action, initial } = dialog;
    const url = initial.id ? '/readings/' + initial.id : '/readings';
    const methods = { add: 'POST', edit: 'PUT', delete: 'DELETE' };
    try {
      await api(url, methods[action], fields, user.id);
      setDialog(null);
      if (fields && page !== 'Logbook') selectDate(fields.date);
      setMessage({ add: 'Reading added', edit: 'Reading updated', delete: 'Reading deleted' }[action]);
      retry();
    } catch (err) {
      if (err.status === 401) return onExit('Your session expired. Please sign in again.');
      if (err.status === 409 || err.status === 404) retry();
      throw err;
    }
  }

  async function logout() {
    try {
      await api('/auth/logout', 'POST', undefined, user.id);
      onExit();
    } catch (err) {
      if (err.status === 401) return onExit(err.message);
      setError('Unable to sign out. Check your connection and try again.');
    }
  }

  const ready = (logbook || (data?.reportPath === reportPath && data?.date === date)) && !error;
  const firstName = user.name.trim().split(/\s+/)[0];
  return (
    <>
      <Header user={user} page={page} onNavigate={setPage} onLogout={logout} />
      <main className="container dashboard">
        <div className="toolbar">
          <h1>{page === 'Overview' ? `Hello, ${firstName}` : page}</h1>
          {doctor && patients?.length > 0 && (
            <label className="patient-select">Assigned patient
              <select value={patient} onChange={e => setPatient(e.target.value)}>
                {patients.map(p => <option key={p.id} value={p.id}>{p.name} · #{p.id}</option>)}
              </select>
            </label>
          )}
          {!logbook && <DatePicker date={date} max={current} onChange={selectDate} />}
          {!doctor && <button className="primary" disabled={!ready}
            onClick={() => open('add', page === 'Logbook'
              ? { date: filters.date || current, timeSlot: filters.slot }
              : { date })}>
            <Plus />Add reading
          </button>}
        </div>
        {error ? (
          <div className="error" role="alert">{error} <button className="text-button" onClick={retry}>Retry</button></div>
        ) : doctor && patients?.length === 0 ? (
          <p className="panel empty">No patients are assigned to your account yet.</p>
        ) : !ready ? (
          <p className="loading" role="status">Loading readings…</p>
        ) : page === 'Overview' ? (
          <Overview {...data} open={open} chart={overviewChart} setChart={setOverviewChart} />
        ) : page === 'Logbook' ? (
          <Logbook account={user.id} open={open} filters={filters} setFilters={setFilters}
            revision={revision} onExit={onExit} />
        ) : (
          <Reports {...data} open={doctor ? undefined : open} chart={reportChart} setChart={setReportChart} />
        )}
      </main>
      {dialog && <ReadingDialog {...dialog} account={user.id} onExit={onExit}
        onSubmit={save} onClose={() => setDialog(null)} />}
      {message && <div className="toast" role="status"><Check />{message}</div>}
    </>
  );
}
