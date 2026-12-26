const cors = require('cors');
const cookieParser = require('cookie-parser');
const express = require('express');
const createAuthRouter = require('./auth/routes');
const createReadingsRouter = require('./readings/routes');
const { createReportsRouter } = require('./reports/routes');
const createDoctorRouter = require('./doctor/routes');

function createApp({ db, cache, clientDir, clientOrigin = 'http://localhost:5173' }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [clientOrigin], credentials: true }));
  app.use(cookieParser());
  app.use(express.json());

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Check browser writes on the server as well as limiting CORS responses.
    const origin = req.get('Origin');
    const sameOrigin = `${req.protocol}://${req.get('Host')}`;
    const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (isWrite && origin && origin !== clientOrigin && origin !== sameOrigin) {
      return res.status(403).json({ error: 'Request origin is not allowed.' });
    }
    next();
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/readings', createReadingsRouter(db, cache));
  app.use('/api/reports', createReportsRouter(db, cache));
  app.use('/api/doctor', createDoctorRouter(db, cache));

  app.get('/api/health', async (req, res) => {
    try {
      await db.query('SELECT 1');
    } catch {
      return res.status(503).json({ status: 'error', database: 'unavailable' });
    }
    res.json({ status: 'ok', database: 'connected' });
  });

  if (clientDir) app.use(express.static(clientDir));

  app.use((req, res) => {
    res.status(404).json({ error: 'Route not found.' });
  });

  // Keep request bodies, stack traces and database details out of responses.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON.' });
    }
    if (err.status === 413) {
      return res.status(413).json({ error: 'Request body too large.' });
    }
    if (err.status === 415) {
      return res.status(415).json({ error: 'Unsupported request encoding.' });
    }
    if (err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: 'Invalid request.' });
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

module.exports = createApp;
