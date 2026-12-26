import { useEffect, useState } from 'react';
import { api } from './api';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import ExportReadings from './ExportReadings';
import { SlotIcon } from './ReadingDialog';
import { formatDate, slots, today } from './readings';

function RowActions({ reading, open }) {
  const details = `${slots[reading.timeSlot]} on ${formatDate(reading.date)}`;
  return (
    <div className="row-actions">
      <button className="icon-button" aria-label={'Edit ' + details} title="Edit reading"
        onClick={() => open('edit', reading)}><Pencil /></button>
      <button className="icon-button delete" aria-label={'Delete ' + details} title="Delete reading"
        onClick={() => open('delete', reading)}><Trash2 /></button>
    </div>
  );
}

export function DailyReadings({ report, open }) {
  return (
    <section className="panel daily">
      <div className="section-heading">
        <h2>Daily readings</h2>
        <span className="completed">{report.count} of 4 logged</span>
      </div>
      {Object.entries(slots).map(([slot, label]) => {
        const reading = report.readings.find(r => r.timeSlot === slot);
        return (
          <div className="reading-row" key={slot}>
            <SlotIcon slot={slot} />
            <span className="slot-label">{label}</span>
            {reading ? (
              <>
                <span className="measurement">{reading.value} <small>mg/dL</small></span>
                {open && <RowActions reading={reading} open={open} />}
              </>
            ) : !open ? <small>No reading</small> : (
              <button className="text-button" aria-label={'Add ' + label}
                onClick={() => open('add', { date: report.startDate, timeSlot: slot })}><Plus />Add</button>
            )}
          </div>
        );
      })}
    </section>
  );
}

const pageSize = 12;

function readingsPath({ date, slot }, page) {
  const params = new URLSearchParams(page ? { page, limit: pageSize } : {});
  if (date) params.set('date', date);
  if (slot) params.set('timeSlot', slot);
  return params.size ? '/readings?' + params : '/readings';
}

export default function Logbook({ account, open, filters, setFilters, revision, onExit }) {
  const { date, slot } = filters;
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const path = readingsPath(filters, page);
  const exportPath = readingsPath(filters);

  useEffect(() => {
    let active = true;
    setError('');
    api(path, 'GET', undefined, account).then(({ readings, pagination }) => {
      if (!active) return;
      const last = Math.max(1, pagination.totalPages);
      if (page > last) return setPage(last);
      setResult({ path, readings, total: pagination.total, last });
    }).catch(err => {
      if (!active) return;
      if (err.status === 401) onExit(err.message);
      else setError(err.message);
    });
    return () => { active = false; };
  }, [path, page, account, revision, retry, onExit]);

  const { readings = [], total = 0, last = 1 } = result?.path === path ? result : {};
  const loading = result?.path !== path;
  return (
    <section className="panel logbook">
      <div className="section-heading">
        <h2>{loading || error ? 'Readings' : `${total} ${total === 1 ? 'reading' : 'readings'}`}</h2>
        <div className="filters">
          <input type="date" aria-label="Filter by date" max={today()} value={date}
            onChange={e => { setFilters({ date: e.target.value, slot }); setPage(1); }} />
          <select aria-label="Filter by time slot" value={slot} onChange={e => { setFilters({ date, slot: e.target.value }); setPage(1); }}>
            <option value="">All time slots</option>
            {Object.entries(slots).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
          {(date || slot) && <button className="text-button"
            onClick={() => { setFilters({ date: '', slot: '' }); setPage(1); }}>Clear filters</button>}
          {/* Remount on filter or account changes to cancel an outdated download. */}
          <ExportReadings key={account + exportPath} account={account} path={exportPath}
            disabled={loading || !!error || !total} onExit={onExit} />
        </div>
      </div>
      {error ? (
        <p className="error" role="alert">{error} <button className="text-button"
          onClick={() => setRetry(n => n + 1)}>Retry</button></p>
      ) : loading ? <p className="empty" role="status">Loading readings…</p> : !total ? (
        <p className="empty">{date || slot ? 'No readings match these filters.' : 'Add a reading to start your logbook.'}</p>
      ) : (
        <>
          <table>
            <thead><tr><th>Date</th><th>Time slot</th><th>Glucose</th><th>Actions</th></tr></thead>
            <tbody>
              {readings.map(r => (
                <tr key={r.id}>
                  <td>{formatDate(r.date)}</td>
                  <td><span className="slot-label"><SlotIcon slot={r.timeSlot} />{slots[r.timeSlot]}</span></td>
                  <td className="measurement">{r.value} <small>mg/dL</small></td>
                  <td><RowActions reading={r} open={open} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {last > 1 && (
            <div className="pagination">
              <button aria-label="Previous page" disabled={page === 1} className="icon-button"
                onClick={() => setPage(page - 1)}><ChevronLeft /></button>
              Page {page} of {last}
              <button aria-label="Next page" disabled={page === last} className="icon-button"
                onClick={() => setPage(page + 1)}><ChevronRight /></button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
