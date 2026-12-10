// One summary per person for the manager and admin dashboards: progress in every course, quiz results, and the
// reasons someone needs attention. Pure functions of the cohort rows the server sends, so both dashboards agree.
import { lessonById } from '../content';
import { sanitize, type CourseProgress, type CourseQuizResult, type ProgressData } from '../../shared/progress';
import { LESSON_PASS_PCT, overall } from './stats';
import type { Role } from './auth';

export interface CohortRow {
  id: string; name: string; email: string; role?: Role; managerId?: string | null; disabled?: boolean;
  joined: number; updatedAt: number; data: ProgressData | null;
}
const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
/** What a course holds, for its card: "27 lessons, 14 quizzes, 16 assignments", plus the final quiz if it has one. */
export function courseContents(c: Pick<CourseCard, 'lessons' | 'questions' | 'quizzes' | 'assignments'>): string {
  const q = c.quizzes ?? 0, a = c.assignments ?? 0;
  const parts = [n((c.lessons ?? 0) - q - a, 'lesson')];
  if (q) parts.push(n(q, 'quiz', 'quizzes'));
  if (a) parts.push(n(a, 'assignment'));
  if (c.questions) parts.push(`final quiz of ${c.questions}`);
  return parts.join(', ');
}

export interface CourseCard {
  id: string; slug: string; title: string; summary: string; status: 'draft' | 'published' | 'archived'; builtin: boolean;
  /** Every step (lessons, quizzes and assignments among them); questions is the final quiz only. */
  lessons: number | null; questions: number | null; updatedAt: number; publishedAt: number | null;
  /** The course has a final assessment that its reviewer approves. */
  final?: boolean;
  /** Quiz and assignment steps among the lessons. */
  quizzes?: number; assignments?: number;
  /** Link to the course's cover picture, or null for the plain card. */
  cover?: string | null;
  /** Who made the course (admins' and learners' lists). */
  author?: string | null;
  /** everyone, or only the people it was assigned to. */
  access?: 'everyone' | 'assigned';
  /** An admin assigned this course to the person asking. */
  assigned?: boolean;
  /** False when the person asking cannot take it: a manager sees it only because one of their reports is assigned. */
  open?: boolean;
  /** Admins only: how many people it is assigned to. */
  members?: number;
}

export type State = 'notstarted' | 'inprogress' | 'stalled' | 'done';
export const STATE_LABEL: Record<State, string> = { notstarted: 'Not started', inprogress: 'On track', stalled: 'Stalled', done: 'Up to date' };
export interface QuizEvent { personId: string; person: string; what: string; best: number; total: number; passed: boolean; at: number; attempts: number }
export interface CourseState { pct: number; started: boolean; quiz: CourseQuizResult | null }
export interface Person extends CohortRow {
  p: ProgressData;
  course: Record<string, CourseState>; // by course id; the FDE Program is "fde"
  avg: number; // average progress over the courses this person started
  state: State;
  reasons: string[]; // why they need attention; empty when on track
  quizzes: QuizEvent[]; // newest first
  idleDays: number | null; // days since last activity, null when never active
}

export const DAY = 86_400_000;
export const STALL_DAYS = 7;
export const shortTitle = (t: string) => t.split(':')[0]!.trim();

/** Percent done of an admin-made course: each lesson counts once, the quiz (if any) counts as one more step. */
export function coursePct(c: Pick<CourseCard, 'lessons' | 'questions' | 'final'>, p: CourseProgress | undefined, lessonIds?: string[]) {
  const lessons = c.lessons ?? 0;
  const steps = lessons + (c.questions ? 1 : 0) + (c.final ? 1 : 0);
  if (!steps || !p) return 0;
  const done = (lessonIds ? lessonIds.filter((id) => p.lessons[id]).length : Math.min(Object.keys(p.lessons).length, lessons)) + (c.questions && p.quiz?.passed ? 1 : 0) + (c.final && p.finalApproved ? 1 : 0);
  return Math.round((done / steps) * 100);
}

/** When this person last did something in the FDE Program, from their saved progress. 0 when never. */
export function fdeLastAt(p: ProgressData): number {
  const times = [...Object.values(p.lessonsViewed), ...Object.values(p.quiz).map((q) => q.at), p.final?.at ?? 0];
  return times.reduce((a, b) => (typeof b === 'number' && b > a ? b : a), 0);
}
export const fdeStarted = (p: ProgressData) => Object.keys(p.lessonsViewed).length > 0 || Object.keys(p.quiz).length > 0 || overall(p).done > 0;

export function summarize(rows: CohortRow[], courses: CourseCard[], now = Date.now()): Person[] {
  const others = courses.filter((c) => !c.builtin);
  return rows.map((r) => {
    const p = sanitize(r.data);
    const course: Record<string, CourseState> = {};
    course.fde = { pct: overall(p).pct, started: fdeStarted(p), quiz: null };
    for (const c of others) {
      const cp = p.courses[c.id];
      course[c.id] = { pct: coursePct(c, cp), started: !!cp && (Object.keys(cp.lessons).length > 0 || !!cp.quiz), quiz: cp?.quiz ?? null };
    }
    const started = Object.values(course).filter((c) => c.started);
    const avg = started.length ? Math.round(started.reduce((a, c) => a + c.pct, 0) / started.length) : 0;
    const open = started.some((c) => c.pct < 100);
    const idleDays = r.updatedAt ? Math.floor((now - r.updatedAt) / DAY) : null;
    const state: State = !started.length ? 'notstarted' : !open ? 'done' : idleDays !== null && idleDays >= STALL_DAYS ? 'stalled' : 'inprogress';

    const quizzes: QuizEvent[] = [];
    const ev = (what: string, q: { best: number; total: number; at: number; attempts: number }, passed: boolean) =>
      quizzes.push({ personId: r.id, person: r.name, what, best: q.best, total: q.total, passed, at: q.at, attempts: q.attempts });
    for (const c of others) { const q = course[c.id]!.quiz; if (q) ev(shortTitle(c.title), q, q.passed); }
    if (p.final) ev('FDE final assessment', { best: p.final.score, total: p.final.total, at: p.final.at, attempts: p.final.attempts }, p.final.passed);
    for (const [id, q] of Object.entries(p.quiz)) {
      const l = lessonById(id);
      if (l && q.total) ev(`FDE: ${l.lesson.title}`, q, (q.best / q.total) * 100 >= LESSON_PASS_PCT);
    }
    quizzes.sort((a, b) => b.at - a.at);

    const reasons: string[] = [];
    if (!r.disabled) {
      if (idleDays === null) { if (now - r.joined > 3 * DAY) reasons.push('Never signed in to learn'); }
      else if (!started.length) reasons.push('No course started');
      if (state === 'stalled') reasons.push(`Inactive ${idleDays} days`);
      for (const c of others) { const q = course[c.id]!.quiz; if (q && !q.passed) reasons.push(`Failed the ${shortTitle(c.title)} quiz`); }
      const stuck = Object.entries(p.quiz).filter(([, q]) => q.attempts >= 2 && q.total && (q.best / q.total) * 100 < LESSON_PASS_PCT);
      if (stuck.length) reasons.push(stuck.length === 1 ? `Stuck on the quiz of ${lessonById(stuck[0]![0])?.lesson.title ?? 'a lesson'}` : `Stuck on ${stuck.length} FDE quizzes`);
    }
    return { ...r, p, course, avg, state, reasons, quizzes, idleDays };
  });
}

export const ago = (t: number) => {
  if (!t) return 'Never';
  const d = Math.floor((Date.now() - t) / DAY);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
};
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
export const pctOf = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
