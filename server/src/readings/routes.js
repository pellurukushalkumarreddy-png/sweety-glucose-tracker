const { Router } = require('express');
const { clearReports } = require('../reports/cache');
const { requireUser, requirePatient } = require('../auth/session');
const { dateError } = require('../dates');
const { slots, slotLabels, readingError } = require('./validation');

// Return PostgreSQL DATE as a calendar string, avoiding a shift at midnight.
const columns = `id, to_char(reading_date, 'YYYY-MM-DD') AS date,
                 time_slot AS "timeSlot", glucose_value AS value`;
const missing = { error: 'Reading not found.' };

function createReadingsRouter(db, cache) {
  const router = Router();
  router.use(requireUser(db), requirePatient);

  router.param('id', (req, res, next, id) => {
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
      return res.status(400).json({ error: 'Invalid reading ID.' });
    }
    next();
  });

  async function findReading(userId, id) {
    const { rows } = await db.query(
      `SELECT ${columns} FROM glucose_readings WHERE user_id = $1 AND id = $2`,
      [userId, id]
    );
    return rows[0];
  }

  router.get('/', async (req, res) => {
    const { date, timeSlot, page, limit } = req.query;
    if (date !== undefined) {
      const error = dateError(date);
      if (error) return res.status(400).json({ error });
    }
    if (timeSlot !== undefined && !slots.includes(timeSlot)) {
      return res.status(400).json({ error: 'Choose one of the four time slots.' });
    }
    const paged = page !== undefined || limit !== undefined;
    const positive = value => typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value);
    if (!positive(page ?? '1') || !positive(limit ?? '20') || Number(limit) > 100) {
      return res.status(400).json({ error: 'Use a positive page and a limit from 1 to 100.' });
    }
    const number = Number(page ?? 1);
    const size = Number(limit ?? 20);
    // Count and paginate the same snapshot, including when the last page is empty.
    const { rows: [result] } = await db.query(
      `WITH filtered AS NOT MATERIALIZED (
         SELECT * FROM glucose_readings
          WHERE user_id = $1 AND ($2::date IS NULL OR reading_date = $2)
            AND ($3::varchar IS NULL OR time_slot = $3)
       ), items AS (
         SELECT ${columns} FROM filtered
          ORDER BY reading_date DESC, array_position($4::varchar[], time_slot)
          LIMIT $5 OFFSET $6
       )
       SELECT (SELECT count(*)::int FROM filtered) AS total,
              COALESCE((SELECT json_agg(items) FROM items), '[]') AS readings`,
      [req.user.id, date ?? null, timeSlot ?? null, slots, paged ? size : null, (number - 1) * size]
    );
    const { readings, total } = result;
    if (!paged) return res.json({ readings });
    res.json({ readings, pagination: {
      page: number, limit: size, total, totalPages: Math.ceil(total / size),
    } });
  });

  router.get('/:id', async (req, res) => {
    const reading = await findReading(req.user.id, req.params.id);
    if (!reading) return res.status(404).json(missing);
    res.json({ reading });
  });

  async function saveReading(req, res) {
    const error = readingError(req.body, req.method === 'PATCH');
    if (error) return res.status(400).json({ error });

    const userId = req.user.id;
    const { id } = req.params;
    const current = id ? await findReading(userId, id) : null;
    if (id && !current) return res.status(404).json(missing);

    const date = req.body.date ?? current?.date;
    const timeSlot = req.body.timeSlot ?? current?.timeSlot;
    const duplicate = { error: `You already have a reading for ${slotLabels[timeSlot]} on this date.` };

    // Distinguish a full day from a duplicate slot before writing the reading.
    if (!current || date !== current.date || timeSlot !== current.timeSlot) {
      const { rows } = await db.query(
        'SELECT time_slot FROM glucose_readings WHERE user_id = $1 AND reading_date = $2',
        [userId, date]
      );
      if (rows.length === slots.length && date !== current?.date) {
        return res.status(409).json({ error: 'You can add only 4 readings per day.' });
      }
      if (rows.some((row) => row.time_slot === timeSlot)) {
        return res.status(409).json(duplicate);
      }
    }

    try {
      if (!current) {
        const { rows } = await db.query(
          `INSERT INTO glucose_readings (user_id, reading_date, time_slot, glucose_value)
           VALUES ($1, $2, $3, $4) RETURNING ${columns}`,
          [userId, date, timeSlot, req.body.value]
        );
        await clearReports(cache, userId);
        return res.status(201).json({ reading: rows[0] });
      }

      // Keep omitted PATCH fields unchanged even if a concurrent edit just finished.
      const { rows } = await db.query(
        `UPDATE glucose_readings
            SET reading_date = COALESCE($3, reading_date),
                time_slot = COALESCE($4, time_slot),
                glucose_value = COALESCE($5, glucose_value)
          WHERE user_id = $1 AND id = $2
          RETURNING ${columns}`,
        [userId, id, req.body.date, req.body.timeSlot, req.body.value]
      );
      if (!rows.length) return res.status(404).json(missing);
      await clearReports(cache, userId);
      res.json({ reading: rows[0] });
    } catch (err) {
      // Two simultaneous requests can both see the same slot as available.
      if (err.code === '23505' && err.constraint === 'unique_user_date_slot') {
        return res.status(409).json(duplicate);
      }
      throw err;
    }
  }

  router.post('/', saveReading);
  router.put('/:id', saveReading);
  router.patch('/:id', saveReading);

  router.delete('/:id', async (req, res) => {
    const result = await db.query(
      'DELETE FROM glucose_readings WHERE user_id = $1 AND id = $2',
      [req.user.id, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json(missing);
    await clearReports(cache, req.user.id);
    res.status(204).end();
  });

  return router;
}

module.exports = createReadingsRouter;
