const { Router } = require('express');
const { requireUser } = require('../auth/session');
const { sendReport } = require('../reports/routes');

function createDoctorRouter(db, cache) {
  const router = Router();
  router.use(requireUser(db), (req, res, next) => {
    if (req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'A doctor account is required.' });
    }
    next();
  });

  const assignments = `SELECT u.id, u.name
     FROM doctor_patients dp JOIN users u ON u.id = dp.patient_id
    WHERE dp.doctor_id = $1
      AND NOT EXISTS (SELECT 1 FROM doctors WHERE user_id = u.id)`;

  router.get('/patients', async (req, res) => {
    const { rows } = await db.query(assignments + ' ORDER BY u.name, u.id', [req.user.id]);
    res.json({ patients: rows });
  });

  router.get('/patients/:id/reports', async (req, res) => {
    const { id } = req.params;
    if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) {
      return res.status(400).json({ error: 'Invalid patient ID.' });
    }
    // Always check the assignment before touching the patient's report cache.
    const result = await db.query(assignments + ' AND u.id = $2', [req.user.id, id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Patient is unavailable.' });
    return sendReport(db, cache, req, res, result.rows[0].id);
  });

  return router;
}

module.exports = createDoctorRouter;
