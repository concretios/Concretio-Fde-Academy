// Standalone server: serves the built app and the API. Used by Fly (and `npm start`).
import './env.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import { getStore } from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const port = Number(process.env.PORT) || 3001;

if (fs.existsSync(dist)) {
  // Built files in assets/ have a content hash in their name, so they never change: cache them for a year.
  // index.html names the current hashes, so it is checked on every load; after a deploy people get the new files.
  const assets = path.join(dist, 'assets') + path.sep;
  app.use(express.static(dist, {
    maxAge: '1h', index: 'index.html',
    setHeaders: (res, file) => {
      if (file.startsWith(assets)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      else if (path.basename(file) === 'index.html') res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get('*', (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });
}

getStore()
  .then((s) => {
    if (s.kind === 'file' && process.env.NODE_ENV === 'production') {
      console.warn('[warn] DATABASE_URL is not set: using a local JSON file. Data is lost on redeploy unless a persistent disk is attached.');
    }
    app.listen(port, () => console.log(`Claude Code Academy listening on :${port} (storage: ${s.kind})`));
    // Due date reminders. Fly stops idle machines, so the sweep runs soon after every start and then every hour
    // while the machine is up; each reminder is recorded once, so running often never sends one twice.
    const sweep = app.locals.dueSweep as () => Promise<number>;
    const run = () => sweep().then((n) => { if (n) console.log(`[due] sent ${n} reminder${n === 1 ? '' : 's'}`); }).catch((e) => console.error('[due] sweep failed:', e));
    setTimeout(run, 15_000);
    setInterval(run, 60 * 60_000).unref();
  })
  .catch((e) => { console.error('Failed to start:', e.message); process.exit(1); });
