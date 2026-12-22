// Assignment hand-ins: a learner's answer to an assignment step of a course, and the admin's review of it.
// One record per person, course and step: handing in again replaces the answer and asks for a new review.

export const SUBMISSION_STATUSES = ['submitted', 'reviewed', 'redo', 'rejected'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export const SUBMISSION_LABEL: Record<SubmissionStatus, string> = { submitted: 'Waiting for review', reviewed: 'Reviewed', redo: 'Needs work', rejected: 'Rejected' };

export interface SubmissionRecord {
  userId: string; courseId: string; lessonId: string;
  text: string; link: string | null;
  status: SubmissionStatus; feedback: string | null; reviewedBy: string | null;
  submittedAt: number; reviewedAt: number | null; attempts: number;
}

/** The final assessment of a course is stored as a hand-in with this id in place of a lesson id. */
export const FINAL_STEP = 'final';

export const SUBMISSION_LIMITS = { text: 10_000, link: 500, feedback: 2_000 };

/** Checks a hand-in from a learner: a written answer, a link, or both; at least one. */
export function readSubmission(raw: unknown): { ok: true; text: string; link: string | null } | { ok: false; error: string } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = typeof o.text === 'string' ? o.text.trim() : '';
  const linkRaw = typeof o.link === 'string' ? o.link.trim() : '';
  if (text.length > SUBMISSION_LIMITS.text) return { ok: false, error: `The answer is too long (at most ${SUBMISSION_LIMITS.text} characters)` };
  if (linkRaw.length > SUBMISSION_LIMITS.link) return { ok: false, error: 'The link is too long' };
  let link: string | null = null;
  if (linkRaw) {
    try { const u = new URL(linkRaw); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('protocol'); link = u.toString(); }
    catch { return { ok: false, error: 'The link must start with https://' }; }
  }
  if (!text && !link) return { ok: false, error: 'Write an answer or add a link' };
  return { ok: true, text, link };
}

/** Checks a review: reviewed, needs work or rejected. Needs work and a rejection must say why, so the learner knows what happened. */
export function readReview(raw: unknown): { ok: true; status: 'reviewed' | 'redo' | 'rejected'; feedback: string | null } | { ok: false; error: string } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (o.status !== 'reviewed' && o.status !== 'redo' && o.status !== 'rejected') return { ok: false, error: 'Status must be reviewed, redo or rejected' };
  const feedback = typeof o.feedback === 'string' ? o.feedback.trim() : '';
  if (feedback.length > SUBMISSION_LIMITS.feedback) return { ok: false, error: `Feedback is too long (at most ${SUBMISSION_LIMITS.feedback} characters)` };
  // Feedback is shown as rich text, and the renderer also reads quoted lines again. So refuse any playable or external embed anywhere in
  // the text: only plain pictures of this course, ![name](media:<id>), are allowed (older feedback may hold them).
  if (/!(?:video|audio|file|pdf)\[/.test(feedback) || /!\[[^\]\n]*\]\((?!media:[\w-]{1,64}\))/.test(feedback)) return { ok: false, error: 'Feedback can include only pictures uploaded to this course' };
  if (o.status === 'redo' && !feedback) return { ok: false, error: 'Say what needs work, so the learner knows what to change' };
  if (o.status === 'rejected' && !feedback) return { ok: false, error: 'Say why it is rejected, so the learner knows' };
  return { ok: true, status: o.status, feedback: feedback || null };
}

/** Badge colour of a hand-in: waiting is yellow, needs work blue, rejected red, accepted green. */
export const SUBMISSION_TONE: Record<SubmissionStatus, 'ok' | 'warn' | 'info' | 'bad'> = { submitted: 'warn', reviewed: 'ok', redo: 'info', rejected: 'bad' };
