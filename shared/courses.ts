// Courses on Concretio Academy. The FDE Program is built in (its content lives in src/content); every other course is
// made by an admin and stored in the database. Shared by the server (validation) and the app (types).
import { parseYouTube, youTubeLink } from './youtube.js';

export type CourseStatus = 'draft' | 'published' | 'archived';
export const COURSE_STATUSES: CourseStatus[] = ['draft', 'published', 'archived'];

/**
 * What a step of a course is. lesson: text to read (the default, also for steps saved before kinds existed).
 * quiz: questions marked by the server, placed anywhere in the course (Zoho style, after a chapter).
 * assignment: a task the learner hands in (text or a link) and an admin reviews.
 */
export type LessonKind = 'lesson' | 'quiz' | 'assignment';
export const LESSON_KINDS: LessonKind[] = ['lesson', 'quiz', 'assignment'];
export interface CourseLesson {
  id: string; title: string; body: string /* Markdown style text: paragraphs, lists, code, links. For a quiz, its intro; for an assignment, the task */
  video?: string /* optional YouTube link, kept as https://youtu.be/<id>[?t=<seconds>] */
  kind?: LessonKind;
  questions?: CourseQuestion[] /* quiz only */
  passMark?: number /* quiz only: percent needed to pass */
}
/**
 * A question with options. One right option: answer is its index. Several right options ("select all that apply"):
 * multi is true and answers lists every right index; answer is then the first of them.
 */
export interface CourseQuestion { id: string; q: string; options: string[]; answer: number; multi?: boolean; answers?: number[] }

export const kindOf = (l: Pick<CourseLesson, 'kind'>): LessonKind => (l.kind === 'quiz' || l.kind === 'assignment' ? l.kind : 'lesson');
/** The right option indexes of a question, sorted. Empty when none is set yet. */
export const rightOf = (q: CourseQuestion): number[] => {
  const list = q.multi ? (q.answers ?? []) : q.answer >= 0 ? [q.answer] : [];
  return [...new Set(list.filter((x) => Number.isInteger(x) && x >= 0 && x < q.options.length))].sort((a, b) => a - b);
};
/** A learner's answer to one question: one index, or for a multi question the indexes picked. */
export type Picked = number | number[];
/** Right when exactly the right options were picked: all of them, and nothing else. */
export function isRight(q: CourseQuestion, picked: Picked): boolean {
  const want = rightOf(q);
  const got = [...new Set(Array.isArray(picked) ? picked : [picked])].filter((x) => Number.isInteger(x)).sort((a, b) => a - b);
  return want.length > 0 && want.length === got.length && want.every((x, i) => x === got[i]);
}
/** Checks a list of answers sent for these questions. Null when it fits, otherwise what is wrong. */
export function answersProblem(questions: CourseQuestion[], answers: unknown): string | null {
  if (!Array.isArray(answers) || answers.length !== questions.length) return `Send one answer for each of the ${questions.length} questions`;
  for (const [i, a] of answers.entries()) {
    const q = questions[i]!;
    const ok = q.multi ? Array.isArray(a) && a.length > 0 && a.length <= q.options.length && a.every((x) => Number.isInteger(x)) : Number.isInteger(a);
    if (!ok) return `Question ${i + 1} needs ${q.multi ? 'at least one option picked' : 'one option picked'}`;
  }
  return null;
}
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

export const LIMITS = { title: 120, summary: 400, lessons: 120, lessonTitle: 120, lessonBody: 20_000, questions: 50, question: 400, options: 6, option: 200 };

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
  /** Reads one list of questions; where says which quiz, for the messages. */
  // needRight: the final quiz needs its right answers on every save. A quiz among the lessons may be saved without them
  // (an imported quiz whose answers are not known yet); publishProblem refuses to publish it until they are set.
  const readQuestions = (raw: unknown[], where: string, needRight = true): { ok: true; list: CourseQuestion[] } | { ok: false; error: string } => {
    if (raw.length > LIMITS.questions) return { ok: false, error: `${where} can have at most ${LIMITS.questions} questions` };
    const list: CourseQuestion[] = [];
    const pre = where === 'The quiz' ? '' : `${where}, `;
    for (const [i, q] of raw.entries()) {
      const o = (typeof q === 'object' && q !== null ? q : {}) as Record<string, unknown>;
      const text = str(o.q);
      const options = Array.isArray(o.options) ? o.options.map(str) : [];
      const n = `${pre}${pre ? 'question' : 'Question'} ${i + 1}`;
      if (!text || text.length > LIMITS.question) return { ok: false, error: `${n} needs text of at most ${LIMITS.question} characters` };
      if (options.length < 2 || options.length > LIMITS.options || options.some((op) => !op || op.length > LIMITS.option)) return { ok: false, error: `${n} needs 2 to ${LIMITS.options} filled in options` };
      if (o.multi === true) {
        const picks = Array.isArray(o.answers) ? [...new Set(o.answers)].filter((x): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < options.length).sort((a, b) => a - b) : [];
        if (!picks.length && needRight) return { ok: false, error: `${n} needs at least one right answer` };
        list.push({ id: idOf(o.id), q: text, options, answer: picks[0] ?? -1, multi: true, answers: picks });
      } else {
        const fits = Number.isInteger(o.answer) && (o.answer as number) >= 0 && (o.answer as number) < options.length;
        if (!fits && needRight) return { ok: false, error: `${n} needs one correct answer` };
        list.push({ id: idOf(o.id), q: text, options, answer: fits ? o.answer as number : -1 });
      }
    }
    return { ok: true, list };
  };
  const readPassMark = (v: unknown) => { const pm = v === undefined ? 70 : v; return typeof pm === 'number' && Number.isFinite(pm) && pm >= 0 && pm <= 100 ? Math.round(pm) : null; };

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
    const kind = o.kind === 'quiz' || o.kind === 'assignment' ? o.kind : 'lesson';
    if (kind === 'quiz') {
      const qs = readQuestions(Array.isArray(o.questions) ? o.questions : [], `Quiz "${t}"`, false);
      if (!qs.ok) return qs;
      const pm = readPassMark(o.passMark);
      if (pm === null) return { ok: false, error: `Quiz "${t}": the pass mark must be a percentage from 0 to 100` };
      lessons.push({ id: idOf(o.id), title: t, body, kind, questions: qs.list, passMark: pm, ...(video ? { video } : {}) });
    } else lessons.push({ id: idOf(o.id), title: t, body, ...(kind === 'assignment' ? { kind } : {}), ...(video ? { video } : {}) });
  }
  const final = readQuestions(rawQuiz, 'The quiz');
  if (!final.ok) return final;
  const quiz = final.list;
  const pm = b.passMark === undefined ? 70 : b.passMark;
  if (typeof pm !== 'number' || !Number.isFinite(pm) || pm < 0 || pm > 100) return { ok: false, error: 'Pass mark must be a percentage from 0 to 100' };
  return { ok: true, value: { title, summary, body: { lessons, quiz, passMark: Math.round(pm) } } };
}

/** Rules a course must meet before it can be published (a draft may be incomplete). */
export function publishProblem(c: Course): string | null {
  if (!c.body || c.body.lessons.length === 0) return 'Add at least one lesson before publishing';
  for (const l of c.body.lessons) {
    if (kindOf(l) !== 'quiz') continue;
    if (!l.questions?.length) return `The quiz "${l.title}" has no questions yet`;
    const n = l.questions.findIndex((q) => rightOf(q).length === 0);
    if (n >= 0) return `The quiz "${l.title}", question ${n + 1}, has no right answer yet`;
  }
  return null;
}

/** What a learner receives: never the right answers. */
export function forLearner(c: Course): Course {
  if (!c.body) return c;
  const hide = (q: CourseQuestion): CourseQuestion => ({ id: q.id, q: q.q, options: q.options, answer: -1, ...(q.multi ? { multi: true } : {}) });
  return { ...c, body: { ...c.body, quiz: c.body.quiz.map(hide), lessons: c.body.lessons.map((l) => (l.questions ? { ...l, questions: l.questions.map(hide) } : l)) } };
}
