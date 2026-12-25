import { useId, useState } from 'react';
import { formatDate, offsetDate, slots } from './readings';

const ranges = { week: '7 days', monthToDate: 'Month to date', monthly: 'Previous month' };

function chartDays(reports, readings, range, slot) {
  const end = range === 'week' ? reports.daily.endDate : reports[range].endDate;
  const start = range === 'week' ? offsetDate(end, -6) : reports[range].startDate;
  const values = new Map();
  for (const r of readings) {
    if (r.date < start || r.date > end || (slot && r.timeSlot !== slot)) continue;
    if (!values.has(r.date)) values.set(r.date, []);
    values.get(r.date).push(r.value);
  }
  const days = [];
  for (let day = start; day <= end; day = offsetDate(day, 1)) {
    const group = values.get(day);
    const mean = group ? group.reduce((a, b) => a + b, 0) / group.length : null;
    days.push({ day, value: mean });
  }
  return days;
}

function Chart({ days, slot }) {
  const gradient = useId();
  const [active, setActive] = useState(null);
  const values = days.map(d => d.value).filter(v => v !== null);
  if (!values.length) return <p className="empty">No readings here yet. Try another time slot or date range.</p>;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = Math.max(5, Math.ceil((max - min) / 15) * 5);
  const bottom = Math.max(0, Math.floor(min / step) * step - (min % step === 0 ? step : 0));
  const ticks = Array.from({ length: 5 }, (_, i) => bottom + step * i);
  const position = i => days.length === 1 ? 50 : i / (days.length - 1) * 100;
  const height = value => (value - bottom) / (4 * step) * 100;

  // Split at missing days. A gap never represents zero or an interpolated reading.
  const segments = [];
  days.forEach(({ value }, i) => {
    if (value === null) return;
    if (!i || days[i - 1].value === null) segments.push([]);
    segments.at(-1).push([position(i), 100 - height(value)]);
  });

  const labelCount = Math.min(days.length, 7);
  const labels = Array.from({ length: labelCount }, (_, i) =>
    Math.round(i * (days.length - 1) / Math.max(1, labelCount - 1)));

  return (
    <div className="plot" aria-label="Glucose in milligrams per decilitre">
      {ticks.map((tick, i) => (
        <div key={tick} className="gridline" style={{ bottom: i * 25 + '%' }}><span>{tick}</span></div>
      ))}
      <svg className="series" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#25b49a" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#25b49a" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {segments.map(points => (
          <g key={points[0][0]}>
            <polygon fill={`url(#${gradient})`}
              points={`${points[0][0]},100 ${points.join(' ')} ${points.at(-1)[0]},100`} />
            <polyline points={points.join(' ')} fill="none" stroke="#008a75"
              vectorEffect="non-scaling-stroke" strokeWidth="2.8" strokeLinejoin="round" />
          </g>
        ))}
      </svg>
      {days.map(({ day, value }, i) => {
        const x = position(i);
        const label = formatDate(day, { day: 'numeric', month: 'short' });
        const text = value === null ? '' : value.toFixed(slot ? 0 : 1) + ' mg/dL';
        const tick = labels.indexOf(i);
        const optional = tick % 2 === 1 && tick < labelCount - 1 && labelCount > 4;
        return (
          <div key={day} style={{ left: x + '%' }} className="chart-day">
            {tick >= 0 && <span className={optional ? 'axis-label optional' : 'axis-label'}>{label}</span>}
            {value !== null && (
              <button style={{ bottom: height(value) + '%' }} className="point"
                aria-label={label + ', ' + text}
                onMouseEnter={() => setActive(day)} onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(day)} onBlur={() => setActive(null)} onClick={() => setActive(day)}>
                {active === day && (
                  <span className="tooltip" style={{ transform: 'translateX(' + (x < 25 ? -15 : x > 75 ? -85 : -50) + '%)' }}>
                    {label}<b>{text}</b>
                  </span>
                )}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function Trend({ reports, readings, defaultRange = 'week' }) {
  const [range, setRange] = useState(defaultRange);
  const [slot, setSlot] = useState('');
  const days = chartDays(reports, readings, range, slot);
  return (
    <section className="panel trend">
      <div className="section-heading">
        <h2>Glucose trend</h2>
        <div className="segmented" role="group" aria-label="Chart period">
          {Object.entries(ranges).map(([key, label]) =>
            <button key={key} aria-pressed={range === key} onClick={() => setRange(key)}>{label}</button>
          )}
        </div>
      </div>
      <div className="legend">
        <select aria-label="Chart time slot" value={slot} onChange={e => setSlot(e.target.value)}>
          <option value="">Daily average</option>
          {Object.entries(slots).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <span>mg/dL</span>
      </div>
      <Chart days={days} slot={slot} />
    </section>
  );
}
