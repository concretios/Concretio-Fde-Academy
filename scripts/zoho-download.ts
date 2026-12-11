// Read only: downloads every course in Zoho Learn with each lesson's full content, as Zoho sends it, to
// .data/zoho/raw/<course-url>/. A complete local copy, made before the Zoho plan ends; zoho:import reads it.
//
//   npm run zoho:download
//
// Zoho shows a lesson's content only to someone enrolled in the course, so the signed-in admin must enroll first.
// Settings: the same as zoho:courses (see "Zoho Learn export" in .env.example). Nothing is changed in Zoho.
import '../server/env.js';
import fs from 'node:fs';
import path from 'node:path';

const e = process.env;
const dc = (e.ZOHO_DC || 'com').trim();
const learn = `https://learn.zoho.${dc}`;
const portal = (e.ZOHO_PORTAL || 'concretio').trim();
const api = `${learn}/learn/api/v1/portal/${encodeURIComponent(portal)}`;
const root = path.join(process.cwd(), '.data', 'zoho', 'raw');

async function token(): Promise<string> {
  const params = { grant_type: 'refresh_token', refresh_token: e.ZOHO_REFRESH_TOKEN || '', client_id: e.ZOHO_CLIENT_ID || '', client_secret: e.ZOHO_CLIENT_SECRET || '' };
  if (!params.refresh_token) { console.error('Missing ZOHO_REFRESH_TOKEN in .env. Run npm run zoho:auth first.'); process.exit(1); }
  const r = await fetch(`https://accounts.zoho.${dc}/oauth/v2/token`, { method: 'POST', body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({})) as Record<string, string>;
  if (!j.access_token) { console.error(`Zoho sign in failed: ${j.error || r.status}`); process.exit(1); }
  return j.access_token;
}

let at = await token();
let gotAt = Date.now();
async function get(url: string): Promise<Record<string, unknown>> {
  if (Date.now() - gotAt > 45 * 60_000) { at = await token(); gotAt = Date.now(); } // tokens last an hour
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(url, { headers: { Authorization: `Zoho-oauthtoken ${at}` } });
    const text = await r.text();
    let j: Record<string, unknown> = {};
    try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (r.status === 429 || r.status >= 500) {
      if (attempt >= 5) throw new Error(`GET ${url.replace(api, '')} answered ${r.status} five times`);
      await new Promise((ok) => setTimeout(ok, 2000 * attempt));
      continue;
    }
    if (r.status !== 200 || (j.STATUS !== 'OK' && !j.data)) throw new Error(`GET ${url.replace(api, '')} answered ${r.status}: ${text.slice(0, 200)}`);
    return j;
  }
}

type Node = Record<string, unknown> & { id: string; url: string; name: string; type: string; lessons?: Node[] };

const list: Node[] = [];
for (let page = 0; page < 100; page++) {
  const j = await get(`${api}/course?view=all&limit=99&pageIndex=${page}&sortBy=alpha&isAsc=true`);
  const data = ((j.data ?? j.DATA) as Node[] | undefined) ?? [];
  list.push(...data);
  if (data.length < 99) break;
}

const problems: string[] = [];
let lessonsSaved = 0;
for (const c of list) {
  const dir = path.join(root, c.url);
  fs.mkdirSync(path.join(dir, 'lessons'), { recursive: true });
  const full = (await get(`${api}/course?course.url=${encodeURIComponent(c.url)}`)).DATA as Node;
  fs.writeFileSync(path.join(dir, 'course.json'), JSON.stringify(full, null, 2));
  // Chapters hold lessons; a lesson can also sit at the top level.
  const leaves: Node[] = [];
  const walk = (ns: Node[] = []) => { for (const n of ns) { if (n.type === 'CHAPTER') walk(n.lessons); else leaves.push(n); } };
  walk(full.lessons);
  let saved = 0;
  for (const l of leaves) {
    try {
      const j = await get(`${api}/course/${full.id}/lesson/${l.id}?lesson.url=${encodeURIComponent(l.url)}&course.url=${encodeURIComponent(c.url)}`);
      fs.writeFileSync(path.join(dir, 'lessons', `${l.id}.json`), JSON.stringify(j.DATA, null, 2));
      saved++;
    } catch (err) { problems.push(`${c.name} / ${l.name}: ${(err as Error).message}`); }
  }
  lessonsSaved += saved;
  console.log(`OK    ${c.name}: ${saved} of ${leaves.length} lessons`);
}
console.log(`\nSaved ${list.length} courses and ${lessonsSaved} lessons to .data/zoho/raw`);

// Files uploaded to Zoho lessons (videos, pictures, documents) to .data/zoho/files/<attachment id>.<ext>, for
// zoho:import. Zoho serves them at .../course/<course id>/lesson/<lesson id>/file/<attachment id>. A file already
// saved with the right size is skipped, so a second run only fetches what is missing.
const filesDir = path.join(process.cwd(), '.data', 'zoho', 'files');
fs.mkdirSync(filesDir, { recursive: true });
let fetched = 0, kept = 0, bytes = 0;
for (const c of list) {
  const dir = path.join(root, c.url, 'lessons');
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    const l = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Node & { courseId: string; lessonMeta?: { blocks?: string } };
    for (const b of JSON.parse(l.lessonMeta?.blocks || '[]') as { items?: Record<string, unknown>[] }[]) {
      for (const it of b.items ?? []) {
        if (typeof it.content === 'string' || it.VIDEO_TYPE === 'YOUTUBE') continue;
        const id = String(it.VIDEO_ID ?? it.ATTACHMENT_ID ?? '');
        if (!/^\d+$/.test(id)) continue;
        const ext = String(it.EXTENSION ?? 'bin').replace(/[^\w]/g, '') || 'bin';
        const out = path.join(filesDir, `${id}.${ext}`);
        const want = Number(it.FILE_SIZE ?? 0);
        if (fs.existsSync(out) && (!want || fs.statSync(out).size === want)) { kept++; continue; }
        if (Date.now() - gotAt > 45 * 60_000) { at = await token(); gotAt = Date.now(); }
        const r = await fetch(`${api}/course/${l.courseId}/lesson/${l.id}/file/${id}`, { headers: { Authorization: `Zoho-oauthtoken ${at}` } });
        const type = r.headers.get('content-type') || '';
        if (r.status !== 200 || type.includes('json')) { problems.push(`${c.name} / ${l.name} / ${it.FILE_NAME}: file answered ${r.status} ${type}`); continue; }
        const buf = Buffer.from(await r.arrayBuffer());
        if (want && buf.length !== want) { problems.push(`${c.name} / ${l.name} / ${it.FILE_NAME}: got ${buf.length} bytes, expected ${want}`); continue; }
        fs.writeFileSync(out, buf);
        fetched++; bytes += buf.length;
        console.log(`OK    ${it.FILE_NAME} (${(buf.length / 1e6).toFixed(1)} MB)`);
      }
    }
  }
}
console.log(`\nFiles: ${fetched} downloaded (${(bytes / 1e6).toFixed(0)} MB), ${kept} already saved, in .data/zoho/files`);
if (problems.length) { console.log(`\n${problems.length} problem(s):`); for (const p of problems) console.log(`  ${p}`); process.exitCode = 1; }
