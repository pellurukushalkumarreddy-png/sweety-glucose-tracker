const { Router } = require('express');
const { requireUser } = require('../auth/session');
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
           ORDER BY array_position($3::varchar[], r.time_slot)
         ) FILTER (WHERE p.period = 'daily' AND r.id IS NOT NULL) AS readings
    FROM periods p
    LEFT JOIN glucose_readings r
      ON r.user_id = $1 AND r.reading_date BETWEEN p.start_date AND p.end_date
   WHERE $4::text IS NULL OR p.period = $4
   GROUP BY p.period, p.start_date, p.end_date
`;

function createReportsRouter(db) {
  const router = Router();
  router.use(requireUser(db));

  function reportHandler(requestedPeriod) {
    return async (req, res) => {
      const { date = today() } = req.query;
      const error = dateError(date);
      if (error) return res.status(400).json({ error });

      const { rows } = await db.query(reportQuery, [req.user.id, date, slots, requestedPeriod]);
      const reports = {};
      for (const { period, readings, ...summary } of rows) {
        if (period === 'daily') summary.readings = readings ?? [];
        if (summary.count === 0) summary.message = 'No readings recorded for this period yet.';
        reports[period] = summary;
      }
      if (requestedPeriod) return res.json({ report: reports[requestedPeriod] });
      res.json({ date, reports });
    };
  }

  router.get('/', reportHandler(null));
  router.get('/daily', reportHandler('daily'));
  router.get('/month-to-date', reportHandler('monthToDate'));
  router.get('/monthly', reportHandler('monthly'));
  return router;
}

module.exports = createReportsRouter;
