import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Coffee, Moon, Sun, Sunrise, X } from 'lucide-react';
import { firstOpenSlot, formatDate, readingError, slots, today } from './readings';

const icons = { morning_fasting: Sunrise, after_breakfast: Coffee, after_lunch: Sun, after_dinner: Moon };

export function SlotIcon({ slot }) {
  const Icon = icons[slot];
  return <span className={'slot-icon ' + slot}><Icon /></span>;
}

export function ReadingForm({ initial, readings, onSave, onClose, onDateChange, busy, checking, serverError, maxDate = today() }) {
  const [date, setDate] = useState(initial.date);
  const [timeSlot, setSlot] = useState(initial.timeSlot || firstOpenSlot(readings, initial.date));
  const [value, setValue] = useState(String(initial.value ?? ''));
  const [submitted, setSubmitted] = useState(false);
  const problem = readingError({ date, timeSlot, value, id: initial.id }, readings, maxDate);
  const occupied = new Set(readings.filter(r => r.date === date && r.id !== initial.id).map(r => r.timeSlot));
  const dayFull = occupied.size >= Object.keys(slots).length;
  const error = ((submitted || dayFull) && problem) || serverError;

  function submit(event) {
    event.preventDefault();
    setSubmitted(true);
    if (!problem && !busy && !checking) onSave({ date, timeSlot, value: Number(value) });
  }

  return (
    <form onSubmit={submit} noValidate>
      <label>Date
        <input type="date" required value={date} max={maxDate} min="0001-01-01"
          onChange={event => {
            setDate(event.target.value);
            onDateChange?.(event.target.value);
          }} />
      </label>
      <fieldset>
        <legend>Time slot</legend>
        <div className="slot-picker">
          {Object.entries(slots).map(([key, label]) => (
            <label key={key}>
              <input type="radio" name="slot" value={key} checked={timeSlot === key} onChange={() => setSlot(key)}
                aria-label={label} aria-describedby={occupied.has(key) ? 'logged-' + key : undefined} />
              <SlotIcon slot={key} />
              <span>{label}{occupied.has(key) && <small id={'logged-' + key}>Already logged</small>}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="glucose">Blood glucose</label>
        <div className="value-field">
          <input id="glucose" value={value} placeholder="Enter a value" inputMode="numeric"
            aria-describedby="limits" onChange={e => setValue(e.target.value)} required />
          <span>mg/dL</span>
        </div>
        <small id="limits">Enter a whole number from 40 to 600.</small>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className="primary" disabled={busy || checking}>
          {busy ? 'Saving…' : initial.id ? 'Save changes' : 'Save reading'}
        </button>
      </div>
    </form>
  );
}

export default function ReadingDialog({ action, initial, account, onExit, onSubmit, onClose }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const removing = action === 'delete';
  const [date, setDate] = useState(initial.date);
  const [day, setDay] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const validDate = !!date && date >= '0001-01-01' && date <= today();

  // A paginated or filtered Logbook does not contain all the slots on a day.
  useEffect(() => {
    if (removing || !validDate) return;
    let active = true;
    setLoadError('');
    api('/readings?date=' + date, 'GET', undefined, account).then(({ readings }) => {
      if (active) setDay({ date, readings });
    }).catch(err => {
      if (!active) return;
      if (err.status === 401) onExit(err.message);
      else setLoadError(err.message);
    });
    return () => { active = false; };
  }, [account, date, validDate, removing, onExit, retry]);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, [removing]);

  const loaded = !!day;
  useEffect(() => {
    if (loaded) ref.current.querySelector('#glucose')?.select();
  }, [loaded]);

  async function submit(fields) {
    setBusy(true);
    setError('');
    try {
      await onSubmit(fields);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <div className="section-heading">
        <h2 id="dialog-title">{removing ? 'Delete reading?' : initial.id ? 'Edit reading' : 'Add reading'}</h2>
        <button aria-label="Close" className="icon-button" disabled={busy} onClick={onClose}><X /></button>
      </div>
      {loadError && <p role="alert" className="error">{loadError} <button className="text-button"
        onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
      {removing ? (
        <>
          <p>Remove the {slots[initial.timeSlot].toLowerCase()} reading of <b>{initial.value} mg/dL</b> for {formatDate(initial.date)}? This cannot be undone.</p>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            <button className="secondary" disabled={busy} onClick={onClose}>Cancel</button>
            <button className="danger" disabled={busy} onClick={() => submit()}>
              {busy ? 'Deleting…' : 'Delete reading'}
            </button>
          </div>
        </>
      ) : loaded ? (
        <ReadingForm initial={initial} readings={day.date === date ? day.readings : []}
          checking={validDate && (day.date !== date || !!loadError)}
          onDateChange={next => { setDate(next); setError(''); setLoadError(''); }}
          busy={busy} serverError={error} onSave={submit} onClose={onClose} />
      ) : !loadError && <p role="status">Checking available slots…</p>}
    </dialog>
  );
}
