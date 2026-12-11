// Learner insights. Time spent comes from learning events: while a lesson is open and the tab is visible, the app
// sends the seconds it was open every 30 seconds. Everything else (quizzes, lessons, completion) comes from saved
// progress. Shared by the server (it stores events and works out the numbers) and the app (types).
import type { Course } from './courses.js';
import type { ProgressData } from './progress.js';

export const HEARTBEAT_MS = 30_000;
/** A batch is what one heartbeat sends. Seconds per event are capped, so a stuck timer cannot add hours. */
export const EVENT_LIMITS = { batch: 20, seconds: 120, lesson: 60 };
/** A quiz below this share of right answers counts as a weak topic. */
export const WEAK_BELOW = 0.7;

export interface LearnEvent {
  id: string;
  userId: string;
  course: string; // a stored course id
  lesson: string | null;
  seconds: number;
  day: string; // the learner's own calendar day, YYYY-MM-DD, so streaks match what they see
  at: number;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);
export function dayShift(day: string, n: number): string {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** A day the client sends is trusted only within one day of the server's date (time zones differ). */
export const plausibleDay = (day: unknown, now: number): day is string =>
  typeof day === 'string' && DAY_RE.test(day) && [-1, 0, 1].some((n) => dayShift(utcDay(now), n) === day);

type EventInput = { course: string; lesson: string | null; seconds: number; day: string };
/** Checks one heartbeat batch. knownCourse says whether a course id exists. */
export function validateEvents(input: unknown, knownCourse: (id: string) => boolean, now: number): { ok: true; events: EventInput[] } | { ok: false; error: string } {
  const list = (input as { events?: unknown })?.events;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: 'Send events as a list' };
  if (list.length > EVENT_LIMITS.batch) return { ok: false, error: `At most ${EVENT_LIMITS.batch} events at once` };
  const out: EventInput[] = [];
  for (const raw of list) {
    const e = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const course = typeof e.course === 'string' ? e.course : '';
    if (!knownCourse(course)) return { ok: false, error: 'Unknown course' };
    const lesson = e.lesson === null || e.lesson === undefined ? null : typeof e.lesson === 'string' && e.lesson.length <= EVENT_LIMITS.lesson ? e.lesson : undefined;
    if (lesson === undefined) return { ok: false, error: 'Bad lesson id' };
    const seconds = e.seconds;
    if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 1 || seconds > EVENT_LIMITS.seconds) return { ok: false, error: `Seconds must be a whole number from 1 to ${EVENT_LIMITS.seconds}` };
    if (!plausibleDay(e.day, now)) return { ok: false, error: 'Bad day' };
    out.push({ course, lesson, seconds, day: e.day as string });
  }
  return { ok: true, events: out };
}

/** Current and best run of consecutive days. The current run may end yesterday (today is not over yet). */
export function streakOf(days: Iterable<string>, today: string): { current: number; best: number } {
  const set = new Set(days);
  const sorted = [...set].filter((d) => DAY_RE.test(d)).sort();
  let best = 0, run = 0, prev: string | null = null;
  for (const d of sorted) { run = prev && dayShift(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  let current = 0;
  let cur = set.has(today) ? today : dayShift(today, -1);
  while (set.has(cur)) { current++; cur = dayShift(cur, -1); }
  return { current, best };
}

export interface Weak { id: string; best: number; total: number }
export interface MyInsights {
  today: string;
  time: { total: number; week: number; byCourse: Record<string, number>; daily: { day: string; seconds: number }[] };
  streak: { current: number; best: number };
  activeDays: number;
  quiz: { right: number; questions: number; quizzes: number; accuracy: number | null };
  weak: Weak[];
  completed: string[]; // course ids
}

const done = (c: Course, p: ProgressData) => {
  const cp = p.courses[c.id];
  const lessons = c.body?.lessons ?? [];
  return !!cp && lessons.length > 0 && lessons.every((l) => cp.lessons[l.id]) && (!(c.body?.quiz.length) || !!cp.quiz?.passed);
};

/**
 * One person's insights. Days counted for the streak are the days with learning events plus the days the app
 * already recorded as active in progress. Quiz accuracy uses the best attempt of each quiz.
 */
export function myInsights(p: ProgressData, events: LearnEvent[], courses: Course[], today: string): MyInsights {
  const weekStart = dayShift(today, -6);
  const byCourse: Record<string, number> = {};
  const perDay = new Map<string, number>();
  let total = 0, week = 0;
  for (const e of events) {
    total += e.seconds;
    if (e.day >= weekStart && e.day <= today) week += e.seconds;
    byCourse[e.course] = (byCourse[e.course] ?? 0) + e.seconds;
    perDay.set(e.day, (perDay.get(e.day) ?? 0) + e.seconds);
  }
  const daily = Array.from({ length: 14 }, (_, i) => { const day = dayShift(today, i - 13); return { day, seconds: perDay.get(day) ?? 0 }; });
  const days = new Set([...perDay.keys(), ...p.days]);
  let right = 0, questions = 0, quizzes = 0;
  const weak: Weak[] = [];
  for (const c of courses) {
    const q = p.courses[c.id]?.quiz;
    if (!q?.total) continue;
    right += q.best; questions += q.total; quizzes++;
    if (!q.passed) weak.push({ id: c.id, best: q.best, total: q.total });
  }
  weak.sort((a, b) => a.best / a.total - b.best / b.total);
  const completed = courses.filter((c) => done(c, p)).map((c) => c.id);
  return {
    today, time: { total, week, byCourse, daily }, streak: streakOf(days, today), activeDays: days.size,
    quiz: { right, questions, quizzes, accuracy: questions ? Math.round((right / questions) * 100) : null }, weak, completed,
  };
}

/** Time spent per person, for the team and organisation views. Never quiz answers. */
export interface PersonTime { id: string; week: number; total: number; lastAt: number; byCourse: Record<string, number> }
export function timeByPerson(ids: string[], events: LearnEvent[], today: string): PersonTime[] {
  const weekStart = dayShift(today, -6);
  const out = new Map(ids.map((id) => [id, { id, week: 0, total: 0, lastAt: 0, byCourse: {} as Record<string, number> }]));
  for (const e of events) {
    const r = out.get(e.userId);
    if (!r) continue;
    r.total += e.seconds;
    if (e.day >= weekStart && e.day <= today) r.week += e.seconds;
    r.lastAt = Math.max(r.lastAt, e.at);
    r.byCourse[e.course] = (r.byCourse[e.course] ?? 0) + e.seconds;
  }
  return [...out.values()];
}

/** The course funnel from each person's percent complete: started (above 0), halfway (50 or more), completed (100). */
export function funnel(pcts: number[]): { people: number; started: number; halfway: number; completed: number } {
  return { people: pcts.length, started: pcts.filter((x) => x > 0).length, halfway: pcts.filter((x) => x >= 50).length, completed: pcts.filter((x) => x >= 100).length };
}

/** Seconds as people read them: 45 s, 12 min, 3 h 20 min. */
export function fmtSeconds(s: number): string {
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** CSV with every cell quoted, and cells that start like a formula made safe for spreadsheets. */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    let s = v === null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
