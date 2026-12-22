// Report exports for managers and admins. Each export is a table (header plus rows) built on the server from the same
// data the dashboards use, so the role check and the scope live in one place:
//   admin   : everyone, every kind
//   manager : direct reports only, and only the kinds that are about people and their learning
// Never in any export: password hashes, Google ids, reset tokens, quiz answers, the text of a learner's hand-in.
import { completion, type CertificateRecord } from '../shared/certificates.js';
import { accessOf, kindOf, type Course, type EnrollmentRecord } from '../shared/courses.js';
import { daysLeft, type DueRecord } from '../shared/due.js';
import { utcDay, type LearnEvent } from '../shared/insights.js';
import { FINAL_STEP, type SubmissionRecord } from '../shared/submissions.js';
import type { CourseProgress } from '../shared/progress.js';
import type { Role, Store, UserRecord } from './store.js';

export type Cell = string | number | null;
export type ExportKind = 'progress' | 'people' | 'quizzes' | 'reviews' | 'due' | 'certificates' | 'courses' | 'users' | 'invites' | 'groups' | 'activity';

export interface ExportInfo {
  kind: ExportKind; label: string; about: string;
  roles: Role[]; /** Whether ?course= narrows it to one course. */ byCourse: boolean;
}

export const EXPORTS: ExportInfo[] = [
  { kind: 'progress', label: 'Learner progress by course', about: 'One row per person and course they are on: steps done, quiz, final assessment, due date, time spent, last activity, certificate and the course reviewer.', roles: ['admin', 'manager'], byCourse: true },
  { kind: 'people', label: 'People summary', about: 'One row per person: role, manager, status, courses started, completed and overdue, certificates, hand-ins waiting and time spent.', roles: ['admin', 'manager'], byCourse: false },
  { kind: 'reviews', label: 'Reviews and reviewers', about: 'Every hand-in and final assessment: who handed it in, who reviewed it, the decision, the feedback and how long it waited. The hand-in text itself is not included.', roles: ['admin', 'manager'], byCourse: true },
  { kind: 'quizzes', label: 'Quiz scores', about: 'One row per person and quiz: best score, percent, pass or fail and attempts. Never the answers.', roles: ['admin', 'manager'], byCourse: true },
  { kind: 'due', label: 'Due dates', about: 'Every due date with who has finished, who is overdue, who set it and the reminders already sent.', roles: ['admin', 'manager'], byCourse: true },
  { kind: 'certificates', label: 'Certificates', about: 'Every certificate: credential id, person, course, issued date and whether it is valid or revoked.', roles: ['admin', 'manager'], byCourse: true },
  { kind: 'courses', label: 'Courses', about: 'One row per course: status, access, reviewer, owner, contents, people assigned, started, completed, quiz average, hand-ins waiting, certificates and time spent.', roles: ['admin'], byCourse: false },
  { kind: 'users', label: 'Members and roles', about: 'Every account: role, manager, status, sign in methods, joined and last active.', roles: ['admin'], byCourse: false },
  { kind: 'invites', label: 'Pending invites', about: 'People invited who have not signed up yet, with the role and manager waiting for them.', roles: ['admin'], byCourse: false },
  { kind: 'groups', label: 'Groups', about: 'One row per person in each group.', roles: ['admin'], byCourse: false },
  { kind: 'activity', label: 'Activity log', about: 'The audit trail of who changed what, newest first (the latest 2000 entries).', roles: ['admin'], byCourse: false },
];

export interface Scope { role: Role; meId: string; today?: string; courseId?: string }
export interface Table { filename: string; rows: Cell[][] }

const day = (t: number | null | undefined) => (t ? new Date(t).toISOString().slice(0, 10) : '');
const stamp = (t: number | null | undefined) => (t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') : '');
const mins = (s: number) => Math.round(s / 60);
const WEEK_MS = 7 * 86_400_000;

type Person = { user: UserRecord; updatedAt: number; data: import('../shared/progress.js').ProgressData | null };

/** The first time a step was done in this course, and the last time anything happened in it. */
function courseSpan(cp: CourseProgress | undefined): { first: number; last: number } {
  const stamps = [...Object.values(cp?.lessons ?? {}), cp?.quiz?.at ?? 0, ...Object.values(cp?.quizzes ?? {}).map((q) => q.at), cp?.finalApproved ?? 0].filter((x) => x > 0);
  return { first: stamps.length ? Math.min(...stamps) : 0, last: stamps.length ? Math.max(...stamps) : 0 };
}

const hasStarted = (cp: CourseProgress | undefined) => !!cp && (Object.keys(cp.lessons).length > 0 || !!cp.quiz || Object.keys(cp.quizzes ?? {}).length > 0);

export async function buildExport(kind: ExportKind, store: Store, scope: Scope, roleOf: (u: UserRecord) => Role): Promise<Table | null> {
  const info = EXPORTS.find((e) => e.kind === kind);
  if (!info || !info.roles.includes(scope.role)) return null;
  const today = scope.today ?? utcDay(Date.now());
  const admin = scope.role === 'admin';
  const file = (name: string): Table['filename'] => `academy-${name}-${today}.csv`;

  const all = await store.listAll();
  const byId = new Map(all.map((r) => [r.user.id, r.user]));
  const name = (id: string | null | undefined) => (id ? byId.get(id)?.name ?? 'Removed user' : '');
  const people: Person[] = all.filter((r) => admin || r.user.managerId === scope.meId).map((r) => ({ user: r.user, updatedAt: r.progress?.updatedAt ?? 0, data: r.progress?.data ?? null }));
  const ids = new Set(people.map((p) => p.user.id));
  const allCourses = await store.listCourses();
  const courses = allCourses.filter((c) => (scope.courseId ? c.id === scope.courseId : true));
  const live = courses.filter((c) => c.status !== 'draft'); // a draft has no learners
  const courseById = new Map(allCourses.map((c) => [c.id, c]));
  const reviewerOf = (c: Course) => (c.reviewerId ? name(c.reviewerId) : '');

  // Shared lookups for the people based exports. Everything is limited to the people in scope.
  const userIds = [...ids];
  const needsPeople = ['progress', 'people', 'due', 'reviews', 'certificates', 'quizzes'].includes(kind);
  const wantsEvents = kind === 'progress' || kind === 'people';
  const [enrollments, dues, events, subs, certs] = await Promise.all([
    needsPeople ? store.listEnrollments({ userIds }) : Promise.resolve([] as EnrollmentRecord[]),
    needsPeople ? store.listDue({ userIds }) : Promise.resolve([] as DueRecord[]),
    wantsEvents ? store.listEvents({ userIds }) : Promise.resolve([] as LearnEvent[]),
    needsPeople ? store.listSubmissions() : Promise.resolve([] as SubmissionRecord[]),
    needsPeople ? store.listCertificates() : Promise.resolve([] as CertificateRecord[]),
  ]);
  const enrolled = new Set(enrollments.map((e) => `${e.userId}|${e.courseId}`));
  const dueBy = new Map(dues.map((d) => [`${d.userId}|${d.courseId}`, d]));
  const inScopeSubs = subs.filter((s) => ids.has(s.userId));
  const timeBy = new Map<string, number>(); // user|course -> seconds
  const timeUser = new Map<string, { total: number; week: number }>();
  const weekStart = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
  for (const e of events) {
    timeBy.set(`${e.userId}|${e.course}`, (timeBy.get(`${e.userId}|${e.course}`) ?? 0) + e.seconds);
    const t = timeUser.get(e.userId) ?? { total: 0, week: 0 };
    t.total += e.seconds;
    if (e.day >= weekStart) t.week += e.seconds;
    timeUser.set(e.userId, t);
  }
  const validCert = new Map<string, { id: string; revoked: boolean }>(); // user|course -> best certificate
  for (const c of certs) {
    if (!ids.has(c.userId)) continue;
    const k = `${c.userId}|${c.courseId}`;
    const prev = validCert.get(k);
    if (!prev || (prev.revoked && !c.revokedAt)) validCert.set(k, { id: c.id, revoked: !!c.revokedAt });
  }
  const finalState = (c: Course, userId: string, cp: CourseProgress | undefined): string => {
    if (!c.body?.final) return 'No final assessment';
    if (cp?.finalApproved) return 'Approved';
    const s = inScopeSubs.find((x) => x.userId === userId && x.courseId === c.id && x.lessonId === FINAL_STEP);
    return !s ? 'Not handed in' : s.status === 'reviewed' ? 'Approved' : s.status === 'redo' ? 'Needs changes' : s.status === 'rejected' ? 'Rejected' : 'Waiting for review';
  };
  const status = (done: boolean, started: boolean) => (done ? 'Completed' : started ? 'In progress' : 'Not started');
  const dueStatus = (due: string, done: boolean) => (done ? 'Done' : daysLeft(due, today) < 0 ? 'Overdue' : daysLeft(due, today) <= 7 ? 'Due within a week' : 'On track');

  /** The courses a person is on: started, assigned to them or with a due date. */
  const rowsFor = (p: Person) => live.filter((c) => {
    const cp = p.data?.courses[c.id];
    return hasStarted(cp) || enrolled.has(`${p.user.id}|${c.id}`) || dueBy.has(`${p.user.id}|${c.id}`);
  });
  const progressBy = new Map(all.map((r) => [r.user.id, r.progress?.data]));
  const mgr = (u: UserRecord) => name(u.managerId);
  const state = (u: UserRecord) => (u.disabled ? 'Disabled' : u.lockedUntil && u.lockedUntil > Date.now() ? 'Locked' : 'Active');

  if (kind === 'progress') {
    const rows: Cell[][] = [['Name', 'Email', 'Manager', 'Course', 'Status', 'Percent of steps done', 'Steps done', 'Steps in course', 'Course quiz', 'Final assessment', 'Assigned', 'Due date', 'Due status', 'Started on (UTC)', 'Last activity (UTC)', 'Minutes on this course', 'Reviewer of this course', 'Certificate id', 'Certificate status']];
    for (const p of people) for (const c of rowsFor(p)) {
      const cp = p.data?.courses[c.id];
      const k = completion(c, cp);
      const span = courseSpan(cp);
      const d = dueBy.get(`${p.user.id}|${c.id}`);
      const cert = validCert.get(`${p.user.id}|${c.id}`);
      const pct = k.complete ? 100 : k.lessonsTotal ? Math.min(99, Math.round((k.lessonsDone / k.lessonsTotal) * 100)) : 0;
      rows.push([p.user.name, p.user.email, mgr(p.user), c.title, status(k.complete, hasStarted(cp)), pct, k.lessonsDone, k.lessonsTotal,
        !k.quizNeeded ? 'No quiz' : cp?.quiz ? `${cp.quiz.best} of ${cp.quiz.total}, ${cp.quiz.passed ? 'passed' : 'not passed'}` : 'Not taken',
        finalState(c, p.user.id, cp), enrolled.has(`${p.user.id}|${c.id}`) ? 'Yes' : 'No', d?.due ?? '', d ? dueStatus(d.due, k.complete) : '',
        day(span.first), day(span.last), mins(timeBy.get(`${p.user.id}|${c.id}`) ?? 0), reviewerOf(c), cert?.id ?? '', cert ? (cert.revoked ? 'Revoked' : 'Valid') : '']);
    }
    return { filename: file('progress'), rows };
  }

  if (kind === 'quizzes') {
    const rows: Cell[][] = [['Name', 'Email', 'Manager', 'Course', 'Quiz', 'Best score', 'Questions', 'Percent', 'Result', 'Attempts', 'Last attempt (UTC)']];
    const add = (p: Person, c: Course, label: string, q: { best: number; total: number; passed: boolean; attempts: number; at: number }) =>
      rows.push([p.user.name, p.user.email, mgr(p.user), c.title, label, q.best, q.total, q.total ? Math.round((q.best / q.total) * 100) : 0, q.passed ? 'Passed' : 'Not passed', q.attempts, day(q.at)]);
    for (const p of people) for (const c of live) {
      const cp = p.data?.courses[c.id];
      if (!cp) continue;
      if (cp.quiz) add(p, c, 'Course quiz', cp.quiz);
      for (const l of c.body?.lessons ?? []) if (kindOf(l) === 'quiz' && cp.quizzes?.[l.id]) add(p, c, l.title, cp.quizzes[l.id]!);
    }
    return { filename: file('quiz-scores'), rows };
  }

  if (kind === 'people') {
    const rows: Cell[][] = [['Name', 'Email', 'Role', 'Manager', 'Status', 'Joined (UTC)', 'Last active (UTC)', 'Courses on', 'Started', 'Completed', 'In progress', 'Overdue', 'Certificates (valid)', 'Hand-ins waiting for review', 'Hand-ins needing changes', 'Minutes in total', 'Minutes this week']];
    for (const p of people) {
      const mine = rowsFor(p);
      const done = mine.filter((c) => completion(c, p.data?.courses[c.id]).complete);
      const started = mine.filter((c) => hasStarted(p.data?.courses[c.id]));
      const overdue = mine.filter((c) => { const d = dueBy.get(`${p.user.id}|${c.id}`); return d && daysLeft(d.due, today) < 0 && !completion(c, p.data?.courses[c.id]).complete; });
      const own = inScopeSubs.filter((s) => s.userId === p.user.id);
      const t = timeUser.get(p.user.id);
      rows.push([p.user.name, p.user.email, roleOf(p.user), mgr(p.user), state(p.user), day(p.user.createdAt), day(p.updatedAt), mine.length, started.length, done.length, started.filter((c) => !done.includes(c)).length, overdue.length,
        [...validCert.entries()].filter(([k, v]) => k.startsWith(`${p.user.id}|`) && !v.revoked).length, own.filter((s) => s.status === 'submitted').length, own.filter((s) => s.status === 'redo').length, mins(t?.total ?? 0), mins(t?.week ?? 0)]);
    }
    return { filename: file('people'), rows };
  }

  if (kind === 'reviews') {
    const rows: Cell[][] = [['Course', 'Step', 'Type', 'Learner', 'Learner email', 'Learner manager', 'Status', 'Attempts', 'Submitted (UTC)', 'Reviewed by', 'Course reviewer', 'Reviewed (UTC)', 'Days waiting', 'Feedback']];
    const list = inScopeSubs.filter((s) => (scope.courseId ? s.courseId === scope.courseId : true)).sort((a, b) => b.submittedAt - a.submittedAt);
    for (const s of list) {
      const c = courseById.get(s.courseId);
      if (!c) continue;
      const u = byId.get(s.userId);
      const fin = s.lessonId === FINAL_STEP;
      const step = fin ? c.body?.final?.title ?? 'Final assessment' : c.body?.lessons.find((l) => l.id === s.lessonId)?.title ?? '(step removed)';
      rows.push([c.title, step, fin ? 'Final assessment' : 'Assignment', u?.name ?? 'Removed user', u?.email ?? '', u ? mgr(u) : '',
        s.status === 'reviewed' ? 'Approved' : s.status === 'redo' ? 'Needs changes' : s.status === 'rejected' ? 'Rejected' : 'Waiting for review', s.attempts, stamp(s.submittedAt),
        s.reviewedBy ? name(s.reviewedBy) : '', reviewerOf(c), stamp(s.reviewedAt), s.status === 'submitted' ? Math.max(0, Math.floor((Date.now() - s.submittedAt) / 86_400_000)) : '', s.feedback ?? '']);
    }
    return { filename: file('reviews'), rows };
  }

  if (kind === 'due') {
    const rows: Cell[][] = [['Name', 'Email', 'Manager', 'Course', 'Due date', 'Status', 'Days left', 'Days overdue', 'Set by', 'Set on (UTC)', 'Reminders sent']];
    const list = dues.filter((d) => (scope.courseId ? d.courseId === scope.courseId : true)).sort((a, b) => a.due.localeCompare(b.due));
    for (const d of list) {
      const c = courseById.get(d.courseId), u = byId.get(d.userId);
      if (!c || !u) continue;
      const done = completion(c, progressBy.get(u.id)?.courses[c.id]).complete;
      const left = daysLeft(d.due, today);
      rows.push([u.name, u.email, mgr(u), c.title, d.due, dueStatus(d.due, done), done || left < 0 ? '' : left, !done && left < 0 ? -left : '', name(d.setBy), day(d.setAt), d.reminded.join(' ')]);
    }
    return { filename: file('due-dates'), rows };
  }

  if (kind === 'certificates') {
    const rows: Cell[][] = admin
      ? [['Credential id', 'Name', 'Email', 'Manager', 'Course', 'Issued (UTC)', 'Status', 'Revoked (UTC)', 'Revoked by', 'Revoke reason']]
      : [['Credential id', 'Name', 'Email', 'Course', 'Issued (UTC)', 'Status', 'Revoked (UTC)']];
    for (const c of certs.filter((x) => ids.has(x.userId) && (scope.courseId ? x.courseId === scope.courseId : true)).sort((a, b) => b.issuedAt - a.issuedAt)) {
      const u = byId.get(c.userId);
      if (admin) rows.push([c.id, c.name, u?.email ?? '', u ? mgr(u) : '', c.courseTitle, day(c.issuedAt), c.revokedAt ? 'Revoked' : 'Valid', day(c.revokedAt), name(c.revokedBy), c.revokeReason ?? '']);
      else rows.push([c.id, c.name, u?.email ?? '', c.courseTitle, day(c.issuedAt), c.revokedAt ? 'Revoked' : 'Valid', day(c.revokedAt)]);
    }
    return { filename: file('certificates'), rows };
  }

  // ---- admin only from here ----
  if (kind === 'courses') {
    const [enr, evAll, subsAll, certAll] = await Promise.all([store.listEnrollments(), store.listEvents(), store.listSubmissions(), store.listCertificates()]);
    const liveUsers = all.filter((r) => !r.user.disabled);
    const rows: Cell[][] = [['Course', 'Slug', 'Status', 'Access', 'Reviewer', 'Reviewer email', 'Created by', 'Created (UTC)', 'Published (UTC)', 'Last edited (UTC)', 'Steps', 'Lessons', 'Quizzes among steps', 'Assignments', 'Course quiz questions', 'Final assessment', 'People assigned', 'Started', 'Completed', 'Completion rate of those who started', 'Average course quiz score', 'Hand-ins waiting for review', 'Certificates valid', 'Certificates revoked', 'Hours spent']];
    for (const c of allCourses) {
      const lessons = c.body?.lessons ?? [];
      let started = 0, done = 0, quizTakers = 0, scoreSum = 0;
      for (const r of liveUsers) {
        const cp = r.progress?.data.courses[c.id];
        if (!hasStarted(cp)) continue;
        started++;
        if (completion(c, cp).complete) done++;
        if (cp?.quiz?.total) { quizTakers++; scoreSum += cp.quiz.best / cp.quiz.total; }
      }
      const owner = c.createdBy ? name(c.createdBy) : 'Built in';
      const secs = evAll.filter((e) => e.course === c.id).reduce((a, e) => a + e.seconds, 0);
      rows.push([c.title, c.slug, c.status, accessOf(c) === 'assigned' ? 'Assigned people only' : 'Everyone', reviewerOf(c), c.reviewerId ? byId.get(c.reviewerId)?.email ?? '' : '', owner, day(c.createdAt), day(c.publishedAt), day(c.updatedAt),
        lessons.length, lessons.filter((l) => kindOf(l) === 'lesson').length, lessons.filter((l) => kindOf(l) === 'quiz').length, lessons.filter((l) => kindOf(l) === 'assignment').length, c.body?.quiz.length ?? 0, c.body?.final ? 'Yes' : 'No',
        enr.filter((e) => e.courseId === c.id).length, started, done, started ? Math.round((done / started) * 100) : '', quizTakers ? Math.round((scoreSum / quizTakers) * 100) : '',
        subsAll.filter((s) => s.courseId === c.id && s.status === 'submitted').length, certAll.filter((x) => x.courseId === c.id && !x.revokedAt).length, certAll.filter((x) => x.courseId === c.id && x.revokedAt).length, Math.round((secs / 3600) * 10) / 10]);
    }
    return { filename: file('courses'), rows };
  }

  if (kind === 'users') {
    const rows: Cell[][] = [['Name', 'Email', 'Role', 'Manager', 'Status', 'Sign in with', 'Joined (UTC)', 'Last active (UTC)']];
    for (const r of all) rows.push([r.user.name, r.user.email, roleOf(r.user), mgr(r.user), state(r.user), [r.user.passwordHash ? 'Password' : '', r.user.googleSub ? 'Google' : ''].filter(Boolean).join(' and '), day(r.user.createdAt), day(r.progress?.updatedAt)]);
    return { filename: file('members'), rows };
  }

  if (kind === 'invites') {
    const taken = new Set(all.map((r) => r.user.email));
    const rows: Cell[][] = [['Email', 'Role', 'Manager', 'Invited by', 'Invited (UTC)']];
    for (const i of (await store.listInvites()).filter((x) => !taken.has(x.email))) rows.push([i.email, i.role, name(i.managerId), name(i.invitedBy), day(i.at)]);
    return { filename: file('invites'), rows };
  }

  if (kind === 'groups') {
    const [groups, members] = await Promise.all([store.listGroups(), store.listGroupMembers()]);
    const rows: Cell[][] = [['Group', 'Description', 'Name', 'Email', 'Role', 'Manager', 'Added (UTC)']];
    for (const g of groups) {
      const mine = members.filter((m) => m.groupId === g.id);
      if (!mine.length) rows.push([g.name, g.description, '', '', '', '', '']);
      for (const m of mine) { const u = byId.get(m.userId); if (u) rows.push([g.name, g.description, u.name, u.email, roleOf(u), mgr(u), day(m.at)]); }
    }
    return { filename: file('groups'), rows };
  }

  // activity
  const rows: Cell[][] = [['When (UTC)', 'Who', 'What']];
  for (const a of await store.listActivity(2000)) rows.push([stamp(a.at), a.actorId ? name(a.actorId) : 'System', a.text]);
  return { filename: file('activity-log'), rows };
}
