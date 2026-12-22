// Certificates for courses on Concretio Academy. Issued by the server only, from stored progress: every lesson
// done and, when the course has a quiz, the quiz passed (quizzes are graded on the server). Anyone can check a
// certificate by its credential id; the public answer holds a name, a course, a date and a status, nothing else.
import type { TemplateId } from './certTemplates.js';
import type { Course } from './courses.js';
import type { CourseProgress } from './progress.js';

export interface CertificateRecord {
  id: string; // credential id, for example CIO-7KQ2M9XH4P
  userId: string;
  courseId: string;
  /** Snapshots taken when the certificate is issued, so a later rename does not change what was certified. */
  name: string;
  courseTitle: string;
  issuedAt: number;
  revokedAt: number | null;
  revokedBy: string | null;
  /** Why an admin revoked it. Admin listing only: never part of the public verify view. Null when valid or revoked before reasons were stored. */
  revokeReason?: string | null;
  /** The template the certificate was issued with. Null on certificates issued before templates existed: they use the default. */
  templateId: TemplateId | null;
}

/** What the public verify page receives. Never an email, a score or an internal id. */
export interface PublicCertificate { id: string; status: 'valid' | 'revoked'; name: string; course: string; issuedAt: number; revokedAt: number | null }

export const toPublic = (c: CertificateRecord): PublicCertificate => ({
  id: c.id, status: c.revokedAt ? 'revoked' : 'valid', name: c.name, course: c.courseTitle, issuedAt: c.issuedAt, revokedAt: c.revokedAt,
});

/** Credential ids: CIO- plus 10 characters with no look-alikes (no 0, O, 1, I, L). */
export const CREDENTIAL_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CREDENTIAL_ID = /^CIO-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/;
/** Accepts what a person may type: lower case, spaces, a missing CIO- prefix. */
export function normalizeCredential(raw: string): string {
  const s = raw.toUpperCase().replace(/[\s-]/g, '');
  return 'CIO-' + (s.startsWith('CIO') ? s.slice(3) : s);
}

export interface Completion {
  complete: boolean; lessonsDone: number; lessonsTotal: number; quizNeeded: boolean; quizPassed: boolean;
  /** The course has a final assessment, and whether its reviewer has approved this learner's hand-in. */
  finalNeeded: boolean; finalApproved: boolean;
}

/** Whether stored progress completes a course. Lessons count only if they still exist in the course. */
export function completion(c: Course, cp: CourseProgress | undefined): Completion {
  // Optional steps never hold a course up, so they are not counted at all.
  const lessons = (c.body?.lessons ?? []).filter((l) => !l.optional);
  // A quiz among the lessons counts once it is passed (a server result); every other step once it is done.
  const lessonsDone = lessons.filter((l) => (l.kind === 'quiz' ? !!cp?.quizzes?.[l.id]?.passed : !!cp?.lessons[l.id])).length;
  const quizNeeded = (c.body?.quiz.length ?? 0) > 0;
  const quizPassed = !!cp?.quiz?.passed;
  const finalNeeded = !!c.body?.final;
  const finalApproved = !!cp?.finalApproved;
  return {
    complete: lessons.length > 0 && lessonsDone === lessons.length && (!quizNeeded || quizPassed) && (!finalNeeded || finalApproved),
    lessonsDone, lessonsTotal: lessons.length, quizNeeded, quizPassed, finalNeeded, finalApproved,
  };
}
