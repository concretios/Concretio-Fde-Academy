// One person's whole story for the learner profile an admin or manager opens: who they are, every course they are on
// (with each step), a time ordered journey, time spent, quiz results, hand-ins, certificates and due dates.
// Scope: an admin sees anyone; a manager only their direct reports. Never: password hash, Google id, quiz answers, the
// text of a hand-in. The account activity lines and the revoke reasons are for admins only.
import { completion } from '../shared/certificates.js';
import { kindOf, type Course } from '../shared/courses.js';
import { daysLeft } from '../shared/due.js';
import { myInsights } from '../shared/insights.js';
import { sanitize } from '../shared/progress.js';
import { FINAL_STEP } from '../shared/submissions.js';
import type { Role, Store, UserRecord } from './store.js';

export type JourneyKind = 'joined' | 'assigned' | 'due' | 'steps' | 'quiz' | 'handin' | 'review' | 'final' | 'done' | 'certificate' | 'account';
export interface JourneyItem { at: number; kind: JourneyKind; title: string; detail: string | null; course: string | null; tone?: 'ok' | 'bad' | 'warn' }

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export async function buildProfile(store: Store, targetId: string, viewer: { id: string; role: Role }, roleOf: (u: UserRecord) => Role, today: string) {
  const all = await store.listAll();
  const byId = new Map(all.map((r) => [r.user.id, r.user]));
  const row = all.find((r) => r.user.id === targetId);
  if (!row) return { error: 'not-found' as const };
  const u = row.user;
  const admin = viewer.role === 'admin';
  if (!admin && u.managerId !== viewer.id) return { error: 'forbidden' as const };
  const name = (id: string | null | undefined) => (id ? byId.get(id)?.name ?? 'Removed user' : null);
  const data = sanitize(row.progress?.data ?? null);

  const [courses, enrollments, dues, events, subs, certs, groups, members] = await Promise.all([
    store.listCourses(), store.listEnrollments({ userIds: [u.id] }), store.listDue({ userIds: [u.id] }), store.listEvents({ userIds: [u.id] }),
    store.listSubmissions({ userId: u.id }), store.listCertificates({ userId: u.id }), store.listGroups(), store.listGroupMembers({ userIds: [u.id] }),
  ]);
  const live = courses.filter((c) => c.status !== 'draft');
  const byCourse = new Map(courses.map((c) => [c.id, c]));
  const enrolled = new Map(enrollments.map((e) => [e.courseId, e]));
  const dueBy = new Map(dues.map((d) => [d.courseId, d]));
  const seconds = new Map<string, number>();
  for (const e of events) seconds.set(e.course, (seconds.get(e.course) ?? 0) + e.seconds);
  const certOf = new Map<string, typeof certs[number]>();
  for (const c of certs) if (!certOf.get(c.courseId) || !c.revokedAt) certOf.set(c.courseId, c);

  const journey: JourneyItem[] = [];
  const add = (i: JourneyItem) => { if (i.at > 0) journey.push(i); };
  add({ at: u.createdAt, kind: 'joined', title: 'Joined the academy', detail: u.managerId ? `Reports to ${name(u.managerId)}` : null, course: null });

  const courseRows = [];
  for (const c of live) {
    const cp = data.courses[c.id];
    const started = !!cp && (Object.keys(cp.lessons).length > 0 || !!cp.quiz || Object.keys(cp.quizzes ?? {}).length > 0);
    const e = enrolled.get(c.id), d = dueBy.get(c.id);
    if (!started && !e && !d) continue;
    const k = completion(c, cp);
    const lessons = c.body?.lessons ?? [];
    const steps = lessons.map((l) => ({
      id: l.id, title: l.title, kind: kindOf(l), section: l.section ?? null,
      doneAt: (l.kind === 'quiz' ? cp?.quizzes?.[l.id]?.passed : cp?.lessons[l.id]) ? (cp?.lessons[l.id] ?? cp?.quizzes?.[l.id]?.at ?? 1) : null,
      score: l.kind === 'quiz' && cp?.quizzes?.[l.id] ? `${cp.quizzes[l.id]!.best} of ${cp.quizzes[l.id]!.total}` : null,
    }));
    const mine = subs.filter((s) => s.courseId === c.id);
    const fin = mine.find((s) => s.lessonId === FINAL_STEP);
    const finalState = !c.body?.final ? null : cp?.finalApproved || fin?.status === 'reviewed' ? 'Approved' : !fin ? 'Not handed in' : fin.status === 'redo' ? 'Needs changes' : fin.status === 'rejected' ? 'Rejected' : 'Waiting for review';
    const stamps = [...Object.values(cp?.lessons ?? {}), cp?.quiz?.at ?? 0, ...Object.values(cp?.quizzes ?? {}).map((q) => q.at), cp?.finalApproved ?? 0].filter((x) => x > 1);
    const last = stamps.length ? Math.max(...stamps) : 0;
    const cert = certOf.get(c.id);
    const pct = k.complete ? 100 : k.lessonsTotal ? Math.min(99, Math.round((k.lessonsDone / k.lessonsTotal) * 100)) : 0;
    courseRows.push({
      id: c.id, slug: c.slug, title: c.title, status: k.complete ? 'Completed' : started ? 'In progress' : 'Not started', pct,
      stepsDone: k.lessonsDone, stepsTotal: k.lessonsTotal,
      quiz: !k.quizNeeded ? null : cp?.quiz ? { best: cp.quiz.best, total: cp.quiz.total, passed: cp.quiz.passed, attempts: cp.quiz.attempts } : { best: 0, total: 0, passed: false, attempts: 0 },
      final: finalState, assigned: !!e, assignedBy: e ? name(e.by) : null, assignedAt: e?.at ?? 0,
      due: d?.due ?? null, dueState: d ? (k.complete ? 'Done' : daysLeft(d.due, today) < 0 ? 'Overdue' : daysLeft(d.due, today) <= 7 ? 'Due within a week' : 'On track') : null,
      minutes: Math.round((seconds.get(c.id) ?? 0) / 60), lastAt: last, reviewer: c.reviewerId ? name(c.reviewerId) : null,
      certificate: cert ? { id: cert.id, revoked: !!cert.revokedAt } : null, steps,
    });

    if (e) add({ at: e.at, kind: 'assigned', title: `Assigned ${c.title}`, detail: e.by ? `By ${name(e.by)}` : null, course: c.title });
    if (d) add({ at: d.setAt, kind: 'due', title: `Due date set for ${c.title}: ${d.due}`, detail: d.setBy ? `By ${name(d.setBy)}` : null, course: c.title });
    // Steps finished on the same day in the same course are one line, so a long course does not bury the rest.
    const perDay = new Map<string, { at: number; titles: string[] }>();
    for (const l of lessons) {
      const t = cp?.lessons[l.id];
      if (!t || t < 2 || (l.kind === 'quiz')) continue;
      const g = perDay.get(dayOf(t)) ?? { at: t, titles: [] };
      g.at = Math.max(g.at, t); g.titles.push(l.title); perDay.set(dayOf(t), g);
    }
    for (const g of perDay.values()) add({ at: g.at, kind: 'steps', title: `Finished ${g.titles.length} step${g.titles.length === 1 ? '' : 's'} in ${c.title}`, detail: g.titles.slice(0, 4).join(', ') + (g.titles.length > 4 ? `, and ${g.titles.length - 4} more` : ''), course: c.title });
    if (cp?.quiz) add({ at: cp.quiz.at, kind: 'quiz', title: `${c.title} quiz: ${cp.quiz.best} of ${cp.quiz.total}, ${cp.quiz.passed ? 'passed' : 'not passed'}`, detail: `${cp.quiz.attempts} attempt${cp.quiz.attempts === 1 ? '' : 's'}`, course: c.title, tone: cp.quiz.passed ? 'ok' : 'bad' });
    for (const l of lessons) { const q = cp?.quizzes?.[l.id]; if (q) add({ at: q.at, kind: 'quiz', title: `${l.title}: ${q.best} of ${q.total}, ${q.passed ? 'passed' : 'not passed'}`, detail: `${c.title}, ${q.attempts} attempt${q.attempts === 1 ? '' : 's'}`, course: c.title, tone: q.passed ? 'ok' : 'bad' }); }
    if (k.complete && last) add({ at: last, kind: 'done', title: `Completed ${c.title}`, detail: null, course: c.title, tone: 'ok' });
  }

  for (const s of subs) {
    const c = byCourse.get(s.courseId);
    if (!c) continue;
    const fin = s.lessonId === FINAL_STEP;
    const step = fin ? c.body?.final?.title ?? 'Final assessment' : c.body?.lessons.find((l) => l.id === s.lessonId)?.title ?? '(step removed)';
    add({ at: s.submittedAt, kind: 'handin', title: `Handed in ${fin ? 'the final assessment' : `"${step}"`}`, detail: `${c.title}${s.attempts > 1 ? `, attempt ${s.attempts}` : ''}`, course: c.title });
    if (s.reviewedAt) add({ at: s.reviewedAt, kind: 'review', title: `${name(s.reviewedBy) ?? 'A reviewer'} ${s.status === 'reviewed' ? 'approved' : 'asked for changes to'} ${fin ? 'the final assessment' : `"${step}"`}`, detail: s.feedback, course: c.title, tone: s.status === 'reviewed' ? 'ok' : 'warn' });
  }
  for (const c of certs) {
    add({ at: c.issuedAt, kind: 'certificate', title: `Earned the certificate for ${c.courseTitle}`, detail: c.id, course: c.courseTitle, tone: 'ok' });
    if (c.revokedAt) add({ at: c.revokedAt, kind: 'certificate', title: `Certificate for ${c.courseTitle} revoked`, detail: admin ? `${name(c.revokedBy) ?? ''}${c.revokeReason ? `: ${c.revokeReason}` : ''}`.replace(/^: /, '') || null : null, course: c.courseTitle, tone: 'bad' });
  }
  if (admin) {
    for (const a of await store.listActivity(500)) {
      if (a.text.includes(u.email) || a.text.includes(u.name)) add({ at: a.at, kind: 'account', title: a.text, detail: a.actorId ? `By ${name(a.actorId)}` : null, course: null });
    }
  }
  journey.sort((a, b) => b.at - a.at);

  const reports = all.filter((r) => r.user.managerId === u.id).map((r) => ({ id: r.user.id, name: r.user.name }));
  const gname = new Map(groups.map((g) => [g.id, g.name]));
  const insights = myInsights(data, events, live, today);
  return {
    person: {
      id: u.id, name: u.name, email: u.email, role: roleOf(u), manager: u.managerId ? { id: u.managerId, name: name(u.managerId) ?? 'Removed user' } : null,
      status: u.disabled ? 'Disabled' : u.lockedUntil && u.lockedUntil > Date.now() ? 'Locked' : 'Active',
      signIn: [u.passwordHash ? 'Password' : '', u.googleSub ? 'Google' : ''].filter(Boolean).join(' and ') || 'Not set up',
      joined: u.createdAt, lastActive: row.progress?.updatedAt ?? 0, reports, groups: members.map((m) => gname.get(m.groupId)).filter(Boolean) as string[],
    },
    courses: courseRows, journey: journey.slice(0, 300),
    insights: { time: insights.time, streak: insights.streak, activeDays: insights.activeDays, quiz: insights.quiz, weak: insights.weak.map((w) => ({ title: byCourse.get(w.id)?.title ?? w.id, best: w.best, total: w.total })) },
    totals: { completed: courseRows.filter((c) => c.status === 'Completed').length, inProgress: courseRows.filter((c) => c.status === 'In progress').length, certificates: certs.filter((c) => !c.revokedAt).length, overdue: courseRows.filter((c) => c.dueState === 'Overdue').length },
  };
}
