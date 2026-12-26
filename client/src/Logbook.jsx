import { useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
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
                <RowActions reading={reading} open={open} />
              </>
            ) : (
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

export default function Logbook({ readings, open, filters, setFilters }) {
  const { date, slot } = filters;
  const [page, setPage] = useState(0);
  const filtered = readings.filter(r => (!slot || r.timeSlot === slot) && (!date || r.date === date));
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const index = Math.min(page, last);
  const start = pageSize * index;

  return (
    <section className="panel logbook">
      <div className="section-heading">
        <h2>{filtered.length} {filtered.length === 1 ? 'reading' : 'readings'}</h2>
        <div className="filters">
          <input type="date" aria-label="Filter by date" max={today()} value={date}
            onChange={e => { setFilters({ date: e.target.value, slot }); setPage(0); }} />
          <select aria-label="Filter by time slot" value={slot} onChange={e => { setFilters({ date, slot: e.target.value }); setPage(0); }}>
            <option value="">All time slots</option>
            {Object.entries(slots).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
          {(date || slot) && <button className="text-button"
            onClick={() => { setFilters({ date: '', slot: '' }); setPage(0); }}>Clear filters</button>}
        </div>
      </div>
      {!filtered.length ? (
        <p className="empty">{readings.length ? 'No readings match these filters.' : 'Add a reading to start your logbook.'}</p>
      ) : (
        <>
          <table>
            <thead><tr><th>Date</th><th>Time slot</th><th>Glucose</th><th>Actions</th></tr></thead>
            <tbody>
              {filtered.slice(start, start + pageSize).map(r => (
                <tr key={r.id}>
                  <td>{formatDate(r.date)}</td>
                  <td><span className="slot-label"><SlotIcon slot={r.timeSlot} />{slots[r.timeSlot]}</span></td>
                  <td className="measurement">{r.value} <small>mg/dL</small></td>
                  <td><RowActions reading={r} open={open} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {last > 0 && (
            <div className="pagination">
              <button aria-label="Previous page" disabled={!index} className="icon-button"
                onClick={() => setPage(index - 1)}><ChevronLeft /></button>
              Page {index + 1} of {last + 1}
              <button aria-label="Next page" disabled={index === last} className="icon-button"
                onClick={() => setPage(index + 1)}><ChevronRight /></button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
