// Puts the Zoho Learn courses saved by zoho:download (.data/zoho/raw) into an academy database, as draft courses.
//
//   IMPORT_DATABASE_URL=<postgres url> ZOHO_IMPORT_OWNER=<email> npm run zoho:import [-- --dry] [-- --force]
//
// - IMPORT_DATABASE_URL is required and is the only database written to; DATABASE_URL in .env is never used, so an
//   import cannot land on the wrong branch by accident. Run it on staging first.
// - ZOHO_IMPORT_OWNER: the email of the person shown as each course's author. They must have signed in once.
// - Each Zoho lesson becomes one lesson; a lesson inside a chapter is titled "Chapter: Lesson". YouTube videos stay in
//   place in the text. Zoho uploaded videos, pictures and documents are copied to storage (AWS_* and MEDIA_BUCKET in
//   .env) when their file is in .data/zoho/files/<attachment id>.<ext>; until then they are listed as missing.
// - Zoho quizzes are listed as skipped: their questions are not in the download.
// - Running it again updates the same courses (ids zoho-<Zoho id>). A course that is no longer a draft is left alone
//   unless --force is given, so edits made in the academy after publishing are not overwritten.
// --dry: read and convert everything, print the report, write nothing.
const target = (process.env.IMPORT_DATABASE_URL || '').trim();
const dry = process.argv.includes('--dry');
const force = process.argv.includes('--force');
if (!target && !dry) { console.error('Set IMPORT_DATABASE_URL to the database to import into (staging first). DATABASE_URL in .env is not used.'); process.exit(1); }
if (target) process.env.DATABASE_URL = target; // set before .env loads: values already set win
await import('../server/env.js');

const fs = await import('node:fs');
const path = await import('node:path');
const { htmlToLesson, decode } = await import('./zoho-html.js');
const { parseYouTube, youTubeLink } = await import('../shared/youtube.js');
const { LIMITS, slugify } = await import('../shared/courses.js');
const { MEDIA_TYPES, mediaMarkup, safeFileName } = await import('../shared/media.js');
type Course = import('../shared/courses.js').Course;
type CourseLesson = import('../shared/courses.js').CourseLesson;
type MediaRecord = import('../shared/media.js').MediaRecord;

const RAW = path.join(process.cwd(), '.data', 'zoho', 'raw');
const FILES = path.join(process.cwd(), '.data', 'zoho', 'files');
if (!fs.existsSync(RAW)) { console.error('Nothing to import: run npm run zoho:download first.'); process.exit(1); }

type Z = Record<string, unknown> & { id: string; url: string; name: string; type: string; lessons?: Z[]; description?: string; lessonMeta?: Record<string, string> };
type Item = Record<string, unknown> & { type: string; content?: string; url?: string; VIDEO_TYPE?: string; VIDEO_ID?: string; ATTACHMENT_ID?: string; FILE_NAME?: string; FILE_TYPE?: string; FILE_SIZE?: number; EXTENSION?: string };

/** A file Zoho holds that the lesson needs. */
interface Wanted { courseId: string; zid: string; name: string; type: string; size: number; ext: string }

const plainText = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3).trimEnd()}...` : s);
const label = (s: string) => s.replace(/[[\]\n]/g, ' ').replace(/\.[a-z0-9]{2,5}$/i, '').trim();

const report: { course: string; lessons: number; videos: number; files: number; quizzes: string[]; empty: string[]; images: number }[] = [];
const built: { course: Course; files: Wanted[]; banner: string | null }[] = [];

for (const dir of fs.readdirSync(RAW).sort()) {
  const file = path.join(RAW, dir, 'course.json');
  if (!fs.existsSync(file)) continue;
  const z = JSON.parse(fs.readFileSync(file, 'utf8')) as Z;
  const courseId = `zoho-${z.id}`;
  const lessons: CourseLesson[] = [];
  const files: Wanted[] = [];
  const r = { course: z.name, lessons: 0, videos: 0, files: 0, quizzes: [] as string[], empty: [] as string[], images: 0 };

  const leaves: { l: Z; chapter: string | null }[] = [];
  const walk = (ns: Z[] = [], chapter: string | null) => { for (const n of ns) { if (n.type === 'CHAPTER') walk(n.lessons, n.name.trim()); else leaves.push({ l: n, chapter }); } };
  walk(z.lessons, null);

  for (const { l: outline, chapter } of leaves) {
    const title = cut(chapter && chapter.toLowerCase() !== outline.name.trim().toLowerCase() ? `${chapter}: ${outline.name.trim()}` : outline.name.trim(), LIMITS.lessonTitle);
    if (outline.type === 'QUIZ' || outline.type === 'ASSIGNMENT') { r.quizzes.push(title); continue; }
    const saved = path.join(RAW, dir, 'lessons', `${outline.id}.json`);
    if (!fs.existsSync(saved)) { r.empty.push(`${title} (not downloaded)`); continue; }
    const l = JSON.parse(fs.readFileSync(saved, 'utf8')) as Z;
    const parts: string[] = [];
    const attach = (it: Item, idField: 'VIDEO_ID' | 'ATTACHMENT_ID') => {
      const zid = String(it[idField] ?? '');
      const type = String(it.FILE_TYPE ?? '');
      if (!zid || !MEDIA_TYPES[type]) { parts.push(`(A file from Zoho, ${it.FILE_NAME ?? 'unnamed'}, could not be brought over.)`); return; }
      const w: Wanted = { courseId, zid, name: String(it.FILE_NAME ?? `file.${it.EXTENSION ?? 'bin'}`), type, size: Number(it.FILE_SIZE ?? 0), ext: String(it.EXTENSION ?? '') };
      files.push(w);
      parts.push(mediaMarkup({ id: `zoho-${zid}`, kind: MEDIA_TYPES[type]!, name: w.name }));
    };
    const blocks = JSON.parse(l.lessonMeta?.blocks || '[]') as { layout: string; items?: Item[] }[];
    for (const b of blocks) {
      for (const it of b.items ?? []) {
        if (typeof it.content === 'string') { // text, in Paragraph or centered items
          const { text, images } = htmlToLesson(it.content ?? '');
          r.images += images.length;
          // Pictures pasted into Zoho text are Zoho links that need a Zoho sign in; they cannot be shown here yet.
          parts.push(text.replace(/\u0000img\d+/g, '(A picture from the Zoho lesson is not shown here yet.)'));
        } else if (it.VIDEO_TYPE === 'YOUTUBE' || (typeof it.url === 'string' && parseYouTube(it.url))) {
          const v = parseYouTube(String(it.url ?? it.VIDEO_ID ?? ''));
          const name = /title="([^"]*)"/.exec(String(it.embedHtml ?? ''))?.[1];
          if (v) { parts.push(`!video[${label(decode(name ?? 'Video'))}](${youTubeLink(v)})`); r.videos++; }
        } else if (it.VIDEO_ID && it.FILE_TYPE) attach(it, 'VIDEO_ID');
        else if (it.ATTACHMENT_ID) attach(it, 'ATTACHMENT_ID');
      }
    }
    let body = parts.filter((p) => p.trim()).join('\n\n');
    if (body.length > LIMITS.lessonBody) body = `${body.slice(0, LIMITS.lessonBody - 60)}\n\n(The rest of this lesson was too long to bring over.)`;
    if (!body.trim()) r.empty.push(title);
    lessons.push({ id: `z${outline.id}`, title, body });
  }

  r.lessons = lessons.length;
  r.files = files.length;
  report.push(r);
  if (lessons.length === 0) continue; // nothing to learn from (Code Scanning has no lessons)
  if (lessons.length > LIMITS.lessons) { console.error(`${z.name} has ${lessons.length} lessons; the academy allows ${LIMITS.lessons}.`); process.exit(1); }
  const now = Date.now();
  built.push({
    files, banner: typeof z.bannerUrl === 'string' && /^https:\/\//.test(z.bannerUrl) ? z.bannerUrl : null,
    course: {
      id: courseId, slug: slugify(z.url || z.name) || courseId, title: cut(z.name.trim(), LIMITS.title),
      summary: cut(plainText(String(z.description ?? '')), LIMITS.summary), status: 'draft', access: 'everyone',
      body: { lessons, quiz: [], passMark: 70 }, createdBy: null, createdAt: now, updatedAt: now, publishedAt: null,
    },
  });
}

// Which saved files exist locally, ready to copy to storage.
const localFile = (w: Wanted) => {
  if (!fs.existsSync(FILES)) return null;
  const hit = fs.readdirSync(FILES).find((f) => f.startsWith(`${w.zid}.`));
  return hit ? path.join(FILES, hit) : null;
};

if (!dry) {
  const { getStore } = await import('../server/store.js');
  const { s3Storage } = await import('../server/media.js');
  const store = await getStore();
  const ownerEmail = (process.env.ZOHO_IMPORT_OWNER || '').trim().toLowerCase();
  const owner = ownerEmail ? await store.findByEmail(ownerEmail) : null;
  if (!owner) { console.error(`Set ZOHO_IMPORT_OWNER to the email of someone who has signed in to this academy${ownerEmail ? ` (no one with ${ownerEmail} here)` : ''}.`); process.exit(1); }
  const storage = s3Storage();
  console.log(`Importing into ${new URL(target).host} as ${owner.name}${storage ? '' : ' (storage is not set up: files stay missing)'}\n`);

  for (const { course, files, banner } of built) {
    const old = await store.getCourse(course.id);
    if (old && old.status !== 'draft' && !force) { console.log(`SKIP  ${course.title}: it is ${old.status} here; --force replaces it`); continue; }
    const clash = await store.getCourseBySlug(course.slug);
    if (clash && clash.id !== course.id) course.slug = `${course.slug}-zoho`.slice(0, 60);
    course.createdBy = owner.id;
    course.cover = old?.cover ?? null; // a cover chosen in the academy is kept
    if (old) { course.createdAt = old.createdAt; course.status = old.status; course.publishedAt = old.publishedAt; course.access = old.access; course.body!.quiz = old.body?.quiz ?? []; course.body!.passMark = old.body?.passMark ?? 70; }
    await store.putCourse(course);

    let copied = 0;
    for (const w of files) {
      const id = `zoho-${w.zid}`;
      const have = await store.getMedia(id);
      if (have?.status === 'ready') { copied++; continue; }
      const local = localFile(w);
      if (!local || !storage) continue;
      const kind = MEDIA_TYPES[w.type]!;
      const m: MediaRecord = { id, courseId: course.id, key: `courses/${course.id}/${id}/${safeFileName(w.name)}`, name: w.name, type: w.type, size: fs.statSync(local).size, kind, status: 'pending', by: owner.id, at: Date.now() };
      // A dropped connection is tried again; a file that still fails is reported and the next run picks it up.
      let problem = '';
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const put = await fetch(await storage.uploadUrl(m.key, m.type), { method: 'PUT', headers: { 'Content-Type': m.type }, body: fs.readFileSync(local) });
          problem = put.ok ? '' : `storage answered ${put.status}`;
        } catch (e) { problem = (e as Error).message; }
        if (!problem) break;
        await new Promise((ok) => setTimeout(ok, 3000 * attempt));
      }
      if (problem) { console.error(`      upload of ${w.name} failed: ${problem}`); continue; }
      process.stdout.write('.');
      await store.putMedia({ ...m, status: 'ready' });
      copied++;
    }
    // Zoho's course banner becomes the cover, unless the course already has one. Banners are public images.
    if (!course.cover && banner && storage) {
      try {
        const zid = course.id.replace(/^zoho-/, '');
        const id = `zoho-banner-${zid}`;
        const r = await fetch(banner);
        const type = (r.headers.get('content-type') || '').split(';')[0]!.trim();
        if (r.ok && MEDIA_TYPES[type] === 'image') {
          const buf = Buffer.from(await r.arrayBuffer());
          const m: MediaRecord = { id, courseId: course.id, key: `courses/${course.id}/${id}/banner.${type.split('/')[1]}`, name: `Zoho banner.${type.split('/')[1]}`, type, size: buf.length, kind: 'image', status: 'ready', by: owner.id, at: Date.now() };
          const put = await fetch(await storage.uploadUrl(m.key, m.type), { method: 'PUT', headers: { 'Content-Type': m.type }, body: buf });
          if (put.ok) { await store.putMedia(m); course.cover = id; await store.putCourse(course); }
        }
      } catch (e) { console.error(`      the banner of ${course.title} was not copied: ${(e as Error).message}`); }
    }
    console.log(`OK    ${course.title}: ${course.body!.lessons.length} lessons, ${copied} of ${files.length} files in storage (/#/courses/${course.slug})`);
  }
}

console.log('\n| Course | Lessons | YouTube | Zoho files | Quizzes skipped | Empty |');
console.log('|---|---|---|---|---|---|');
for (const r of report) console.log(`| ${r.course} | ${r.lessons} | ${r.videos} | ${r.files} | ${r.quizzes.length} | ${r.empty.length} |`);
const empty = report.flatMap((r) => r.empty.map((e) => `${r.course} / ${e}`));
if (empty.length) { console.log('\nLessons with no content:'); for (const e of empty) console.log(`  ${e}`); }
const pics = report.reduce((n, r) => n + r.images, 0);
if (pics) console.log(`\n${pics} picture(s) inside Zoho text are not copied yet (they need a Zoho download).`);
