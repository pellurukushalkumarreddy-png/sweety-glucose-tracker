import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from './api';
import { slots } from './readings';

export function readingsCsv(readings) {
  const lines = ['Date,Time slot,Glucose (mg/dL)'];
  for (const { date, timeSlot, value } of readings) {
    // Only export calendar dates, known labels and integer values.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Object.hasOwn(slots, timeSlot) || !Number.isInteger(value)) {
      throw new Error('A reading could not be exported. Refresh the logbook and try again.');
    }
    lines.push([date, slots[timeSlot], value].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function download(readings) {
  const file = new Blob(['\uFEFF', readingsCsv(readings)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'sweety-readings.csv';
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

export default function ExportReadings({ account, path, disabled, onExit }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!busy) return;
    let active = true;
    api(path, 'GET', undefined, account).then(({ readings }) => {
      if (!active) return;
      if (!readings.length) setError('No readings to export. Check your filters.');
      else download(readings);
    }).catch(err => {
      if (!active) return;
      if (err.status === 401) onExit(err.message);
      else setError(err.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [account, busy, path, onExit]);

  return (
    <>
      <button type="button" className="secondary export" disabled={disabled || busy}
        title="Download all matching readings across all pages"
        onClick={() => { setError(''); setBusy(true); }}>
        <Download />{busy ? 'Exporting…' : 'Export CSV'}
      </button>
      {error && <span role="alert" className="error">{error}</span>}
    </>
  );
}
