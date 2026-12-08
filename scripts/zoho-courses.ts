// Read only: lists every course in Zoho Learn (view=all) and saves the list to .data/zoho/courses.json.
//
//   npm run zoho:courses
//
// Settings in .env (see .env.example, "Zoho Learn export"):
//   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET   from a Self Client at https://api-console.zoho.com
//   ZOHO_GRANT_CODE                      a one-time code from the Self Client's "Generate Code" tab (valid minutes)
//   ZOHO_REFRESH_TOKEN                   written here by this script after the first run; reused afterwards
//   ZOHO_PORTAL                          the Learn portal (hub) name, for example concretio
//   ZOHO_DC                              com (default), in, eu, com.au, jp, ca, sa or uk: where the Zoho account lives
// Nothing is changed in Zoho: only GET calls with read scopes.
import '../server/env.js';
import fs from 'node:fs';
import path from 'node:path';

const e = process.env;
const dc = (e.ZOHO_DC || 'com').trim();
const accounts = `https://accounts.zoho.${dc}`;
const learn = `https://learn.zoho.${dc}`;
const portal = (e.ZOHO_PORTAL || 'concretio').trim();
const out = path.join(process.cwd(), '.data', 'zoho');

function need(name: string): string {
  const v = (e[name] || '').trim();
  if (!v) { console.error(`Missing ${name} in .env. See "Zoho Learn export" in .env.example.`); process.exit(1); }
  return v;
}

/** Puts NAME=value in .env, replacing an existing line, so the refresh token survives for the next run. */
function saveToEnv(name: string, value: string) {
  const file = '.env';
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const line = `${name}=${value}`;
  const next = new RegExp(`^${name}=.*$`, 'm').test(text) ? text.replace(new RegExp(`^${name}=.*$`, 'm'), line) : `${text.replace(/\s*$/, '')}\n${line}\n`;
  fs.writeFileSync(file, next);
}

async function token(): Promise<string> {
  const id = need('ZOHO_CLIENT_ID'), secret = need('ZOHO_CLIENT_SECRET');
  const refresh = (e.ZOHO_REFRESH_TOKEN || '').trim();
  const params = refresh
    ? { grant_type: 'refresh_token', refresh_token: refresh, client_id: id, client_secret: secret }
    : { grant_type: 'authorization_code', code: need('ZOHO_GRANT_CODE'), client_id: id, client_secret: secret };
  const r = await fetch(`${accounts}/oauth/v2/token`, { method: 'POST', body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({})) as Record<string, string>;
  if (!r.ok || !j.access_token) {
    const hint = j.error === 'invalid_code' ? ' The grant code is used or expired: generate a new one and run again within its validity time.'
      : j.error === 'invalid_client' ? ` Check ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET, and ZOHO_DC (now "${dc}"; an account on zoho.in needs "in").` : '';
    console.error(`Zoho sign in failed: ${j.error || r.status}.${hint}`);
    process.exit(1);
  }
  if (!refresh && j.refresh_token) { saveToEnv('ZOHO_REFRESH_TOKEN', j.refresh_token); saveToEnv('ZOHO_GRANT_CODE', ''); console.log('OK    Signed in. Refresh token saved in .env (the grant code is cleared; it works only once).'); }
  else console.log('OK    Signed in.');
  return j.access_token;
}

async function get(at: string, url: string) {
  const r = await fetch(url, { headers: { Authorization: `Zoho-oauthtoken ${at}` } });
  const text = await r.text();
  let j: Record<string, unknown> = {};
  try { j = JSON.parse(text); } catch { /* keep the text for the error */ }
  if (!r.ok) { console.error(`GET ${url.replace(learn, '')} answered ${r.status}: ${text.slice(0, 300)}`); process.exit(1); }
  return j;
}

type Course = Record<string, unknown> & { id?: string; name?: string; url?: string; status?: string; lessonCount?: string; learnerCount?: string; createdTime?: string };

const at = await token();
const all: Course[] = [];
for (let page = 0; page < 100; page++) {
  const j = await get(at, `${learn}/learn/api/v1/portal/${encodeURIComponent(portal)}/course?view=all&limit=99&pageIndex=${page}&sortBy=alpha&isAsc=true`);
  const data = ((j.data ?? j.DATA) as Course[] | undefined) ?? [];
  all.push(...data);
  if (data.length < 99) break;
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'courses.json'), JSON.stringify(all, null, 2));
const when = (t?: string) => (t && /^\d+$/.test(t) ? new Date(Number(t)).toISOString().slice(0, 10) : t ?? '');
console.log(`OK    ${all.length} course${all.length === 1 ? '' : 's'} in portal "${portal}". Saved to .data/zoho/courses.json\n`);
console.log('| # | Course | URL | Status | Lessons | Learners | Created |');
console.log('|---|---|---|---|---|---|---|');
all.forEach((c, i) => console.log(`| ${i + 1} | ${c.name ?? ''} | ${c.url ?? ''} | ${c.status ?? ''} | ${c.lessonCount ?? ''} | ${c.learnerCount ?? ''} | ${when(c.createdTime)} |`));
