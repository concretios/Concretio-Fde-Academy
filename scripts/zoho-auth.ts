// One-time Zoho sign in for the Zoho Learn export, with a web-application client (one that has a redirect address).
//
//   npm run zoho:auth
//
// Prints a Zoho link. Open it, approve, and the browser comes back to ZOHO_REDIRECT_URI on this machine, where this
// script is listening: it takes the code, swaps it for a refresh token and saves ZOHO_REFRESH_TOKEN in .env.
// Read scopes only. Needs ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REDIRECT_URI (exactly as in the Zoho API
// console, for example http://localhost:8080/auth/crm/zoho/callback). Waits up to 10 minutes.
import '../server/env.js';
import fs from 'node:fs';
import http from 'node:http';
import { randomBytes } from 'node:crypto';

const e = process.env;
const need = (n: string) => { const v = (e[n] || '').trim(); if (!v) { console.error(`Missing ${n} in .env.`); process.exit(1); } return v; };
const id = need('ZOHO_CLIENT_ID'), secret = need('ZOHO_CLIENT_SECRET'), redirect = need('ZOHO_REDIRECT_URI');
const dc = (e.ZOHO_DC || 'com').trim();
const accounts = `https://accounts.zoho.${dc}`;
// Names from https://www.zoho.com/learn/api/authentication-zoho-learn.html (there is no lesson scope; quiz covers questions).
const SCOPES = (process.env.ZOHO_SCOPES || 'ZohoLearn.course.READ,ZohoLearn.attachment.READ,ZohoLearn.quiz.READ,ZohoLearn.questionbank.READ').trim();
const r = new URL(redirect);
const state = randomBytes(12).toString('hex');

function saveToEnv(name: string, value: string) {
  const text = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
  const re = new RegExp(`^${name}=.*$`, 'm');
  fs.writeFileSync('.env', re.test(text) ? text.replace(re, `${name}=${value}`) : `${text.replace(/\s*$/, '')}\n${name}=${value}\n`);
}

const link = `${accounts}/oauth/v2/auth?` + new URLSearchParams({ scope: SCOPES, client_id: id, response_type: 'code', access_type: 'offline', prompt: 'consent', redirect_uri: redirect, state });

const page = (title: string, text: string) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;margin:3rem;max-width:40rem"><h2>${title}</h2><p>${text}</p></body>`;
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url || '/', `http://${req.headers.host}`);
  if (u.pathname !== r.pathname) { res.writeHead(404).end(); return; }
  const done = (ok: boolean, title: string, text: string) => { res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(title, text)); console[ok ? 'log' : 'error'](`${ok ? 'OK  ' : 'FAIL'}  ${title}. ${text}`); server.close(); setTimeout(() => process.exit(ok ? 0 : 1), 200); };
  if (u.searchParams.get('state') !== state) return done(false, 'Sign in did not match', 'Run npm run zoho:auth again and use the new link.');
  const code = u.searchParams.get('code');
  if (!code) return done(false, 'Zoho did not approve', u.searchParams.get('error') || 'No code came back.');
  const t = await fetch(`${accounts}/oauth/v2/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: id, client_secret: secret, redirect_uri: redirect }) });
  const j = await t.json().catch(() => ({})) as Record<string, string>;
  if (!j.refresh_token) return done(false, 'Zoho sign in failed', `${j.error || t.status}. If it says invalid_client, check the client id, secret and ZOHO_DC (now "${dc}").`);
  saveToEnv('ZOHO_REFRESH_TOKEN', j.refresh_token);
  done(true, 'Connected to Zoho Learn', 'A read-only key is saved in .env. You can close this tab and run npm run zoho:courses.');
});
server.listen(Number(r.port || 80), r.hostname, () => {
  console.log(`Listening on ${redirect}\n\nOpen this link, sign in as a Zoho Learn admin and click Accept:\n\n${link}\n`);
});
setTimeout(() => { console.error('FAIL  No answer from Zoho within 10 minutes. Run npm run zoho:auth again.'); process.exit(1); }, 10 * 60_000);
