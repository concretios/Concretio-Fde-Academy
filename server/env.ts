// Reads a .env file in the working folder when there is one (local use). Values already set in the environment win,
// so Fly secrets and Vercel settings are never overridden. Imported first by server/index.ts and the scripts.
import fs from 'node:fs';

if (fs.existsSync('.env')) {
  try { process.loadEnvFile('.env'); } catch (e) { console.warn('[env] could not read .env:', e instanceof Error ? e.message : e); }
}
