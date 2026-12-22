import { promises as fs } from 'node:fs';
import path from 'node:path';
import { sanitize, type ProgressData } from '../shared/progress.js';
import { compressCourse, expandCourse, type Course, type EnrollmentRecord, type ModuleRecord } from '../shared/courses.js';
import type { CertificateRecord } from '../shared/certificates.js';
import { DEFAULT_SETTINGS, templateById, validateSettings, type CertSettings } from '../shared/certTemplates.js';
import type { DueRecord } from '../shared/due.js';
import type { MediaRecord } from '../shared/media.js';
import type { SubmissionRecord } from '../shared/submissions.js';
import type { LearnEvent } from '../shared/insights.js';
import { seedCourses } from './seed.js';

export const ROLES = ['admin', 'manager', 'learner'] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);

// passwordHash is only set on accounts created before Google sign in. New accounts have none.
// role is the stored role (learner by default). managerId points at the person's manager, if any.
// disabled accounts cannot sign in or use the API; their progress is kept.
// envAdminDone: ADMIN_EMAILS has already made this account an admin once. From then on the stored role decides,
// so another admin can change it in the app without a config change or a restart.
export interface UserRecord { id: string; email: string; name: string; passwordHash: string | null; googleSub: string | null; createdAt: number; role?: Role; managerId?: string | null; disabled?: boolean; envAdminDone?: boolean; failedLogins?: number; lockedUntil?: number | null; sessionsValidFrom?: number | null }
/** A password reset link. Only the SHA-256 of the token is stored; the token itself is only in the email. */
export interface ResetTokenRecord { hash: string; userId: string; expiresAt: number; usedAt: number | null; createdAt: number; createdBy: string | null }
export interface ProgressRecord { data: ProgressData; updatedAt: number }
// One message in a person's notification panel. link is an in-app hash route such as #/users.
/** Read notifications are deleted this long after they were read. */
const READ_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
export interface NotificationRecord { id: string; userId: string; text: string; link: string | null; at: number; read: boolean; readAt?: number | null }
// A role (and manager) waiting for an email address. Applied the first time that person signs in.
export interface InviteRecord { email: string; role: Role; managerId: string | null; invitedBy: string | null; at: number }
/** A named set of people (a department, a project, a cohort), so a course or a due date can go to all of them at once. */
export interface GroupRecord { id: string; name: string; description: string; createdBy: string | null; createdAt: number }
export interface GroupMemberRecord { groupId: string; userId: string; at: number }
// One line of the admin activity log. actorId is null for things the system did.
export interface ActivityRecord { id: string; actorId: string | null; text: string; at: number }

export interface Store {
  kind: 'postgres' | 'file';
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  createUser(u: UserRecord): Promise<void>;
  setGoogleSub(userId: string, sub: string): Promise<void>;
  setRole(userId: string, role: Role): Promise<void>;
  /** Stores the admin role given by ADMIN_EMAILS and marks it as given, so it is applied only once. */
  claimEnvAdmin(userId: string): Promise<void>;
  setManager(userId: string, managerId: string | null): Promise<void>;
  getProgress(userId: string): Promise<ProgressRecord | null>;
  /** Saves progress. at sets the last active time (the demo seed uses it); it defaults to now. */
  saveProgress(userId: string, data: ProgressData, at?: number): Promise<number>;
  listAll(): Promise<{ user: UserRecord; progress: ProgressRecord | null }[]>;
  addNotifications(list: NotificationRecord[]): Promise<void>;
  listNotifications(userId: string, limit: number): Promise<NotificationRecord[]>;
  /** Marks the given ids as read, or all of them when ids is null. Only the person's own notifications. */
  markRead(userId: string, ids: string[] | null): Promise<void>;
  setDisabled(userId: string, disabled: boolean): Promise<void>;
  setPassword(userId: string, passwordHash: string | null): Promise<void>;
  /** Sessions issued before this time stop working (set when the person signs out). */
  setSessionsValidFrom(userId: string, at: number): Promise<void>;
  /** Counts one wrong password. When the count reaches lockAfter, the account is locked until lockUntil. Atomic. */
  recordFailedLogin(userId: string, lockAfter: number, lockUntil: number): Promise<{ failed: number; lockedUntil: number | null }>;
  /** Clears the wrong password count and any lock. */
  clearLoginFailures(userId: string): Promise<void>;
  addResetToken(t: ResetTokenRecord): Promise<void>;
  /** Marks the token used and returns its person, if it exists, is unused and has not expired. Works once, even when raced. */
  useResetToken(hash: string, now: number): Promise<string | null>;
  /** Removes every reset link of this person (after a reset, every other link stops working). */
  dropResetTokens(userId: string): Promise<void>;
  /** Sets due dates, one row per person and course, replacing any earlier date for that pair. */
  putDue(list: DueRecord[]): Promise<void>;
  listDue(filter?: { userIds?: string[]; courseId?: string }): Promise<DueRecord[]>;
  deleteDue(userId: string, courseId: string): Promise<void>;
  /** Records that a reminder went out for this exact date. False when it was already recorded (or the date changed). Atomic. */
  markReminded(userId: string, courseId: string, due: string, key: string): Promise<boolean>;
  listInvites(): Promise<InviteRecord[]>;
  getInvite(email: string): Promise<InviteRecord | null>;
  putInvite(i: InviteRecord): Promise<void>;
  deleteInvite(email: string): Promise<void>;
  addActivity(a: ActivityRecord): Promise<void>;
  listActivity(limit: number): Promise<ActivityRecord[]>;
  /** Courses made by admins (the built-in FDE course is not stored). */
  listCourses(): Promise<Course[]>;
  getCourse(id: string): Promise<Course | null>;
  getCourseBySlug(slug: string): Promise<Course | null>;
  /** Inserts or replaces the course with this id. */
  putCourse(c: Course): Promise<void>;
  /**
   * Shared modules: blocks of steps that several courses use. getStore() hands out a store that fills them into every
   * course it returns and turns them back into links when a course is saved, so the rest of the app sees plain courses.
   */
  listModules(): Promise<ModuleRecord[]>;
  getModule(id: string): Promise<ModuleRecord | null>;
  putModule(m: ModuleRecord): Promise<void>;
  deleteModule(id: string): Promise<void>;
  /**
   * Removes a course with its assignments, due dates and media rows, in one step. Files in storage are removed by
   * the caller first. Certificates, learning events and progress stay: certificates keep their own copy of the title.
   */
  deleteCourse(id: string): Promise<void>;
  /** Inserts or replaces the media row with this id. */
  putMedia(m: MediaRecord): Promise<void>;
  getMedia(id: string): Promise<MediaRecord | null>;
  listMedia(filter?: { courseId?: string }): Promise<MediaRecord[]>;
  deleteMedia(id: string): Promise<void>;
  /** Inserts or replaces the hand-in of this person for this assignment step. */
  putSubmission(s: SubmissionRecord): Promise<void>;
  getSubmission(userId: string, courseId: string, lessonId: string): Promise<SubmissionRecord | null>;
  listSubmissions(filter?: { courseId?: string; userId?: string }): Promise<SubmissionRecord[]>;
  listGroups(): Promise<GroupRecord[]>;
  /** Inserts or replaces the group with this id. */
  putGroup(g: GroupRecord): Promise<void>;
  /** Deletes the group and its member list (people and their progress are untouched). */
  deleteGroup(id: string): Promise<void>;
  listGroupMembers(filter?: { groupId?: string; userIds?: string[] }): Promise<GroupMemberRecord[]>;
  /** Adds people to a group. Anyone already in it is left as is. */
  addGroupMembers(list: GroupMemberRecord[]): Promise<void>;
  /** False when the person was not in the group. */
  removeGroupMember(groupId: string, userId: string): Promise<boolean>;
  /** Puts people on a course's list. Anyone already on it keeps their first record. */
  addEnrollments(list: EnrollmentRecord[]): Promise<void>;
  listEnrollments(filter?: { userIds?: string[]; courseId?: string }): Promise<EnrollmentRecord[]>;
  /** Takes one person off a course's list. False when they were not on it. */
  deleteEnrollment(userId: string, courseId: string): Promise<boolean>;
  /** Issues a certificate unless this person already has one for this course; returns the one that is stored. */
  issueCertificate(c: CertificateRecord): Promise<{ cert: CertificateRecord; created: boolean }>;
  getCertificate(id: string): Promise<CertificateRecord | null>;
  listCertificates(filter?: { userId?: string }): Promise<CertificateRecord[]>;
  /** Revokes (revokedAt set, with who and why) or reinstates (all null: the reason is cleared too). */
  setCertificateRevoked(id: string, revokedAt: number | null, revokedBy: string | null, revokeReason?: string | null): Promise<void>;
  /** The certificate and badge template settings. The defaults when nothing was saved (or what was saved no longer validates). */
  getCertSettings(): Promise<CertSettings>;
  saveCertSettings(s: CertSettings): Promise<void>;
  /** Learning events (time spent on lessons). */
  addEvents(list: LearnEvent[]): Promise<void>;
  /** Events of these people (all people when userIds is omitted). */
  listEvents(filter?: { userIds?: string[] }): Promise<LearnEvent[]>;
}

/* ---------------- Postgres (production: Neon, Vercel Postgres, Render Postgres, any DATABASE_URL) ---------------- */
async function createPgStore(url: string): Promise<Store> {
  const { default: pg } = await import('pg');
  const local = /localhost|127\.0\.0\.1/.test(url);
  // Neon adds channel_binding and sslmode to its connection strings. node-postgres does not support
  // channel_binding, and we set TLS explicitly below, so drop both.
  const u = new URL(url);
  u.searchParams.delete('channel_binding');
  u.searchParams.delete('sslmode');
  // Neon serves a publicly trusted certificate, so verify it fully; other hosts keep the lenient default.
  const neon = /\.neon\.tech$/.test(u.hostname);
  const pool = new pg.Pool({
    connectionString: u.toString(),
    max: 3,
    connectionTimeoutMillis: 10000,
    ssl: process.env.PGSSL === 'disable' || local ? false : neon ? true : { rejectUnauthorized: false },
  });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS academy_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_progress (
      user_id TEXT PRIMARY KEY REFERENCES academy_users(id) ON DELETE CASCADE,
      data JSONB NOT NULL,
      updated_at BIGINT NOT NULL
    );
    ALTER TABLE academy_users ALTER COLUMN password_hash DROP NOT NULL;
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS google_sub TEXT;
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'learner';
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS manager_id TEXT REFERENCES academy_users(id) ON DELETE SET NULL;
    CREATE TABLE IF NOT EXISTS academy_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      link TEXT,
      at BIGINT NOT NULL,
      read BOOLEAN NOT NULL DEFAULT FALSE
    );
    ALTER TABLE academy_notifications ADD COLUMN IF NOT EXISTS read_at BIGINT;
    CREATE INDEX IF NOT EXISTS academy_notifications_user_at ON academy_notifications (user_id, at DESC);
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS disabled BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS env_admin_done BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS academy_invites (
      email TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      manager_id TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      invited_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_activity (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      text TEXT NOT NULL,
      at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS academy_activity_at ON academy_activity (at DESC);
    CREATE TABLE IF NOT EXISTS academy_courses (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      body JSONB NOT NULL,
      created_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL,
      published_at BIGINT
    );
    CREATE TABLE IF NOT EXISTS academy_modules (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      lessons JSONB NOT NULL,
      created_by TEXT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_certificates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL,
      name TEXT NOT NULL,
      course_title TEXT NOT NULL,
      issued_at BIGINT NOT NULL,
      revoked_at BIGINT,
      revoked_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      UNIQUE (user_id, course_id)
    );
    CREATE TABLE IF NOT EXISTS academy_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      course TEXT NOT NULL,
      lesson TEXT,
      seconds INTEGER NOT NULL,
      day TEXT NOT NULL,
      at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS academy_events_user_at ON academy_events (user_id, at);
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS failed_logins INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS locked_until BIGINT;
    ALTER TABLE academy_users ADD COLUMN IF NOT EXISTS sessions_valid_from BIGINT;
    CREATE TABLE IF NOT EXISTS academy_due (
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL,
      due TEXT NOT NULL,
      set_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      set_at BIGINT NOT NULL,
      reminded TEXT[] NOT NULL DEFAULT '{}',
      PRIMARY KEY (user_id, course_id)
    );
    CREATE TABLE IF NOT EXISTS academy_reset_tokens (
      hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      expires_at BIGINT NOT NULL,
      used_at BIGINT,
      created_at BIGINT NOT NULL,
      created_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL
    );
    ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS access TEXT NOT NULL DEFAULT 'everyone';
    ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS cover TEXT;
    ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS reviewer_id TEXT REFERENCES academy_users(id) ON DELETE SET NULL;
    CREATE TABLE IF NOT EXISTS academy_enrollments (
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL,
      enrolled_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      at BIGINT NOT NULL,
      PRIMARY KEY (user_id, course_id)
    );
    CREATE INDEX IF NOT EXISTS academy_enrollments_course ON academy_enrollments (course_id);
    CREATE TABLE IF NOT EXISTS academy_groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_group_members (
      group_id TEXT NOT NULL REFERENCES academy_groups(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      at BIGINT NOT NULL,
      PRIMARY KEY (group_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS academy_group_members_user ON academy_group_members (user_id);
    CREATE TABLE IF NOT EXISTS academy_media (
      id TEXT PRIMARY KEY,
      course_id TEXT NOT NULL,
      key TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      size BIGINT NOT NULL,
      kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS academy_media_course ON academy_media (course_id, at);
    CREATE TABLE IF NOT EXISTS academy_submissions (
      user_id TEXT NOT NULL REFERENCES academy_users(id) ON DELETE CASCADE,
      course_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      text TEXT NOT NULL DEFAULT '',
      link TEXT,
      status TEXT NOT NULL DEFAULT 'submitted',
      feedback TEXT,
      reviewed_by TEXT REFERENCES academy_users(id) ON DELETE SET NULL,
      submitted_at BIGINT NOT NULL,
      reviewed_at BIGINT,
      attempts INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (user_id, course_id, lesson_id)
    );
    CREATE INDEX IF NOT EXISTS academy_submissions_course ON academy_submissions (course_id, submitted_at);
    CREATE TABLE IF NOT EXISTS academy_cert_settings (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL
    );
    ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS cert_template_id TEXT;
    ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS badge_template_id TEXT;
    ALTER TABLE academy_certificates ADD COLUMN IF NOT EXISTS template_id TEXT;
    ALTER TABLE academy_certificates ADD COLUMN IF NOT EXISTS revoke_reason TEXT;`);
  const event = (r: any): LearnEvent => ({ id: r.id, userId: r.user_id, course: r.course, lesson: r.lesson ?? null, seconds: Number(r.seconds), day: r.day, at: Number(r.at) });
  const cert = (r: any): CertificateRecord => ({
    id: r.id, userId: r.user_id, courseId: r.course_id, name: r.name, courseTitle: r.course_title, issuedAt: Number(r.issued_at),
    revokedAt: r.revoked_at == null ? null : Number(r.revoked_at), revokedBy: r.revoked_by ?? null, revokeReason: r.revoke_reason ?? null, templateId: templateById(r.template_id)?.id ?? null,
  });
  const course = (r: any): Course => ({
    id: r.id, slug: r.slug, title: r.title, summary: r.summary ?? '', status: r.status, access: r.access === 'assigned' ? 'assigned' : 'everyone', cover: r.cover ?? null, reviewerId: r.reviewer_id ?? null,
    certTemplateId: templateById(r.cert_template_id)?.id ?? null, badgeTemplateId: templateById(r.badge_template_id)?.id ?? null, body: r.body,
    createdBy: r.created_by ?? null, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), publishedAt: r.published_at == null ? null : Number(r.published_at),
  });
  const moduleRow = (r: any): ModuleRecord => ({ id: r.id, title: r.title, lessons: r.lessons, createdBy: r.created_by ?? null, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at) });
  const media = (r: any): MediaRecord => ({
    id: r.id, courseId: r.course_id, key: r.key, name: r.name, type: r.type, size: Number(r.size), kind: r.kind,
    status: r.status === 'ready' ? 'ready' : 'pending', by: r.created_by ?? null, at: Number(r.at),
  });
  const submission = (r: any): SubmissionRecord => ({
    userId: r.user_id, courseId: r.course_id, lessonId: r.lesson_id, text: r.text ?? '', link: r.link ?? null,
    status: r.status === 'reviewed' || r.status === 'redo' || r.status === 'rejected' ? r.status : 'submitted', feedback: r.feedback ?? null, reviewedBy: r.reviewed_by ?? null,
    submittedAt: Number(r.submitted_at), reviewedAt: r.reviewed_at == null ? null : Number(r.reviewed_at), attempts: Number(r.attempts ?? 1),
  });
  const invite = (r: any): InviteRecord => ({ email: r.email, role: isRole(r.role) ? r.role : 'learner', managerId: r.manager_id ?? null, invitedBy: r.invited_by ?? null, at: Number(r.at) });
  const note = (r: any): NotificationRecord => ({ id: r.id, userId: r.user_id, text: r.text, link: r.link ?? null, at: Number(r.at), read: !!r.read });
  const row = (r: any): UserRecord => ({
    id: r.id, email: r.email, name: r.name, passwordHash: r.password_hash ?? null, googleSub: r.google_sub ?? null, createdAt: Number(r.created_at),
    role: isRole(r.role) ? r.role : 'learner', managerId: r.manager_id ?? null, disabled: !!r.disabled, envAdminDone: !!r.env_admin_done,
    failedLogins: Number(r.failed_logins ?? 0), lockedUntil: r.locked_until == null ? null : Number(r.locked_until),
    sessionsValidFrom: r.sessions_valid_from == null ? null : Number(r.sessions_valid_from),
  });
  return {
    kind: 'postgres',
    async findByEmail(email) { const r = await pool.query('SELECT * FROM academy_users WHERE email = $1', [email]); return r.rows[0] ? row(r.rows[0]) : null; },
    async findById(id) { const r = await pool.query('SELECT * FROM academy_users WHERE id = $1', [id]); return r.rows[0] ? row(r.rows[0]) : null; },
    async createUser(u) {
      await pool.query('INSERT INTO academy_users (id, email, name, password_hash, google_sub, created_at, role, manager_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [u.id, u.email, u.name, u.passwordHash, u.googleSub, u.createdAt, u.role ?? 'learner', u.managerId ?? null]);
    },
    async setGoogleSub(userId, sub) { await pool.query('UPDATE academy_users SET google_sub = $2 WHERE id = $1', [userId, sub]); },
    async setRole(userId, role) { await pool.query('UPDATE academy_users SET role = $2 WHERE id = $1', [userId, role]); },
    async claimEnvAdmin(userId) { await pool.query("UPDATE academy_users SET role = 'admin', env_admin_done = TRUE WHERE id = $1", [userId]); },
    async setManager(userId, managerId) { await pool.query('UPDATE academy_users SET manager_id = $2 WHERE id = $1', [userId, managerId]); },
    async addNotifications(list) {
      for (const n of list) await pool.query('INSERT INTO academy_notifications (id, user_id, text, link, at, read) VALUES ($1,$2,$3,$4,$5,$6)', [n.id, n.userId, n.text, n.link, n.at, n.read]);
    },
    async listNotifications(userId, limit) {
      await pool.query('DELETE FROM academy_notifications WHERE user_id = $1 AND read = TRUE AND COALESCE(read_at, at) < $2', [userId, Date.now() - READ_KEEP_MS]); // read for over a week: gone
      const r = await pool.query('SELECT * FROM academy_notifications WHERE user_id = $1 ORDER BY at DESC LIMIT $2', [userId, limit]);
      return r.rows.map(note);
    },
    async markRead(userId, ids) {
      if (ids === null) await pool.query('UPDATE academy_notifications SET read = TRUE, read_at = $2 WHERE user_id = $1 AND read = FALSE', [userId, Date.now()]);
      else if (ids.length) await pool.query('UPDATE academy_notifications SET read = TRUE, read_at = $3 WHERE user_id = $1 AND id = ANY($2) AND read = FALSE', [userId, ids, Date.now()]);
    },
    async setDisabled(userId, disabled) { await pool.query('UPDATE academy_users SET disabled = $2 WHERE id = $1', [userId, disabled]); },
    async setPassword(userId, hash) { await pool.query('UPDATE academy_users SET password_hash = $2 WHERE id = $1', [userId, hash]); },
    async setSessionsValidFrom(userId, at) { await pool.query('UPDATE academy_users SET sessions_valid_from = $2 WHERE id = $1', [userId, at]); },
    async recordFailedLogin(userId, lockAfter, lockUntil) {
      // The right hand side reads the row as it was, so the count and the lock change together in one statement.
      const r = await pool.query(
        'UPDATE academy_users SET failed_logins = failed_logins + 1, locked_until = CASE WHEN failed_logins + 1 >= $2 THEN $3 ELSE locked_until END WHERE id = $1 RETURNING failed_logins, locked_until',
        [userId, lockAfter, lockUntil]);
      const x = r.rows[0];
      return { failed: Number(x?.failed_logins ?? 0), lockedUntil: x?.locked_until == null ? null : Number(x.locked_until) };
    },
    async clearLoginFailures(userId) { await pool.query('UPDATE academy_users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [userId]); },
    async addResetToken(t) {
      await pool.query('INSERT INTO academy_reset_tokens (hash, user_id, expires_at, used_at, created_at, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [t.hash, t.userId, t.expiresAt, t.usedAt, t.createdAt, t.createdBy]);
    },
    async useResetToken(hash, now) {
      const r = await pool.query('UPDATE academy_reset_tokens SET used_at = $2 WHERE hash = $1 AND used_at IS NULL AND expires_at > $2 RETURNING user_id', [hash, now]);
      return r.rows[0]?.user_id ?? null;
    },
    async dropResetTokens(userId) { await pool.query('DELETE FROM academy_reset_tokens WHERE user_id = $1', [userId]); },
    async putDue(list) {
      for (const d of list) {
        await pool.query(
          `INSERT INTO academy_due (user_id, course_id, due, set_by, set_at, reminded) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (user_id, course_id) DO UPDATE SET due = EXCLUDED.due, set_by = EXCLUDED.set_by, set_at = EXCLUDED.set_at, reminded = EXCLUDED.reminded`,
          [d.userId, d.courseId, d.due, d.setBy, d.setAt, d.reminded]);
      }
    },
    async listDue(filter) {
      const where: string[] = []; const args: unknown[] = [];
      if (filter?.userIds) { args.push(filter.userIds); where.push(`user_id = ANY($${args.length})`); }
      if (filter?.courseId) { args.push(filter.courseId); where.push(`course_id = $${args.length}`); }
      const r = await pool.query(`SELECT * FROM academy_due${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY due, user_id`, args);
      return r.rows.map((x: any): DueRecord => ({ userId: x.user_id, courseId: x.course_id, due: x.due, setBy: x.set_by ?? null, setAt: Number(x.set_at), reminded: x.reminded ?? [] }));
    },
    async deleteDue(userId, courseId) { await pool.query('DELETE FROM academy_due WHERE user_id = $1 AND course_id = $2', [userId, courseId]); },
    async markReminded(userId, courseId, due, key) {
      const r = await pool.query('UPDATE academy_due SET reminded = array_append(reminded, $4) WHERE user_id = $1 AND course_id = $2 AND due = $3 AND NOT ($4 = ANY(reminded)) RETURNING 1', [userId, courseId, due, key]);
      return r.rowCount === 1;
    },
    async listInvites() { return (await pool.query('SELECT * FROM academy_invites ORDER BY at DESC')).rows.map(invite); },
    async getInvite(email) { const r = await pool.query('SELECT * FROM academy_invites WHERE email = $1', [email]); return r.rows[0] ? invite(r.rows[0]) : null; },
    async putInvite(i) {
      await pool.query(
        `INSERT INTO academy_invites (email, role, manager_id, invited_by, at) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, manager_id = EXCLUDED.manager_id, invited_by = EXCLUDED.invited_by, at = EXCLUDED.at`,
        [i.email, i.role, i.managerId, i.invitedBy, i.at]);
    },
    async deleteInvite(email) { await pool.query('DELETE FROM academy_invites WHERE email = $1', [email]); },
    async addActivity(a) { await pool.query('INSERT INTO academy_activity (id, actor_id, text, at) VALUES ($1,$2,$3,$4)', [a.id, a.actorId, a.text, a.at]); },
    async listActivity(limit) {
      const r = await pool.query('SELECT * FROM academy_activity ORDER BY at DESC LIMIT $1', [limit]);
      return r.rows.map((x: any) => ({ id: x.id, actorId: x.actor_id ?? null, text: x.text, at: Number(x.at) }));
    },
    async listCourses() { return (await pool.query('SELECT * FROM academy_courses ORDER BY created_at')).rows.map(course); },
    async getCourse(id) { const r = await pool.query('SELECT * FROM academy_courses WHERE id = $1', [id]); return r.rows[0] ? course(r.rows[0]) : null; },
    async getCourseBySlug(slug) { const r = await pool.query('SELECT * FROM academy_courses WHERE slug = $1', [slug]); return r.rows[0] ? course(r.rows[0]) : null; },
    async deleteCourse(id) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const t of ['academy_enrollments', 'academy_due', 'academy_media', 'academy_submissions']) await client.query(`DELETE FROM ${t} WHERE course_id = $1`, [id]);
        await client.query('DELETE FROM academy_courses WHERE id = $1', [id]);
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    },
    async putCourse(c) {
      await pool.query(
        `INSERT INTO academy_courses (id, slug, title, summary, status, body, created_by, created_at, updated_at, published_at, access, cover, reviewer_id, cert_template_id, badge_template_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO UPDATE SET slug = EXCLUDED.slug, title = EXCLUDED.title, summary = EXCLUDED.summary, status = EXCLUDED.status, body = EXCLUDED.body,
           updated_at = EXCLUDED.updated_at, published_at = EXCLUDED.published_at, access = EXCLUDED.access, cover = EXCLUDED.cover, reviewer_id = EXCLUDED.reviewer_id,
           cert_template_id = EXCLUDED.cert_template_id, badge_template_id = EXCLUDED.badge_template_id`,
        [c.id, c.slug, c.title, c.summary, c.status, JSON.stringify(c.body), c.createdBy, c.createdAt, c.updatedAt, c.publishedAt, c.access === 'assigned' ? 'assigned' : 'everyone', c.cover ?? null, c.reviewerId ?? null, c.certTemplateId ?? null, c.badgeTemplateId ?? null]);
    },
    async listModules() { return (await pool.query('SELECT * FROM academy_modules ORDER BY created_at')).rows.map(moduleRow); },
    async getModule(id) { const r = await pool.query('SELECT * FROM academy_modules WHERE id = $1', [id]); return r.rows[0] ? moduleRow(r.rows[0]) : null; },
    async putModule(m) {
      await pool.query(
        `INSERT INTO academy_modules (id, title, lessons, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, lessons = EXCLUDED.lessons, updated_at = EXCLUDED.updated_at`,
        [m.id, m.title, JSON.stringify(m.lessons), m.createdBy, m.createdAt, m.updatedAt]);
    },
    async deleteModule(id) { await pool.query('DELETE FROM academy_modules WHERE id = $1', [id]); },
    async putMedia(m) {
      await pool.query(
        `INSERT INTO academy_media (id, course_id, key, name, type, size, kind, status, created_by, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, size = EXCLUDED.size, status = EXCLUDED.status`,
        [m.id, m.courseId, m.key, m.name, m.type, m.size, m.kind, m.status, m.by, m.at]);
    },
    async getMedia(id) { const r = await pool.query('SELECT * FROM academy_media WHERE id = $1', [id]); return r.rows[0] ? media(r.rows[0]) : null; },
    async listMedia(filter) {
      const r = filter?.courseId
        ? await pool.query('SELECT * FROM academy_media WHERE course_id = $1 ORDER BY at DESC', [filter.courseId])
        : await pool.query('SELECT * FROM academy_media ORDER BY at DESC');
      return r.rows.map(media);
    },
    async putSubmission(x) {
      await pool.query(
        `INSERT INTO academy_submissions (user_id, course_id, lesson_id, text, link, status, feedback, reviewed_by, submitted_at, reviewed_at, attempts) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (user_id, course_id, lesson_id) DO UPDATE SET text = EXCLUDED.text, link = EXCLUDED.link, status = EXCLUDED.status, feedback = EXCLUDED.feedback,
           reviewed_by = EXCLUDED.reviewed_by, submitted_at = EXCLUDED.submitted_at, reviewed_at = EXCLUDED.reviewed_at, attempts = EXCLUDED.attempts`,
        [x.userId, x.courseId, x.lessonId, x.text, x.link, x.status, x.feedback, x.reviewedBy, x.submittedAt, x.reviewedAt, x.attempts]);
    },
    async getSubmission(userId, courseId, lessonId) {
      const r = await pool.query('SELECT * FROM academy_submissions WHERE user_id = $1 AND course_id = $2 AND lesson_id = $3', [userId, courseId, lessonId]);
      return r.rows[0] ? submission(r.rows[0]) : null;
    },
    async listSubmissions(filter) {
      const where: string[] = [], args: string[] = [];
      if (filter?.courseId) { args.push(filter.courseId); where.push(`course_id = $${args.length}`); }
      if (filter?.userId) { args.push(filter.userId); where.push(`user_id = $${args.length}`); }
      const r = await pool.query(`SELECT * FROM academy_submissions ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY submitted_at DESC`, args);
      return r.rows.map(submission);
    },
    async deleteMedia(id) { await pool.query('DELETE FROM academy_media WHERE id = $1', [id]); },
    async listGroups() {
      const r = await pool.query('SELECT * FROM academy_groups ORDER BY lower(name)');
      return r.rows.map((x: any): GroupRecord => ({ id: x.id, name: x.name, description: x.description ?? '', createdBy: x.created_by ?? null, createdAt: Number(x.created_at) }));
    },
    async putGroup(g) {
      await pool.query(
        `INSERT INTO academy_groups (id, name, description, created_by, created_at) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description`, [g.id, g.name, g.description, g.createdBy, g.createdAt]);
    },
    async deleteGroup(id) { await pool.query('DELETE FROM academy_groups WHERE id = $1', [id]); },
    async listGroupMembers(filter) {
      const where: string[] = []; const args: unknown[] = [];
      if (filter?.groupId) { args.push(filter.groupId); where.push(`group_id = $${args.length}`); }
      if (filter?.userIds) { args.push(filter.userIds); where.push(`user_id = ANY($${args.length})`); }
      const r = await pool.query(`SELECT * FROM academy_group_members${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY at, user_id`, args);
      return r.rows.map((x: any): GroupMemberRecord => ({ groupId: x.group_id, userId: x.user_id, at: Number(x.at) }));
    },
    async addGroupMembers(list) {
      for (const m of list) await pool.query('INSERT INTO academy_group_members (group_id, user_id, at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [m.groupId, m.userId, m.at]);
    },
    async removeGroupMember(groupId, userId) {
      const r = await pool.query('DELETE FROM academy_group_members WHERE group_id = $1 AND user_id = $2', [groupId, userId]);
      return (r.rowCount ?? 0) > 0;
    },
    async addEnrollments(list) {
      for (const e of list) {
        await pool.query('INSERT INTO academy_enrollments (user_id, course_id, enrolled_by, at) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, course_id) DO NOTHING', [e.userId, e.courseId, e.by, e.at]);
      }
    },
    async listEnrollments(filter) {
      const where: string[] = []; const args: unknown[] = [];
      if (filter?.userIds) { args.push(filter.userIds); where.push(`user_id = ANY($${args.length})`); }
      if (filter?.courseId) { args.push(filter.courseId); where.push(`course_id = $${args.length}`); }
      const r = await pool.query(`SELECT * FROM academy_enrollments${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY at, user_id`, args);
      return r.rows.map((x: any): EnrollmentRecord => ({ userId: x.user_id, courseId: x.course_id, by: x.enrolled_by ?? null, at: Number(x.at) }));
    },
    async deleteEnrollment(userId, courseId) {
      const r = await pool.query('DELETE FROM academy_enrollments WHERE user_id = $1 AND course_id = $2', [userId, courseId]);
      return (r.rowCount ?? 0) > 0;
    },
    async issueCertificate(c) {
      // The unique (user, course) pair makes two claims at once still end with one certificate.
      const ins = await pool.query(
        `INSERT INTO academy_certificates (id, user_id, course_id, name, course_title, issued_at, template_id) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (user_id, course_id) DO NOTHING RETURNING *`, [c.id, c.userId, c.courseId, c.name, c.courseTitle, c.issuedAt, c.templateId ?? null]);
      if (ins.rows[0]) return { cert: cert(ins.rows[0]), created: true };
      const r = await pool.query('SELECT * FROM academy_certificates WHERE user_id = $1 AND course_id = $2', [c.userId, c.courseId]);
      return { cert: cert(r.rows[0]), created: false };
    },
    async getCertificate(id) { const r = await pool.query('SELECT * FROM academy_certificates WHERE id = $1', [id]); return r.rows[0] ? cert(r.rows[0]) : null; },
    async listCertificates(filter) {
      const r = filter?.userId
        ? await pool.query('SELECT * FROM academy_certificates WHERE user_id = $1 ORDER BY issued_at DESC', [filter.userId])
        : await pool.query('SELECT * FROM academy_certificates ORDER BY issued_at DESC');
      return r.rows.map(cert);
    },
    async setCertificateRevoked(id, revokedAt, revokedBy, revokeReason = null) { await pool.query('UPDATE academy_certificates SET revoked_at = $2, revoked_by = $3, revoke_reason = $4 WHERE id = $1', [id, revokedAt, revokedBy, revokedAt ? revokeReason : null]); },
    async getCertSettings() {
      const r = await pool.query("SELECT data FROM academy_cert_settings WHERE id = 'main'");
      const v = r.rows[0] ? validateSettings(r.rows[0].data) : null;
      return v?.ok ? v.value : structuredClone(DEFAULT_SETTINGS);
    },
    async saveCertSettings(s) {
      await pool.query(
        `INSERT INTO academy_cert_settings (id, data) VALUES ('main', $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(s)]);
    },
    async addEvents(list) {
      if (!list.length) return;
      const vals: unknown[] = [];
      const rows = list.map((e, i) => { vals.push(e.id, e.userId, e.course, e.lesson, e.seconds, e.day, e.at); const b = i * 7; return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`; });
      await pool.query(`INSERT INTO academy_events (id, user_id, course, lesson, seconds, day, at) VALUES ${rows.join(',')} ON CONFLICT (id) DO NOTHING`, vals);
    },
    async listEvents(filter) {
      const r = filter?.userIds
        ? await pool.query('SELECT * FROM academy_events WHERE user_id = ANY($1) ORDER BY at', [filter.userIds])
        : await pool.query('SELECT * FROM academy_events ORDER BY at');
      return r.rows.map(event);
    },
    async getProgress(userId) {
      const r = await pool.query('SELECT data, updated_at FROM academy_progress WHERE user_id = $1', [userId]);
      return r.rows[0] ? { data: sanitize(r.rows[0].data), updatedAt: Number(r.rows[0].updated_at) } : null;
    },
    async listAll() {
      const r = await pool.query('SELECT u.*, p.data AS pdata, p.updated_at AS pupdated FROM academy_users u LEFT JOIN academy_progress p ON p.user_id = u.id ORDER BY u.created_at');
      return r.rows.map((x: any) => ({ user: row(x), progress: x.pdata ? { data: sanitize(x.pdata), updatedAt: Number(x.pupdated) } : null }));
    },
    async saveProgress(userId, data, at) {
      const now = at ?? Date.now();
      await pool.query(
        `INSERT INTO academy_progress (user_id, data, updated_at) VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [userId, JSON.stringify(data), now],
      );
      return now;
    },
  };
}

/* ---------------- JSON file (local development only; disks on Render free and Vercel are ephemeral) ---------------- */
async function createFileStore(file: string): Promise<Store> {
  interface Db { submissions: SubmissionRecord[]; media: MediaRecord[]; groups: GroupRecord[]; groupMembers: GroupMemberRecord[]; enrollments: EnrollmentRecord[]; due: DueRecord[]; resetTokens: ResetTokenRecord[]; users: UserRecord[]; progress: Record<string, ProgressRecord>; notifications: NotificationRecord[]; invites: InviteRecord[]; activity: ActivityRecord[]; courses: Course[]; modules: ModuleRecord[]; certificates: CertificateRecord[]; events: LearnEvent[]; certSettings: CertSettings | null }
  let db: Db = { submissions: [], media: [], groups: [], groupMembers: [], enrollments: [], due: [], resetTokens: [], users: [], progress: {}, notifications: [], invites: [], activity: [], courses: [], modules: [], certificates: [], events: [], certSettings: null };
  try { db = JSON.parse(await fs.readFile(file, 'utf8')); } catch { /* new file */ }
  if (!db.certSettings || typeof db.certSettings !== 'object') db.certSettings = null;
  if (!Array.isArray(db.courses)) db.courses = [];
  if (!Array.isArray(db.modules)) db.modules = [];
  if (!Array.isArray(db.certificates)) db.certificates = [];
  if (!Array.isArray(db.events)) db.events = [];
  if (!Array.isArray(db.resetTokens)) db.resetTokens = [];
  if (!Array.isArray(db.due)) db.due = [];
  if (!Array.isArray(db.enrollments)) db.enrollments = [];
  if (!Array.isArray(db.groups)) db.groups = [];
  if (!Array.isArray(db.media)) db.media = [];
  if (!Array.isArray(db.submissions)) db.submissions = [];
  if (!Array.isArray(db.groupMembers)) db.groupMembers = [];
  if (!Array.isArray(db.notifications)) db.notifications = [];
  if (!Array.isArray(db.invites)) db.invites = [];
  if (!Array.isArray(db.activity)) db.activity = [];
  // Courses and certificates saved before templates existed have no template: they use the default.
  for (const c of db.courses) { if (c.certTemplateId === undefined) c.certTemplateId = null; if (c.badgeTemplateId === undefined) c.badgeTemplateId = null; }
  for (const c of db.certificates) { if (c.templateId === undefined) c.templateId = null; if (c.revokeReason === undefined) c.revokeReason = null; }
  // Files written before roles existed have no role or manager: treat them as learners.
  for (const u of db.users) { if (!isRole(u.role)) u.role = 'learner'; if (u.managerId === undefined) u.managerId = null; }
  const user = (id: string) => db.users.find((x) => x.id === id);
  let writing: Promise<void> = Promise.resolve();
  const persist = () => {
    writing = writing.then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(db));
    });
    return writing;
  };
  return {
    kind: 'file',
    async findByEmail(email) { return db.users.find((u) => u.email === email) ?? null; },
    async findById(id) { return db.users.find((u) => u.id === id) ?? null; },
    async createUser(u) { db.users.push({ ...u, role: u.role ?? 'learner', managerId: u.managerId ?? null }); await persist(); },
    async setGoogleSub(userId, sub) { const u = user(userId); if (u) { u.googleSub = sub; await persist(); } },
    async setRole(userId, role) { const u = user(userId); if (u) { u.role = role; await persist(); } },
    async claimEnvAdmin(userId) { const u = user(userId); if (u) { u.role = 'admin'; u.envAdminDone = true; await persist(); } },
    async setManager(userId, managerId) { const u = user(userId); if (u) { u.managerId = managerId; await persist(); } },
    async addNotifications(list) { db.notifications.push(...list); await persist(); },
    async listNotifications(userId, limit) {
      const cutoff = Date.now() - READ_KEEP_MS;
      const keep = db.notifications.filter((n) => !(n.userId === userId && n.read && (n.readAt ?? n.at) < cutoff)); // read for over a week: gone
      if (keep.length !== db.notifications.length) { db.notifications = keep; await persist(); }
      return db.notifications.filter((n) => n.userId === userId).sort((a, b) => b.at - a.at).slice(0, limit);
    },
    async markRead(userId, ids) {
      for (const n of db.notifications) if (n.userId === userId && !n.read && (ids === null || ids.includes(n.id))) { n.read = true; n.readAt = Date.now(); }
      await persist();
    },
    async setDisabled(userId, disabled) { const u = user(userId); if (u) { u.disabled = disabled; await persist(); } },
    async setPassword(userId, hash) { const u = user(userId); if (u) { u.passwordHash = hash; await persist(); } },
    async setSessionsValidFrom(userId, at) { const u = user(userId); if (u) { u.sessionsValidFrom = at; await persist(); } },
    async recordFailedLogin(userId, lockAfter, lockUntil) {
      const u = user(userId);
      if (!u) return { failed: 0, lockedUntil: null };
      u.failedLogins = (u.failedLogins ?? 0) + 1;
      if (u.failedLogins >= lockAfter) u.lockedUntil = lockUntil;
      await persist();
      return { failed: u.failedLogins, lockedUntil: u.lockedUntil ?? null };
    },
    async clearLoginFailures(userId) { const u = user(userId); if (u && (u.failedLogins || u.lockedUntil)) { u.failedLogins = 0; u.lockedUntil = null; await persist(); } },
    async addResetToken(t) { db.resetTokens.push({ ...t }); await persist(); },
    async useResetToken(hash, now) {
      const t = db.resetTokens.find((x) => x.hash === hash);
      if (!t || t.usedAt !== null || t.expiresAt <= now) return null;
      t.usedAt = now; await persist();
      return t.userId;
    },
    async dropResetTokens(userId) { db.resetTokens = db.resetTokens.filter((t) => t.userId !== userId); await persist(); },
    async putDue(list) {
      for (const d of list) db.due = [...db.due.filter((x) => !(x.userId === d.userId && x.courseId === d.courseId)), { ...d, reminded: [...d.reminded] }];
      await persist();
    },
    async listDue(filter) {
      const ids = filter?.userIds ? new Set(filter.userIds) : null;
      return db.due.filter((d) => (!ids || ids.has(d.userId)) && (!filter?.courseId || d.courseId === filter.courseId))
        .sort((a, b) => a.due.localeCompare(b.due) || a.userId.localeCompare(b.userId)).map((d) => ({ ...d, reminded: [...d.reminded] }));
    },
    async deleteDue(userId, courseId) { db.due = db.due.filter((d) => !(d.userId === userId && d.courseId === courseId)); await persist(); },
    async markReminded(userId, courseId, due, key) {
      const d = db.due.find((x) => x.userId === userId && x.courseId === courseId && x.due === due);
      if (!d || d.reminded.includes(key)) return false;
      d.reminded.push(key); await persist();
      return true;
    },
    async listInvites() { return [...db.invites].sort((a, b) => b.at - a.at); },
    async getInvite(email) { return db.invites.find((i) => i.email === email) ?? null; },
    async putInvite(i) { db.invites = [...db.invites.filter((x) => x.email !== i.email), i]; await persist(); },
    async deleteInvite(email) { db.invites = db.invites.filter((x) => x.email !== email); await persist(); },
    async addActivity(a) { db.activity.push(a); await persist(); },
    async listActivity(limit) { return [...db.activity].sort((a, b) => b.at - a.at).slice(0, limit); },
    // Copies in and out, so a caller changing a course object cannot change the stored one by accident.
    async listCourses() { return [...db.courses].sort((a, b) => a.createdAt - b.createdAt).map((c) => structuredClone(c)); },
    async getCourse(id) { const c = db.courses.find((x) => x.id === id); return c ? structuredClone(c) : null; },
    async getCourseBySlug(slug) { const c = db.courses.find((x) => x.slug === slug); return c ? structuredClone(c) : null; },
    async putCourse(c) { db.courses = [...db.courses.filter((x) => x.id !== c.id), { ...structuredClone(c), certTemplateId: c.certTemplateId ?? null, badgeTemplateId: c.badgeTemplateId ?? null }]; await persist(); },
    async listModules() { return [...db.modules].sort((a, b) => a.createdAt - b.createdAt).map((m) => structuredClone(m)); },
    async getModule(id) { const m = db.modules.find((x) => x.id === id); return m ? structuredClone(m) : null; },
    async putModule(m) { db.modules = [...db.modules.filter((x) => x.id !== m.id), structuredClone(m)]; await persist(); },
    async deleteModule(id) { db.modules = db.modules.filter((x) => x.id !== id); await persist(); },
    async deleteCourse(id) {
      db.courses = db.courses.filter((x) => x.id !== id);
      db.enrollments = db.enrollments.filter((e) => e.courseId !== id);
      db.due = db.due.filter((d) => d.courseId !== id);
      db.media = db.media.filter((m) => m.courseId !== id);
      db.submissions = db.submissions.filter((x) => x.courseId !== id);
      await persist();
    },
    async putMedia(m) { db.media = [...db.media.filter((x) => x.id !== m.id), { ...m }]; await persist(); },
    async getMedia(id) { const m = db.media.find((x) => x.id === id); return m ? { ...m } : null; },
    async listMedia(filter) { return db.media.filter((m) => !filter?.courseId || m.courseId === filter.courseId).sort((a, b) => b.at - a.at).map((m) => ({ ...m })); },
    async putSubmission(x) {
      db.submissions = [...db.submissions.filter((y) => !(y.userId === x.userId && y.courseId === x.courseId && y.lessonId === x.lessonId)), { ...x }];
      await persist();
    },
    async getSubmission(userId, courseId, lessonId) { const x = db.submissions.find((y) => y.userId === userId && y.courseId === courseId && y.lessonId === lessonId); return x ? { ...x } : null; },
    async listSubmissions(filter) {
      return db.submissions.filter((x) => (!filter?.courseId || x.courseId === filter.courseId) && (!filter?.userId || x.userId === filter.userId))
        .sort((a, b) => b.submittedAt - a.submittedAt).map((x) => ({ ...x }));
    },
    async deleteMedia(id) { db.media = db.media.filter((m) => m.id !== id); await persist(); },
    async listGroups() { return [...db.groups].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())).map((g) => ({ ...g })); },
    async putGroup(g) { const had = db.groups.find((x) => x.id === g.id); db.groups = [...db.groups.filter((x) => x.id !== g.id), { ...g, createdAt: had?.createdAt ?? g.createdAt, createdBy: had ? had.createdBy : g.createdBy }]; await persist(); },
    async deleteGroup(id) { db.groups = db.groups.filter((g) => g.id !== id); db.groupMembers = db.groupMembers.filter((m) => m.groupId !== id); await persist(); },
    async listGroupMembers(filter) {
      const ids = filter?.userIds ? new Set(filter.userIds) : null;
      return db.groupMembers.filter((m) => (!filter?.groupId || m.groupId === filter.groupId) && (!ids || ids.has(m.userId)))
        .sort((a, b) => a.at - b.at || a.userId.localeCompare(b.userId)).map((m) => ({ ...m }));
    },
    async addGroupMembers(list) {
      const have = new Set(db.groupMembers.map((m) => `${m.groupId} ${m.userId}`));
      for (const m of list) { const k = `${m.groupId} ${m.userId}`; if (!have.has(k)) { have.add(k); db.groupMembers.push({ ...m }); } }
      await persist();
    },
    async removeGroupMember(groupId, userId) {
      const n = db.groupMembers.length;
      db.groupMembers = db.groupMembers.filter((m) => !(m.groupId === groupId && m.userId === userId));
      if (db.groupMembers.length === n) return false;
      await persist(); return true;
    },
    async addEnrollments(list) {
      const have = new Set(db.enrollments.map((e) => `${e.userId} ${e.courseId}`));
      for (const e of list) { const k = `${e.userId} ${e.courseId}`; if (!have.has(k)) { have.add(k); db.enrollments.push({ ...e }); } }
      await persist();
    },
    async listEnrollments(filter) {
      const ids = filter?.userIds ? new Set(filter.userIds) : null;
      return db.enrollments.filter((e) => (!ids || ids.has(e.userId)) && (!filter?.courseId || e.courseId === filter.courseId))
        .sort((a, b) => a.at - b.at || a.userId.localeCompare(b.userId)).map((e) => ({ ...e }));
    },
    async deleteEnrollment(userId, courseId) {
      const n = db.enrollments.length;
      db.enrollments = db.enrollments.filter((e) => !(e.userId === userId && e.courseId === courseId));
      if (db.enrollments.length === n) return false;
      await persist(); return true;
    },
    async issueCertificate(c) {
      const had = db.certificates.find((x) => x.userId === c.userId && x.courseId === c.courseId);
      if (had) return { cert: { ...had }, created: false };
      const stored = { ...c, templateId: c.templateId ?? null, revokeReason: c.revokeReason ?? null };
      db.certificates.push(stored); await persist();
      return { cert: { ...stored }, created: true };
    },
    async getCertificate(id) { const c = db.certificates.find((x) => x.id === id); return c ? { ...c } : null; },
    async listCertificates(filter) { return db.certificates.filter((c) => !filter?.userId || c.userId === filter.userId).sort((a, b) => b.issuedAt - a.issuedAt).map((c) => ({ ...c })); },
    async setCertificateRevoked(id, revokedAt, revokedBy, revokeReason = null) { const c = db.certificates.find((x) => x.id === id); if (c) { c.revokedAt = revokedAt; c.revokedBy = revokedBy; c.revokeReason = revokedAt ? revokeReason : null; await persist(); } },
    async getCertSettings() {
      const v = db.certSettings ? validateSettings(db.certSettings) : null;
      return v?.ok ? v.value : structuredClone(DEFAULT_SETTINGS);
    },
    async saveCertSettings(s) { db.certSettings = structuredClone(s); await persist(); },
    async addEvents(list) { const have = new Set(db.events.map((e) => e.id)); db.events.push(...list.filter((e) => !have.has(e.id)).map((e) => ({ ...e }))); await persist(); },
    async listEvents(filter) { const ids = filter?.userIds ? new Set(filter.userIds) : null; return db.events.filter((e) => !ids || ids.has(e.userId)).sort((a, b) => a.at - b.at).map((e) => ({ ...e })); },
    async getProgress(userId) { const p = db.progress[userId]; return p ? { data: sanitize(p.data), updatedAt: p.updatedAt } : null; },
    async saveProgress(userId, data, at) { const now = at ?? Date.now(); db.progress[userId] = { data, updatedAt: now }; await persist(); return now; },
    async listAll() { return db.users.map((user) => { const p = db.progress[user.id]; return { user, progress: p ? { data: sanitize(p.data), updatedAt: p.updatedAt } : null }; }); },
  };
}

/**
 * Courses are stored with links to their shared modules. This wrapper fills the modules in whenever a course is read and
 * turns them back into links when one is saved, so every other part of the app works with ordinary, complete courses.
 */
function withModules(base: Store): Store {
  const fill = async (list: Course[]) => {
    if (!list.some((c) => c.body?.lessons.some((l) => l.link))) return list;
    const mods = new Map((await base.listModules()).map((m) => [m.id, m]));
    return list.map((c) => expandCourse(c, mods));
  };
  return {
    ...base,
    async listCourses() { return fill(await base.listCourses()); },
    async getCourse(id) { const c = await base.getCourse(id); return c ? (await fill([c]))[0]! : null; },
    async getCourseBySlug(slug) { const c = await base.getCourseBySlug(slug); return c ? (await fill([c]))[0]! : null; },
    async putCourse(c) { await base.putCourse(compressCourse(c)); },
  };
}

let cached: Promise<Store> | null = null;
export function getStore(): Promise<Store> {
  if (!cached) {
    const url = process.env.DATABASE_URL;
    const made = url ? createPgStore(url) : createFileStore(process.env.DATA_FILE || path.join(process.cwd(), '.data', 'db.json'));
    // Adds the sample Onboarding course once, if no course with that link exists yet.
    cached = made.then(withModules).then(async (s) => { await seedCourses(s); return s; });
    cached.catch(() => { cached = null; }); // retry on next request after a failed connect
  }
  return cached;
}
