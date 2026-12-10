import { useSyncExternalStore } from 'react';

const KEY = 'cca-progress-v1';

import { emptyProgress, sanitize, type CourseProgress, type CourseQuizResult, type ProgressData } from '../../shared/progress';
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
};
