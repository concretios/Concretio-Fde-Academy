import bcrypt from 'bcryptjs';
import express, { type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { myInsights, plausibleDay, timeByPerson, toCsv, utcDay, validateEvents } from '../shared/insights.js';
import { CREDENTIAL_ALPHABET, CREDENTIAL_ID, completion, normalizeCredential, toPublic, type CertificateRecord } from '../shared/certificates.js';
import { TEMPLATES, pickTemplate, resolveTweaks, templateById, validateCourseTemplates, validateSettings, type CertSettings, type TemplateId } from '../shared/certTemplates.js';
import { keepServerQuizzes, mergeProgress, sanitize, type ProgressData } from '../shared/progress.js';
import { COURSE_ACCESS, COURSE_STATUSES, PROGRAM_SLUGS, accessOf, answersProblem, forLearner, isRight, kindOf, publishProblem, modulesIn, rightOf, slugify, validateCourseInput, type Course, type CourseAccess, type CourseLesson, type CourseStatus, type EnrollmentRecord, type Picked } from '../shared/courses.js';
import { dueProblem, longDay, stageOf, type DueRecord, type Stage } from '../shared/due.js';
import { MEDIA_MAX, MEDIA_TYPES, mediaIdsIn, mediaProblem, safeFileName, type MediaRecord } from '../shared/media.js';
import { FINAL_STEP, readReview, readSubmission, type SubmissionRecord } from '../shared/submissions.js';
import { localStorageOnDisk, mediaSettings, s3Storage, type MediaStorage } from './media.js';
import { createReadStream, writeFileSync } from 'node:fs';
import { defaultMailer, emailConfigured, layout, type Mailer } from './email.js';
import { googleConfigured, newPkce, randomToken, realGoogle, type GoogleClient } from './google.js';
import { buildProfile } from './profile.js';
import { EXPORTS, buildExport, type ExportKind } from './exports.js';
import { getStore, isRole, type InviteRecord, type Role, type Store, type UserRecord } from './store.js';

const COOKIE = 'cca_session';
const MAX_AGE_S = 60 * 60 * 24 * 30;
const isProd = () => process.env.NODE_ENV === 'production' || !!process.env.VERCEL || !!process.env.RENDER;

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  if (isProd()) throw new Error('JWT_SECRET (16+ characters) is not configured');
  return 'dev-only-secret-change-me';
}

const allowedDomains = () =>
  (process.env.ALLOWED_EMAIL_DOMAINS || '').split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);

const adminEmails = () => (process.env.ADMIN_EMAILS || '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
// ADMIN_EMAILS is only the bootstrap for the first admins. The first time such an account is seen, the admin role is
// stored on it (claimEnvAdmin) and from then on the stored role decides, like for everyone else. So any admin can
// promote or demote anyone in the app, at once, with no config change and no restart.
// Lock out is still impossible: nobody can demote or disable themselves, so an admin always remains.
const envAdminPending = (u: UserRecord) => !u.envAdminDone && adminEmails().includes(u.email);
const roleOf = (u: UserRecord): Role => (envAdminPending(u) ? 'admin' : u.role ?? 'learner');
const publicUser = (u: UserRecord) => ({ id: u.id, email: u.email, name: u.name, role: roleOf(u), managerId: u.managerId ?? null, admin: roleOf(u) === 'admin' });
const DAY_MS = 86_400_000;

/* ---- account security ---- */
/** Wrong passwords in a row before a learner or manager account is locked, and for how long. */
export const LOCK_AFTER = 5;
/** bcrypt reads the first 72 bytes only, so a longer password would match any other that starts the same. */
export const PASSWORD_MAX_BYTES = 72;
export const LOCK_MS = 15 * 60_000;
/** How long a reset link works: one the person asked for, and one an admin sent. */
export const RESET_MS = 60 * 60_000;
export const ADMIN_RESET_MS = 24 * 60 * 60_000;
// Admins are not locked: they are the ones who unlock others, and their sign in keeps the per-address rate limit.
const lockable = (u: UserRecord) => roleOf(u) !== 'admin';
const minutesLeft = (until: number) => Math.max(1, Math.ceil((until - Date.now()) / 60_000));
const lockedMsg = (until: number) => `This account is locked for about ${minutesLeft(until)} more minute${minutesLeft(until) === 1 ? '' : 's'} after ${LOCK_AFTER} wrong passwords. Reset your password by email to unlock it now, or ask an admin.`;

/** Stores the admin role an ADMIN_EMAILS account has, once. Safe to call on every request. */
async function claimEnvAdmin(u: UserRecord) {
  if (!envAdminPending(u)) return;
  await (await getStore()).claimEnvAdmin(u.id);
  u.role = 'admin'; u.envAdminDone = true;
  await logActivity(null, `${u.name} (${u.email}) became an admin through ADMIN_EMAILS. Their role is now managed in the app.`);
}

// Constant-time-ish login: compare against a dummy hash when the user does not exist or has no password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const OAUTH_COOKIE = 'cca_oauth';
const baseUrl = (req: Request) =>
  (process.env.APP_URL || `${req.get('x-forwarded-proto') || req.protocol}://${req.get('x-forwarded-host') || req.get('host')}`).replace(/\/$/, '');

/* ---- tiny in-memory rate limiter (per instance; fine for a small internal app) ---- */
const hits = new Map<string, { n: number; reset: number }>();
/** For the API checks only: forget every count, so one check's tries do not block the next. */
export const clearRateLimits = () => hits.clear();
/** After a reset or an unlock, earlier wrong passwords for this email no longer slow down signing in. */
const clearLoginLimits = (email: string) => { hits.delete(`loginmail:${email}`); for (const k of hits.keys()) if (k.startsWith('login:') && k.endsWith(`:${email}`)) hits.delete(k); };
// The caller's address. Behind Fly the proxy sets Fly-Client-IP itself, so a forged X-Forwarded-For cannot pick the key.
const ipOf = (req: Request) => String(req.headers['fly-client-ip'] || req.ip || '');
/** Whether this key is already over its limit, without counting a hit. */
function over(key: string, max: number): boolean {
  const h = hits.get(key);
  return !!h && h.reset >= Date.now() && h.n >= max;
}
function limited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k); // expired entries never pile up
  const h = hits.get(key);
  if (!h || h.reset < now) { hits.set(key, { n: 1, reset: now + windowMs }); return false; }
  h.n++;
  return h.n > max;
}

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

// Every session carries a stamp of the password it was made with. Changing the password changes the stamp, so every
// other session (a stolen one too) stops working. Sessions made before stamps existed have none and stay valid
// until they expire.
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const pwStamp = (u: UserRecord) => sha256(`pw:${u.passwordHash ?? ''}`).slice(0, 16);
function setSession(res: Response, user: UserRecord) {
  const token = jwt.sign({ sub: user.id, pw: pwStamp(user), at: Date.now() }, secret(), { expiresIn: MAX_AGE_S });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd(), maxAge: MAX_AGE_S * 1000, path: '/' });
}

interface AuthedRequest extends Request { userId?: string; me?: UserRecord; role?: Role }
const DISABLED = 'Your account is disabled. Ask an admin to enable it.';

async function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const token = readCookie(req, COOKIE);
    if (!token) return res.status(401).json({ error: 'Not signed in' });
    const payload = jwt.verify(token, secret()) as { sub?: string; pw?: string; iat?: number; at?: number };
    if (!payload.sub) return res.status(401).json({ error: 'Not signed in' });
    // A disabled account is shut out at once, even with a valid session cookie.
    const me = await (await getStore()).findById(payload.sub);
    if (!me) return res.status(401).json({ error: 'Account not found' });
    if (me.disabled) return res.status(403).json({ error: DISABLED });
    if (payload.pw !== undefined && payload.pw !== pwStamp(me)) return res.status(401).json({ error: 'Your password was changed. Sign in again.' });
    // Signing out ends every session that was issued before it.
    if (me.sessionsValidFrom && (payload.at ?? (payload.iat ?? 0) * 1000) < me.sessionsValidFrom) return res.status(401).json({ error: 'Session expired' });
    await claimEnvAdmin(me);
    req.userId = payload.sub; req.me = me;
    next();
  } catch (e) {
    if (e instanceof Error && /JWT_SECRET/.test(e.message)) return next(e);
    res.status(401).json({ error: 'Session expired' });
  }
}

/* ---- notifications: short in-app messages; the events that matter are also emailed, see mail() in createApp ---- */
type Note = { userId: string; text: string; link?: string | null };
async function notify(list: Note[]) {
  if (!list.length) return;
  const at = Date.now();
  await (await getStore()).addNotifications(list.map((n) => ({ id: randomUUID(), userId: n.userId, text: n.text.slice(0, 300), link: n.link ?? null, at, read: false })));
}
async function notifyAdmins(text: string, link: string, exceptId?: string) {
  const rows = await (await getStore()).listAll();
  await notify(rows.filter((r) => roleOf(r.user) === 'admin' && r.user.id !== exceptId).map((r) => ({ userId: r.user.id, text, link })));
}
/* ---- activity log: what admins did, and who joined. Shown to admins only ---- */
async function logActivity(actorId: string | null, text: string) {
  await (await getStore()).addActivity({ id: randomUUID(), actorId, text: text.slice(0, 300), at: Date.now() });
}

/** A short list of what an admin changed between two saved versions of a course, for the update email. Empty when nothing a learner would notice. */
function courseChanges(a: Course['body'], b: Course['body']): string[] {
  const out: string[] = [];
  const old = new Map((a?.lessons ?? []).map((l) => [l.id, l]));
  const now = new Map((b?.lessons ?? []).map((l) => [l.id, l]));
  const added = [...now.values()].filter((l) => !old.has(l.id));
  const removed = [...old.values()].filter((l) => !now.has(l.id));
  const edited = [...now.values()].filter((l) => old.has(l.id) && JSON.stringify(old.get(l.id)) !== JSON.stringify(l));
  const names = (list: CourseLesson[]) => list.slice(0, 4).map((l) => `"${l.title}"`).join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : '');
  if (added.length) out.push(`New: ${names(added)}`);
  if (edited.length) out.push(`Updated: ${names(edited)}`);
  if (removed.length) out.push(`Removed: ${names(removed)}`);
  if (JSON.stringify([a?.quiz, a?.passMark]) !== JSON.stringify([b?.quiz, b?.passMark])) out.push('The quiz changed');
  if (JSON.stringify(a?.final ?? null) !== JSON.stringify(b?.final ?? null)) out.push('The final assessment changed');
  return out;
}

/* ---- a new member: everyone from an allowed domain joins as a learner; an admin sets their role and manager ---- */
// An admin's invite gives a new account its role and manager. Call before createUser; afterJoin then removes it.
// The invite email carries this token. It cannot be guessed, changes when the invite is sent again, and needs no storage.
export const inviteToken = (i: Pick<InviteRecord, 'email' | 'at'>) => createHmac('sha256', secret()).update(`invite|${i.email}|${i.at}`).digest('base64url').slice(0, 32);
const tokenMatches = (i: InviteRecord, given: string) => { const a = Buffer.from(inviteToken(i)), b = Buffer.from(given); return a.length === b.length && timingSafeEqual(a, b); };
// token: undefined when the address is already proven (Google); a string (possibly empty) for a password sign up.
async function takeInvite(user: UserRecord, token?: string): Promise<InviteRecord | null> {
  const store = await getStore();
  const inv = await store.getInvite(user.email);
  if (!inv) return null;
  if (token !== undefined && inv.role !== 'learner' && !tokenMatches(inv, token)) return null; // joins as a learner; the invite stays
  user.role = inv.role;
  // The manager may have left or become a learner since the invite: then the person joins with no manager.
  const mgr = inv.managerId ? await store.findById(inv.managerId) : null;
  user.managerId = mgr && !mgr.disabled && roleOf(mgr) !== 'learner' ? mgr.id : null;
  return inv;
}
async function afterJoin(user: UserRecord, inv: InviteRecord | null = null) {
  if (inv && envAdminPending(user) && inv.role !== 'admin') {
    // An invite for a lower role beats the ADMIN_EMAILS shortcut: mark it claimed so the stored role decides.
    const st = await getStore();
    await st.claimEnvAdmin(user.id); await st.setRole(user.id, inv.role);
    user.envAdminDone = true; user.role = inv.role;
  }
  if (inv) {
    await (await getStore()).deleteInvite(user.email);
    if (inv.invitedBy && inv.invitedBy !== user.id) await notify([{ userId: inv.invitedBy, text: `${user.name} accepted your invite and joined as ${ROLE_NAME[roleOf(user)]}.`, link: '#/users' }]);
  }
  await logActivity(user.id, `${user.name} (${user.email}) joined as ${ROLE_NAME[roleOf(user)]}${inv ? ' from an invite' : ''}`);
  await notifyAdmins(`New member joined: ${user.name} (${user.email})`, '#/users', user.id);
  await notify([{ userId: user.id, text: WELCOME[roleOf(user)], link: WELCOME_LINK[roleOf(user)] }]);
}
// The first note in a new person's bell: where to start, for their role.
const WELCOME: Record<Role, string> = {
  learner: 'Welcome to Concretio Academy. Start with Onboarding. Home shows what to do next, and your courses are under My learning.',
  manager: 'Welcome to Concretio Academy. Your Home shows the progress of the people who report to you.',
  admin: 'Welcome to Concretio Academy. New people from your work domain join as learners; Members and roles is where you set their roles and managers.',
};
const WELCOME_LINK: Record<Role, string> = { learner: '#/', manager: '#/', admin: '#/users' };

const ROLE_NAME: Record<Role, string> = { admin: 'Admin', manager: 'Manager', learner: 'Learner' };
const ROLE_GAIN: Record<Role, string> = {
  admin: 'You can now manage members, roles and teams.',
  manager: 'Your Home is now your team dashboard with the progress of your direct reports.',
  learner: 'Admin and team pages are no longer shown to you.',
};

// Role check. Runs after requireUser. The role is read from the database on every request, never from the
// session token or the browser, so a role change takes effect on the next request.
function requireRole(...allowed: Role[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const me = await (await getStore()).findById(req.userId!);
      if (!me) return res.status(401).json({ error: 'Account not found' });
      const role = roleOf(me);
      if (!allowed.includes(role)) return res.status(403).json({ error: allowed.length === 1 && allowed[0] === 'admin' ? 'Admins only' : 'Not allowed for your role' });
      req.me = me; req.role = role;
      next();
    } catch (e) { next(e); }
  };
}

// Same-origin check for state-changing requests (defence in depth on top of SameSite=Lax).
function sameOrigin(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.get('origin');
  if (origin) {
    const host = req.get('x-forwarded-host') || req.get('host');
    try { if (new URL(origin).host !== host) return res.status(403).json({ error: 'Cross-origin request blocked' }); }
    catch { return res.status(403).json({ error: 'Bad origin' }); }
  }
  if ((req.method === 'PUT' || req.method === 'PATCH') && !req.path.startsWith('/dev-media/') && !req.is('application/json')) return res.status(415).json({ error: 'JSON required' });
  next();
}

/** Saved progress for someone else's eyes: the options a learner picked in quizzes are left out. */
// What a manager sees of a report: progress and results, never the learner's own notes or activity text.
const managerView = (d: ProgressData): ProgressData => {
  const v = withoutAnswers(d);
  return { ...v, history: [], assignments: Object.fromEntries(Object.entries(v.assignments).map(([k, a]) => [k, { ...a, notes: '' }])) };
};
const withoutAnswers = (d: ProgressData): ProgressData => ({ ...d, quiz: Object.fromEntries(Object.entries(d.quiz).map(([k, { answers: _drop, ...q }]) => [k, q])) });

const wrap = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) => (req: AuthedRequest, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

export function createApp(opts: { google?: GoogleClient; mailer?: Mailer; storage?: MediaStorage | null } = {}) {
  const google = opts.google ?? realGoogle;
  const mailer = opts.mailer ?? defaultMailer();
  const local = opts.storage === undefined && process.env.LOCAL_MEDIA === '1' && process.env.NODE_ENV !== 'production' && !s3Storage() ? localStorageOnDisk() : null;
  const storage = opts.storage !== undefined ? opts.storage : s3Storage() ?? local?.storage ?? null;
  // A failing mail service never changes an answer: errors are logged, not thrown. Older callers let it run in the
  // background; the ones that must not lose a message (serverless hosts can freeze after the response) await it.
  const mail = (to: string, subject: string, body: Parameters<typeof layout>[0]): Promise<void> => {
    const { text, html } = layout(body);
    return mailer.send({ to, subject, text, html }).catch((e) => console.error('[email] not sent:', e instanceof Error ? e.message : e));
  };
  // Links in emails use APP_URL. In production it must be set: building them from request headers would let a
  // forged Host header send someone a link to another site.
  const linkBase = (req: Request) => (process.env.APP_URL ? process.env.APP_URL.replace(/\/$/, '') : isProd() ? null : baseUrl(req));
  /** The reason an admin gives when revoking or disabling: trimmed, at most 500 characters. Null when missing or blank. */
  const reasonOf = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 500) : null);
  /** Tells the candidate, and their manager when they have an active one, about a revoke or disable, with the admin's reason. */
  async function mailCandidateAndManager(req: AuthedRequest, cand: UserRecord, what: 'certificate' | 'account', detail: string, reason: string) {
    const base = linkBase(req);
    const admin = req.me!.name;
    const manager = cand.managerId ? await (await getStore()).findById(cand.managerId) : null;
    const cert = what === 'certificate';
    const toCandidate = mail(cand.email, cert ? 'Your Concretio Academy certificate has been revoked' : 'Your Concretio Academy account has been disabled', {
      heading: cert ? 'Your certificate has been revoked' : 'Your account has been disabled',
      preheader: cert ? 'An admin revoked one of your certificates.' : 'You cannot sign in to Concretio Academy for now.',
      lines: [
        cert ? `${admin}, an admin of Concretio Academy, revoked your certificate for ${detail}. The verify page now shows it as revoked.` : `${admin}, an admin of Concretio Academy, disabled your account, so you cannot sign in for now. Your progress and certificates are kept.`,
        'If you think this is a mistake, please contact your admin.',
      ],
      facts: [[cert ? 'Certificate' : 'Account', cert ? detail : cand.email], ['Reason', reason]],
      ...(base ? { base } : {}),
    });
    const toManager = manager && !manager.disabled ? mail(manager.email, cert ? `A certificate of ${cand.name} has been revoked` : `The account of ${cand.name} has been disabled`, {
      heading: cert ? 'A certificate of your team member was revoked' : 'An account on your team was disabled',
      preheader: cert ? `The certificate of ${cand.name} was revoked.` : `${cand.name} cannot sign in for now.`,
      lines: [cert ? `${admin}, an admin of Concretio Academy, revoked the certificate of ${cand.name}, who reports to you, for ${detail}.` : `${admin}, an admin of Concretio Academy, disabled the account of ${cand.name}, who reports to you, so they cannot sign in for now.`],
      facts: [['Team member', `${cand.name} (${cand.email})`], ...(cert ? [['Certificate', detail] as [string, string]] : []), ['Reason', reason]],
      ...(base ? { base } : {}),
    }) : Promise.resolve();
    await Promise.all([toCandidate, toManager]);
  }
  const WELCOME_MAIL: Record<Role, string> = {
    learner: 'Your account is ready. Start with the Onboarding course. Your Home page shows what to do next, and all your courses are under My learning.',
    manager: 'Your account is ready. Your Home shows the progress of the people who report to you, and you can set due dates for your team.',
    admin: 'Your account is ready. Members and roles is where you set roles and managers, and the Course builder is where you create and publish courses.',
  };
  /** The email a new member gets once, when their account is created. */
  const welcomeMail = (req: Request, u: UserRecord) => {
    const role = roleOf(u);
    const base = linkBase(req);
    return mail(u.email, 'Welcome to Concretio Academy', {
      heading: `Welcome, ${u.name.split(/\s+/)[0].replace(/[^\p{L}'-]/gu, '').slice(0, 30) || 'there'}`, // letters only: a name is typed by whoever signed up, so no link or text rides along in a branded mail
      preheader: 'Your Concretio Academy account is ready.',
      lines: [WELCOME_MAIL[role]],
      facts: [['Signed in as', u.email], ['Role', ROLE_NAME[role]]],
      ...(base ? { base, button: { label: 'Open the academy', url: `${base}/${WELCOME_LINK[role]}` } } : {}),
    });
  };
  /** Emails a one-time reset link. by is the admin who sent it, or null when the person asked for it. */
  async function sendReset(req: Request, u: UserRecord, by: UserRecord | null): Promise<boolean> {
    const base = linkBase(req);
    if (!base) { console.error('[email] APP_URL is not set, so no reset link was sent'); return false; }
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    await (await getStore()).addResetToken({ hash: sha256(token), userId: u.id, expiresAt: now + (by ? ADMIN_RESET_MS : RESET_MS), usedAt: null, createdAt: now, createdBy: by?.id ?? null });
    mail(u.email, 'Reset your Concretio Academy password', {
      heading: 'Set a new password',
      lines: [
        by ? `${by.name}, an admin of Concretio Academy, sent you this link to set a new password.` : 'Someone asked to reset the password of your Concretio Academy account. If that was you, use the button below.',
        `The link works once and expires in ${by ? '24 hours' : '1 hour'}. Setting a new password also unlocks your account and signs out your other sessions.`,
        by ? 'If you did not expect this, tell your admin.' : 'If you did not ask for this, ignore this email. Your password stays the same.',
      ],
      button: { label: 'Set a new password', url: `${base}/#/reset/${token}` },
    });
    return true;
  }
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  // Basic browser protections on every response. No Content-Security-Policy: fonts, YouTube and media buckets would
  // need a list kept by hand. SAMEORIGIN only stops other sites framing this app; the app's own YouTube frames still play.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  // A full course (100 lessons of up to 20,000 characters) is larger than any progress record.
  app.use('/api/admin/courses', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '512kb' }));
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', sameOrigin);
  // Short verify links (/verify/CIO-...) open the app's verify page. The app loads its files by relative paths,
  // so it has to be served from the root.
  app.get('/verify/:id', (req, res) => { res.redirect(302, `/#/verify/${encodeURIComponent(req.params.id)}`); });

  app.get('/api/health', wrap(async (_req, res) => {
    const store = await getStore();
    res.json({ ok: true, storage: store.kind, domains: allowedDomains() });
  }));

  // Two ways in: Google, or email and password. They lead to the same account (matched by email).
  app.get('/api/auth/config', (_req, res) => {
    res.json({ google: googleConfigured() || !!opts.google, password: true, domains: allowedDomains() });
  });

  app.post('/api/auth/signup', wrap(async (req, res) => {
    if (limited(`signup:${ipOf(req)}`, 10, 15 * 60_000)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const name = String(req.body?.name ?? '').trim().slice(0, 80) || email.split('@')[0];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return res.status(400).json({ error: 'Enter a valid email address' });
    const domains = allowedDomains();
    if (domains.length && !domains.includes(email.split('@')[1])) return res.status(403).json({ error: `Sign up is limited to: ${domains.map((d) => '@' + d).join(', ')}` });
    if (password.length < 8 || Buffer.byteLength(password) > PASSWORD_MAX_BYTES) return res.status(400).json({ error: `Password must be 8 to ${PASSWORD_MAX_BYTES} characters` });
    // An address listed in ADMIN_EMAILS becomes an admin on its first sign in. A password sign up proves nothing about who owns
    // the address, so it can only be created with Google (a verified email); the first admin can also be made with admin:recover.
    if (adminEmails().includes(email)) return res.status(403).json({ error: 'This address is an admin address. Use Continue with Google to create it.' });
    const store = await getStore();
    const exists = 'An account with this email already exists. Sign in instead, or use Continue with Google.';
    if (await store.findByEmail(email)) return res.status(409).json({ error: exists });
    const user: UserRecord = { id: randomUUID(), email, name, passwordHash: await bcrypt.hash(password, 10), googleSub: null, createdAt: Date.now() };
    // A password sign up proves nothing about the address, so an invite above learner applies only with the token from the invite email.
    const inv = await takeInvite(user, String(req.body?.inviteToken ?? ''));
    try { await store.createUser(user); } catch { return res.status(409).json({ error: exists }); }
    await afterJoin(user, inv);
    await welcomeMail(req, user);
    setSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  }));

  app.post('/api/auth/login', wrap(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (email.length > 200) return res.status(400).json({ error: 'Enter a valid email address' });
    if (limited(`login:${ipOf(req)}:${email}`, 8, 15 * 60_000) || limited(`loginmail:${email}`, 40, 60 * 60_000)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    const store = await getStore();
    const user = await store.findByEmail(email);
    // A locked account refuses every password, the right one too, until the lock ends or a reset clears it.
    if (user && user.lockedUntil && lockable(user)) {
      if (user.lockedUntil > Date.now()) return res.status(423).json({ error: lockedMsg(user.lockedUntil), locked: true });
      await store.clearLoginFailures(user.id); // the lock has ended: counting starts again
      user.failedLogins = 0; user.lockedUntil = null;
    }
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !user.passwordHash || !ok) {
      if (user?.passwordHash && lockable(user)) {
        const r = await store.recordFailedLogin(user.id, LOCK_AFTER, Date.now() + LOCK_MS);
        if (r.failed >= LOCK_AFTER && r.lockedUntil) {
          if (r.failed === LOCK_AFTER) {
            await logActivity(null, `${user.name} (${user.email}) was locked out for 15 minutes after ${LOCK_AFTER} wrong passwords`);
            await notifyAdmins(`${user.name} is locked out after ${LOCK_AFTER} wrong passwords. You can unlock the account or send a reset link from Members.`, '#/users');
            if (user.managerId) await notify([{ userId: user.managerId, text: `${user.name}, who reports to you, is locked out for 15 minutes after ${LOCK_AFTER} wrong passwords. They can reset their password, or an admin can unlock them.`, link: '#/' }]);
            await notify([{ userId: user.id, text: `Your account was locked for 15 minutes after ${LOCK_AFTER} wrong passwords. Reset your password to unlock it now.`, link: '#/profile' }]);
            mail(user.email, 'Your Concretio Academy account is locked', {
              heading: 'Your account is locked for 15 minutes',
              lines: [`Someone typed a wrong password ${LOCK_AFTER} times in a row for your account, so sign in with a password is locked for 15 minutes.`, 'If it was you, reset your password from the sign in page (Forgot password) to unlock it now. If it was not you, reset your password and tell an admin.'],
            });
          }
          return res.status(423).json({ error: lockedMsg(r.lockedUntil), locked: true });
        }
      }
      return res.status(401).json({ error: 'Wrong email or password. If you signed up with Google, use Continue with Google.' });
    }
    if (user.disabled) return res.status(403).json({ error: DISABLED });
    if (user.failedLogins || user.lockedUntil) await store.clearLoginFailures(user.id);
    setSession(res, user);
    res.json({ user: publicUser(user) });
  }));

  // Forgot password. The answer is the same whether or not the account exists, and comes before any work is done,
  // so neither the words nor the timing tell anyone which emails have accounts.
  app.post('/api/auth/forgot', wrap(async (req, res) => {
    if (limited(`forgot:${ipOf(req)}`, 10, 15 * 60_000)) return res.status(429).json({ error: 'Too many requests. Try again later.' });
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return res.status(400).json({ error: 'Enter a valid email address' });
    res.json({ ok: true, message: 'If an account exists for this email, we have sent a link to set a new password. Check your inbox and spam folder. The link works for 1 hour.' });
    try {
      if (over(`forgotsent:${email}`, 3)) return; // at most 3 emails an hour to one address
      const u = await (await getStore()).findByEmail(email);
      // Only a mail that really goes out counts, so requests for an address cannot use up its owner's three.
      if (u && !u.disabled && (await sendReset(req, u, null))) limited(`forgotsent:${email}`, 3, 60 * 60_000);
    } catch (e) { console.error('[forgot]', e); }
  }));

  // Set a new password with a reset link. The link works once; using it unlocks the account and ends other sessions.
  app.post('/api/auth/reset', wrap(async (req, res) => {
    if (limited(`reset:${ipOf(req)}`, 20, 15 * 60_000)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    const token = String(req.body?.token ?? '');
    const password = String(req.body?.password ?? '');
    if (password.length < 8 || Buffer.byteLength(password) > PASSWORD_MAX_BYTES) return res.status(400).json({ error: `Password must be 8 to ${PASSWORD_MAX_BYTES} characters` });
    const gone = 'This link does not work any more: it was used already or it expired. Ask for a new one from the sign in page.';
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return res.status(400).json({ error: gone });
    const store = await getStore();
    const userId = await store.useResetToken(sha256(token), Date.now());
    const u = userId ? await store.findById(userId) : null;
    if (!u) return res.status(400).json({ error: gone });
    if (u.disabled) return res.status(403).json({ error: DISABLED });
    u.passwordHash = await bcrypt.hash(password, 10);
    await store.setPassword(u.id, u.passwordHash);
    await store.clearLoginFailures(u.id);
    await store.dropResetTokens(u.id);
    clearLoginLimits(u.email);
    await logActivity(u.id, `${u.name} (${u.email}) set a new password with a reset link`);
    await notify([{ userId: u.id, text: 'Your password was changed and your other sessions were signed out. If this was not you, tell an admin at once.', link: '#/profile' }]);
    mail(u.email, 'Your Concretio Academy password was changed', { heading: 'Your password was changed', lines: ['The password of your Concretio Academy account was just changed with a reset link, and your other sessions were signed out.', 'If this was not you, tell an admin at once.'] });
    setSession(res, u);
    res.json({ user: publicUser(u) });
  }));

  // Authorization code flow with PKCE, state and nonce.
  app.get('/api/auth/google', (req, res) => {
    if (!googleConfigured() && !opts.google) return res.status(503).json({ error: 'Google sign in is not configured' });
    if (limited(`g:${ipOf(req)}`, 30, 15 * 60_000)) return res.status(429).json({ error: 'Too many attempts. Try again later.' });
    const state = randomToken(), nonce = randomToken(), { verifier, challenge } = newPkce();
    const token = jwt.sign({ state, nonce, verifier }, secret(), { expiresIn: 600 });
    res.cookie(OAUTH_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd(), maxAge: 600_000, path: '/api/auth/google' });
    res.redirect(google.authUrl({ redirectUri: `${baseUrl(req)}/api/auth/google/callback`, state, nonce, challenge, domainHint: allowedDomains()[0] }));
  });

  app.get('/api/auth/google/callback', wrap(async (req, res) => {
    const root = baseUrl(req);
    const fail = (why: string) => res.redirect(`${root}/#/login?error=${encodeURIComponent(why)}`);
    res.clearCookie(OAUTH_COOKIE, { path: '/api/auth/google' });
    if (req.query.error) return fail('Google sign in was cancelled');
    let saved: { state: string; nonce: string; verifier: string };
    try { saved = jwt.verify(readCookie(req, OAUTH_COOKIE) ?? '', secret()) as typeof saved; } catch { return fail('Sign in expired, please try again'); }
    if (!saved.state || saved.state !== String(req.query.state ?? '')) return fail('Sign in could not be verified, please try again');
    let id;
    try {
      id = await google.exchange({ code: String(req.query.code ?? ''), verifier: saved.verifier, redirectUri: `${root}/api/auth/google/callback`, nonce: saved.nonce });
    } catch { return fail('Google sign in failed'); }
    if (!id.emailVerified) return fail('Your Google email is not verified');
    const domains = allowedDomains();
    if (domains.length && !domains.includes(id.email.split('@')[1])) return fail(`Sign in is limited to: ${domains.map((d) => '@' + d).join(', ')}`);
    const store = await getStore();
    let user = await store.findByEmail(id.email);
    if (!user) {
      user = { id: randomUUID(), email: id.email, name: id.name.slice(0, 80), passwordHash: null, googleSub: id.sub, createdAt: Date.now() };
      const inv = await takeInvite(user);
      await store.createUser(user);
      await afterJoin(user, inv);
      await welcomeMail(req, user);
    } else {
      if (user.disabled) return fail(DISABLED);
      // Same email, same account: someone who signed up with a password can also use Google, and keeps their progress.
      // Their password keeps working. Once linked, the account only accepts that one Google identity.
      if (user.googleSub && user.googleSub !== id.sub) return fail('This email is linked to a different Google account');
      if (!user.googleSub) {
        await store.setGoogleSub(user.id, id.sub);
        // The password may have been set by someone who never proved the address (a sign up made before its owner came). Google has
        // now proved it, so the old password stops working; the owner can set a new one with Forgot password.
        if (user.passwordHash) {
          await store.setPassword(user.id, null);
          await store.dropResetTokens(user.id);
          user.passwordHash = null;
        }
      }
    }
    setSession(res, user);
    res.redirect(`${root}/#/`);
  }));

  app.post('/api/auth/logout', wrap(async (req, res) => {
    // A copied cookie must not outlive the sign out, so the person's earlier sessions are ended on the server, on every device.
    try {
      const p = jwt.verify(readCookie(req, COOKIE) ?? '', secret()) as { sub?: string };
      if (p.sub) await (await getStore()).setSessionsValidFrom(p.sub, Date.now());
    } catch { /* no valid session: nothing to end */ }
    res.clearCookie(COOKIE, { path: '/', sameSite: 'lax', secure: isProd(), httpOnly: true });
    res.json({ ok: true });
  }));

  app.get('/api/auth/me', requireUser, wrap(async (req, res) => {
    const user = await (await getStore()).findById(req.userId!);
    if (!user) return res.status(401).json({ error: 'Account not found' });
    res.json({ user: publicUser(user) });
  }));

  // The sign-in check the app makes on load. With no session cookie it answers 200 with no user, so a guest's browser
  // does not log a 401 on every visit; with a cookie it is the same as /api/auth/me.
  app.get('/api/auth/session', (req, res, next) => (readCookie(req, COOKIE) ? next() : res.json({ user: null })), requireUser, wrap(async (req, res) => {
    const user = await (await getStore()).findById(req.userId!);
    res.json({ user: user ? publicUser(user) : null });
  }));

  // The signed-in person's own profile: who they are, their role, and who they report to (name and email only).
  app.get('/api/profile', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const me = await store.findById(req.userId!);
    if (!me) return res.status(401).json({ error: 'Account not found' });
    const mgr = me.managerId ? await store.findById(me.managerId) : null;
    const reports = roleOf(me) === 'learner' ? 0 : (await store.listAll()).filter((r) => r.user.managerId === me.id).length;
    res.json({ user: publicUser(me), joined: me.createdAt, manager: mgr ? { name: mgr.name, email: mgr.email } : null, reports, signIn: me.googleSub ? 'google' : 'password' });
  }));

  // A step of a shared module that a learner finished in one course counts as finished in every other course that uses
  // the same module: finished steps, passed quizzes and accepted hand-ins are copied over. Only into courses they started
  // or were assigned. Returns true when something was added.
  const carryOver = async (store: Store, userId: string, data: ProgressData) => {
    const courses = (await store.listCourses()).filter((c) => c.body?.lessons.some((l) => l.moduleId));
    if (courses.length < 2) return false;
    const assigned = new Set((await store.listEnrollments({ userIds: [userId] })).map((e) => e.courseId));
    const subs = await store.listSubmissions({ userId });
    let changed = false;
    for (const c of courses) {
      if (!data.courses[c.id] && !assigned.has(c.id)) continue;
      const cp = { ...(data.courses[c.id] ?? { lessons: {}, quiz: null }) };
      cp.lessons = { ...cp.lessons };
      let touched = false;
      for (const l of c.body!.lessons) {
        if (!l.moduleId) continue;
        for (const o of courses) {
          if (o.id === c.id || !o.body!.lessons.some((x) => x.id === l.id && x.moduleId === l.moduleId)) continue;
          const op = data.courses[o.id];
          const rejectedHere = kindOf(l) === 'assignment' && subs.some((x) => x.courseId === c.id && x.lessonId === l.id && x.status === 'rejected');
          if (!cp.lessons[l.id] && op?.lessons[l.id] && !rejectedHere) { cp.lessons[l.id] = op.lessons[l.id]!; touched = true; }
          const q = op?.quizzes?.[l.id];
          if (kindOf(l) === 'quiz' && q?.passed && !cp.quizzes?.[l.id]?.passed && (q.best / (q.total || 1)) * 100 >= Math.max(1, l.passMark ?? 70)) { cp.quizzes = { ...cp.quizzes, [l.id]: q }; touched = true; }
          const sub = kindOf(l) === 'assignment' ? subs.find((x) => x.courseId === o.id && x.lessonId === l.id && x.status === 'reviewed') : undefined;
          if (sub && !subs.some((x) => x.courseId === c.id && x.lessonId === l.id)) {
            const copy = { ...sub, courseId: c.id };
            await store.putSubmission(copy); subs.push(copy); touched = true;
          }
        }
      }
      if (touched) { data.courses[c.id] = cp; changed = true; }
    }
    return changed;
  };

  app.get('/api/progress', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const rec = await store.getProgress(req.userId!);
    if (rec && (await carryOver(store, req.userId!, rec.data))) rec.updatedAt = await store.saveProgress(req.userId!, rec.data);
    res.json({ data: rec?.data ?? null, updatedAt: rec?.updatedAt ?? 0 });
  }));

  // The server merges the incoming progress with what it has, so two devices never overwrite each other.
  // An assignment step counts as done only when the server saw the hand-in (putHandIn sets it), like a quiz pass. Whatever the browser
  // says about those steps is dropped, so nobody can finish a course, open its final or earn a certificate without handing in.
  const keepServerHandIns = async (store: Store, incoming: ProgressData, stored: ProgressData | null, userId: string) => {
    const rejected = (await store.listSubmissions({ userId })).filter((x) => x.status === 'rejected');
    const ids = Object.keys(incoming.courses);
    if (!ids.length) return;
    const courses = (await store.listCourses()).filter((c) => ids.includes(c.id));
    for (const c of courses) {
      const cp = incoming.courses[c.id];
      if (!cp || !c.body) continue;
      for (const l of c.body.lessons) {
        if (kindOf(l) !== 'assignment') continue;
        const kept = stored?.courses[c.id]?.lessons[l.id];
        if (kept && !rejected.some((x) => x.courseId === c.id && x.lessonId === l.id)) cp.lessons[l.id] = kept; else delete cp.lessons[l.id];
      }
    }
  };
  app.put('/api/progress', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const existing = await store.getProgress(req.userId!);
    const incoming = keepServerQuizzes(sanitize(req.body?.data), existing?.data ?? null);
    await keepServerHandIns(store, incoming, existing?.data ?? null, req.userId!);
    const merged = existing ? mergeProgress(existing.data, incoming) : incoming;
    // The hand-in record decides: a rejected step stays out of the saved progress even if a racing save carried it back in.
    for (const x of await store.listSubmissions({ userId: req.userId! })) if (x.status === 'rejected' && x.lessonId !== FINAL_STEP) delete merged.courses[x.courseId]?.lessons[x.lessonId];
    const updatedAt = await store.saveProgress(req.userId!, merged);
    res.json({ data: merged, updatedAt });
  }));

  app.delete('/api/progress', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const fresh = sanitize(null);
    // A reviewed hand-in is the reviewer's decision, not the learner's progress: it stays counted after a reset.
    for (const x of await store.listSubmissions({ userId: req.userId! })) {
      if (x.status !== 'reviewed') continue;
      const cp = fresh.courses[x.courseId] ?? { lessons: {}, quiz: null };
      if (x.lessonId === FINAL_STEP) cp.finalApproved = x.reviewedAt ?? x.submittedAt; else cp.lessons[x.lessonId] = x.reviewedAt ?? x.submittedAt;
      fresh.courses[x.courseId] = cp;
    }
    await store.saveProgress(req.userId!, fresh);
    res.json({ ok: true });
  }));

  // Cohort view. Admins see everyone; managers see only their direct reports. Password hashes never leave the server.
  app.get('/api/admin/cohort', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    const rows = (await (await getStore()).listAll()).filter((r) => req.role === 'admin' || r.user.managerId === req.me!.id);
    res.json({ scope: req.role === 'admin' ? 'all' : 'team', learners: rows.map((r) => ({ id: r.user.id, name: r.user.name, email: r.user.email, role: roleOf(r.user), managerId: r.user.managerId ?? null, disabled: !!r.user.disabled, joined: r.user.createdAt, updatedAt: r.progress?.updatedAt ?? 0, data: r.progress ? (req.role === 'admin' ? withoutAnswers(r.progress.data) : managerView(r.progress.data)) : null })) });
  }));

  // Admin dashboard: the health of the whole platform in one call. Counts only, never a password, hash or Google id.
  app.get('/api/admin/overview', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    const [rows, courses, activity] = await Promise.all([store.listAll(), store.listCourses(), store.listActivity(30)]);
    const now = Date.now();
    const live = rows.filter((r) => !r.user.disabled);
    const roles: Record<Role, number> = { admin: 0, manager: 0, learner: 0 };
    for (const r of live) roles[roleOf(r.user)]++;
    const names = new Map(rows.map((r) => [r.user.id, r.user.name]));
    const courseStats = courses.map((c) => {
      const ids = new Set(c.body?.lessons.map((l) => l.id) ?? []);
      const questions = c.body?.quiz.length ?? 0;
      let enrolled = 0, completed = 0, quizTakers = 0, quizPassed = 0, scoreSum = 0;
      for (const r of live) {
        const cp = r.progress?.data.courses[c.id];
        if (!cp) continue;
        const done = Object.keys(cp.lessons).filter((id) => ids.has(id)).length;
        if (!done && !cp.quiz) continue;
        enrolled++;
        if (done >= ids.size && (!questions || cp.quiz?.passed)) completed++;
        if (cp.quiz) { quizTakers++; if (cp.quiz.passed) quizPassed++; scoreSum += cp.quiz.best / (cp.quiz.total || 1); }
      }
      return { id: c.id, slug: c.slug, title: c.title, status: c.status, lessons: ids.size, questions, enrolled, completed, quizTakers, quizPassed, avgScore: quizTakers ? Math.round((scoreSum / quizTakers) * 100) : null };
    });
    const teams = live.filter((r) => roleOf(r.user) === 'manager' || live.some((x) => x.user.managerId === r.user.id)).map((r) => {
      const reports = live.filter((x) => x.user.managerId === r.user.id);
      return { id: r.user.id, name: r.user.name, email: r.user.email, role: roleOf(r.user), reports: reports.length, activeWeek: reports.filter((x) => x.progress && now - x.progress.updatedAt < 7 * DAY_MS).length };
    }).sort((a, b) => b.reports - a.reports || a.name.localeCompare(b.name));
    res.json({
      members: {
        total: rows.length, active: live.length, disabled: rows.length - live.length, ...roles,
        activeWeek: live.filter((r) => r.progress && now - r.progress.updatedAt < 7 * DAY_MS).length,
        neverActive: live.filter((r) => !r.progress).length,
        joinedMonth: rows.filter((r) => now - r.user.createdAt < 30 * DAY_MS).length,
        noManager: live.filter((r) => roleOf(r.user) === 'learner' && !r.user.managerId).length,
      },
      courses: courseStats,
      teams,
      activity: activity.map((a) => ({ id: a.id, at: a.at, text: a.text, actor: a.actorId ? names.get(a.actorId) ?? 'Removed user' : 'System' })),
    });
  }));

  // People and roles. Admins only.
  app.get('/api/admin/users', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const rows = await (await getStore()).listAll();
    res.json({ users: rows.map(({ user: u, progress }) => ({ id: u.id, name: u.name, email: u.email, joined: u.createdAt, lastActive: progress?.updatedAt ?? 0, role: roleOf(u), managerId: u.managerId ?? null, disabled: !!u.disabled, lockedUntil: u.lockedUntil && u.lockedUntil > Date.now() ? u.lockedUntil : null, password: !!u.passwordHash })) });
  }));

  // Invites: an admin emails people a link to join, with their role and manager set in advance. Nothing is created
  // until the person signs up (password or Google) with that email; then the invite gives the account its role and
  // manager and is removed. Inviting the same email again updates the invite and sends the email again.
  const INVITE_MAX = 50;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  app.get('/api/admin/invites', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    const [list, rows] = await Promise.all([store.listInvites(), store.listAll()]);
    const names = new Map(rows.map((r) => [r.user.id, r.user.name]));
    const taken = new Set(rows.map((r) => r.user.email));
    res.json({ invites: list.filter((i) => !taken.has(i.email)).map((i) => ({ email: i.email, role: i.role, managerId: i.managerId, manager: i.managerId ? names.get(i.managerId) ?? null : null, invitedBy: i.invitedBy ? names.get(i.invitedBy) ?? null : null, at: i.at })) });
  }));

  app.post('/api/admin/invites', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const me = req.me!;
    const raw: unknown = req.body?.emails;
    const list = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,;]+/) : []).filter((e): e is string => typeof e === 'string').map((e) => e.trim().toLowerCase()).filter(Boolean);
    const emails = [...new Set(list)];
    if (!emails.length) return res.status(400).json({ error: 'Type at least one email address' });
    if (emails.length > INVITE_MAX) return res.status(400).json({ error: `Invite at most ${INVITE_MAX} people at a time` });
    const role = req.body?.role ?? 'learner';
    if (!isRole(role)) return res.status(400).json({ error: 'Role must be admin, manager or learner' });
    const managerId = req.body?.managerId ?? null;
    if (managerId !== null && typeof managerId !== 'string') return res.status(400).json({ error: 'managerId must be a user id or null' });
    const store = await getStore();
    let mgr: UserRecord | null = null;
    if (managerId) {
      mgr = await store.findById(managerId);
      if (!mgr || mgr.disabled) return res.status(404).json({ error: 'Manager not found' });
      if (roleOf(mgr) === 'learner') return res.status(400).json({ error: 'Make this person a manager first' });
    }
    const base = linkBase(req);
    if (!base) return res.status(503).json({ error: 'Invite emails are not set up on this server (APP_URL is missing).' });
    if (limited(`invites:${me.id}`, 300, 60 * 60_000)) return res.status(429).json({ error: 'You sent many invites in the last hour. Wait a while before sending more.' });
    const domains = allowedDomains();
    const invited: string[] = [];
    const skipped: { email: string; why: string }[] = [];
    for (const email of emails) {
      if (!EMAIL_RE.test(email) || email.length > 200) { skipped.push({ email, why: 'Not a valid email address' }); continue; }
      if (domains.length && !domains.includes(email.split('@')[1]!)) { skipped.push({ email, why: `Only ${domains.map((d) => '@' + d).join(', ')} can join` }); continue; }
      if (await store.findByEmail(email)) { skipped.push({ email, why: 'Already a member' }); continue; }
      if (limited(`invite:${email}`, 3, 60 * 60_000)) { skipped.push({ email, why: 'Invited 3 times in the last hour already' }); continue; }
      const at = Date.now();
      await store.putInvite({ email, role, managerId: mgr?.id ?? null, invitedBy: me.id, at });
      mail(email, `${me.name} invited you to Concretio Academy`, {
        heading: 'You are invited to Concretio Academy',
        lines: [
          `${me.name} invited you to join Concretio Academy as a ${ROLE_NAME[role].toLowerCase()}${mgr ? `, reporting to ${mgr.name}` : ''}.`,
          `Create your account with this email address (${email}), or use Continue with Google with the same address. Your role is set the moment you join.`,
        ],
        button: { label: 'Join Concretio Academy', url: `${base}/#/?invite=${encodeURIComponent(email)}&t=${inviteToken({ email, at })}` },
      });
      invited.push(email);
    }
    if (invited.length) await logActivity(me.id, `${me.name} invited ${invited.length === 1 ? invited[0] : `${invited.length} people`} as ${ROLE_NAME[role]}${mgr ? `, reporting to ${mgr.name}` : ''}`);
    res.status(invited.length ? 201 : 200).json({ invited, skipped, emailed: emailConfigured() });
  }));

  app.delete('/api/admin/invites/:email', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const email = String(req.params.email ?? '').trim().toLowerCase();
    const store = await getStore();
    if (!(await store.getInvite(email))) return res.status(404).json({ error: 'Invite not found' });
    await store.deleteInvite(email);
    await logActivity(req.me!.id, `${req.me!.name} cancelled the invite for ${email}`);
    res.json({ ok: true });
  }));

  // Disable or enable an account. A disabled person is signed out on their next request and cannot sign in.
  app.patch('/api/admin/users/:id/status', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const disabled = req.body?.disabled;
    if (typeof disabled !== 'boolean') return res.status(400).json({ error: 'disabled must be true or false' });
    const reason = reasonOf(req.body?.reason);
    if (disabled && !reason) return res.status(400).json({ error: 'Give a reason for disabling this account.' });
    const store = await getStore();
    const target = await store.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (disabled && target.id === req.me!.id) return res.status(409).json({ error: 'You cannot disable your own account.' });
    if (!!target.disabled !== disabled) {
      await store.setDisabled(target.id, disabled);
      await logActivity(req.me!.id, `${req.me!.name} ${disabled ? 'disabled' : 'enabled'} the account of ${target.name} (${target.email})${disabled ? `. Reason: ${reason}` : ''}`);
      if (!disabled) await notify([{ userId: target.id, text: `${req.me!.name} enabled your account again. Welcome back.`, link: '#/' }]);
      const base = linkBase(req);
      if (disabled) await mailCandidateAndManager(req, target, 'account', target.email, reason!);
      else await mail(target.email, 'Your Concretio Academy account is active again', { heading: 'Your account is active again', preheader: 'You can sign in to Concretio Academy again.', lines: [`${req.me!.name}, an admin of Concretio Academy, enabled your account again. Welcome back: your progress and certificates are all there.`], facts: [['Account', target.email]], ...(base ? { base, button: { label: 'Sign in', url: `${base}/#/` } } : {}) });
      if (roleOf(target) === 'admin') {
        const others = (await store.listAll()).filter((r) => roleOf(r.user) === 'admin' && r.user.id !== req.me!.id && r.user.id !== target.id && !r.user.disabled);
        await notify(others.map((r) => ({ userId: r.user.id, text: `${req.me!.name} ${disabled ? 'disabled' : 'enabled'} the admin account of ${target.name}.`, link: '#/users' })));
      }
    }
    res.json({ ok: true, disabled });
  }));

  // An admin emails a learner or manager a link to set a new password. Admins use Forgot password themselves.
  app.post('/api/admin/users/:id/reset', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const target = await (await getStore()).findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (roleOf(target) === 'admin') return res.status(400).json({ error: 'Admins reset their own password with Forgot password on the sign in page.' });
    if (target.disabled) return res.status(409).json({ error: 'This account is disabled. Enable it first.' });
    if (limited(`adminreset:${target.id}`, 5, 60 * 60_000)) return res.status(429).json({ error: 'Five reset emails went to this person in the last hour. Wait a while before sending another.' });
    if (!(await sendReset(req, target, req.me!))) return res.status(503).json({ error: 'Reset emails are not set up on this server (APP_URL is missing).' });
    await logActivity(req.me!.id, `${req.me!.name} sent a password reset link to ${target.name} (${target.email})`);
    await notify([{ userId: target.id, text: `${req.me!.name} sent you a link to set a new password. Check your email.`, link: '#/profile' }]);
    res.json({ ok: true, emailed: emailConfigured() });
  }));

  // Ends a lockout early.
  app.post('/api/admin/users/:id/unlock', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const target = await store.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    const was = !!(target.lockedUntil && target.lockedUntil > Date.now());
    await store.clearLoginFailures(target.id);
    clearLoginLimits(target.email);
    if (was) {
      await logActivity(req.me!.id, `${req.me!.name} unlocked the account of ${target.name} (${target.email})`);
      await notify([{ userId: target.id, text: `${req.me!.name} unlocked your account. You can sign in again.`, link: '#/' }]);
    }
    res.json({ ok: true, unlocked: was });
  }));

  // Activity log: who changed what. Admins only. Actor names are looked up now, so renamed people show their current name.
  app.get('/api/admin/activity', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    const [items, rows] = await Promise.all([store.listActivity(200), store.listAll()]);
    const names = new Map(rows.map((r) => [r.user.id, r.user.name]));
    res.json({ activity: items.map((a) => ({ id: a.id, at: a.at, text: a.text, actor: a.actorId ? names.get(a.actorId) ?? 'Removed user' : 'System' })) });
  }));

  app.patch('/api/admin/users/:id/role', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const role = req.body?.role;
    if (!isRole(role)) return res.status(400).json({ error: 'Role must be admin, manager or learner' });
    const store = await getStore();
    const target = await store.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.id === req.me!.id && role !== 'admin') return res.status(409).json({ error: 'You cannot remove your own admin role. Ask another admin.' });
    // An ADMIN_EMAILS account that has not signed in again is still "pending": claim it first, so the role set here is the one that stays.
    if (envAdminPending(target)) await claimEnvAdmin(target);
    const from = roleOf(target); // read before the update: the file store changes the same object
    if (from !== role) {
      await store.setRole(target.id, role);
      // Someone who is no longer a manager keeps no team: their reports would otherwise stay linked, and come back with a later promotion.
      if (role === 'learner') {
        const reports = (await store.listAll()).filter((r) => r.user.managerId === target.id);
        for (const r of reports) await store.setManager(r.user.id, null);
        if (reports.length) await logActivity(req.me!.id, `${target.name} no longer manages anyone: ${reports.length} ${reports.length === 1 ? 'person has' : 'people have'} no manager now`);
      }
      await logActivity(req.me!.id, `${req.me!.name} changed the role of ${target.name} from ${ROLE_NAME[from]} to ${ROLE_NAME[role]}`);
      await notify([{ userId: target.id, text: `${req.me!.name} changed your role to ${ROLE_NAME[role]}. ${ROLE_GAIN[role]}`, link: '#/' }]);
      // Who can manage the academy is everyone's business among admins.
      if (role === 'admin' || from === 'admin') {
        const others = (await store.listAll()).filter((r) => roleOf(r.user) === 'admin' && r.user.id !== req.me!.id && r.user.id !== target.id && !r.user.disabled);
        await notify(others.map((r) => ({ userId: r.user.id, text: role === 'admin' ? `${req.me!.name} made ${target.name} an admin.` : `${req.me!.name} removed admin rights from ${target.name} (now ${ROLE_NAME[role]}).`, link: '#/users' })));
      }
    }
    res.json({ user: publicUser({ ...target, role }) });
  }));

  app.patch('/api/admin/users/:id/manager', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const raw = req.body?.managerId;
    if (raw !== null && typeof raw !== 'string') return res.status(400).json({ error: 'managerId must be a user id or null' });
    const store = await getStore();
    const target = await store.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (raw !== null) {
      if (raw === target.id) return res.status(400).json({ error: 'A person cannot be their own manager' });
      const mgr = await store.findById(raw);
      if (!mgr) return res.status(404).json({ error: 'Manager not found' });
      if (roleOf(mgr) === 'learner') return res.status(400).json({ error: 'Make this person a manager first' });
    }
    const before = target.managerId ?? null;
    if (before !== raw) {
      await store.setManager(target.id, raw);
      const notes: Note[] = [];
      if (raw) {
        const mgr = await store.findById(raw);
        notes.push({ userId: target.id, text: `You now report to ${mgr?.name ?? 'a new manager'}.`, link: '#/' });
        notes.push({ userId: raw, text: `${target.name} now reports to you.`, link: '#/' });
      } else notes.push({ userId: target.id, text: 'You no longer have a manager set.', link: '#/' });
      if (before) notes.push({ userId: before, text: `${target.name} no longer reports to you.`, link: '#/' });
      await notify(notes);
      const mgrName = raw ? (await store.findById(raw))?.name : null;
      await logActivity(req.me!.id, mgrName ? `${req.me!.name} set ${target.name} to report to ${mgrName}` : `${req.me!.name} removed the manager of ${target.name}`);
    }
    res.json({ user: publicUser({ ...target, managerId: raw }) });
  }));

  /* ---------------- Courses, made by admins ---------------- */
  // Catalog card: never the lesson text or the quiz, just enough to list the course.
  const card = (c: Course, author?: string | null) => ({
    id: c.id, slug: c.slug, title: c.title, summary: c.summary, status: c.status, access: accessOf(c),
    lessons: c.body ? c.body.lessons.filter((l) => !l.optional).length : null, optional: c.body?.lessons.filter((l) => l.optional).map((l) => l.id) ?? [], questions: c.body?.quiz.length ?? null, final: !!c.body?.final,
    quizzes: c.body?.lessons.filter((l) => kindOf(l) === 'quiz').length ?? 0, assignments: c.body?.lessons.filter((l) => kindOf(l) === 'assignment').length ?? 0,
    updatedAt: c.updatedAt, publishedAt: c.publishedAt,
    cover: c.cover ? `/api/media/${c.cover}` : null, ...(author !== undefined ? { author } : {}),
  });
  /** Names of the people who made these courses, for their cards. */
  const authorNames = async (list: Course[]) => {
    const store = await getStore();
    const names = new Map<string, string>();
    for (const id of new Set(list.map((c) => c.createdBy).filter((x): x is string => !!x))) { const u = await store.findById(id); if (u) names.set(id, u.name); }
    return (c: Course) => (c.createdBy ? names.get(c.createdBy) ?? null : null);
  };
  const isAdmin = async (req: AuthedRequest) => { const me = await (await getStore()).findById(req.userId!); return !!me && roleOf(me) === 'admin'; };
  /** The ids of the courses this person was assigned. */
  const assignedTo = async (userId: string) => new Set((await (await getStore()).listEnrollments({ userIds: [userId] })).map((e) => e.courseId));
  /**
   * May this person open the course? Admins always. Anyone else needs it out of draft, and a course for assigned
   * people only needs them on its list. Archived courses stay readable by link, so people who started keep them.
   */
  const mayOpen = (c: Course, admin: boolean, mine: Set<string>) => admin || (c.status !== 'draft' && (accessOf(c) === 'everyone' || mine.has(c.id)));

  // Learners see the published courses open to them; admins also see drafts and archived ones. A manager also gets,
  // marked open: false, the assigned courses of their direct reports, so the team views and due dates can use them.
  app.get('/api/courses', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const admin = await isAdmin(req);
    const mine = await assignedTo(req.userId!);
    const all = await store.listCourses();
    let team = new Set<string>();
    if (!admin && req.me && roleOf(req.me) === 'manager') {
      const reports = (await store.listAll()).filter((r) => r.user.managerId === req.userId).map((r) => r.user.id);
      if (reports.length) team = new Set((await store.listEnrollments({ userIds: reports })).map((e) => e.courseId));
    }
    const counts = new Map<string, number>();
    if (admin) for (const e of await store.listEnrollments()) counts.set(e.courseId, (counts.get(e.courseId) ?? 0) + 1);
    // Admins also see how many people started and finished each course, for the course list.
    const reach = new Map<string, { started: number; completed: number }>();
    if (admin) {
      const rows = (await store.listAll()).filter((r) => !r.user.disabled);
      for (const c of all) {
        let started = 0, completed = 0;
        for (const r of rows) {
          const cp = r.progress?.data.courses[c.id];
          if (!cp || !(Object.keys(cp.lessons).length || cp.quiz || Object.keys(cp.quizzes ?? {}).length)) continue;
          started++;
          if (completion(c, cp).complete) completed++;
        }
        reach.set(c.id, { started, completed });
      }
    }
    const out = [];
    const authorOf = await authorNames(all);
    for (const c of all) {
      const open = mayOpen(c, admin, mine) && (admin || c.status === 'published');
      const forTeam = !open && c.status === 'published' && team.has(c.id);
      if (!open && !forTeam) continue;
      out.push({ ...card(c, authorOf(c)), assigned: mine.has(c.id), open, ...(admin ? { members: counts.get(c.id) ?? 0, started: reach.get(c.id)?.started ?? 0, completed: reach.get(c.id)?.completed ?? 0 } : {}) });
    }
    res.json({ courses: out });
  }));

  // Text for Ctrl+K search: the courses this person may open, with each lesson as plain text (no markup, no media
  // lines, no quiz answers). Admins also find drafts.
  const plain = (s: string) => s.replace(/^!(video|audio|file|pdf)?\[[^\]]*\]\([^)]*\)\s*$/gm, ' ').replace(/```[^\n]*/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*`>_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  app.get('/api/search/courses', requireUser, wrap(async (req, res) => {
    const admin = await isAdmin(req);
    const mine = await assignedTo(req.userId!);
    const list = (await (await getStore()).listCourses()).filter((c) => c.status !== 'archived' && mayOpen(c, admin, mine) && (admin || c.status === 'published'));
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ courses: list.map((c) => ({
      slug: c.slug, title: c.title, summary: c.summary, status: c.status,
      lessons: (c.body?.lessons ?? []).map((l) => ({ id: l.id, title: l.title, text: plain(l.body).slice(0, 4000) })),
    })) });
  }));

  // One course with its lessons. Drafts are admins only; a course for assigned people only is for its list.
  // Learners never receive the right answers.
  app.get('/api/courses/:slug', requireUser, wrap(async (req, res) => {
    const c = await (await getStore()).getCourseBySlug(req.params.slug);
    const admin = await isAdmin(req);
    if (!c || !mayOpen(c, admin, await assignedTo(req.userId!))) return res.status(404).json({ error: 'Course not found' });
    const rv = c.reviewerId ? await (await getStore()).findById(c.reviewerId) : null;
    res.json({ course: { ...(admin ? c : forLearner(c)), reviewerName: rv?.name ?? null } });
  }));

  // Grades a quiz on the server and saves the result in the learner's progress: the course's final quiz, or a quiz
  // placed among its lessons (lessonId). A multi question needs exactly its right options picked.
  const gradeQuiz = async (req: AuthedRequest, res: Response, lessonId: string | null) => {
    const store = await getStore();
    const c = await store.getCourseBySlug(req.params.slug!);
    if (!c || c.status !== 'published' || !c.body || !mayOpen(c, await isAdmin(req), await assignedTo(req.userId!))) return res.status(404).json({ error: 'Course not found' });
    const step = lessonId ? c.body.lessons.find((l) => l.id === lessonId && kindOf(l) === 'quiz') : null;
    if (lessonId && !step) return res.status(404).json({ error: 'Quiz not found' });
    const quiz = step ? step.questions ?? [] : c.body.quiz;
    const passMark = Math.max(1, step ? step.passMark ?? 70 : c.body.passMark); // 0% would pass with no right answer
    if (!quiz.length) return res.status(400).json({ error: step ? 'This quiz has no questions yet' : 'This course has no quiz' });
    if (limited(`quiz:${req.userId}`, 30, 60_000)) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
    const answers = req.body?.answers;
    const bad = answersProblem(quiz, answers);
    if (bad) return res.status(400).json({ error: bad });
    const results = quiz.map((q, i) => isRight(q, (answers as Picked[])[i]!));
    const score = results.filter(Boolean).length;
    const passed = (score / quiz.length) * 100 >= passMark;
    const rec = await store.getProgress(req.userId!);
    const data = rec?.data ?? sanitize(null);
    const prev = data.courses[c.id] ?? { lessons: {}, quiz: null };
    const old = step ? prev.quizzes?.[step.id] ?? null : prev.quiz;
    const better = !old || (passed && !old.passed) || (passed === old.passed && score / quiz.length >= old.best / (old.total || 1));
    const at = Date.now();
    const result = { best: better ? score : old!.best, total: better ? quiz.length : old!.total, passed: passed || !!old?.passed, at, attempts: (old?.attempts ?? 0) + 1 };
    data.courses[c.id] = step
      ? { ...prev, quizzes: { ...prev.quizzes, [step.id]: result }, lessons: result.passed && !prev.lessons[step.id] ? { ...prev.lessons, [step.id]: at } : prev.lessons }
      : { ...prev, quiz: result };
    await store.saveProgress(req.userId!, data);
    if (passed && !old?.passed) {
      const me = await store.findById(req.userId!);
      const what = step ? `the quiz "${step.title}" in ${c.title}` : `the quiz of ${c.title}`;
      if (me?.managerId) await notify([{ userId: me.managerId, text: `${me.name} passed ${what} (${score} of ${quiz.length}).`, link: '#/' }]);
    }
    // Once passed, the learner sees the right answer to each question, so a miss can be learned from. Not before, so a
    // failed attempt cannot be used to collect the answers.
    // Which questions were right is shown only after a pass too, because on a failed attempt it would let someone find the answers one try at a time.
    res.json({ score, total: quiz.length, passMark, passed, results: passed ? results : null, key: passed ? quiz.map(rightOf) : null, progress: data.courses[c.id] });
  };
  app.post('/api/courses/:slug/quiz', requireUser, wrap((req, res) => gradeQuiz(req, res, null)));
  app.post('/api/courses/:slug/lessons/:lessonId/quiz', requireUser, wrap((req, res) => gradeQuiz(req, res, req.params.lessonId!)));

  // Hand-ins. An assignment step, or the final assessment of a course, is handed in as a written answer or a link and
  // goes to the course's reviewer (an admin picks one per course). Admins can always review too. Nobody reviews their
  // own hand-in. Approving the final assessment is what completes the course for the learner.
  const canReview = (c: Course, req: AuthedRequest, admin: boolean) => admin || (!!c.reviewerId && c.reviewerId === req.userId);
  /** Tell the course's reviewer about a hand-in; with no reviewer set, tell the admins. */
  const tellReviewer = async (c: Course, text: string, exceptId: string, mailing?: { learner: string; step: string; again: boolean; base: string | null }) => {
    if (c.reviewerId && c.reviewerId !== exceptId) await notify([{ userId: c.reviewerId, text, link: '#/reviews' }]);
    else if (!c.reviewerId) await notifyAdmins(text, '#/reviews', exceptId);
    // One email per learner and step an hour; the bell still tells the reviewer about every hand-in.
    if (!mailing || limited(`handinmail:${c.id}:${mailing.step}:${exceptId}`, 1, 3600000)) return;
    const store = await getStore();
    const to = c.reviewerId
      ? (c.reviewerId !== exceptId ? [await store.findById(c.reviewerId)] : [])
      : (await store.listAll()).filter((r) => roleOf(r.user) === 'admin' && r.user.id !== exceptId).map((r) => r.user);
    const { base } = mailing;
    await Promise.all(to.filter((u): u is UserRecord => !!u && !u.disabled).map((u) => mail(u.email, `Hand-in waiting for your review: ${c.title}`, {
      heading: 'A hand-in is waiting for your review',
      preheader: `${mailing.learner} handed in ${mailing.step} of ${c.title}.`,
      lines: [text],
      facts: [['Learner', mailing.learner], ['Course', c.title], [mailing.again ? 'Handed in again' : 'Handed in', mailing.step]],
      ...(base ? { base, button: { label: 'Review the hand-in', url: `${base}/#/reviews` } } : {}),
    })));
  };
  // The step being handed in: an assignment step, or (final) the course's final assessment.
  const handInTarget = async (req: AuthedRequest, final: boolean) => {
    const store = await getStore();
    const c = await store.getCourseBySlug(req.params.slug!);
    if (!c || c.status === 'draft' || !c.body || !mayOpen(c, await isAdmin(req), await assignedTo(req.userId!))) return null;
    if (final) return c.body.final ? { store, c, id: FINAL_STEP, title: c.body.final.title, isFinal: true } : null;
    const step = c.body.lessons.find((l) => l.id === req.params.lessonId && kindOf(l) === 'assignment');
    return step ? { store, c, id: step.id, title: step.title, isFinal: false } : null;
  };
  const getHandIn = (final: boolean) => wrap(async (req, res) => {
    const at = await handInTarget(req, final);
    if (!at) return res.status(404).json({ error: 'Assignment not found' });
    const mine = await at.store.getSubmission(req.userId!, at.c.id, at.id);
    const by = mine?.reviewedBy ? await at.store.findById(mine.reviewedBy) : null;
    const rv = at.c.reviewerId ? await at.store.findById(at.c.reviewerId) : null;
    res.json({ submission: mine ? { ...mine, reviewer: by?.name ?? null } : null, reviewerName: rv?.name ?? null });
  });
  const putHandIn = (final: boolean) => wrap(async (req, res) => {
    const at = await handInTarget(req, final);
    if (!at) return res.status(404).json({ error: 'Assignment not found' });
    if (at.c.status !== 'published') return res.status(400).json({ error: `This course is ${at.c.status}, so hand-ins are closed.` });
    if (limited(`submit:${req.userId}`, 20, 60_000)) return res.status(429).json({ error: 'Too many hand-ins. Wait a minute and try again.' });
    const r = readSubmission(req.body);
    if (!r.ok) return res.status(400).json({ error: r.error });
    const { store, c } = at;
    // The course's own reviewer cannot approve their own work, so nobody would be asked to review it.
    if (at.isFinal && c.reviewerId === req.userId) return res.status(409).json({ error: 'You review this course, so you cannot hand in its final assessment. Ask an admin.' });
    const rec = await store.getProgress(req.userId!);
    const data = rec?.data ?? sanitize(null);
    const prev = data.courses[c.id] ?? { lessons: {}, quiz: null };
    if (at.isFinal) {
      // The final assessment opens once the steps are done and the final quiz is passed.
      const done = completion(c, prev);
      if (done.lessonsDone < done.lessonsTotal || (done.quizNeeded && !done.quizPassed)) {
        const left = [done.lessonsDone < done.lessonsTotal && `${done.lessonsTotal - done.lessonsDone} step${done.lessonsTotal - done.lessonsDone === 1 ? '' : 's'} to finish`, done.quizNeeded && !done.quizPassed && 'the final quiz to pass'].filter(Boolean).join(' and ');
        return res.status(400).json({ error: `Finish the course first: ${left}.` });
      }
    }
    const old = await store.getSubmission(req.userId!, c.id, at.id);
    if (old?.status === 'reviewed') return res.status(409).json({ error: 'This hand-in is already reviewed and accepted.' });
    if (old?.status === 'rejected') return res.status(409).json({ error: 'This hand-in was rejected. Ask the reviewer or an admin to reopen it.' });
    const now = Date.now();
    const sub = { userId: req.userId!, courseId: c.id, lessonId: at.id, text: r.text, link: r.link, status: 'submitted' as const,
      feedback: old?.feedback ?? null, reviewedBy: old?.reviewedBy ?? null, submittedAt: now, reviewedAt: old?.reviewedAt ?? null, attempts: (old?.attempts ?? 0) + 1 };
    await store.putSubmission(sub);
    // Handing in an assignment step counts the step as done; a review that asks for changes does not undo it.
    if (!at.isFinal && !prev.lessons[at.id]) { data.courses[c.id] = { ...prev, lessons: { ...prev.lessons, [at.id]: now } }; await store.saveProgress(req.userId!, data); }
    const me = await store.findById(req.userId!);
    await tellReviewer(c, `${me?.name ?? 'A learner'} handed in ${at.isFinal ? 'the final assessment' : `"${at.title}"`} of ${c.title}${old ? ' again' : ''}. It is waiting for your review.`, req.userId!,
      { learner: me?.name ?? 'A learner', step: at.isFinal ? 'the final assessment' : `"${at.title}"`, again: !!old, base: linkBase(req) });
    res.json({ submission: { ...sub, reviewer: null }, progress: data.courses[c.id] ?? prev });
  });
  app.get('/api/courses/:slug/lessons/:lessonId/submission', requireUser, getHandIn(false));
  app.post('/api/courses/:slug/lessons/:lessonId/submission', requireUser, putHandIn(false));
  app.get('/api/courses/:slug/final/submission', requireUser, getHandIn(true));
  app.post('/api/courses/:slug/final/submission', requireUser, putHandIn(true));
  // The caller's own hand-ins that a reviewer sent back for changes, newest first, for the learner Home. Only their own, and only
  // in courses they can still open and hand in to (a course that is not published takes no hand-ins).
  app.get('/api/handins/needs-changes', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const admin = await isAdmin(req);
    const assigned = await assignedTo(req.userId!);
    const courses = new Map((await store.listCourses()).map((c) => [c.id, c]));
    const handins = [];
    for (const x of await store.listSubmissions({ userId: req.userId! })) {
      const c = courses.get(x.courseId);
      if (x.status !== 'redo' || !c?.body || c.status !== 'published' || !mayOpen(c, admin, assigned)) continue;
      const isFinal = x.lessonId === FINAL_STEP;
      const title = isFinal ? c.body.final?.title : c.body.lessons.find((l) => l.id === x.lessonId && kindOf(l) === 'assignment')?.title;
      if (!title) continue;
      handins.push({ slug: c.slug, courseTitle: c.title, lessonId: x.lessonId, title, isFinal, feedback: x.feedback, reviewedAt: x.reviewedAt });
    }
    handins.sort((a, b) => (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0));
    res.json({ handins });
  }));

  // What a reviewer sees of one hand-in: the learner, the task, the answer and the decision so far.
  const reviewRow = (c: Course, x: SubmissionRecord, people: Map<string, UserRecord>, meId: string, admin: boolean) => {
    const isFinal = x.lessonId === FINAL_STEP;
    const step = isFinal ? null : c.body?.lessons.find((l) => l.id === x.lessonId);
    return {
      ...x, courseId: c.id, slug: c.slug, courseTitle: c.title, isFinal,
      lessonTitle: isFinal ? c.body?.final?.title ?? 'Final assessment' : step?.title ?? '(step removed)',
      task: isFinal ? c.body?.final?.brief ?? '' : step?.body ?? '', criteria: isFinal ? c.body?.final?.criteria ?? [] : [],
      name: people.get(x.userId)?.name ?? 'Unknown', email: people.get(x.userId)?.email ?? '',
      reviewer: x.reviewedBy ? people.get(x.reviewedBy)?.name ?? null : null, own: x.userId === meId && !admin,
    };
  };
  // The reviewer's queue: hand-ins of every course this person reviews (an admin: every course), waiting ones first.
  app.get('/api/reviews', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const admin = await isAdmin(req);
    const courses = (await store.listCourses()).filter((c) => canReview(c, req, admin));
    if (!courses.length) return res.json({ reviewer: admin, pending: 0, items: [] });
    const people = new Map((await store.listAll()).map((r) => [r.user.id, r.user]));
    const items = [];
    for (const c of courses) for (const x of await store.listSubmissions({ courseId: c.id })) items.push(reviewRow(c, x, people, req.userId!, admin));
    items.sort((a, b) => (a.status === 'submitted' ? 0 : 1) - (b.status === 'submitted' ? 0 : 1) || (a.status === 'submitted' ? Number(b.isFinal) - Number(a.isFinal) : 0) || (a.status === 'submitted' ? a.submittedAt - b.submittedAt : (b.reviewedAt ?? 0) - (a.reviewedAt ?? 0)));
    res.json({ reviewer: true, pending: items.filter((i) => i.status === 'submitted' && !i.own).length, items: items.slice(0, 400) });
  }));
  // Just enough for the menu: does this person review anything, and how much is waiting.
  app.get('/api/reviews/summary', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const admin = await isAdmin(req);
    const courses = (await store.listCourses()).filter((c) => canReview(c, req, admin));
    let pending = 0;
    for (const c of courses) pending += (await store.listSubmissions({ courseId: c.id })).filter((x) => x.status === 'submitted' && (admin || x.userId !== req.userId)).length;
    res.json({ reviewer: admin || courses.length > 0, pending });
  }));
  // Hand-ins of one course, for the course builder.
  app.get('/api/admin/courses/:id/submissions', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id!);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const admin = await isAdmin(req);
    if (!canReview(c, req, admin)) return res.status(403).json({ error: 'Only the reviewer of this course or an admin can see its hand-ins' });
    const people = new Map((await store.listAll()).map((r) => [r.user.id, r.user]));
    res.json({ submissions: (await store.listSubmissions({ courseId: c.id })).map((x) => reviewRow(c, x, people, req.userId!, admin)) });
  }));
  // The reviewer's decision: reviewed (accepted), redo (needs work, with what to change) or rejected (final, with why).
  const decide = wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id!);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const admin = await isAdmin(req);
    if (!canReview(c, req, admin)) return res.status(403).json({ error: 'Only the reviewer of this course or an admin can review hand-ins' });
    if (req.params.userId === req.userId && !admin) return res.status(403).json({ error: 'You cannot review your own hand-in. Another reviewer or an admin has to.' });
    const old = await store.getSubmission(req.params.userId!, c.id, req.params.lessonId!);
    if (!old) return res.status(404).json({ error: 'Hand-in not found' });
    const r = readReview(req.body);
    if (!r.ok) return res.status(400).json({ error: r.error });
    // Pictures in feedback must be images uploaded for this course.
    for (const id of mediaIdsIn(r.feedback ?? '')) {
      const pic = await store.getMedia(id);
      if (!pic || pic.courseId !== c.id || pic.kind !== 'image' || pic.status !== 'ready') return res.status(400).json({ error: 'A picture in the feedback was not uploaded for this course. Add it again with Add picture.' });
    }
    const now = Date.now();
    const next = { ...old, status: r.status, feedback: r.feedback, reviewedBy: req.userId!, reviewedAt: now };
    await store.putSubmission(next);
    const isFinal = old.lessonId === FINAL_STEP;
    const title = isFinal ? c.body?.final?.title ?? 'the final assessment' : c.body?.lessons.find((l) => l.id === old.lessonId)?.title ?? 'your assignment';
    let complete = false;
    if (isFinal) {
      // Approval is what completes the course: it is saved in the learner's progress by the server.
      const rec = await store.getProgress(old.userId);
      const data = rec?.data ?? sanitize(null);
      const prev = data.courses[c.id] ?? { lessons: {}, quiz: null };
      const { finalApproved: _gone, ...rest } = prev;
      data.courses[c.id] = r.status === 'reviewed' ? { ...rest, finalApproved: now } : rest;
      await store.saveProgress(old.userId, data);
      complete = r.status === 'reviewed' && completion(c, data.courses[c.id]).complete;
    }
    else if (r.status !== 'redo') {
      // A rejection takes the step back out of the learner's progress (so it cannot count towards a certificate); accepting it later puts it back.
      const rec = await store.getProgress(old.userId);
      const data = rec?.data ?? sanitize(null);
      const prev = data.courses[c.id] ?? { lessons: {}, quiz: null };
      const had = !!prev.lessons[old.lessonId];
      if (r.status === 'rejected' && had) { const { [old.lessonId]: _gone, ...rest } = prev.lessons; data.courses[c.id] = { ...prev, lessons: rest }; await store.saveProgress(old.userId, data); }
      else if (r.status === 'reviewed' && !had) { data.courses[c.id] = { ...prev, lessons: { ...prev.lessons, [old.lessonId]: now } }; await store.saveProgress(old.userId, data); }
    }
    const link = isFinal ? `#/courses/${c.slug}/final` : `#/courses/${c.slug}/lesson/${old.lessonId}`;
    await notify([{ userId: old.userId, link: complete ? `#/courses/${c.slug}/certificate` : link,
      text: complete ? `${req.me!.name} approved your final assessment. ${c.title} is complete: you can get your certificate.`
        : r.status === 'reviewed' ? `${req.me!.name} approved "${title}" in ${c.title}.` : r.status === 'rejected' ? `${req.me!.name} rejected "${title}" in ${c.title}.` : `${req.me!.name} asked for changes to "${title}" in ${c.title}.` }]);
    await logActivity(req.userId!, `Reviewed a hand-in for "${title}" in ${c.title}: ${r.status === 'reviewed' ? 'accepted' : r.status === 'rejected' ? 'rejected' : 'needs work'}.`);
    res.json({ submission: { ...next, reviewer: req.me!.name } });
  });
  app.put('/api/courses/:id/submissions/:userId/:lessonId', requireUser, decide);
  app.put('/api/admin/courses/:id/submissions/:userId/:lessonId', requireUser, decide);

  // Who reviews this course. Any active member can be picked; they then see the hand-ins of this course under Reviews.
  app.patch('/api/admin/courses/:id/reviewer', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id!);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const raw = req.body?.reviewerId ?? null;
    let who: UserRecord | null = null;
    if (raw !== null) {
      who = typeof raw === 'string' ? await store.findById(raw) : null;
      if (!who || who.disabled) return res.status(400).json({ error: 'Pick an active member as the reviewer' });
    }
    const next: Course = { ...c, reviewerId: who?.id ?? null, updatedAt: Date.now() };
    await store.putCourse(next);
    await logActivity(req.me!.id, who ? `${req.me!.name} made ${who.name} the reviewer of ${c.title}` : `${req.me!.name} removed the reviewer of ${c.title}`);
    if (who && who.id !== req.me!.id && who.id !== c.reviewerId) await notify([{ userId: who.id, text: `${req.me!.name} made you the reviewer of ${c.title}. Hand-ins and final assessments of this course reach you under Reviews.`, link: '#/reviews' }]);
    if (who && who.id !== req.me!.id && who.id !== c.reviewerId) {
      const base = linkBase(req);
      await mail(who.email, `You are now the reviewer of ${c.title}`, {
        heading: 'You are now a reviewer',
        preheader: `Hand-ins of ${c.title} will reach you under Reviews.`,
        lines: [`${req.me!.name} made you the reviewer of ${c.title}. Hand-ins and final assessments of this course reach you under Reviews, and you will get an email when one is waiting.`],
        facts: [['Course', c.title]],
        ...(base ? { base, button: { label: 'Open Reviews', url: `${base}/#/reviews` } } : {}),
      });
    }
    res.json({ course: next, reviewerName: who?.name ?? null });
  }));

  // ---- Course due dates ----
  // Admins set dates for a person, a manager's team or everyone; managers for their own direct reports only.
  // A team or everyone becomes one row per person at that moment.
  const courseLink = (c: Course) => `#/courses/${c.slug}`;
  const courseName = (c: Course) => c.title;
  /**
   * Who a course action is for: one person, several, a manager's team or everyone (learners and managers). Admins may
   * pick anyone; a manager only their own direct reports. Disabled accounts are left out.
   */
  type Target = { people: UserRecord[]; what: string } | { status: number; error: string };
  async function resolveTarget(raw: unknown, role: Role, meId: string): Promise<Target> {
    const t = (typeof raw === 'object' && raw !== null ? raw : {}) as { kind?: unknown; id?: unknown; ids?: unknown; managerId?: unknown; groupId?: unknown };
    const rows = (await (await getStore()).listAll()).filter((r) => !r.user.disabled);
    if (t.kind === 'user' && typeof t.id === 'string') {
      const r = rows.find((x) => x.user.id === t.id);
      if (!r) return { status: 404, error: 'Person not found' };
      if (role === 'manager' && r.user.managerId !== meId) return { status: 403, error: 'Managers set due dates for their own direct reports only' };
      return { people: [r.user], what: r.user.name };
    }
    if (t.kind === 'users' && Array.isArray(t.ids) && t.ids.length > 0 && t.ids.length <= 1000 && t.ids.every((x) => typeof x === 'string')) {
      const want = new Set(t.ids as string[]);
      const people = rows.filter((x) => want.has(x.user.id)).map((x) => x.user);
      if (people.length !== want.size) return { status: 404, error: 'One of these people was not found, or their account is disabled' };
      if (role === 'manager' && people.some((u) => u.managerId !== meId)) return { status: 403, error: 'Managers pick from their own direct reports only' };
      return { people, what: people.length === 1 ? people[0]!.name : `${people.length} people` };
    }
    if (t.kind === 'team' && typeof t.managerId === 'string') {
      if (role === 'manager' && t.managerId !== meId) return { status: 403, error: 'Managers set due dates for their own team only' };
      const mgr = rows.find((x) => x.user.id === t.managerId);
      if (!mgr) return { status: 404, error: 'Manager not found' };
      return { people: rows.filter((x) => x.user.managerId === t.managerId).map((x) => x.user), what: `the team of ${mgr.user.name}` };
    }
    if (t.kind === 'group' && typeof t.groupId === 'string') {
      if (role !== 'admin') return { status: 403, error: 'Only admins pick a group' };
      const store = await getStore();
      const g = (await store.listGroups()).find((x) => x.id === t.groupId);
      if (!g) return { status: 404, error: 'Group not found' };
      const ids = new Set((await store.listGroupMembers({ groupId: g.id })).map((m) => m.userId));
      return { people: rows.filter((x) => ids.has(x.user.id)).map((x) => x.user), what: `the group ${g.name}` };
    }
    if (t.kind === 'all') {
      if (role !== 'admin') return { status: 403, error: 'Only admins set a due date for everyone' };
      return { people: rows.filter((x) => roleOf(x.user) !== 'admin').map((x) => x.user), what: 'every learner and manager' };
    }
    return { status: 400, error: 'Choose a person, a team, a group or everyone' };
  }

  const findCourse = async (id: unknown): Promise<Course | null> => {
    return typeof id === 'string' ? (await (await getStore()).getCourse(id)) : null;
  };
  /** Finished, so no more reminders: every lesson done and the quiz passed. */
  const doneWith = (c: Course, data: ProgressData | undefined) => completion(c, data?.courses[c.id]).complete;

  app.post('/api/due', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    const me = req.me!, role = req.role!;
    const store = await getStore();
    const c = await findCourse(req.body?.courseId);
    const due = req.body?.due ?? null;
    // Setting a date needs a published course; removing one must always work, even if the course was unpublished since.
    if (!c || (due !== null && c.status !== 'published')) return res.status(400).json({ error: 'Pick a published course' });
    const today = utcDay(Date.now());
    if (due !== null) { const p = dueProblem(due, today); if (p) return res.status(400).json({ error: p }); }
    const tg = await resolveTarget(req.body?.target, role, me.id);
    if ('error' in tg) return res.status(tg.status).json({ error: tg.error });
    let { people } = tg;
    const { what } = tg;
    if (!people.length) return res.status(400).json({ error: `Nobody to set a date for: ${req.body?.target?.kind === 'group' ? 'this group' : 'this team'} has no members yet` });
    // A course for assigned people only: a date applies to the people on its list. Assign it first to add someone.
    // Removing a date is never blocked by the assignment list: a person who was unassigned later must still be cleanable.
    if (due !== null && accessOf(c) === 'assigned') {
      // Managers cannot open the course builder, so they are sent to an admin instead.
      const assignHow = role === 'admin' ? 'Assign the course to them first, from the course builder.' : 'Ask an admin to assign the course to them first.';
      const on = new Set((await store.listEnrollments({ courseId: c.id })).map((e) => e.userId));
      const off = people.filter((u) => !on.has(u.id));
      if (due !== null && off.length && req.body?.target?.kind === 'user') return res.status(400).json({ error: `${off[0]!.name} is not assigned ${c.title}. ${assignHow}` });
      people = people.filter((u) => on.has(u.id));
      if (!people.length) return res.status(400).json({ error: `Nobody here is assigned ${c.title} yet. ${assignHow}` });
    }

    const had = new Map((await store.listDue({ courseId: c.id, userIds: people.map((u) => u.id) })).map((d) => [d.userId, d]));
    const at = Date.now();
    if (due === null) {
      const gone = people.filter((u) => had.has(u.id));
      for (const u of gone) await store.deleteDue(u.id, c.id);
      await notify(gone.map((u) => ({ userId: u.id, text: `${me.name} removed the due date for ${courseName(c)}.`, link: courseLink(c) })));
      if (gone.length) await logActivity(me.id, `${me.name} removed the due date of ${courseName(c)} for ${what} (${gone.length} ${gone.length === 1 ? 'person' : 'people'})`);
      return res.json({ ok: true, count: gone.length });
    }
    // The same date again keeps the reminders already sent; a new date starts them over.
    const list: DueRecord[] = people.map((u) => ({ userId: u.id, courseId: c.id, due, setBy: me.id, setAt: at, reminded: had.get(u.id)?.due === due ? had.get(u.id)!.reminded : [] }));
    await store.putDue(list);
    const changed = people.filter((u) => had.get(u.id)?.due !== due);
    await notify(changed.map((u) => ({ userId: u.id, text: `${me.name} set a due date: finish ${courseName(c)} by ${longDay(due)}.`, link: courseLink(c) })));
    await logActivity(me.id, `${me.name} set the due date of ${courseName(c)} to ${due} for ${what} (${people.length} ${people.length === 1 ? 'person' : 'people'})`);
    res.json({ ok: true, count: people.length });
  }));

  // The signed-in person's own due dates.
  app.get('/api/due/mine', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const rows = await store.listDue({ userIds: [req.userId!] });
    const data = (await store.getProgress(req.userId!))?.data;
    const out = [];
    for (const d of rows) {
      const c = await findCourse(d.courseId);
      if (!c) continue;
      out.push({ courseId: c.id, slug: c.slug, title: c.title, due: d.due, done: doneWith(c, data) });
    }
    res.json({ due: out });
  }));

  // Due dates an admin (everyone) or a manager (direct reports) can see, with who has finished.
  app.get('/api/due', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    const store = await getStore();
    const rows = await store.listAll();
    const mine = req.role === 'manager' ? rows.filter((r) => r.user.managerId === req.userId) : rows;
    const byId = new Map(rows.map((r) => [r.user.id, r]));
    const list = await store.listDue({ userIds: mine.map((r) => r.user.id), courseId: typeof req.query.courseId === 'string' ? req.query.courseId : undefined });
    const courses = new Map<string, Course | null>();
    const out = [];
    for (const d of list) {
      if (!courses.has(d.courseId)) courses.set(d.courseId, await findCourse(d.courseId));
      const c = courses.get(d.courseId), r = byId.get(d.userId);
      if (!c || !r) continue;
      out.push({ userId: d.userId, name: r.user.name, email: r.user.email, courseId: c.id, courseTitle: c.title, due: d.due, done: doneWith(c, r.progress?.data), setBy: d.setBy ? byId.get(d.setBy)?.user.name ?? null : null });
    }
    res.json({ due: out, today: utcDay(Date.now()) });
  }));

  // Reminders: 7 days before, 1 day before and once overdue, each sent once (recorded before it goes out, so two
  // sweeps at the same time cannot both send it). Finished courses and disabled people get none.
  const REMIND: Record<Stage, (title: string, day: string, today: string) => string> = {
    d7: (t, day) => `Reminder: ${t} is due on ${longDay(day)}, within a week.`,
    d1: (t, day, today) => `Reminder: ${t} is due ${day === today ? 'today' : 'tomorrow'}, ${longDay(day)}.`,
    over: (t, day) => `${t} was due on ${longDay(day)} and is not finished yet.`,
  };
  async function dueSweep(now = Date.now()): Promise<number> {
    const store = await getStore();
    const rows = await store.listDue();
    if (!rows.length) return 0;
    const today = utcDay(now);
    const people = new Map((await store.listAll()).map((r) => [r.user.id, r]));
    const courses = new Map<string, Course | null>();
    const base = (process.env.APP_URL || '').replace(/\/$/, '');
    let sent = 0;
    for (const d of rows) {
      const r = people.get(d.userId);
      if (!r || r.user.disabled) continue;
      if (!courses.has(d.courseId)) courses.set(d.courseId, await findCourse(d.courseId));
      const c = courses.get(d.courseId);
      if (!c || c.status !== 'published' || doneWith(c, r.progress?.data)) continue;
      const stage = stageOf(d.due, today);
      if (!stage || d.reminded.includes(stage)) continue;
      if (!(await store.markReminded(d.userId, d.courseId, d.due, stage))) continue;
      sent++;
      const title = c.title;
      const text = REMIND[stage](title, d.due, today);
      await notify([{ userId: r.user.id, text, link: courseLink(c) }]);
      if (stage === 'over' && r.user.managerId) await notify([{ userId: r.user.managerId, text: `${r.user.name}, who reports to you, has not finished ${courseName(c)}, due on ${longDay(d.due)}.`, link: '#/' }]);
      mail(r.user.email, stage === 'over' ? `Overdue: ${title}` : `Due soon: ${title}`, {
        heading: stage === 'over' ? `${title} is overdue` : `${title} is due soon`,
        lines: [text, 'Pick up where you left off. Your progress is saved to your account.'],
        ...(base ? { button: { label: 'Open the course', url: `${base}/${courseLink(c)}` } } : {}),
      });
    }
    return sent;
  }
  app.locals.dueSweep = dueSweep;

  // ---- Assigning courses (Zoho Learn calls this enrolling) ----
  // An admin puts people on a course's list: chosen people, a team or everyone, with an optional due date. On a
  // course for assigned people only, the list decides who can see it; on an open course it marks it as theirs to do.
  const tellAssigned = async (c: Course, people: UserRecord[], by: string, due: string | null) => {
    if (!people.length) return;
    const title = c.title;
    const text = `${by} assigned you ${courseName(c)}${due ? `. Finish it by ${longDay(due)}` : ''}.`;
    await notify(people.map((u) => ({ userId: u.id, text, link: courseLink(c) })));
    const base = (process.env.APP_URL || '').replace(/\/$/, '');
    for (const u of people) {
      mail(u.email, `New course for you: ${title}`, {
        heading: `${title} was assigned to you`,
        lines: [text, ...(c.summary ? [c.summary] : []), 'Your progress is saved to your account, so you can stop and come back at any time.'],
        ...(base ? { button: { label: 'Open the course', url: `${base}/${courseLink(c)}` } } : {}),
      });
    }
  };

  /** Everyone on a course (assigned, with a due date, or started) hears that its content changed. Not the admin who saved it, not disabled accounts. */
  const tellCourseUpdated = async (c: Course, changes: string[], req: AuthedRequest) => {
    const store = await getStore();
    const ids = new Set<string>([...(await store.listEnrollments({ courseId: c.id })).map((e) => e.userId), ...(await store.listDue({ courseId: c.id })).map((d) => d.userId)]);
    const rows = await store.listAll();
    const people = rows.filter((r) => r.user.id !== req.me!.id && !r.user.disabled && (ids.has(r.user.id) || (roleOf(r.user) !== 'admin' && r.progress?.data.courses[c.id])));
    if (!people.length) return;
    await notify(people.map((r) => ({ userId: r.user.id, text: `${c.title} was updated.`, link: courseLink(c) })));
    const base = linkBase(req);
    await Promise.all(people.map((r) => mail(r.user.email, `Updated: ${c.title}`, {
      heading: `${c.title} was updated`,
      preheader: changes[0],
      lines: [`${req.me!.name} updated this course. Your progress is kept; have a look at what changed.`, ...changes],
      ...(base ? { base, button: { label: 'Open the course', url: `${base}/${courseLink(c)}` } } : {}),
    })));
  };

  app.get('/api/admin/courses/:id/members', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const c = await findCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const store = await getStore();
    const list = await store.listEnrollments({ courseId: c.id });
    const rows = new Map((await store.listAll()).map((r) => [r.user.id, r]));
    const dues = new Map((await store.listDue({ courseId: c.id })).map((d) => [d.userId, d.due]));
    const out = [];
    for (const e of list) {
      const r = rows.get(e.userId);
      if (!r) continue;
      const cp = r.progress?.data.courses[c.id];
      const started = !!cp && (Object.keys(cp.lessons).length > 0 || !!cp.quiz);
      out.push({
        userId: r.user.id, name: r.user.name, email: r.user.email, role: roleOf(r.user), disabled: !!r.user.disabled,
        manager: r.user.managerId ? rows.get(r.user.managerId)?.user.name ?? null : null,
        by: e.by ? rows.get(e.by)?.user.name ?? null : null, at: e.at, due: dues.get(r.user.id) ?? null,
        started, done: doneWith(c, r.progress?.data),
      });
    }
    res.json({ members: out, access: accessOf(c) });
  }));

  app.post('/api/admin/courses/:id/members', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const me = req.me!;
    const store = await getStore();
    const c = await findCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    if (c.status === 'archived') return res.status(400).json({ error: 'This course is archived. Restore it before assigning it.' });
    const due = req.body?.due ?? null;
    if (due !== null) { const p = dueProblem(due, utcDay(Date.now())); if (p) return res.status(400).json({ error: p }); }
    const tg = await resolveTarget(req.body?.target, 'admin', me.id);
    if ('error' in tg) return res.status(tg.status).json({ error: tg.error });
    if (!tg.people.length) return res.status(400).json({ error: `Nobody to assign: ${req.body?.target?.kind === 'group' ? 'this group' : 'this team'} has no members yet` });
    const had = new Set((await store.listEnrollments({ courseId: c.id })).map((e) => e.userId));
    const fresh = tg.people.filter((u) => !had.has(u.id));
    const at = Date.now();
    await store.addEnrollments(fresh.map((u): EnrollmentRecord => ({ userId: u.id, courseId: c.id, by: me.id, at })));
    // A draft course is prepared quietly: its people hear when it is published.
    if (c.status === 'published') await tellAssigned(c, fresh, me.name, due);
    if (due !== null) {
      const before = new Map((await store.listDue({ courseId: c.id, userIds: tg.people.map((u) => u.id) })).map((d) => [d.userId, d]));
      await store.putDue(tg.people.map((u) => ({ userId: u.id, courseId: c.id, due, setBy: me.id, setAt: at, reminded: before.get(u.id)?.due === due ? before.get(u.id)!.reminded : [] })));
      // People already on the list hear about the new date on its own.
      const moved = tg.people.filter((u) => had.has(u.id) && before.get(u.id)?.due !== due);
      if (c.status === 'published') await notify(moved.map((u) => ({ userId: u.id, text: `${me.name} set a due date: finish ${courseName(c)} by ${longDay(due)}.`, link: courseLink(c) })));
    }
    await logActivity(me.id, `${me.name} assigned ${courseName(c)} to ${tg.what} (${fresh.length} new${due ? `, due ${due}` : ''})`);
    res.json({ ok: true, added: fresh.length, already: tg.people.length - fresh.length });
  }));

  app.delete('/api/admin/courses/:id/members/:userId', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await findCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const u = await store.findById(req.params.userId);
    if (!u) return res.status(404).json({ error: 'Person not found' });
    if (!(await store.deleteEnrollment(u.id, c.id))) return res.status(404).json({ error: `${u.name} is not assigned this course` });
    await store.deleteDue(u.id, c.id);
    if (c.status === 'published') {
      await notify([{ userId: u.id, text: accessOf(c) === 'assigned' ? `${c.title} is no longer assigned to you, so it left your courses. Your progress and any certificate are kept.` : `${courseName(c)} is no longer assigned to you. It stays open in the catalog if you want it.`, link: '#/courses' }]);
    }
    await logActivity(req.me!.id, `${req.me!.name} took ${u.name} off ${courseName(c)}`);
    res.json({ ok: true });
  }));

  // Everyone, or assigned people only. Switching to assigned keeps everyone who already started on the list, so
  // nobody loses a course they are taking.
  app.patch('/api/admin/courses/:id/access', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const access = req.body?.access as CourseAccess;
    if (!COURSE_ACCESS.includes(access)) return res.status(400).json({ error: 'Access must be everyone or assigned' });
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    if (accessOf(c) === access) return res.json({ course: c, kept: 0 });
    let kept = 0;
    if (access === 'assigned') {
      const on = new Set((await store.listEnrollments({ courseId: c.id })).map((e) => e.userId));
      const started = (await store.listAll()).filter((r) => roleOf(r.user) !== 'admin' && !on.has(r.user.id) && r.progress?.data.courses[c.id]);
      const at = Date.now();
      await store.addEnrollments(started.map((r) => ({ userId: r.user.id, courseId: c.id, by: req.me!.id, at })));
      kept = started.length;
    }
    const next: Course = { ...c, access, updatedAt: Date.now() };
    await store.putCourse(next);
    await logActivity(req.me!.id, access === 'assigned'
      ? `${req.me!.name} made ${c.title} open to assigned people only${kept ? ` (${kept} who started it were kept on the list)` : ''}`
      : `${req.me!.name} opened ${c.title} to everyone`);
    res.json({ course: next, kept });
  }));

  // ---- Groups: departments, projects or cohorts that cut across managers. Admins only ----
  const GROUP_NAME_MAX = 60, GROUP_DESC_MAX = 200;
  const groupInput = (b: any): { ok: true; name: string; description: string } | { ok: false; error: string } => {
    const name = typeof b?.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
    const description = typeof b?.description === 'string' ? b.description.trim() : '';
    if (name.length < 2 || name.length > GROUP_NAME_MAX) return { ok: false, error: `A group name must be 2 to ${GROUP_NAME_MAX} characters` };
    if (description.length > GROUP_DESC_MAX) return { ok: false, error: `The description must be at most ${GROUP_DESC_MAX} characters` };
    return { ok: true, name, description };
  };
  const nameTaken = async (name: string, except?: string) => (await (await getStore()).listGroups()).some((g) => g.id !== except && g.name.toLowerCase() === name.toLowerCase());

  app.get('/api/admin/groups', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    const members = await store.listGroupMembers();
    const by = new Map<string, string[]>();
    for (const m of members) by.set(m.groupId, [...(by.get(m.groupId) ?? []), m.userId]);
    res.json({ groups: (await store.listGroups()).map((g) => ({ id: g.id, name: g.name, description: g.description, createdAt: g.createdAt, memberIds: by.get(g.id) ?? [] })) });
  }));

  app.post('/api/admin/groups', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const v = groupInput(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (await nameTaken(v.name)) return res.status(409).json({ error: `There is already a group called ${v.name}` });
    const g = { id: randomUUID(), name: v.name, description: v.description, createdBy: req.me!.id, createdAt: Date.now() };
    await (await getStore()).putGroup(g);
    await logActivity(req.me!.id, `${req.me!.name} created the group ${g.name}`);
    res.status(201).json({ group: { ...g, memberIds: [] } });
  }));

  app.patch('/api/admin/groups/:id', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const g = (await store.listGroups()).find((x) => x.id === req.params.id);
    if (!g) return res.status(404).json({ error: 'Group not found' });
    const v = groupInput({ name: req.body?.name ?? g.name, description: req.body?.description ?? g.description });
    if (!v.ok) return res.status(400).json({ error: v.error });
    if (await nameTaken(v.name, g.id)) return res.status(409).json({ error: `There is already a group called ${v.name}` });
    await store.putGroup({ ...g, name: v.name, description: v.description });
    if (v.name !== g.name) await logActivity(req.me!.id, `${req.me!.name} renamed the group ${g.name} to ${v.name}`);
    res.json({ ok: true });
  }));

  app.delete('/api/admin/groups/:id', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const g = (await store.listGroups()).find((x) => x.id === req.params.id);
    if (!g) return res.status(404).json({ error: 'Group not found' });
    await store.deleteGroup(g.id);
    await logActivity(req.me!.id, `${req.me!.name} deleted the group ${g.name}`);
    res.json({ ok: true });
  }));

  app.post('/api/admin/groups/:id/members', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const g = (await store.listGroups()).find((x) => x.id === req.params.id);
    if (!g) return res.status(404).json({ error: 'Group not found' });
    const ids = req.body?.userIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every((x) => typeof x === 'string')) return res.status(400).json({ error: 'Send the people to add as userIds' });
    const known = new Set((await store.listAll()).map((r) => r.user.id));
    if (ids.some((x) => !known.has(x))) return res.status(404).json({ error: 'One of these people was not found' });
    const had = new Set((await store.listGroupMembers({ groupId: g.id })).map((m) => m.userId));
    const fresh = [...new Set(ids as string[])].filter((x) => !had.has(x));
    const at = Date.now();
    await store.addGroupMembers(fresh.map((userId) => ({ groupId: g.id, userId, at })));
    if (fresh.length) await logActivity(req.me!.id, `${req.me!.name} added ${fresh.length} ${fresh.length === 1 ? 'person' : 'people'} to the group ${g.name}`);
    res.json({ ok: true, added: fresh.length });
  }));

  app.delete('/api/admin/groups/:id/members/:userId', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const g = (await store.listGroups()).find((x) => x.id === req.params.id);
    if (!g) return res.status(404).json({ error: 'Group not found' });
    if (!(await store.removeGroupMember(g.id, req.params.userId))) return res.status(404).json({ error: 'This person is not in the group' });
    const u = await store.findById(req.params.userId);
    await logActivity(req.me!.id, `${req.me!.name} took ${u?.name ?? 'someone'} out of the group ${g.name}`);
    res.json({ ok: true });
  }));

  // ---- Lesson media: pictures, videos, audio and documents in object storage (server/media.ts) ----
  // The browser uploads straight to the bucket with a signed link, then says it is done; the server checks what
  // arrived. Reading goes through /api/media/<id>, which checks the person may open the course, then sends them on
  // to a signed link that lasts an hour. Video seeking works because the browser reads the bucket directly.
  // Developer storage on disk (LOCAL_MEDIA=1, no bucket): the upload and read links point here.
  if (local) {
    // Like a signed link: a file can be written only for a pending upload this person started, and read only by someone who may open its course.
    app.put('/api/dev-media/*', requireUser, express.raw({ type: () => true, limit: '60mb' }), wrap(async (req, res) => {
      const key = String(req.params[0] ?? '');
      const p = local.pathOf(key);
      const m = (await (await getStore()).listMedia()).find((x) => x.key === key);
      if (!p || !m || m.status !== 'pending' || m.by !== req.userId || !Buffer.isBuffer(req.body)) return res.status(403).json({ error: 'No upload was started for this file' });
      await local.ensureDir(p); writeFileSync(p, req.body); res.status(200).end();
    }));
    app.get('/api/dev-media/*', requireUser, wrap(async (req, res) => {
      const key = String(req.params[0] ?? '');
      const p = local.pathOf(key);
      const store = await getStore();
      const m = (await store.listMedia()).find((x) => x.key === key);
      const c = m ? await store.getCourse(m.courseId) : null;
      if (!p || !m || m.status !== 'ready' || !c || !mayOpen(c, await isAdmin(req), await assignedTo(req.userId!))) return res.status(404).end();
      res.type(m.type);
      createReadStream(p).on('error', () => res.status(404).end()).pipe(res);
    }));
  }
  const NO_STORAGE = 'File storage is not set up yet. An admin adds the Neon Object Storage settings (see the README) and restarts the server.';
  const mediaView = (m: MediaRecord, used?: Set<string>) => ({ id: m.id, name: m.name, type: m.type, size: m.size, kind: m.kind, status: m.status, at: m.at, ...(used ? { used: used.has(m.id) } : {}) });
  const usedIn = (c: Course) => new Set([...(c.body?.lessons ?? []).flatMap((l) => mediaIdsIn(l.body)), ...mediaIdsIn(c.body?.final?.brief ?? ''), ...(c.cover ? [c.cover] : [])]);

  app.get('/api/admin/media/status', requireUser, requireRole('admin'), (_req, res) => {
    res.json({ enabled: !!storage, missing: storage ? [] : mediaSettings().missing, max: MEDIA_MAX });
  });

  app.get('/api/admin/courses/:id/media', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const used = usedIn(c);
    res.json({ media: (await store.listMedia({ courseId: c.id })).filter((m) => m.status === 'ready').map((m) => mediaView(m, used)) });
  }));

  app.post('/api/admin/courses/:id/media', requireUser, requireRole('admin'), wrap(async (req, res) => {
    if (!storage) return res.status(503).json({ error: NO_STORAGE });
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found. Save the course first.' });
    const { name, type, size } = req.body ?? {};
    const p = mediaProblem(name, type, size);
    if (p) return res.status(400).json({ error: p });
    if (limited(`media:${req.userId}`, 60, 60_000)) return res.status(429).json({ error: 'Too many uploads at once. Wait a minute and try again.' });
    const id = randomUUID();
    const m: MediaRecord = { id, courseId: c.id, key: `courses/${c.id}/${id}/${safeFileName(name)}`, name: name.trim(), type, size, kind: MEDIA_TYPES[type]!, status: 'pending', by: req.me!.id, at: Date.now() };
    await store.putMedia(m);
    res.status(201).json({ media: mediaView(m), uploadUrl: await storage.uploadUrl(m.key, m.type) });
  }));

  // A reviewer attaches a picture to their feedback: images only, and only on a course they review (an admin: any).
  app.post('/api/courses/:id/feedback-image', requireUser, wrap(async (req, res) => {
    if (!storage) return res.status(503).json({ error: NO_STORAGE });
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    if (!canReview(c, req, await isAdmin(req))) return res.status(403).json({ error: 'Only the reviewer of this course or an admin can attach pictures to feedback' });
    const { name, type, size } = req.body ?? {};
    const p = mediaProblem(name, type, size) ?? (MEDIA_TYPES[type] === 'image' ? null : 'Feedback can include pictures only (PNG, JPEG, GIF or WebP)');
    if (p) return res.status(400).json({ error: p });
    if (limited(`media:${req.userId}`, 60, 60_000)) return res.status(429).json({ error: 'Too many uploads at once. Wait a minute and try again.' });
    const id = randomUUID();
    const m: MediaRecord = { id, courseId: c.id, key: `courses/${c.id}/${id}/${safeFileName(name)}`, name: name.trim(), type, size, kind: 'image', status: 'pending', by: req.me!.id, at: Date.now() };
    await store.putMedia(m);
    res.status(201).json({ media: mediaView(m), uploadUrl: await storage.uploadUrl(m.key, m.type) });
  }));

  // Admins complete any upload; a reviewer completes only their own feedback picture.
  app.post('/api/admin/media/:id/complete', requireUser, wrap(async (req, res) => {
    if (!storage) return res.status(503).json({ error: NO_STORAGE });
    const store = await getStore();
    const m = await store.getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'Upload not found' });
    if (m.by !== req.userId && !(await isAdmin(req))) return res.status(403).json({ error: 'Only an admin or the person who uploaded this file can finish the upload' });
    if (m.status === 'ready') return res.json({ media: mediaView(m) });
    const got = await storage.size(m.key);
    if (got === null) return res.status(400).json({ error: 'The file did not arrive in storage. Try the upload again.' });
    if (got > MEDIA_MAX[m.kind]) {
      await storage.remove(m.key); await store.deleteMedia(m.id);
      return res.status(400).json({ error: 'The file that arrived is larger than allowed, so it was removed.' });
    }
    const ready: MediaRecord = { ...m, size: got, status: 'ready' };
    await store.putMedia(ready);
    const c = await store.getCourse(m.courseId);
    await logActivity(req.me!.id, `${req.me!.name} uploaded ${m.name} to ${c?.title ?? 'a course'}`);
    res.json({ media: mediaView(ready) });
  }));

  app.delete('/api/admin/media/:id', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const m = await store.getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'File not found' });
    const c = await store.getCourse(m.courseId);
    if (c && c.cover === m.id) return res.status(409).json({ error: 'This picture is the course cover. Remove or replace the cover first, then delete it.' });
    if (c && usedIn(c).has(m.id)) {
      const n = (c.body?.lessons ?? []).findIndex((l) => mediaIdsIn(l.body).includes(m.id));
      if (n < 0) return res.status(409).json({ error: 'The final assessment still shows this file. Take it out of the brief and save, then delete it.' });
      return res.status(409).json({ error: `Lesson ${n + 1} still shows this file. Take it out of the lesson text and save, then delete it.` });
    }
    if (storage) await storage.remove(m.key);
    else if (m.status === 'ready') return res.status(503).json({ error: NO_STORAGE });
    await store.deleteMedia(m.id);
    await logActivity(req.me!.id, `${req.me!.name} deleted the file ${m.name}${c ? ` from ${c.title}` : ''}`);
    res.json({ ok: true });
  }));

  // Anyone who may open the course may read its files; nobody else learns they exist.
  app.get('/api/media/:id', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const m = await store.getMedia(req.params.id);
    const c = m ? await store.getCourse(m.courseId) : null;
    if (!m || m.status !== 'ready' || !c || !mayOpen(c, await isAdmin(req), await assignedTo(req.userId!))) return res.status(404).json({ error: 'File not found' });
    if (!storage) return res.status(503).json({ error: NO_STORAGE });
    // ?view=1 on a PDF is the lesson's inline viewer: shown in the page, not saved. Any other document downloads.
    const inline = req.query.view === '1' && m.type === 'application/pdf';
    const url = await storage.readUrl(m.key, { type: m.type, download: m.kind === 'file' && !inline ? m.name : undefined });
    res.set('Cache-Control', 'private, max-age=600');
    res.redirect(302, url);
  }));

  // Admin authoring.
  const uniqueSlug = async (title: string) => {
    const store = await getStore();
    const base = slugify(title) || 'course';
    for (let n = 1; ; n++) {
      const s = n === 1 ? base : `${base}-${n}`;
      if (!(await store.getCourseBySlug(s))) return s;
    }
  };
  const shortId = () => randomUUID().slice(0, 8);

  // ---- Shared modules ----
  // A module is a block of steps used by any number of courses. A course stores only a link to it (server/store.ts fills
  // the steps in when a course is read), so a change made in one course shows in every course that uses the module.
  /**
   * Saves the steps of every shared module found in these lessons. A block that shows the whole module is the module:
   * what it adds, removes or reorders is done to the module. A block that shows only some of its lessons (partial) only
   * updates the lessons it shows and adds new ones; it never removes or reorders the rest.
   * Last save wins if two admins edit one module at once.
   */
  const syncModules = async (store: Store, lessons: CourseLesson[], by: string) => {
    const now = Date.now();
    for (const m of modulesIn(lessons)) {
      const old = await store.getModule(m.id);
      const shown = m.lessons.map(({ section: _s, moduleId: _m, link: _l, partial: _p, only: _o, ...rest }) => rest as CourseLesson);
      let steps = shown;
      if (old && m.lessons.some((l) => l.partial)) {
        const byId = new Map(shown.map((x) => [x.id, x]));
        steps = old.lessons.map((x) => byId.get(x.id) ?? x);
        for (const x of shown) if (!old.lessons.some((y) => y.id === x.id)) steps.push(x);
      }
      await store.putModule({ id: m.id, title: m.title.trim() || old?.title || 'Module', lessons: steps, createdBy: old?.createdBy ?? by, createdAt: old?.createdAt ?? now, updatedAt: now });
    }
  };
  /** Removes modules that no course uses any more. */
  const dropUnusedModules = async (store: Store) => {
    const inUse = new Set((await store.listCourses()).flatMap((c) => (c.body?.lessons ?? []).flatMap((l) => (l.moduleId ? [l.moduleId] : []))));
    for (const m of await store.listModules()) if (!inUse.has(m.id)) await store.deleteModule(m.id);
  };
  /** The blocks of a course: runs of steps in one shared module, or under one section name. Loose steps are not blocks. */
  const blocksOf = (lessons: CourseLesson[]) => {
    const out: { key: string; moduleId: string | null; title: string; lessons: CourseLesson[] }[] = [];
    let prev = '';
    for (const l of lessons) {
      const key = l.moduleId ? `m:${l.moduleId}` : l.section ? `s:${l.section}` : '';
      const last = out[out.length - 1];
      if (key && last && prev === key) last.lessons.push(l);
      else if (key) out.push({ key, moduleId: l.moduleId ?? null, title: l.section ?? '', lessons: [l] });
      prev = key;
    }
    return out;
  };
  const kindCounts = (list: CourseLesson[]) => ({ steps: list.length, quizzes: list.filter((l) => kindOf(l) === 'quiz').length, assignments: list.filter((l) => kindOf(l) === 'assignment').length });

  const lessonBrief = (list: CourseLesson[]) => list.map((l) => ({ id: l.id, title: l.title, kind: kindOf(l) }));
  // Everything an admin can reuse: each shared module once (with all its lessons), and each named section of any course
  // that is not shared yet.
  app.get('/api/admin/modules', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    const records = new Map((await store.listModules()).map((m) => [m.id, m]));
    const courses = (await store.listCourses()).filter((c) => c.body);
    const items = new Map<string, any>();
    for (const c of courses) {
      for (const b of blocksOf(c.body!.lessons)) {
        const who = { id: c.id, title: c.title, slug: c.slug };
        const rec = b.moduleId ? records.get(b.moduleId) : undefined;
        if (b.moduleId && !rec) continue;
        const key = b.moduleId ? b.key : `s:${c.id}:${b.lessons[0]!.id}`;
        const had = items.get(key);
        if (had) { if (!had.courses.some((x: { id: string }) => x.id === c.id)) had.courses.push(who); continue; }
        const all = rec ? rec.lessons : b.lessons;
        items.set(key, { key, moduleId: b.moduleId, courseId: b.moduleId ? null : c.id, firstId: b.lessons[0]!.id, title: rec?.title ?? (b.title || 'Untitled module'), ...kindCounts(all), lessons: lessonBrief(all), courses: [who] });
      }
    }
    res.json({ modules: [...items.values()] });
  }));

  // Gives back the steps of a module to put in a course: all of them, or only the lessons listed in only (a partial
  // link). A section that is not shared yet becomes a shared module first, whole: its steps keep their ids and the
  // course it came from now links to it, so nothing changes for anyone there.
  app.post('/api/admin/modules/take', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const only: string[] | null = Array.isArray(req.body?.only) && req.body.only.length ? [...new Set<string>(req.body.only.filter((x: unknown): x is string => typeof x === 'string'))] : null;
    const give = (m: { id: string; title: string; lessons: CourseLesson[] }) => {
      const all = m.lessons.map(({ section: _s, moduleId: _m, link: _l, partial: _p, only: _o, ...rest }) => rest as CourseLesson);
      const chosen = only ? only.map((id) => all.find((l) => l.id === id)) : all;
      if (chosen.some((l) => !l)) return null;
      const partial = !!only && chosen.length < all.length;
      return { id: m.id, title: m.title, lessons: (chosen as CourseLesson[]).map((l) => ({ ...l, section: m.title, moduleId: m.id, ...(partial ? { partial: true as const } : {}) })) };
    };
    const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId : '';
    if (moduleId) {
      const m = await store.getModule(moduleId);
      if (!m) return res.status(404).json({ error: 'That module no longer exists' });
      const out = give(m);
      return out ? res.json({ module: out }) : res.status(400).json({ error: 'One of those lessons is no longer in the module. Reload the list.' });
    }
    const c = await store.getCourse(String(req.body?.courseId ?? ''));
    const block = c?.body ? blocksOf(c.body.lessons).find((b) => !b.moduleId && b.lessons[0]!.id === req.body?.firstId) : undefined;
    if (!c?.body || !block) return res.status(404).json({ error: 'That section no longer exists. Reload the list.' });
    const out0 = give({ id: 'x', title: block.title, lessons: block.lessons });
    if (!out0) return res.status(400).json({ error: 'One of those lessons is no longer in the section. Reload the list.' });
    const id = shortId();
    const taggedAll = c.body.lessons.map((l) => (block.lessons.some((x) => x.id === l.id) ? { ...l, moduleId: id } : l));
    await syncModules(store, taggedAll.filter((l) => l.moduleId === id), req.me!.id);
    await store.putCourse({ ...c, body: { ...c.body, lessons: taggedAll } });
    await logActivity(req.me!.id, `${req.me!.name} made the section "${block.title}" of ${c.title} reusable`);
    res.json({ module: { ...out0, id, lessons: out0.lessons.map((l) => ({ ...l, moduleId: id })) } });
  }));

  app.post('/api/admin/courses', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const v = validateCourseInput(req.body, shortId);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const now = Date.now();
    const c: Course = { id: randomUUID(), slug: await uniqueSlug(v.value.title), ...v.value, status: 'draft', createdBy: req.me!.id, createdAt: now, updatedAt: now, publishedAt: null };
    const store = await getStore();
    await syncModules(store, c.body?.lessons ?? [], req.me!.id);
    await store.putCourse(c);
    await dropUnusedModules(store);
    await logActivity(req.me!.id, `${req.me!.name} created the course ${c.title} (draft)`);
    res.status(201).json({ course: c });
  }));

  // Saves new content. The link (slug) never changes, so shared links keep working after a rename.
  app.put('/api/admin/courses/:id', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const v = validateCourseInput(req.body, shortId);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const next: Course = { ...c, ...v.value, updatedAt: Date.now() };
    // Templates are only changed when the request carries them; a field left out keeps what the course has.
    const sent = (k: string) => typeof req.body === 'object' && req.body !== null && k in req.body;
    if (sent('certTemplateId') || sent('badgeTemplateId')) {
      const t = validateCourseTemplates({ certTemplateId: sent('certTemplateId') ? req.body.certTemplateId : c.certTemplateId, badgeTemplateId: sent('badgeTemplateId') ? req.body.badgeTemplateId : c.badgeTemplateId });
      if (!t.ok) return res.status(400).json({ error: t.error });
      next.certTemplateId = t.value.certTemplateId; next.badgeTemplateId = t.value.badgeTemplateId;
    }
    if (next.status === 'published') { const p = publishProblem(next); if (p) return res.status(400).json({ error: next.body?.lessons.length ? `${p}. Fix it before saving a published course.` : `${p}. A published course must keep at least one lesson.` }); }
    await syncModules(store, next.body?.lessons ?? [], req.me!.id);
    await store.putCourse(next);
    await dropUnusedModules(store);
    await logActivity(req.me!.id, `${req.me!.name} edited the course ${next.title}`);
    // People on a published course hear about real content changes, at most once an hour per course (several saves in a row make one email).
    const changes = c.status === 'published' && next.status === 'published' ? courseChanges(c.body, next.body) : [];
    if (changes.length && !limited(`courseupd:${c.id}`, 1, 60 * 60_000)) await tellCourseUpdated(next, changes, req);
    res.json({ course: next });
  }));

  // The picture on a course's card: an image already uploaded to this course, or null to show the plain card.
  app.put('/api/admin/courses/:id/cover', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const id = req.body?.mediaId ?? null;
    if (id !== null) {
      const m = typeof id === 'string' ? await store.getMedia(id) : null;
      if (!m || m.courseId !== c.id || m.status !== 'ready') return res.status(400).json({ error: 'Upload the picture to this course first' });
      if (m.kind !== 'image') return res.status(400).json({ error: 'The cover must be a picture (PNG, JPEG, GIF or WebP)' });
    }
    const next: Course = { ...c, cover: id, updatedAt: Date.now() };
    await store.putCourse(next);
    await logActivity(req.me!.id, `${req.me!.name} ${id ? 'changed' : 'removed'} the cover of ${c.title}`);
    res.json({ course: next, cover: id ? `/api/media/${id}` : null });
  }));

  app.patch('/api/admin/courses/:id/status', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const status = req.body?.status as CourseStatus;
    if (!COURSE_STATUSES.includes(status)) return res.status(400).json({ error: 'Status must be draft, published or archived' });
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    if (c.status === status) return res.json({ course: c });
    if (status === 'published') { const p = publishProblem(c); if (p) return res.status(400).json({ error: p }); }
    const first = status === 'published' && c.publishedAt === null;
    const next: Course = { ...c, status, updatedAt: Date.now(), publishedAt: first ? Date.now() : c.publishedAt };
    await store.putCourse(next);
    const verb = { draft: 'moved back to draft', published: 'published', archived: 'archived' }[status];
    await logActivity(req.me!.id, `${req.me!.name} ${verb} the course ${c.title}`);
    const rows = await store.listAll();
    if (first) {
      const on = new Set((await store.listEnrollments({ courseId: c.id })).map((e) => e.userId));
      const live = rows.filter((r) => r.user.id !== req.me!.id && !r.user.disabled);
      // People already on the list hear that it was assigned to them; the rest hear only if it is open to everyone.
      await tellAssigned(next, live.filter((r) => on.has(r.user.id)).map((r) => r.user), req.me!.name, null);
      if (accessOf(c) === 'everyone') await notify(live.filter((r) => !on.has(r.user.id)).map((r) => ({ userId: r.user.id, text: `New course: ${c.title}`, link: `#/courses/${c.slug}` })));
    } else if (c.status === 'published') {
      // Taken off the catalogue: people who started it keep their progress and certificate, and are told why it left.
      const started = rows.filter((r) => !r.user.disabled && r.user.id !== req.me!.id && roleOf(r.user) !== 'admin' && r.progress?.data.courses[c.id]);
      await notify(started.map((r) => ({ userId: r.user.id, text: `${c.title} is no longer offered. Your progress and any certificate for it are kept.`, link: '#/profile' })));
    }
    if (!first) {
      const admins = rows.filter((r) => roleOf(r.user) === 'admin' && r.user.id !== req.me!.id && !r.user.disabled);
      await notify(admins.map((r) => ({ userId: r.user.id, text: `${req.me!.name} ${verb} the course ${c.title}.`, link: '#/build' })));
    }
    res.json({ course: next });
  }));

  // Deletes a course for good: its lessons, quiz, assignments, due dates and uploaded files. The admin types the course
  // title to confirm. Certificates already earned stay valid (they keep their own copy of the title); progress records
  // stay too but no longer show anywhere. Files go from storage first, so a failure there leaves the course intact.
  app.delete('/api/admin/courses/:id', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    if (String(req.body?.confirm ?? '').trim() !== c.title) return res.status(400).json({ error: 'Type the course title exactly to confirm' });
    const files = await store.listMedia({ courseId: c.id });
    if (files.some((m) => m.status === 'ready') && !storage) return res.status(503).json({ error: `${NO_STORAGE} The course has files in storage, so it cannot be deleted until storage is reachable.` });
    for (const m of files) if (storage) await storage.remove(m.key);
    const rows = await store.listAll();
    const started = rows.filter((r) => !r.user.disabled && r.user.id !== req.me!.id && roleOf(r.user) !== 'admin' && r.progress?.data.courses[c.id]);
    await store.deleteCourse(c.id);
    await dropUnusedModules(store);
    await logActivity(req.me!.id, `${req.me!.name} deleted the course ${c.title}${files.length ? ` and its ${files.length} file${files.length === 1 ? '' : 's'}` : ''}`);
    if (c.status === 'published') await notify(started.map((r) => ({ userId: r.user.id, text: `${c.title} was removed. Any certificate you earned for it is kept.`, link: '#/profile' })));
    const admins = rows.filter((r) => roleOf(r.user) === 'admin' && r.user.id !== req.me!.id && !r.user.disabled);
    await notify(admins.map((r) => ({ userId: r.user.id, text: `${req.me!.name} deleted the course ${c.title}.`, link: '#/build' })));
    res.json({ ok: true, files: files.length });
  }));

  // ---- Certificates ----
  // Issued only from stored progress: lessons marked done and a quiz graded here. Claiming again returns the same one.
  const credentialId = () => 'CIO-' + Array.from({ length: 10 }, () => CREDENTIAL_ALPHABET[randomInt(CREDENTIAL_ALPHABET.length)]).join('');
  const mineView = (c: CertificateRecord, slug: string | null) => ({ ...toPublic(c), courseId: c.courseId, slug });
  // What a learner's page needs to draw a certificate: the template it was issued with (the default when none) and the
  // course's badge, each with the admin's tweaks. Resolved on every read, so editing the tweaks restyles old certificates.
  const learnerView = (c: CertificateRecord, slug: string | null, settings: CertSettings, course: Pick<Course, 'badgeTemplateId'> | null | undefined) => {
    const tid = pickTemplate(settings, 'certificate', c.templateId);
    const bid = pickTemplate(settings, 'badge', course?.badgeTemplateId);
    return { ...mineView(c, slug), template: { id: tid, tweaks: resolveTweaks(settings, tid), shape: templateById(tid)!.shape }, badge: { id: bid, tweaks: resolveTweaks(settings, bid) } };
  };

  app.post('/api/courses/:slug/certificate', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourseBySlug(req.params.slug);
    if (!c || c.status === 'draft' || !c.body) return res.status(404).json({ error: 'Course not found' });
    const had = (await store.listCertificates({ userId: req.userId! })).find((x) => x.courseId === c.id);
    if (had) return res.json({ certificate: learnerView(had, c.slug, await store.getCertSettings(), c), created: false });
    if (!mayOpen(c, await isAdmin(req), await assignedTo(req.userId!))) return res.status(404).json({ error: 'Course not found' });
    if (c.status !== 'published') return res.status(400).json({ error: 'This course is archived, so it no longer issues certificates' });
    const done = completion(c, (await store.getProgress(req.userId!))?.data.courses[c.id]);
    if (!done.complete) {
      const left = [done.lessonsDone < done.lessonsTotal && `${done.lessonsTotal - done.lessonsDone} lesson${done.lessonsTotal - done.lessonsDone === 1 ? '' : 's'} to finish`, done.quizNeeded && !done.quizPassed && 'the quiz to pass', done.finalNeeded && !done.finalApproved && 'the final assessment to be approved by the reviewer'].filter(Boolean).join(' and ');
      return res.status(400).json({ error: `Not complete yet: ${left}.`, completion: done });
    }
    // A rejected hand-in of an optional step (for example a certification request) does not hold the certificate back: the step is not part of the course.
    const rejectedHandIn = (await store.listSubmissions({ userId: req.userId! })).some((x) => x.courseId === c.id && x.status === 'rejected' && (x.lessonId === FINAL_STEP || c.body!.lessons.some((l) => l.id === x.lessonId && kindOf(l) === 'assignment' && !l.optional)));
    if (rejectedHandIn) return res.status(400).json({ error: 'A hand-in of this course was rejected. The reviewer or an admin has to reopen it first.' });
    if (limited(`cert:${req.userId}`, 10, 60_000)) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
    const me = req.me!;
    const settings = await store.getCertSettings();
    const { cert, created } = await store.issueCertificate({ id: credentialId(), userId: me.id, courseId: c.id, name: me.name, courseTitle: c.title, issuedAt: Date.now(), revokedAt: null, revokedBy: null, templateId: pickTemplate(settings, 'certificate', c.certTemplateId) });
    if (created) {
      await logActivity(me.id, `${me.name} earned the certificate for ${c.title} (${cert.id})`);
      if (me.managerId) await notify([{ userId: me.managerId, text: `${me.name} completed ${c.title} and earned a certificate.`, link: '#/' }]);
      await notify([{ userId: me.id, text: `Your certificate for ${c.title} is ready. Credential ID ${cert.id}: anyone can check it on the verify page.`, link: `#/courses/${c.slug}/certificate` }]);
      const base = linkBase(req);
      await mail(me.email, `Congratulations: you completed ${c.title}`, {
        heading: `You completed ${c.title}`,
        preheader: `Your certificate is ready. Credential ID ${cert.id}.`,
        lines: [`Well done, ${me.name.split(' ')[0] || 'there'}. You finished every step of ${c.title}, and your certificate is ready.`, 'Open it to print it or save it as a PDF. Anyone can check that it is genuine with the verify link, so you can share it with a client or add it to your profile.'],
        facts: [['Course', c.title], ['Credential ID', cert.id], ['Issued', longDay(new Date(cert.issuedAt).toISOString().slice(0, 10))]],
        ...(base ? { base, button: { label: 'View your certificate', url: `${base}/#/courses/${c.slug}/certificate` } } : {}),
        footer: base ? `Verify it at ${base}/verify/${cert.id}` : undefined,
      });
    }
    res.status(created ? 201 : 200).json({ certificate: learnerView(cert, c.slug, settings, c), created });
  }));

  app.get('/api/certificates/mine', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const courses = new Map((await store.listCourses()).map((c) => [c.id, c] as [string, Course]));
    const settings = await store.getCertSettings();
    res.json({ certificates: (await store.listCertificates({ userId: req.userId! })).map((c) => learnerView(c, courses.get(c.courseId)?.slug ?? null, settings, courses.get(c.courseId))) });
  }));

  // Public: anyone with the credential id can check it. Name, course, date and status only.
  app.get('/api/verify/:id', wrap(async (req, res) => {
    if (limited(`verify:${ipOf(req)}`, 60, 60_000)) return res.status(429).json({ error: 'Too many checks. Wait a minute and try again.' });
    const id = normalizeCredential(String(req.params.id));
    const store = await getStore();
    const c = CREDENTIAL_ID.test(id) ? await store.getCertificate(id) : null;
    if (!c) return res.status(404).json({ error: 'No certificate has this credential id' });
    const settings = await store.getCertSettings();
    const tid = pickTemplate(settings, 'certificate', c.templateId); // so the page can draw it the way it was issued
    res.json({ certificate: toPublic(c), template: { id: tid, tweaks: resolveTweaks(settings, tid) } });
  }));

  app.get('/api/admin/certificates', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    const users = new Map((await store.listAll()).map((r) => [r.user.id, r.user]));
    const slugs = new Map((await store.listCourses()).map((c) => [c.id, c.slug] as [string, string]));
    res.json({ certificates: (await store.listCertificates()).map((c) => ({ ...mineView(c, slugs.get(c.courseId) ?? null), userId: c.userId, email: users.get(c.userId)?.email ?? null, revokedBy: c.revokedBy ? users.get(c.revokedBy)?.name ?? null : null, revokeReason: c.revokeReason ?? null })) });
  }));

  // Revoke (revoked: true) or reinstate (revoked: false). The verify page shows the change at once.
  app.patch('/api/admin/certificates/:id', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const revoked = req.body?.revoked;
    if (typeof revoked !== 'boolean') return res.status(400).json({ error: 'Send revoked: true or false' });
    const reason = reasonOf(req.body?.reason);
    if (revoked && !reason) return res.status(400).json({ error: 'Give a reason for revoking this certificate.' });
    const store = await getStore();
    const c = await store.getCertificate(String(req.params.id));
    if (!c) return res.status(404).json({ error: 'Certificate not found' });
    if (!!c.revokedAt === revoked) return res.json({ certificate: toPublic(c) });
    const at = revoked ? Date.now() : null;
    await store.setCertificateRevoked(c.id, at, revoked ? req.me!.id : null, revoked ? reason : null);
    await logActivity(req.me!.id, `${req.me!.name} ${revoked ? 'revoked' : 'reinstated'} the certificate ${c.id} of ${c.name} for ${c.courseTitle}${revoked ? `. Reason: ${reason}` : ''}`);
    if (revoked) { const owner = await store.findById(c.userId); if (owner) await mailCandidateAndManager(req, owner, 'certificate', c.courseTitle, reason!); }
    await notify([{ userId: c.userId, text: revoked ? `Your certificate for ${c.courseTitle} was revoked by an admin.` : `Your certificate for ${c.courseTitle} is valid again.`, link: '#/profile' }]);
    const admins = (await store.listAll()).filter((r) => roleOf(r.user) === 'admin' && r.user.id !== req.me!.id && !r.user.disabled);
    await notify(admins.map((r) => ({ userId: r.user.id, text: `${req.me!.name} ${revoked ? 'revoked' : 'reinstated'} the certificate of ${c.name} for ${c.courseTitle} (${c.id}).`, link: '#/certificates' })));
    res.json({ certificate: toPublic({ ...c, revokedAt: at, revokedBy: revoked ? req.me!.id : null }) });
  }));

  // ---- Certificate templates (admin) ----
  // The six templates live in code. Admins choose the defaults, tweak the look of each and assign them to courses.
  app.get('/api/admin/cert-settings', requireUser, requireRole('admin'), wrap(async (_req, res) => {
    const store = await getStore();
    // Courses that chose a template. Courses on the default are not listed.
    const usage = Object.fromEntries(TEMPLATES.map((t) => [t.id, [] as { id: string; title: string }[]])) as Record<TemplateId, { id: string; title: string }[]>;
    for (const c of await store.listCourses()) for (const id of [c.certTemplateId, c.badgeTemplateId]) { const t = templateById(id); if (t) usage[t.id].push({ id: c.id, title: c.title }); }
    res.json({ settings: await store.getCertSettings(), templates: TEMPLATES, usage });
  }));

  app.put('/api/admin/cert-settings', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const v = validateSettings(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    await (await getStore()).saveCertSettings(v.value);
    await logActivity(req.me!.id, `${req.me!.name} changed the certificate templates`);
    res.json({ settings: v.value });
  }));

  // Makes exactly these courses use this template: sets it on the listed ones and clears it on any other course that had it.
  app.put('/api/admin/cert-templates/:id/courses', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const t = templateById(req.params.id);
    if (!t) return res.status(404).json({ error: 'Template not found' });
    const ids = req.body?.courseIds;
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) return res.status(400).json({ error: 'Send courseIds as a list of course ids' });
    const store = await getStore();
    const all = await store.listCourses();
    const known = new Set(all.map((c) => c.id));
    if (ids.some((x) => !known.has(x))) return res.status(400).json({ error: 'One of those courses does not exist. Reload the list.' });
    const want = new Set<string>(ids);
    const field = t.shape === 'certificate' ? 'certTemplateId' : 'badgeTemplateId';
    let changed = 0;
    const out: { id: string; title: string }[] = [];
    for (const c of all) {
      const has = c[field] === t.id, should = want.has(c.id);
      if (should) out.push({ id: c.id, title: c.title });
      if (has === should) continue;
      await store.putCourse({ ...c, [field]: should ? t.id : null, updatedAt: Date.now() });
      changed++;
    }
    if (changed) await logActivity(req.me!.id, `${req.me!.name} set the ${t.name} ${t.shape} template on ${out.length} course${out.length === 1 ? '' : 's'}`);
    res.json({ courses: out });
  }));

  // ---- Learner insights ----
  // The app sends the seconds a lesson was open (tab visible) every 30 seconds. The server stamps the time itself.
  app.post('/api/events', requireUser, wrap(async (req, res) => {
    if (limited(`events:${req.userId}`, 10, 60_000)) return res.status(429).json({ error: 'Too many events' });
    const store = await getStore();
    const ids = new Set((await store.listCourses()).map((c) => c.id));
    const now = Date.now();
    const v = validateEvents(req.body, (id) => ids.has(id), now);
    if (!v.ok) return res.status(400).json({ error: v.error });
    await store.addEvents(v.events.map((e) => ({ ...e, id: randomUUID(), userId: req.userId!, at: now })));
    res.json({ ok: true, saved: v.events.length });
  }));
  const todayOf = (req: Request) => (plausibleDay(req.query.today, Date.now()) ? (req.query.today as string) : utcDay(Date.now()));

  // The leaderboard: everyone signed in sees every active member's name and how many valid certificates they hold. Nothing
  // else: no email, no course, no progress. A revoked certificate does not count. Ranking happens in the browser.
  app.get('/api/leaderboard', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const held = new Map<string, number>();
    for (const c of await store.listCertificates()) if (!c.revokedAt) held.set(c.userId, (held.get(c.userId) ?? 0) + 1);
    const people = (await store.listAll()).filter((r) => !r.user.disabled).map((r) => ({ id: r.user.id, name: r.user.name, certificates: held.get(r.user.id) ?? 0 }));
    res.json({ people, me: req.userId });
  }));

  app.get('/api/insights/me', requireUser, wrap(async (req, res) => {
    const store = await getStore();
    const [prog, events, courses] = await Promise.all([store.getProgress(req.userId!), store.listEvents({ userIds: [req.userId!] }), store.listCourses()]);
    res.json({ insights: myInsights(prog?.data ?? sanitize(null), events, courses.filter((c) => c.status !== 'draft'), todayOf(req)) });
  }));

  // Time spent per person: managers get their direct reports only, admins everyone. No quiz answers here.
  app.get('/api/insights/people', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    const store = await getStore();
    const ids = (await store.listAll()).filter((r) => req.role === 'admin' || r.user.managerId === req.me!.id).map((r) => r.user.id);
    res.json({ scope: req.role === 'admin' ? 'all' : 'team', people: timeByPerson(ids, await store.listEvents({ userIds: ids }), todayOf(req)) });
  }));

  // The learner profile: one person's whole story (courses, journey timeline, time, quizzes, hand-ins, certificates).
  // Admins open anyone; managers only their direct reports.
  app.get('/api/people/:id/profile', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    const r = await buildProfile(await getStore(), req.params.id!, { id: req.userId!, role: req.role! }, roleOf, todayOf(req));
    if ('error' in r) return res.status(r.error === 'forbidden' ? 403 : 404).json({ error: r.error === 'forbidden' ? 'You can open only your own direct reports' : 'Person not found' });
    res.json(r);
  }));

  // Everyone on one course with how far they are: people assigned to it and people who started it. Admins only.
  app.get('/api/admin/courses/:id/learners', requireUser, requireRole('admin'), wrap(async (req, res) => {
    const store = await getStore();
    const c = await store.getCourse(req.params.id!);
    if (!c) return res.status(404).json({ error: 'Course not found' });
    const [all, enr, dues] = await Promise.all([store.listAll(), store.listEnrollments({ courseId: c.id }), store.listDue({ courseId: c.id })]);
    const names = new Map(all.map((r) => [r.user.id, r.user.name]));
    const on = new Set(enr.map((e) => e.userId)), dueBy = new Map(dues.map((d) => [d.userId, d.due]));
    const today = utcDay(Date.now());
    const learners = [];
    for (const r of all) {
      const cp = r.progress?.data.courses[c.id];
      const started = !!cp && (Object.keys(cp.lessons).length > 0 || !!cp.quiz || Object.keys(cp.quizzes ?? {}).length > 0);
      if (!started && !on.has(r.user.id)) continue;
      const k = completion(c, cp);
      const pct = k.complete ? 100 : k.lessonsTotal ? Math.min(99, Math.round((k.lessonsDone / k.lessonsTotal) * 100)) : 0;
      const stamps = [...Object.values(cp?.lessons ?? {}), cp?.quiz?.at ?? 0].filter((x) => x > 1);
      const due = dueBy.get(r.user.id) ?? null;
      learners.push({ userId: r.user.id, name: r.user.name, email: r.user.email, manager: r.user.managerId ? names.get(r.user.managerId) ?? null : null, disabled: !!r.user.disabled,
        assigned: on.has(r.user.id), status: k.complete ? 'Completed' : started ? 'In progress' : 'Not started', pct, stepsDone: k.lessonsDone, stepsTotal: k.lessonsTotal,
        due, overdue: !!due && !k.complete && due < today, lastAt: stamps.length ? Math.max(...stamps) : 0 });
    }
    learners.sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name));
    res.json({ learners });
  }));

  // Report exports (CSV). The list says what this role may download; the download is built on the server, so the scope
  // is enforced here: admins get everyone, managers their direct reports only. Every download is written to the activity log.
  app.get('/api/exports', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    res.json({ scope: req.role === 'admin' ? 'all' : 'team', exports: EXPORTS.filter((e) => e.roles.includes(req.role!)).map(({ roles: _r, ...e }) => e) });
  }));
  app.get('/api/exports/:kind', requireUser, requireRole('admin', 'manager'), wrap(async (req, res) => {
    const info = EXPORTS.find((e) => e.kind === req.params.kind);
    if (!info) return res.status(404).json({ error: 'Unknown export' });
    if (!info.roles.includes(req.role!)) return res.status(403).json({ error: 'Not allowed for your role' });
    if (limited(`export:${req.userId}`, 30, 60_000)) return res.status(429).json({ error: 'Too many exports. Try again in a minute.' });
    const store = await getStore();
    let courseId: string | undefined;
    if (typeof req.query.course === 'string' && req.query.course) {
      if (!info.byCourse) return res.status(400).json({ error: 'This export cannot be narrowed to one course' });
      const c = await store.getCourse(req.query.course);
      if (!c) return res.status(404).json({ error: 'Course not found' });
      courseId = c.id;
    }
    const table = await buildExport(info.kind as ExportKind, store, { role: req.role!, meId: req.userId!, today: todayOf(req), courseId }, roleOf);
    if (!table) return res.status(403).json({ error: 'Not allowed for your role' });
    await logActivity(req.userId!, `${req.me!.name} exported ${info.label.toLowerCase()}${courseId ? ' for one course' : ''}${req.role === 'manager' ? ' (their team)' : ''}: ${Math.max(0, table.rows.length - 1)} rows`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${table.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send('\uFEFF' + toCsv(table.rows));
  }));

  // Everyone's own notifications. Nobody can read or mark another person's.
  app.get('/api/notifications', requireUser, wrap(async (req, res) => {
    const list = await (await getStore()).listNotifications(req.userId!, 50);
    res.json({ unread: list.filter((n) => !n.read).length, notifications: list.map(({ userId: _u, ...n }) => n) });
  }));

  app.post('/api/notifications/read', requireUser, wrap(async (req, res) => {
    const ids = req.body?.ids;
    if (ids !== undefined && (!Array.isArray(ids) || ids.length > 100 || !ids.every((x) => typeof x === 'string'))) return res.status(400).json({ error: 'ids must be a list of notification ids' });
    await (await getStore()).markRead(req.userId!, ids ?? null);
    res.json({ ok: true });
  }));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if ((err as Error & { type?: string }).type === 'entity.too.large') return res.status(413).json({ error: 'Progress data is too large' });
    if ((err as Error & { type?: string }).type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error('[api error]', err.message);
    const cfg = /JWT_SECRET/.test(err.message);
    res.status(500).json({ error: cfg ? 'Server is not configured: JWT_SECRET is missing' : 'Something went wrong' });
  });

  return app;
}

export default createApp();
