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
// - A Zoho quiz becomes a quiz step with its questions: from questions/<lesson id>.json (the list a course admin sees,
//   with the right answers marked) or, failing that, from an attempt saved with the lesson.
//   Right answers are known only from a graded attempt; a quiz without them comes in as a draft step whose right
//   answers an admin ticks in the course builder before publishing. Quizzes with no questions are listed as skipped.
// - A Zoho lesson named "Assignment ..." becomes an assignment step: learners hand in work and an admin reviews it.
// - Running it again updates the same courses (ids zoho-<Zoho id>). A course that is no longer a draft is left alone
//   unless --force is given, so edits made in the academy after publishing are not overwritten.
// --dry: read and convert everything, print the report, write nothing.
// --only <zoho course url>: import just that course (the folder name in .data/zoho/raw).
const target = (process.env.IMPORT_DATABASE_URL || '').trim();
const dry = process.argv.includes('--dry');
const force = process.argv.includes('--force');
const onlyAt = process.argv.indexOf('--only'); const only = onlyAt > 0 ? process.argv[onlyAt + 1] ?? '' : ''; // a Zoho course url (folder name) to import alone
if (!target && !dry) { console.error('Set IMPORT_DATABASE_URL to the database to import into (staging first). DATABASE_URL in .env is not used.'); process.exit(1); }
if (target) process.env.DATABASE_URL = target; // set before .env loads: values already set win
await import('../server/env.js');

const fs = await import('node:fs');
const path = await import('node:path');
const { htmlToLesson, decode } = await import('./zoho-html.js');
const { parseYouTube, youTubeLink } = await import('../shared/youtube.js');
const { LIMITS, rightOf, slugify } = await import('../shared/courses.js');
const { MEDIA_TYPES, mediaMarkup, safeFileName } = await import('../shared/media.js');
type Course = import('../shared/courses.js').Course;
type CourseLesson = import('../shared/courses.js').CourseLesson;
type CourseQuestion = import('../shared/courses.js').CourseQuestion;
type MediaRecord = import('../shared/media.js').MediaRecord;

const RAW = path.join(process.cwd(), '.data', 'zoho', 'raw');
const FILES = path.join(process.cwd(), '.data', 'zoho', 'files');
if (!fs.existsSync(RAW)) { console.error('Nothing to import: run npm run zoho:download first.'); process.exit(1); }

type Attempt = { questions?: { question?: { id?: string; title?: string; type?: string; answers?: { content?: string; order?: string }[] }; answers?: { type?: string; content?: string }[] }[] };
type Z = Record<string, unknown> & { id: string; url: string; name: string; type: string; lessons?: Z[]; description?: string; lessonMeta?: Record<string, string> };
type Item = Record<string, unknown> & { type: string; content?: string; url?: string; VIDEO_TYPE?: string; VIDEO_ID?: string; ATTACHMENT_ID?: string; FILE_NAME?: string; FILE_TYPE?: string; FILE_SIZE?: number; EXTENSION?: string };

/** A file Zoho holds that the lesson needs. */
interface Wanted { courseId: string; zid: string; name: string; type: string; size: number; ext: string }

const plainText = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 3).trimEnd()}...` : s);
// Builds quiz questions from the attempts saved with a Zoho quiz. Every attempt holds the questions and their options;
// a graded attempt also marks the right options (RIGHT_CHOICE), so right answers are collected across attempts.
// admin: the quiz's question list as a course admin sees it (questions/<lesson id>.json), with every option and the
// right ones marked. Read first; graded attempts fill in what it lacks.
const quizOf = (meta: Record<string, unknown> | undefined, admin?: { QUESTIONS?: NonNullable<NonNullable<Attempt['questions']>[number]['question'] & { answers?: { type?: string; content?: string; order?: string }[] }>[] }) => {
  const fromAdmin: Attempt[] = admin?.QUESTIONS?.some((q) => q.title) ? [{ questions: admin.QUESTIONS.map((q) => ({ question: q, answers: q.answers })) }] : [];
  const atts = [...fromAdmin, ...(Array.isArray(meta?.allAttemptsQuestions) ? meta!.allAttemptsQuestions : [])] as Attempt[];
  const byId = new Map<string, CourseQuestion>();
  const opt = (html: string | undefined) => cut(plainText(html ?? '') || '(a picture in Zoho)', LIMITS.option);
  for (const a of atts) for (const it of a.questions ?? []) {
    const q = it.question;
    if (!q?.id) continue;
    const options = [...(q.answers ?? [])].sort((x, y) => Number(x.order ?? 0) - Number(y.order ?? 0)).map((x) => opt(x.content)).slice(0, LIMITS.options);
    if (options.length < 2) continue;
    const multi = q.type === 'MULTIPLE_RESPONSE';
    const right = (it.answers ?? []).filter((x) => x.type === 'RIGHT_CHOICE').map((x) => options.indexOf(opt(x.content))).filter((x) => x >= 0);
    const old = byId.get(q.id);
    if (old && (old.multi ? old.answers?.length : old.answer >= 0)) continue; // already has its right answers
    const picks = [...new Set(right)].sort((x, y) => x - y);
    byId.set(q.id, multi
      ? { id: `q${q.id.slice(-12)}`, q: cut(plainText(q.title ?? ''), LIMITS.question), options, answer: picks[0] ?? -1, multi: true, answers: picks }
      : { id: `q${q.id.slice(-12)}`, q: cut(plainText(q.title ?? ''), LIMITS.question), options, answer: picks[0] ?? -1 });
  }
  const questions = [...byId.values()].filter((q) => q.q).slice(0, LIMITS.questions);
  const need = Number(meta?.passingScore);
  const passMark = questions.length && Number.isFinite(need) && need > 0 ? Math.min(100, Math.round((need / questions.length) * 100)) : 70;
  return { questions, passMark, unmarked: questions.filter((q) => rightOf(q).length === 0).length };
};
// "Assignment 1", "Assignment - 2", "Data Management - Assignment - 2", "Assignment: SOQL..." but not the Salesforce topic "Assignment Rules".
const isAssignment = (name: string) => /^assignment\b(?!\s+rules)/i.test(name.trim()) || /-\s*assignment\b/i.test(name);
const label = (s: string) => s.replace(/[[\]\n]/g, ' ').replace(/\.[a-z0-9]{2,5}$/i, '').trim();

const report: { course: string; lessons: number; videos: number; files: number; quizzes: string[]; empty: string[]; images: number; quizSteps: number; unmarked: string[]; assignments: number }[] = [];
const built: { course: Course; files: Wanted[]; banner: string | null }[] = [];

for (const dir of fs.readdirSync(RAW).sort().filter((d) => !only || d === only)) {
  const file = path.join(RAW, dir, 'course.json');
  if (!fs.existsSync(file)) continue;
  const z = JSON.parse(fs.readFileSync(file, 'utf8')) as Z;
  const courseId = `zoho-${z.id}`;
  const lessons: CourseLesson[] = [];
  const files: Wanted[] = [];
  const r = { course: z.name, lessons: 0, videos: 0, files: 0, quizzes: [] as string[], empty: [] as string[], images: 0, quizSteps: 0, unmarked: [] as string[], assignments: 0 };

  const leaves: { l: Z; chapter: string | null }[] = [];
  const walk = (ns: Z[] = [], chapter: string | null) => { for (const n of ns) { if (n.type === 'CHAPTER') walk(n.lessons, n.name.trim()); else leaves.push({ l: n, chapter }); } };
  walk(z.lessons, null);

  for (const { l: outline, chapter } of leaves) {
    const title = cut(chapter && chapter.toLowerCase() !== outline.name.trim().toLowerCase() ? `${chapter}: ${outline.name.trim()}` : outline.name.trim(), LIMITS.lessonTitle);
    const saved = path.join(RAW, dir, 'lessons', `${outline.id}.json`);
    if (outline.type === 'QUIZ') {
      const adminFile = path.join(RAW, dir, 'questions', `${outline.id}.json`);
      const admin = fs.existsSync(adminFile) ? JSON.parse(fs.readFileSync(adminFile, 'utf8')) : undefined;
      const qz = fs.existsSync(saved) || admin ? quizOf(fs.existsSync(saved) ? (JSON.parse(fs.readFileSync(saved, 'utf8')) as Z).lessonMeta : undefined, admin) : null;
      if (!qz?.questions.length) { r.quizzes.push(title); continue; }
      lessons.push({ id: `z${outline.id}`, title, body: '', kind: 'quiz', questions: qz.questions, passMark: qz.passMark });
      r.quizSteps++;
      if (qz.unmarked) r.unmarked.push(`${title} (${qz.unmarked} of ${qz.questions.length} without a right answer)`);
      continue;
    }
    if (outline.type === 'ASSIGNMENT' && !fs.existsSync(saved)) { lessons.push({ id: `z${outline.id}`, title, body: 'Hand in your work for this assignment.', kind: 'assignment' }); r.assignments++; continue; }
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
          // Pictures pasted into Zoho text are Zoho links that need a Zoho sign in. When the picture was saved as
          // .data/zoho/files/pic<id>.<ext> (downloaded with a signed-in browser), it is uploaded and shown in place.
          parts.push(text.replace(/\u0000img(\d+)/g, (_, n: string) => {
            const pid = /\/image\/[A-Z]+\/(\d+)/.exec(images[Number(n)] ?? '')?.[1];
            const hit = pid && fs.existsSync(FILES) ? fs.readdirSync(FILES).find((f) => f.startsWith(`pic${pid}.`)) : undefined;
            const ext = hit?.split('.').pop() ?? '';
            const type = ({ png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' } as Record<string, string>)[ext];
            if (!pid || !hit || !type) { r.images++; return '(A picture from the Zoho lesson is not shown here yet.)'; }
            const w: Wanted = { courseId, zid: `pic${pid}`, name: `${label(String(l.name))}.${ext}`, type, size: fs.statSync(path.join(FILES, hit)).size, ext };
            files.push(w);
            return `\n\n${mediaMarkup({ id: `zoho-pic${pid}`, kind: 'image', name: w.name })}\n\n`;
          }));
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
    if (outline.type === 'ASSIGNMENT' || isAssignment(outline.name)) {
      lessons.push({ id: `z${outline.id}`, title, body: body.trim() || 'Hand in your work for this assignment.', kind: 'assignment' });
      r.assignments++;
      continue;
    }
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
        // A banner on Zoho's own address needs a sign in; a copy saved as .data/zoho/files/banner<zid>.<ext> is used instead.
        const saved = fs.existsSync(FILES) ? fs.readdirSync(FILES).find((f) => f.startsWith(`banner${zid}.`)) : undefined;
        const savedType = saved ? ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' } as Record<string, string>)[saved.split('.').pop()!] : undefined;
        const r = saved ? null : await fetch(banner);
        const type = savedType ?? (r?.headers.get('content-type') || '').split(';')[0]!.trim();
        if ((saved || r?.ok) && MEDIA_TYPES[type] === 'image') {
          const buf = saved ? fs.readFileSync(path.join(FILES, saved)) : Buffer.from(await r!.arrayBuffer());
          const m: MediaRecord = { id, courseId: course.id, key: `courses/${course.id}/${id}/banner.${type.split('/')[1]}`, name: `Zoho banner.${type.split('/')[1]}`, type, size: buf.length, kind: 'image', status: 'ready', by: owner.id, at: Date.now() };
          const put = await fetch(await storage.uploadUrl(m.key, m.type), { method: 'PUT', headers: { 'Content-Type': m.type }, body: buf });
          if (put.ok) { await store.putMedia(m); course.cover = id; await store.putCourse(course); }
        }
      } catch (e) { console.error(`      the banner of ${course.title} was not copied: ${(e as Error).message}`); }
    }
    console.log(`OK    ${course.title}: ${course.body!.lessons.length} lessons, ${copied} of ${files.length} files in storage (/#/courses/${course.slug})`);
  }
}

console.log('\n| Course | Steps | Quizzes | Assignments | YouTube | Zoho files | Quizzes skipped (no questions) | Empty |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of report) console.log(`| ${r.course} | ${r.lessons} | ${r.quizSteps} | ${r.assignments} | ${r.videos} | ${r.files} | ${r.quizzes.length} | ${r.empty.length} |`);
const unmarked = report.flatMap((r) => r.unmarked.map((e) => `${r.course} / ${e}`));
if (unmarked.length) { console.log('\nQuizzes that need right answers ticked in the course builder before publishing:'); for (const e of unmarked) console.log(`  ${e}`); }
const empty = report.flatMap((r) => r.empty.map((e) => `${r.course} / ${e}`));
if (empty.length) { console.log('\nLessons with no content:'); for (const e of empty) console.log(`  ${e}`); }
const pics = report.reduce((n, r) => n + r.images, 0);
if (pics) console.log(`\n${pics} picture(s) inside Zoho text are not copied yet (save them as .data/zoho/files/pic<id>.<ext> first).`);
