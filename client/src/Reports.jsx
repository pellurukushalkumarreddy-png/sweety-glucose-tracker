import { ArrowDownRight, ArrowUpRight, CalendarDays, CalendarRange, CalendarCheck2, Droplet } from 'lucide-react';
import { DailyReadings } from './Logbook';
import { formatDate } from './readings';
import Trend from './Trend';

function Extremes({ report }) {
  return (
    <div className="extremes">
      <div><span><ArrowDownRight />Lowest</span><strong>{report.lowest}</strong> <small>mg/dL</small></div>
      <div><span><ArrowUpRight />Highest</span><strong>{report.highest}</strong> <small>mg/dL</small></div>
    </div>
  );
}

export function Overview({ reports, readings, open, chart, setChart }) {
  const day = reports.daily;
  return (
    <>
      <div className="overview-grid">
        <section className="day-summary">
          <h2><Droplet />Daily average</h2>
          {day.count ? (
            <>
              <p className="average">{day.average.toFixed(1)} <small>mg/dL</small></p>
              <Extremes report={day} />
            </>
          ) : (
            <div className="start">
              <h3>No readings yet</h3>
              <p>Add a reading to see the average for this day.</p>
            </div>
          )}
        </section>
        <DailyReadings report={day} open={open} />
      </div>
      <Trend reports={reports} readings={readings} chart={chart} setChart={setChart} />
    </>
  );
}

function Summary({ label, Icon, report }) {
  const { startDate, endDate, count } = report;
  return (
    <section className="panel summary">
      <h2><Icon />{label}</h2>
      <p className="range">
        {startDate !== endDate && formatDate(startDate, { day: 'numeric', month: 'short' }) + ' – '}
        {formatDate(endDate)}
      </p>
      {count ? (
        <>
          <span className="average-title">Average</span>
          <p className="average">{report.average.toFixed(1)} <small>mg/dL</small></p>
          <Extremes report={report} />
        </>
      ) : (
        <p className="empty">{report.message}</p>
      )}
      <div className="count">Readings <b>{count}</b></div>
    </section>
  );
}

export function Reports({ reports, readings, open, chart, setChart }) {
  return (
    <>
      <div className="reports-grid">
        <Summary label="Daily" Icon={CalendarDays} report={reports.daily} />
        <Summary label="Month to date" Icon={CalendarRange} report={reports.monthToDate} />
        <Summary label="Previous month" Icon={CalendarCheck2} report={reports.monthly} />
      </div>
      <div className="overview-grid report-details">
        <DailyReadings report={reports.daily} open={open} />
        <Trend reports={reports} readings={readings} chart={chart} setChart={setChart} />
      </div>
    </>
  );
}
