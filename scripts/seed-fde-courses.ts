// Adds the Claude AI FDE and Salesforce FDE programs as courses, or refreshes them.
//   npm run seed:fde-courses                      add what is missing; never touches a course an admin already has
//   npm run seed:fde-courses -- --refresh         rewrite their lessons and final from the program content (keeps reviewer, cover, access)
//   --only <slug prefix>                           touch only the courses whose slug starts with it, e.g. --refresh --only salesforce
//   REVIEWER_EMAIL=name@concret.io npm run seed:fde-courses     make this person the reviewer of all four (the Claude course and the three Salesforce levels)
// The old single Salesforce course, if it exists, is archived: its three levels are now courses of their own.
// Uses the same storage as the server (DATABASE_URL, else .data/db.json). Published courses show in every catalog.
import '../server/env.js';
import { randomUUID } from 'node:crypto';
import { LIMITS, modulesIn, publishProblem, validateCourseInput, type Course, type CourseLesson } from '../shared/courses.js';
import { SALESFORCE_LEGACY_SLUG, claudeFdeCourse, salesforceFdeCourses } from '../server/programCourses.js';
import { getStore } from '../server/store.js';

const refresh = process.argv.includes('--refresh');
const onlyAt = process.argv.indexOf('--only');
const only = onlyAt >= 0 ? (process.argv[onlyAt + 1] || '') : '';
const store = await getStore();
const reviewerEmail = (process.env.REVIEWER_EMAIL || '').trim().toLowerCase();
const reviewer = reviewerEmail ? (await store.listAll()).map((r) => r.user).find((u) => u.email.toLowerCase() === reviewerEmail) : undefined;
if (reviewerEmail && !reviewer) { console.error(`No member has the email ${reviewerEmail}. Ask them to sign in once first.`); process.exit(1); }

const shortId = () => randomUUID().replace(/-/g, '').slice(0, 8);
for (const p of [claudeFdeCourse(), ...salesforceFdeCourses()]) {
  if (only && !p.slug.startsWith(only)) continue;
  const v = validateCourseInput({ title: p.title, summary: p.summary, body: p.body }, shortId);
  if (!v.ok) { console.error(`${p.slug}: ${v.error}`); process.exit(1); }
  const steps = v.value.body.lessons;
  const now = Date.now();
  const had = await store.getCourseBySlug(p.slug);
  if (had && !refresh) { console.log(`${p.slug}: already there (${had.body?.lessons.length} steps). Use --refresh to rewrite it.`); continue; }
  const c: Course = had
    ? { ...had, ...v.value, reviewerId: reviewer?.id ?? had.reviewerId ?? null, updatedAt: now }
    : { id: randomUUID(), slug: p.slug, ...v.value, status: 'published', access: 'everyone', reviewerId: reviewer?.id ?? null, createdBy: null, createdAt: now, updatedAt: now, publishedAt: now };
  const bad = publishProblem(c);
  if (bad) c.status = 'draft';
  // Steps that belong to a shared module (the Salesforce final assignment guide) are saved to the module as well, the way the course builder does it.
  for (const m of modulesIn(steps)) {
    const old = await store.getModule(m.id);
    const shown = m.lessons.map(({ section: _s, moduleId: _m, link: _l, partial: _p, only: _o, ...rest }) => rest as CourseLesson);
    await store.putModule({ id: m.id, title: m.title.trim() || old?.title || 'Module', lessons: shown, createdBy: old?.createdBy ?? null, createdAt: old?.createdAt ?? now, updatedAt: now });
  }
  await store.putCourse(c);
  const kinds = (k: string) => steps.filter((l) => (l.kind ?? 'lesson') === k).length;
  console.log(`${p.slug}: ${had ? 'refreshed' : 'created'} as ${c.status}${bad ? ` (${bad})` : ''}. ${kinds('lesson')} lessons, ${kinds('quiz')} quizzes, ${kinds('assignment')} assignments, final quiz of ${v.value.body.quiz.length}, final assessment "${v.value.body.final?.title}". Largest lesson ${Math.max(...steps.map((l) => l.body.length))} of ${LIMITS.lessonBody} characters.`);
}
// The first version of the Salesforce program was one course. Now that each level is a course, retire it (archived, not
// deleted, so anyone who started it keeps their progress and can still open it by link).
const legacy = await store.getCourseBySlug(SALESFORCE_LEGACY_SLUG);
if (legacy && legacy.status !== 'archived') {
  await store.putCourse({ ...legacy, status: 'archived', updatedAt: Date.now() });
  console.log(`${SALESFORCE_LEGACY_SLUG}: the single Salesforce course is archived. The three level courses replace it.`);
}
process.exit(0);
