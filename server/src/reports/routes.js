const { Router } = require('express');
const { cachedReports } = require('./cache');
const { requireUser, requirePatient } = require('../auth/session');
const { today, dateError } = require('../dates');
const { slots } = require('../readings/validation');

// A single query keeps the summaries and the daily list consistent during edits.
// With a LEFT JOIN, even a period without readings has a count of zero.
const reportQuery = `
  WITH anchor AS (
    SELECT $2::date AS selected_day,
           date_trunc('month', $2::date::timestamp)::date AS first_day
  ), periods AS (
    SELECT 'daily' AS period, selected_day AS start_date, selected_day AS end_date FROM anchor
    UNION ALL
    SELECT 'monthToDate', first_day, selected_day FROM anchor
    UNION ALL
    SELECT 'monthly', (first_day - INTERVAL '1 month')::date, first_day - 1 FROM anchor
  )
  SELECT p.period,
         to_char(p.start_date, 'YYYY-MM-DD') AS "startDate",
         to_char(p.end_date, 'YYYY-MM-DD') AS "endDate",
         count(r.id)::int AS count,
         min(r.glucose_value) AS lowest,
         max(r.glucose_value) AS highest,
         round(avg(r.glucose_value), 1)::float8 AS average,
         json_agg(
           json_build_object('id', r.id, 'date', r.reading_date,
                             'timeSlot', r.time_slot, 'value', r.glucose_value)
           ORDER BY r.reading_date, array_position($3::varchar[], r.time_slot)
         ) FILTER (WHERE r.id IS NOT NULL) AS readings
    FROM periods p
    LEFT JOIN glucose_readings r
      ON r.user_id = $1 AND r.reading_date BETWEEN p.start_date AND p.end_date
   GROUP BY p.period, p.start_date, p.end_date
`;

async function sendReport(db, cache, req, res, patientId, requestedPeriod) {
  const { date = today() } = req.query;
  const error = dateError(date);
  if (error) return res.status(400).json({ error });

  const bundle = await cachedReports(db, cache, patientId, date, async () => {
    const { rows } = await db.query(reportQuery, [patientId, date, slots]);
    const reports = {};
    const trend = [];
    for (const { period, readings, ...summary } of rows) {
      if (period === 'daily') summary.readings = readings ?? [];
      else if (readings) {
        // Two non-overlapping calendar periods also cover the seven-day chart.
        for (const { date, timeSlot, value } of readings) trend.push({ date, timeSlot, value });
      }
      if (summary.count === 0) summary.message = 'No readings recorded for this period yet.';
      reports[period] = summary;
    }
    return { date, reports, trend };
  });

  if (requestedPeriod) return res.json({ report: bundle.reports[requestedPeriod] });
  if (req.query.trend === '1') return res.json(bundle);
  res.json({ date, reports: bundle.reports });
}

function createReportsRouter(db, cache) {
  const router = Router();
  router.use(requireUser(db), requirePatient);

  function reportHandler(period) {
    return (req, res) => sendReport(db, cache, req, res, req.user.id, period);
  }

  router.get('/', reportHandler(null));
  router.get('/daily', reportHandler('daily'));
  router.get('/month-to-date', reportHandler('monthToDate'));
  router.get('/monthly', reportHandler('monthly'));
  return router;
}

module.exports = { createReportsRouter, sendReport };
