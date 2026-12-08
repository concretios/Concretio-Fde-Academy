// Courses on Concretio Academy. The FDE Program is built in (its content lives in src/content); every other course is
// made by an admin and stored in the database. Shared by the server (validation) and the app (types).
import { parseYouTube, youTubeLink } from './youtube.js';

export type CourseStatus = 'draft' | 'published' | 'archived';
export const COURSE_STATUSES: CourseStatus[] = ['draft', 'published', 'archived'];

export interface CourseLesson {
  id: string; title: string; body: string /* Markdown style text: paragraphs, lists, code, links */
  video?: string /* optional YouTube link, kept as https://youtu.be/<id>[?t=<seconds>] */
}
export interface CourseQuestion { id: string; q: string; options: string[]; answer: number /* index of the right option */ }
export interface CourseBody { lessons: CourseLesson[]; quiz: CourseQuestion[]; passMark: number /* percent needed to pass */ }

/**
 * Who can take a course. everyone: it is in every catalog. assigned: only the people an admin assigned it to (and
 * admins) can see or open it. Courses saved before this existed have no value and count as everyone.
 */
export type CourseAccess = 'everyone' | 'assigned';
export const COURSE_ACCESS: CourseAccess[] = ['everyone', 'assigned'];

export interface Course {
  id: string; slug: string; title: string; summary: string; status: CourseStatus;
  builtin?: boolean; // FDE Program: content in code, cannot be edited here
  access?: CourseAccess;
  /** The id of an image uploaded to this course, shown on its card. */
  cover?: string | null;
  body: CourseBody | null;
  createdBy: string | null; createdAt: number; updatedAt: number; publishedAt: number | null;
}

/** The FDE Program is open to everyone; any other course follows its own setting. */
export const accessOf = (c: Pick<Course, 'access' | 'builtin'>): CourseAccess => (!c.builtin && c.access === 'assigned' ? 'assigned' : 'everyone');

/** One person on a course's list: an admin assigned it to them. On an everyone course it marks it as theirs to do. */
export interface EnrollmentRecord { userId: string; courseId: string; by: string | null; at: number }

/** The FDE Program is course 1. Its progress keeps living in the existing progress fields, so nothing moves. */
export const FDE_COURSE: Course = {
  id: 'fde', slug: 'fde', title: 'FDE Program: AI assisted engineering with Claude Code', builtin: true, status: 'published',
  summary: 'Nine modules, from your first prompt to an end to end client case. Lessons, quizzes, playground exercises, assignments and a final assessment.',
  body: null, createdBy: null, createdAt: 0, updatedAt: 0, publishedAt: 0,
};

export const LIMITS = { title: 120, summary: 400, lessons: 100, lessonTitle: 120, lessonBody: 20_000, questions: 50, question: 400, options: 6, option: 200 };

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60).replace(/^-|-$/g, '');

type Result = { ok: true; value: { title: string; summary: string; body: CourseBody } } | { ok: false; error: string };
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Checks what an admin sends for a course. Ids already on lessons and questions are kept, so editing a published
 * course keeps learners' progress; new ones get an id from makeId.
 */
export function validateCourseInput(input: unknown, makeId: () => string): Result {
  if (typeof input !== 'object' || input === null) return { ok: false, error: 'Send the course as JSON' };
  const x = input as Record<string, unknown>;
  const title = str(x.title), summary = str(x.summary);
  if (title.length < 3 || title.length > LIMITS.title) return { ok: false, error: `Title must be 3 to ${LIMITS.title} characters` };
  if (summary.length > LIMITS.summary) return { ok: false, error: `Summary must be at most ${LIMITS.summary} characters` };
  const b = (typeof x.body === 'object' && x.body !== null ? x.body : {}) as Record<string, unknown>;
  const rawLessons = Array.isArray(b.lessons) ? b.lessons : [];
  const rawQuiz = Array.isArray(b.quiz) ? b.quiz : [];
  if (rawLessons.length > LIMITS.lessons) return { ok: false, error: `A course can have at most ${LIMITS.lessons} lessons` };
  if (rawQuiz.length > LIMITS.questions) return { ok: false, error: `A quiz can have at most ${LIMITS.questions} questions` };
  const seen = new Set<string>();
  const idOf = (v: unknown) => {
    const id = typeof v === 'string' && /^[\w-]{1,40}$/.test(v) && !seen.has(v) ? v : makeId();
    seen.add(id);
    return id;
  };
  const lessons: CourseLesson[] = [];
  for (const [i, l] of rawLessons.entries()) {
    const o = (typeof l === 'object' && l !== null ? l : {}) as Record<string, unknown>;
    const t = str(o.title), body = typeof o.body === 'string' ? o.body : '';
    if (!t || t.length > LIMITS.lessonTitle) return { ok: false, error: `Lesson ${i + 1} needs a title of at most ${LIMITS.lessonTitle} characters` };
    if (body.length > LIMITS.lessonBody) return { ok: false, error: `Lesson ${i + 1} is too long (at most ${LIMITS.lessonBody} characters)` };
    const rawVideo = str(o.video);
    let video: string | undefined;
    if (rawVideo) {
      const v = parseYouTube(rawVideo);
      if (!v) return { ok: false, error: `Lesson ${i + 1}: the video must be a link to one YouTube video (youtu.be/... or youtube.com/watch?v=...)` };
      video = youTubeLink(v);
    }
    lessons.push({ id: idOf(o.id), title: t, body, ...(video ? { video } : {}) });
  }
  const quiz: CourseQuestion[] = [];
  for (const [i, q] of rawQuiz.entries()) {
    const o = (typeof q === 'object' && q !== null ? q : {}) as Record<string, unknown>;
    const text = str(o.q);
    const options = Array.isArray(o.options) ? o.options.map(str) : [];
    if (!text || text.length > LIMITS.question) return { ok: false, error: `Question ${i + 1} needs text of at most ${LIMITS.question} characters` };
    if (options.length < 2 || options.length > LIMITS.options || options.some((op) => !op || op.length > LIMITS.option)) return { ok: false, error: `Question ${i + 1} needs 2 to ${LIMITS.options} filled in options` };
    if (!Number.isInteger(o.answer) || (o.answer as number) < 0 || (o.answer as number) >= options.length) return { ok: false, error: `Question ${i + 1} needs one correct answer` };
    quiz.push({ id: idOf(o.id), q: text, options, answer: o.answer as number });
  }
  const pm = b.passMark === undefined ? 70 : b.passMark;
  if (typeof pm !== 'number' || !Number.isFinite(pm) || pm < 0 || pm > 100) return { ok: false, error: 'Pass mark must be a percentage from 0 to 100' };
  return { ok: true, value: { title, summary, body: { lessons, quiz, passMark: Math.round(pm) } } };
}

/** Rules a course must meet before it can be published (a draft may be incomplete). */
export function publishProblem(c: Course): string | null {
  if (!c.body || c.body.lessons.length === 0) return 'Add at least one lesson before publishing';
  return null;
}

/** What a learner receives: never the right answers. */
export function forLearner(c: Course): Course {
  if (!c.body) return c;
  return { ...c, body: { ...c.body, quiz: c.body.quiz.map((q) => ({ ...q, answer: -1 })) } };
}
