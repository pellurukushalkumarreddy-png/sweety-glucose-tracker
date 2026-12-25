const cors = require('cors');
const express = require('express');

function createApp({ db, clientOrigin = 'http://localhost:5173' }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [clientOrigin] }));
  app.use(express.json());

  app.get('/api/health', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await db.query('SELECT 1');
    } catch {
      return res.status(503).json({ status: 'error', database: 'unavailable' });
    }
    res.json({ status: 'ok', database: 'connected' });
  });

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
