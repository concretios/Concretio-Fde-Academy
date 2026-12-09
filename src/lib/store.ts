import { useSyncExternalStore } from 'react';

const KEY = 'cca-progress-v1';

import { emptyProgress, sanitize, type CourseProgress, type CourseQuizResult, type AssignmentState, type FinalState, type Goal, type ProgressData, type SfLevel, type QuizResult, type TimeBudget, type Track } from '../../shared/progress';
import { newMilestones } from '../../shared/milestones';
import { celebrate } from './celebrate';
export type { AssignmentState, FinalState, Goal, QuizResult, SfLevel, TimeBudget, Track };
export type Progress = ProgressData;

const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

const empty = (): Progress => emptyProgress(prefersDark ? 'dark' : 'light');

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const p = JSON.parse(raw); return { ...sanitize(p), theme: p.theme === 'dark' ? 'dark' : 'light' }; }
  } catch { /* storage unavailable */ }
  return empty();
}

let state: Progress = load();
const subs = new Set<() => void>();
const changeSubs = new Set<(s: Progress, silent: boolean) => void>();
export const onProgressChange = (cb: (s: Progress, silent: boolean) => void) => { changeSubs.add(cb); return () => { changeSubs.delete(cb); }; };
export const getProgress = () => state;

function today(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function commit(next: Progress, log?: string, silent = false) {
  const t = Date.now();
  const days = silent || next.days.includes(today()) ? next.days : [...next.days, today()];
  const history = log ? [{ t, text: log }, ...next.history].slice(0, 150) : next.history;
  state = { ...next, days, history };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  subs.forEach((f) => f());
  changeSubs.forEach((f) => f(state, silent));
}

export function useProgress(): Progress {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => { subs.delete(cb); }; },
    () => state,
  );
}

export const actions = {
  setTheme(theme: 'light' | 'dark') { commit({ ...state, theme }); },
  setTrack(track: Track | null) { commit({ ...state, track }); },
  /** Save the answers from the first sign-in questions. Pass nulls to skip. */
  setProfile(goal: Goal | null, time: TimeBudget | null, sf?: SfLevel | null) { commit({ ...state, profile: { goal, time, done: true, at: Date.now(), sf: sf === undefined ? state.profile.sf : sf, all: state.profile.all, share: state.profile.share } }); },
  /** Opt in or out of the program wall. Only a name and milestones are shown, and only when this is on. */
  setShare(share: boolean) { commit({ ...state, profile: { ...state.profile, share, at: Date.now() } }); },
  /** Show everything (hidden modules, or the Salesforce program) instead of only the learner's own path. */
  setShowAll(all: boolean) { commit({ ...state, profile: { ...state.profile, all, at: Date.now() } }); },
  /** Pick (or clear) the level on the Salesforce FDE program. Only shapes what we show; nothing is locked. */
  setSfLevel(sf: SfLevel | null) { commit({ ...state, profile: { ...state.profile, sf, at: Date.now() } }); },
  /** Tick or untick one item of the Salesforce FDE program. */
  toggleSf(id: string, title: string) {
    const done = !state.sf[id]?.done;
    const before = state;
    commit({ ...state, sf: { ...state.sf, [id]: { done, u: Date.now() } } }, done ? `Completed on the Salesforce path: ${title}` : undefined);
    if (done) celebrate(newMilestones(before, state)); // only a tick the learner just made, never data loaded from the account
  },
  viewLesson(id: string, title: string) {
    const first = !state.lessonsViewed[id];
    commit({ ...state, lessonsViewed: { ...state.lessonsViewed, [id]: Date.now() } }, first ? `Started lesson: ${title}` : undefined);
  },
  markLesson(id: string, title: string, done: boolean) {
    commit({ ...state, lessonsManual: { ...state.lessonsManual, [id]: done } }, done ? `Completed lesson: ${title}` : undefined);
  },
  recordQuiz(id: string, title: string, score: number, total: number, answers?: number[]) {
    const prev = state.quiz[id];
    const r: QuizResult = {
      best: Math.max(prev?.best ?? 0, score), last: score, total,
      attempts: (prev?.attempts ?? 0) + 1, at: Date.now(), ...(answers ? { answers } : {}),
    };
    commit({ ...state, quiz: { ...state.quiz, [id]: r } }, `Quiz ${score}/${total}: ${title}`);
  },
  recordExercise(id: string, title: string, ok: boolean) {
    const prev = state.exercises[id] ?? { done: false, attempts: 0 };
    const first = ok && !prev.done;
    commit(
      { ...state, exercises: { ...state.exercises, [id]: { done: prev.done || ok, attempts: prev.attempts + 1 } } },
      first ? `Solved exercise: ${title}` : undefined,
    );
  },
  toggleCheck(id: string, idx: number) {
    const a = state.assignments[id] ?? { checked: [], done: false, notes: '' };
    const checked = a.checked.includes(idx) ? a.checked.filter((i) => i !== idx) : [...a.checked, idx];
    commit({ ...state, assignments: { ...state.assignments, [id]: { ...a, checked, done: a.done && !a.checked.includes(idx), u: Date.now() } } });
  },
  setNotes(id: string, notes: string) {
    const a = state.assignments[id] ?? { checked: [], done: false, notes: '' };
    commit({ ...state, assignments: { ...state.assignments, [id]: { ...a, notes, u: Date.now() } } });
  },
  completeAssignment(id: string, title: string, done: boolean) {
    const a = state.assignments[id] ?? { checked: [], done: false, notes: '' };
    commit(
      { ...state, assignments: { ...state.assignments, [id]: { ...a, done, at: done ? Date.now() : undefined, u: Date.now() } } },
      done ? `Completed assignment: ${title}` : undefined,
    );
  },
  togglePractical(taskId: string, idx: number) {
    const cur = state.finalPractical[taskId] ?? [];
    const next = cur.includes(idx) ? cur.filter((i) => i !== idx) : [...cur, idx];
    commit({ ...state, finalPractical: { ...state.finalPractical, [taskId]: next }, finalPracticalAt: { ...state.finalPracticalAt, [taskId]: Date.now() } });
  },
  /** Store the final exam result the server marked (the server keeps its own copy; this only updates the screen). */
  setFinal(final: FinalState, score: number, total: number) {
    commit({ ...state, final }, `Final assessment theory: ${score}/${total} (${total ? Math.round((score / total) * 100) : 0}%)`);
  },
  /** Result of the Salesforce exam. Same rules as the theory exam: the best score and a pass are never lost. */
  saveSfFinal(score: number, total: number, passMark: number) {
    const pct = total ? Math.round((score / total) * 100) : 0;
    const prev = state.sfFinal;
    const passed = pct >= passMark || (prev?.passed ?? false);
    commit({ ...state, sfFinal: { score, total, passed, at: Date.now(), attempts: (prev?.attempts ?? 0) + 1 } }, `Salesforce exam: ${score}/${total} (${pct}%)`);
  },
  /** Mark a lesson of an admin-made course as done. Saved once: the first time done is kept. */
  markCourseLesson(courseId: string, lessonId: string, title: string) {
    const c = state.courses[courseId] ?? { lessons: {}, quiz: null };
    if (c.lessons[lessonId]) return;
    commit({ ...state, courses: { ...state.courses, [courseId]: { ...c, lessons: { ...c.lessons, [lessonId]: Date.now() } } } }, `Completed lesson: ${title}`);
  },
  /** Store the course quiz result the server graded (the server keeps its own copy; this only updates the screen). */
  setCourseQuiz(courseId: string, quiz: CourseQuizResult, title: string, score: number, total: number) {
    const c = state.courses[courseId] ?? { lessons: {}, quiz: null };
    commit({ ...state, courses: { ...state.courses, [courseId]: { ...c, quiz } } }, `Quiz ${score}/${total}: ${title}`);
  },
  /** Store the course progress the server sent after grading a quiz among the lessons, or after an assignment was handed in. */
  setCourseProgress(courseId: string, progress: CourseProgress, note: string) {
    const c = state.courses[courseId] ?? { lessons: {}, quiz: null };
    commit({ ...state, courses: { ...state.courses, [courseId]: { ...c, ...progress, lessons: { ...progress.lessons, ...c.lessons } } } }, note);
  },
  /** Replace everything (used after sign-in merge and on sign-out). Silent: does not trigger a cloud save. */
  replaceProgress(next: Progress, silent = true) { commit({ ...next, theme: state.theme }, undefined, silent); },
  reset() {
    const theme = state.theme;
    commit({ ...empty(), theme });
  },
};

export function streak(days: string[]): { current: number; best: number } {
  const set = new Set(days);
  const sorted = [...set].sort();
  let best = 0, run = 0, prev: Date | null = null;
  for (const s of sorted) {
    const d = new Date(s + 'T00:00:00');
    run = prev && Math.round((d.getTime() - prev.getTime()) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let current = 0;
  const cur = new Date();
  if (!set.has(today(cur))) cur.setDate(cur.getDate() - 1);
  while (set.has(today(cur))) { current++; cur.setDate(cur.getDate() - 1); }
  return { current, best };
}
