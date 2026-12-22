// One summary per person for the manager and admin dashboards: progress in every course, quiz results, and the
// reasons someone needs attention. Pure functions of the cohort rows the server sends, so both dashboards agree.
import { sanitize, type CourseProgress, type CourseQuizResult, type ProgressData } from '../../shared/progress';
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
  id: string; slug: string; title: string; summary: string; status: 'draft' | 'published' | 'archived';
  /** Every required step (lessons, quizzes and assignments among them; optional steps are left out); questions is the final quiz only. */
  lessons: number | null; questions: number | null; updatedAt: number; publishedAt: number | null;
  /** Ids of the optional steps. They are not in the lessons count and do not move the percentage. */
  optional?: string[];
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
  /** Admins only: people who started it, and who finished it. */
  started?: number; completed?: number;
}

export type State = 'notstarted' | 'inprogress' | 'stalled' | 'done';
export const STATE_LABEL: Record<State, string> = { notstarted: 'Not started', inprogress: 'On track', stalled: 'Stalled', done: 'Up to date' };
export interface QuizEvent { personId: string; person: string; what: string; best: number; total: number; passed: boolean; at: number; attempts: number }
export interface CourseState { pct: number; started: boolean; quiz: CourseQuizResult | null }
export interface Person extends CohortRow {
  p: ProgressData;
  course: Record<string, CourseState>; // by course id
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
export function coursePct(c: Pick<CourseCard, 'lessons' | 'questions' | 'final' | 'optional'>, p: CourseProgress | undefined, lessonIds?: string[]) {
  const lessons = c.lessons ?? 0;
  const steps = lessons + (c.questions ? 1 : 0) + (c.final ? 1 : 0);
  if (!steps || !p) return 0;
  const done = (lessonIds ? lessonIds.filter((id) => p.lessons[id]).length : Math.min(Object.keys(p.lessons).filter((id) => !c.optional?.includes(id)).length, lessons)) + (c.questions && p.quiz?.passed ? 1 : 0) + (c.final && p.finalApproved ? 1 : 0);
  return Math.round((done / steps) * 100);
}

export function summarize(rows: CohortRow[], courses: CourseCard[], now = Date.now()): Person[] {
  const others = courses; // ponytail: the old built-in FDE card is gone, so every card is a real course
  return rows.map((r) => {
    const p = sanitize(r.data);
    const course: Record<string, CourseState> = {};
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
    quizzes.sort((a, b) => b.at - a.at);

    const reasons: string[] = [];
    if (!r.disabled) {
      if (idleDays === null) { if (now - r.joined > 3 * DAY) reasons.push('Never signed in to learn'); }
      else if (!started.length) reasons.push('No course started');
      if (state === 'stalled') reasons.push(`Inactive ${idleDays} days`);
      for (const c of others) { const q = course[c.id]!.quiz; if (q && !q.passed) reasons.push(`Failed the ${shortTitle(c.title)} quiz`); }
    }
    return { ...r, p, course, avg, state, reasons, quizzes, idleDays };
  });
}

export const ago = (t: number) => {
  if (!t) return 'Never';
  const d = Math.floor((Date.now() - t) / DAY);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`;
};
/** `ago` with minutes and hours for the first day: "just now", "12 min ago", "3 h ago", then the day wording. */
export const agoShort = (t: number, now = Date.now()) => {
  if (!t) return 'Never';
  const m = Math.floor((now - t) / 60_000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : ago(t);
};

/** Which icon an activity line gets. The log stores only text, so this reads it; the first rule that matches wins and anything else is "list".
 *  ponytail: reads the server's wording, so a reworded log line falls back to the generic icon; add a kind column to the log if this ever matters. */
const KINDS: [RegExp, 'award' | 'layers' | 'calendar' | 'users' | 'book' | 'check'][] = [
  [/certificate/i, 'award'],
  [/\bgroup\b/i, 'layers'],
  [/due date|assigned .* to|took .* off/i, 'calendar'],
  [/invite|joined|role of|report to|manager of|account|password|locked|admin/i, 'users'],
  [/hand-in|reviewer/i, 'check'],
  [/course|cover|section|uploaded|the file|template/i, 'book'],
];
export const activityKind = (text: string): 'award' | 'layers' | 'calendar' | 'users' | 'book' | 'check' | 'list' => KINDS.find(([re]) => re.test(text))?.[1] ?? 'list';

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
export const pctOf = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
