// Demo data for a developer machine or a staging copy: sample admin, managers, teams, learners, course progress and
// quiz results, so the learner, manager and admin dashboards have something real to show.
//
//   npm run seed:demo                       local JSON file store (.data/db.json, or DATA_FILE)
//   DATABASE_URL=postgres://...localhost... npm run seed:demo
//   DATABASE_URL=<staging url> npm run seed:demo -- --allow-remote
//
// - Never runs when NODE_ENV=production or on a hosted platform; a non-local database needs --allow-remote.
// - Safe to run again: the same people are updated in place, nothing is duplicated, nobody else is touched.
// - Every demo person signs in with the password printed at the end. Their emails use example.com, so they can never
//   be a real person.
// - With the file store, stop the API server first (or restart it after): it reads the file only when it starts.
import '../server/env.js'; // reads .env when there is one; the guard below still refuses a remote DATABASE_URL
import bcrypt from 'bcryptjs';
import { seedRefusal } from './seed-guard';

const why = seedRefusal(process.env, process.argv.slice(2));
if (why) { console.error(`Refusing to seed demo data: ${why}`); process.exit(2); }

const { getStore } = await import('../server/store.js');
const { emptyProgress } = await import('../shared/progress.js');
const { validateCourseInput } = await import('../shared/courses.js');
type ProgressData = import('../shared/progress.js').ProgressData;
type Role = import('../server/store.js').Role;
type Course = import('../shared/courses.js').Course;
type LearnEvent = import('../shared/insights.js').LearnEvent;

const DAY = 86_400_000;
const NOW = Date.now();
const PASSWORD = 'demo-password-1';
const DEMO_COURSE_ID = 'demo-security';

interface Person {
  key: string; name: string; role: Role; manager?: string; joined: number /* days ago */; active: number | null /* days ago, null = never */;
  weak?: boolean /* lower quiz scores */;
  onboarding?: { lessons: number; quiz?: 'pass' | 'fail' }; security?: { lessons: number; quiz?: 'pass' | 'fail' }; disabled?: boolean;
}

// Three teams and a few people without a manager. Names are invented.
const PEOPLE: Person[] = [
  { key: 'dana.mehta', name: 'Dana Mehta', role: 'admin', joined: 120, active: 0, onboarding: { lessons: 5, quiz: 'pass' } },
  { key: 'arjun.rao', name: 'Arjun Rao', role: 'manager', joined: 110, active: 1, onboarding: { lessons: 5, quiz: 'pass' } },
  { key: 'priya.nair', name: 'Priya Nair', role: 'manager', joined: 95, active: 2, onboarding: { lessons: 5, quiz: 'pass' }, security: { lessons: 3, quiz: 'pass' } },
  { key: 'kabir.singh', name: 'Kabir Singh', role: 'manager', joined: 80, active: 0, onboarding: { lessons: 5, quiz: 'pass' } },
  // Arjun: Salesforce delivery
  { key: 'meera.iyer', name: 'Meera Iyer', role: 'learner', manager: 'arjun.rao', joined: 70, active: 0, onboarding: { lessons: 5, quiz: 'pass' }, security: { lessons: 3, quiz: 'pass' } },
  { key: 'rohan.das', name: 'Rohan Das', role: 'learner', manager: 'arjun.rao', joined: 64, active: 3, onboarding: { lessons: 5, quiz: 'pass' } },
  { key: 'sana.khan', name: 'Sana Khan', role: 'learner', manager: 'arjun.rao', joined: 60, active: 12, weak: true, onboarding: { lessons: 5, quiz: 'pass' }, security: { lessons: 1 } },
  { key: 'vikram.joshi', name: 'Vikram Joshi', role: 'learner', manager: 'arjun.rao', joined: 90, active: 1, onboarding: { lessons: 5, quiz: 'pass' }, security: { lessons: 3, quiz: 'pass' } },
  { key: 'ananya.gupta', name: 'Ananya Gupta', role: 'learner', manager: 'arjun.rao', joined: 20, active: 4, onboarding: { lessons: 5, quiz: 'pass' } },
  // Priya: AI products
  { key: 'ishaan.verma', name: 'Ishaan Verma', role: 'learner', manager: 'priya.nair', joined: 55, active: 0, onboarding: { lessons: 5, quiz: 'pass' }, security: { lessons: 2 } },
  { key: 'neha.kulkarni', name: 'Neha Kulkarni', role: 'learner', manager: 'priya.nair', joined: 40, active: 2, weak: true, onboarding: { lessons: 5, quiz: 'fail' } },
  { key: 'aditya.menon', name: 'Aditya Menon', role: 'learner', manager: 'priya.nair', joined: 35, active: 0, onboarding: { lessons: 5, quiz: 'pass' } },
  { key: 'fatima.sheikh', name: 'Fatima Sheikh', role: 'learner', manager: 'priya.nair', joined: 50, active: 21, weak: true, onboarding: { lessons: 3 } },
  { key: 'karan.malhotra', name: 'Karan Malhotra', role: 'learner', manager: 'priya.nair', joined: 75, active: 1, onboarding: { lessons: 5, quiz: 'pass' }, security: { lessons: 3, quiz: 'fail' } },
  // Kabir: new joiners
  { key: 'tara.bose', name: 'Tara Bose', role: 'learner', manager: 'kabir.singh', joined: 6, active: 0, onboarding: { lessons: 3 } },
  { key: 'dev.patel', name: 'Dev Patel', role: 'learner', manager: 'kabir.singh', joined: 9, active: 1, onboarding: { lessons: 5, quiz: 'pass' } },
  { key: 'zoya.ali', name: 'Zoya Ali', role: 'learner', manager: 'kabir.singh', joined: 8, active: null },
  { key: 'nikhil.reddy', name: 'Nikhil Reddy', role: 'learner', manager: 'kabir.singh', joined: 2, active: 2, onboarding: { lessons: 1 } },
  // No manager yet, and one disabled account
  { key: 'leela.pillai', name: 'Leela Pillai', role: 'learner', joined: 45, active: 9, onboarding: { lessons: 5, quiz: 'pass' } },
  { key: 'omar.siddiqui', name: 'Omar Siddiqui', role: 'learner', manager: 'priya.nair', joined: 100, active: 60, disabled: true, onboarding: { lessons: 5, quiz: 'pass' } },
];
const emailOf = (key: string) => `${key}@example.com`;

const SECURITY = {
  title: 'Security basics for client work',
  summary: 'Sample content for testing. Handling client data, secrets and access on client projects. Three short lessons and a quiz.',
  body: {
    passMark: 75,
    lessons: [
      { id: 'data', title: 'Client data stays with the client', body: '## The rule\nClient data stays in client systems. Never copy it to a laptop, a personal account or a public AI tool.\n\n## When you need sample data\nAsk the client for a masked copy, or generate fake records.' },
      { id: 'secrets', title: 'Secrets and keys', body: '## Where secrets live\nIn the password manager or the client vault. Never in code, chat or a prompt.\n\n## If a key leaks\nRotate it at once and tell your lead.' },
      { id: 'access', title: 'Access you are given', body: '## Least access\nAsk only for the access the task needs, and give it back when the project ends.\n\n## Shared logins\nNever share or borrow a login.' },
    ],
    quiz: [
      { id: 'q1', q: 'You need realistic records to test a flow. What do you use?', options: ['A copy of production', 'Masked or generated data'], answer: 1 },
      { id: 'q2', q: 'Where does an API key belong?', options: ['In the code, for convenience', 'In the vault or password manager', 'In the team chat'], answer: 1 },
      { id: 'q3', q: 'A key was pushed to a public repository. First step?', options: ['Rotate the key', 'Delete the commit and hope'], answer: 0 },
      { id: 'q4', q: 'The project ended. What happens to your client access?', options: ['Keep it, just in case', 'Give it back'], answer: 1 },
    ],
  },
};

const DRAFT = {
  title: 'Release checklist for Salesforce projects',
  summary: 'Draft. The steps every Salesforce release follows, from sandbox to production.',
  body: { passMark: 80, lessons: [{ id: 'intro', title: 'Why a checklist', body: 'Draft text.' }], quiz: [] },
};

/** A believable progress record: the active days between joining and the last visit. The course progress is added on top. */
function baseProgress(p: Person, i: number): ProgressData {
  const d = emptyProgress(i % 3 === 0 ? 'dark' : 'light');
  if (p.active === null) return d;
  const at = (daysAgo: number) => NOW - daysAgo * DAY;
  const last = p.active;
  // Active days: a few per week between joining and the last visit.
  for (let k = last; k <= p.joined; k += 1 + ((k + i) % 3)) d.days.push(new Date(at(k)).toISOString().slice(0, 10));
  d.days = [...new Set(d.days)].sort();
  d.history = Object.entries(d.quiz).sort((a, b) => b[1].at - a[1].at).slice(0, 20).map(([id, q]) => ({ t: q.at, text: `Quiz passed: ${id} (${q.best}/${q.total})` }));
  return d;
}

function courseProgress(d: ProgressData, c: Course, part: Person['onboarding'], last: number, weak?: boolean) {
  if (!part || !c.body) return;
  const at = (daysAgo: number) => NOW - daysAgo * DAY;
  const lessonsDone: Record<string, number> = {};
  c.body.lessons.slice(0, part.lessons).forEach((l, k) => { lessonsDone[l.id] = at(last + part.lessons - k); });
  const total = c.body.quiz.length;
  const quiz = !part.quiz || !total ? null
    : part.quiz === 'pass' ? { best: weak ? total - 1 : total, total, passed: true, at: at(last), attempts: weak ? 2 : 1 }
    : { best: Math.floor(total * 0.4), total, passed: false, at: at(last), attempts: 2 };
  d.courses[c.id] = { lessons: lessonsDone, quiz };
}

async function ensureCourse(store: Awaited<ReturnType<typeof getStore>>, id: string, slug: string, input: unknown, status: Course['status']): Promise<Course | null> {
  const bySlug = await store.getCourseBySlug(slug);
  if (bySlug && bySlug.id !== id) { console.log(`  a course with the link ${slug} already exists and is not demo data: left as it is`); return bySlug; }
  let n = 0;
  const v = validateCourseInput(input, () => `d${++n}`);
  if (!v.ok) throw new Error(`Demo course ${slug} is invalid: ${v.error}`);
  const at = NOW - 40 * DAY;
  const c: Course = { id, slug, ...v.value, status, createdBy: null, createdAt: bySlug?.createdAt ?? at, updatedAt: at, publishedAt: status === 'published' ? at : null };
  await store.putCourse(c);
  return c;
}

const store = await getStore();
console.log(`Seeding demo data into the ${store.kind === 'file' ? `file store (${process.env.DATA_FILE || '.data/db.json'})` : 'Postgres database'}...`);
const hash = await bcrypt.hash(PASSWORD, 10);

const onboarding = await store.getCourseBySlug('onboarding');
const security = await ensureCourse(store, DEMO_COURSE_ID, 'security-for-client-work', SECURITY, 'published');
await ensureCourse(store, 'demo-release', 'release-checklist', DRAFT, 'draft');

// People first, so managers have ids before reports point at them.
const ids = new Map<string, string>();
let created = 0;
for (const p of PEOPLE) {
  const email = emailOf(p.key);
  let u = await store.findByEmail(email);
  if (!u) {
    u = { id: `demo-${p.key.replace('.', '-')}`, email, name: p.name, passwordHash: hash, googleSub: null, createdAt: NOW - p.joined * DAY, role: p.role, managerId: null };
    await store.createUser(u);
    created++;
  }
  ids.set(p.key, u.id);
}
for (const [i, p] of PEOPLE.entries()) {
  const id = ids.get(p.key)!;
  await store.setRole(id, p.role);
  await store.setManager(id, p.manager ? ids.get(p.manager)! : null);
  await store.setDisabled(id, !!p.disabled);
  const d = baseProgress(p, i);
  const last = p.active ?? 30;
  if (onboarding) courseProgress(d, onboarding, p.onboarding, last, p.weak);
  if (security) courseProgress(d, security, p.security, last, p.weak);
  if (p.active === null) continue; // never signed in: no progress record at all
  await store.saveProgress(id, d, NOW - p.active * DAY - (i % 5) * 3_600_000);
}

// Time spent on lessons for the insights pages: a few sessions on most of the 14 days up to each person's last
// active day. Fixed ids, so running the seed again adds nothing twice.
const localDay = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const events: LearnEvent[] = [];
for (const [i, p] of PEOPLE.entries()) {
  if (p.active === null || p.disabled) continue;
  const id = ids.get(p.key)!;
  const where: [string, string][] = [
    ...(onboarding && p.onboarding ? [[onboarding.id, onboarding.body!.lessons[0]!.id] as [string, string]] : []),
    ...(security && p.security ? [[security.id, security.body!.lessons[0]!.id] as [string, string]] : []),
  ];
  for (let d = p.active; d < p.active + 14; d++) {
    if ((i + d) % 4 === 3) continue; // not every day
    const [course, lesson] = where[(i + d) % Math.max(1, where.length)] ?? [];
    if (!course) continue;
    const at = NOW - d * DAY - 2 * 3_600_000;
    for (let s = 0; s < 2 + ((i + d) % 5) * 2; s++) events.push({ id: `demo-ev-${p.key}-${d}-${s}`, userId: id, course, lesson: lesson ?? null, seconds: 60 + ((i * 7 + d * 13 + s) % 3) * 30, day: localDay(at), at: at + s * 60_000 });
  }
}
await store.addEvents(events);

// A little history in the activity log and a few notifications for the managers. There are no invites any more:
// people from an allowed domain join as learners. Older seeds left two invites; they are removed here.
const dana = ids.get('dana.mehta')!;
for (const email of ['riya.sen@example.com', 'sam.thomas@example.com']) await store.deleteInvite(email);
const have = new Set((await store.listActivity(500)).map((a) => a.id));
const acts: [string, string | null, string, number][] = [
  ['demo-act-1', dana, 'Dana Mehta changed the role of Arjun Rao from Learner to Manager', 100],
  ['demo-act-2', dana, 'Dana Mehta changed the role of Priya Nair from Learner to Manager', 90],
  ['demo-act-3', dana, 'Dana Mehta changed the role of Kabir Singh from Learner to Manager', 78],
  ['demo-act-4', dana, 'Dana Mehta published the course Security basics for client work', 40],
  ['demo-act-5', dana, 'Dana Mehta disabled the account of Omar Siddiqui (omar.siddiqui@example.com)', 30],
  ['demo-act-6', dana, 'Dana Mehta set Nikhil Reddy to report to Kabir Singh', 2],
  ['demo-act-7', null, 'Nikhil Reddy (nikhil.reddy@example.com) joined as Learner', 2],
];
for (const [id, actorId, text, daysAgo] of acts) if (!have.has(id)) await store.addActivity({ id, actorId, text, at: NOW - daysAgo * DAY });
const arjun = ids.get('arjun.rao')!, priya = ids.get('priya.nair')!;
const notesFor = async (userId: string) => new Set((await store.listNotifications(userId, 200)).map((n) => n.id));
const [an, pn] = [await notesFor(arjun), await notesFor(priya)];
const notes = [
  { id: 'demo-note-1', userId: arjun, text: 'Vikram Joshi passed the quiz of Onboarding (5 of 5).', link: '#/', at: NOW - DAY, read: false },
  { id: 'demo-note-2', userId: arjun, text: 'Meera Iyer passed the quiz of Security basics for client work (4 of 4).', link: '#/', at: NOW - 2 * DAY, read: false },
  { id: 'demo-note-3', userId: priya, text: 'Neha Kulkarni did not pass the Onboarding quiz yet (2 attempts).', link: '#/', at: NOW - 2 * DAY, read: false },
].filter((n) => !(n.userId === arjun ? an : pn).has(n.id));
await store.addNotifications(notes);

console.log(`Done. ${created} new demo account(s), ${PEOPLE.length - created} updated. ${PEOPLE.length} people in 3 teams.`);
console.log(`Sign in with any of these and the password ${PASSWORD}:`);
console.log(`  admin    ${emailOf('dana.mehta')}`);
console.log(`  manager  ${emailOf('arjun.rao')}  (team of 5)`);
console.log(`  manager  ${emailOf('priya.nair')}  (team of 5, one disabled)`);
console.log(`  learner  ${emailOf('meera.iyer')}`);
if (store.kind === 'file') console.log('File store: restart the API server so it reads the new data.');
process.exit(0);
