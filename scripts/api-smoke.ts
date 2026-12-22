// End to end API test against the real Express app with a temporary JSON store and a fake Google. Run: npm run test:api
import bcrypt from 'bcryptjs';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { emptyProgress, isForeignLocal, type ProgressData } from '../shared/progress';
import { seedRefusal } from './seed-guard';
import { dayShift, funnel, toCsv, utcDay } from '../shared/insights';

const dir = mkdtempSync(path.join(tmpdir(), 'academy-smoke-'));
const DATA_FILE = path.join(dir, 'db.json');
process.env.DATA_FILE = DATA_FILE;
delete process.env.DATABASE_URL;
process.env.JWT_SECRET = 'smoke-test-secret-0123456789';
process.env.ALLOWED_EMAIL_DOMAINS = 'concret.io';
process.env.ADMIN_EMAILS = 'boss@concret.io';
process.env.NODE_ENV = 'test';

// An account made before Google sign in existed (password based), with progress. It must keep working with its
// password, and Google sign in with the same email must reach the same account.
writeFileSync(DATA_FILE, JSON.stringify({
  users: [{ id: 'old-user', email: 'old@concret.io', name: 'Old Timer', passwordHash: bcrypt.hashSync('oldpassword1', 10), googleSub: null, createdAt: 1 }],
  progress: { 'old-user': { data: { exercises: { legacy: { done: true, attempts: 1 } } }, updatedAt: 1 } },
}));

// A stand in for Google: the "code" decides who signs in.
const people: Record<string, { sub: string; email: string; emailVerified: boolean; name: string }> = {
  lea: { sub: 'g-lea', email: 'lea@concret.io', emailVerified: true, name: 'Lea Learner' },
  boss: { sub: 'g-boss', email: 'boss@concret.io', emailVerified: true, name: 'Boss' },
  riya: { sub: 'g-riya', email: 'riya@concret.io', emailVerified: true, name: 'Riya Reviewer' },
  ola: { sub: 'g-ola', email: 'ola@concret.io', emailVerified: true, name: 'Ola Optional' },
  old: { sub: 'g-old', email: 'old@concret.io', emailVerified: true, name: 'Old Timer' },
  oldImpostor: { sub: 'g-impostor', email: 'old@concret.io', emailVerified: true, name: 'Someone Else' },
  outsider: { sub: 'g-out', email: 'x@gmail.com', emailVerified: true, name: 'Outsider' },
  unverified: { sub: 'g-unv', email: 'unv@concret.io', emailVerified: false, name: 'Unverified' },
  gina: { sub: 'g-gina', email: 'gina@concret.io', emailVerified: true, name: 'Gina Google' },
  late: { sub: 'g-late', email: 'late@concret.io', emailVerified: true, name: 'Lena Late' },
  boss2: { sub: 'g-boss2', email: 'boss2@concret.io', emailVerified: true, name: 'Boss Two' },
};
let lastAuthUrl = '';
const fakeGoogle = {
  authUrl: (p: { state: string; challenge: string; nonce: string }) => (lastAuthUrl = `https://accounts.example/auth?state=${p.state}&nonce=${p.nonce}&code_challenge=${p.challenge}`),
  exchange: async (p: { code: string }) => { const x = people[p.code]; if (!x) throw new Error('bad code'); return x; },
};

const { createApp, clearRateLimits } = await import('../server/app.js');
// Emails are caught here instead of being sent.
const mails: { to: string; subject: string; text: string; html: string }[] = [];
const fakeMailer = { async send(m: { to: string; subject: string; text: string; html: string }) { mails.push(m); } };
const mailTo = (to: string, about: RegExp) => [...mails].reverse().find((m) => m.to === to && about.test(m.subject));
const tokenIn = (text = '') => /#\/reset\/([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? '';
const settle = () => new Promise((r) => setTimeout(r, 50)); // emails leave in the background
// A bucket in memory: an upload link puts nothing there, the test does, as the browser would.
const bucket = new Map<string, number>();
const fakeStorage = {
  async uploadUrl(key: string, type: string) { return `https://bucket.test/put/${encodeURIComponent(key)}?type=${encodeURIComponent(type)}`; },
  async readUrl(key: string, o: { type: string; download?: string }) { return `https://bucket.test/get/${encodeURIComponent(key)}${o.download ? `?download=${encodeURIComponent(o.download)}` : ''}`; },
  async size(key: string) { return bucket.has(key) ? bucket.get(key)! : null; },
  async remove(key: string) { bucket.delete(key); },
};
const smokeApp = createApp({ google: fakeGoogle, mailer: fakeMailer, storage: fakeStorage });
const server = smokeApp.listen(0);
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`); };

class Client {
  jar: Record<string, string> = {};
  get cookie() { return Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '); }
  eat(r: Response) {
    for (const sc of r.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';'); const i = pair.indexOf('=');
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (v) this.jar[k] = v; else delete this.jar[k];
    }
  }
  async call(method: string, url: string, body?: unknown) {
    const r = await fetch(base + url, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    this.eat(r);
    return { s: r.status, loc: r.headers.get('location') ?? '', j: (await r.json().catch(() => null)) as any };
  }
  /** A text download (CSV): the status, the headers worth checking and the body. */
  async text(url: string) {
    const r = await fetch(base + url, { redirect: 'manual', headers: this.cookie ? { Cookie: this.cookie } : {} });
    return { s: r.status, type: r.headers.get('content-type') ?? '', disp: r.headers.get('content-disposition') ?? '', body: await r.text() };
  }
  /** The whole Google round trip against the fake. */
  async google(code: string, tamperState = false) {
    const start = await this.call('GET', '/api/auth/google');
    const state = new URL(start.loc).searchParams.get('state')!;
    return this.call('GET', `/api/auth/google/callback?code=${code}&state=${tamperState ? 'wrong' : state}`);
  }
}

try {
  const a = new Client();
  check('health', (await a.call('GET', '/api/health')).j?.ok === true);
  check('config says google is on', (await a.call('GET', '/api/auth/config')).j?.google === true);
  check('progress needs login', (await a.call('GET', '/api/progress')).s === 401);

  check('config offers both ways in', (await a.call('GET', '/api/auth/config')).j?.password === true);

  // ---- email and password still work, for new and existing people ----
  check('signup rejects other domains', (await a.call('POST', '/api/auth/signup', { email: 'x@gmail.com', password: 'longenough1' })).s === 403);
  check('signup rejects short password', (await a.call('POST', '/api/auth/signup', { email: 'a@concret.io', password: 'short' })).s === 400);
  const pw = new Client();
  check('password signup works', (await pw.call('POST', '/api/auth/signup', { email: 'pat@concret.io', password: 'longenough1', name: 'Pat Password' })).s === 201);
  await settle();
  { const w = mailTo('pat@concret.io', /^Welcome to Concretio Academy$/);
    check('welcome: a new member gets a welcome email with the logo and an open button', !!w && /brand\/concretio-logo-white\.png/.test(w.html) && /Open the academy/.test(w.html), w?.text); }
  check('duplicate signup is refused', (await new Client().call('POST', '/api/auth/signup', { email: 'pat@concret.io', password: 'longenough1' })).s === 409);
  check('wrong password is refused', (await new Client().call('POST', '/api/auth/login', { email: 'pat@concret.io', password: 'wrongwrong1' })).s === 401);
  const oldPw = new Client();
  check('an existing user still signs in with their password', (await oldPw.call('POST', '/api/auth/login', { email: 'old@concret.io', password: 'oldpassword1' })).s === 200 && (await oldPw.call('GET', '/api/progress')).j?.data?.exercises?.legacy?.done === true);

  // ---- Google sign in ----
  const start = await a.call('GET', '/api/auth/google');
  const q = new URL(lastAuthUrl).searchParams;
  check('sign in starts with state, nonce and PKCE', start.s === 302 && !!q.get('state') && !!q.get('nonce') && !!q.get('code_challenge'));
  const lea = new Client();
  const ok = await lea.google('lea');
  check('google sign in lands on the app', ok.s === 302 && ok.loc.endsWith('/#/'), ok.loc);
  const me = (await lea.call('GET', '/api/auth/me')).j?.user;
  check('new google user is created and signed in', me?.email === 'lea@concret.io' && me?.name === 'Lea Learner' && me?.admin === false);

  const t = new Client(); const rT = await t.google('lea', true);
  check('tampered state is refused', rT.loc.includes('error=') && (await t.call('GET', '/api/auth/me')).s === 401);
  const o = new Client(); const rO = await o.google('outsider');
  check('other email domain is refused', rO.loc.includes('error=') && (await o.call('GET', '/api/auth/me')).s === 401);
  const u = new Client(); const rU = await u.google('unverified');
  check('unverified google email is refused', rU.loc.includes('error=') && (await u.call('GET', '/api/auth/me')).s === 401);
  const n = new Client();
  check('callback without a started sign in is refused', (await n.call('GET', '/api/auth/google/callback?code=lea&state=x')).loc.includes('error='));
  const e = new Client();
  check('google error is handled', (await e.call('GET', '/api/auth/google/callback?error=access_denied')).loc.includes('error='));

  // ---- both ways lead to the same account ----
  const old = new Client();
  check('google reaches the same account as the password', (await old.google('old')).s === 302 && (await old.call('GET', '/api/auth/me')).j?.user?.id === 'old-user');
  check('old progress is there through google too', (await old.call('GET', '/api/progress')).j?.data?.exercises?.legacy?.done === true);
  check('linking google ends a password nobody proved with the email (R1-02)', (await new Client().call('POST', '/api/auth/login', { email: 'old@concret.io', password: 'oldpassword1' })).s === 401);
  const imp = new Client(); const rI = await imp.google('oldImpostor');
  check('a different google account cannot take over a linked email', rI.loc.includes('error=') && (await imp.call('GET', '/api/auth/me')).s === 401);
  check('the owner can still sign in with google afterwards', (await new Client().google('old')).s === 302);
  check('a google only account has no password to guess', (await new Client().call('POST', '/api/auth/login', { email: 'lea@concret.io', password: 'anything12' })).s === 401);
  check('signing up with an email that exists via google is refused', (await new Client().call('POST', '/api/auth/signup', { email: 'lea@concret.io', password: 'longenough1' })).s === 409);

  // ---- progress sync ----
  const data = { theme: 'dark', lessonsViewed: {}, lessonsManual: {}, quiz: {}, exercises: { e1: { done: true, attempts: 1 } }, assignments: {}, final: null, finalPractical: {}, days: ['2026-01-01'], history: [] };
  check('save progress', (await lea.call('PUT', '/api/progress', { data })).s === 200);
  check('progress round trip', (await lea.call('GET', '/api/progress')).j?.data?.exercises?.e1?.done === true);
  const lea2 = new Client(); await lea2.google('lea');
  await lea2.call('PUT', '/api/progress', { data: { ...data, exercises: { e2: { done: true, attempts: 1 } } } });
  const merged = (await lea.call('GET', '/api/progress')).j?.data;
  check('two devices merge, nothing lost', merged?.exercises?.e1?.done && merged?.exercises?.e2?.done);

  // ---- an undo must stick: unticking a criterion, clearing notes, reopening ----
  await lea.call('PUT', '/api/progress', { data: { ...data, assignments: { 'x-a1': { checked: [0, 1], done: true, notes: 'my notes', u: 1000 } } } });
  await lea.call('PUT', '/api/progress', { data: { ...data, assignments: { 'x-a1': { checked: [0], done: false, notes: '', u: 2000 } } } });
  const undone = (await lea.call('GET', '/api/progress')).j?.data?.assignments?.['x-a1'];
  check('unticking a box, clearing notes and reopening all stick', JSON.stringify(undone?.checked) === '[0]' && undone?.notes === '' && undone?.done === false, JSON.stringify(undone));
  // an older device that still has the earlier version must not bring the ticks back
  await lea.call('PUT', '/api/progress', { data: { ...data, assignments: { 'x-a1': { checked: [0, 1], done: true, notes: 'my notes', u: 1000 } } } });
  const stale = (await lea.call('GET', '/api/progress')).j?.data?.assignments?.['x-a1'];
  check('a stale copy does not undo a newer edit', JSON.stringify(stale?.checked) === '[0]' && stale?.notes === '', JSON.stringify(stale));
  await lea.call('PUT', '/api/progress', { data: { ...data, quiz: { 'q-l1': { best: 2, last: 2, total: 3, attempts: 1, at: 5, answers: [1, 0, 2] } } } });
  check('quiz answers are saved for review', JSON.stringify((await lea.call('GET', '/api/progress')).j?.data?.quiz?.['q-l1']?.answers) === '[1,0,2]');
  // Salesforce program: ticks merge by newest change, bad values are dropped, and the level survives.
  await lea.call('PUT', '/api/progress', { data: { ...data, profile: { goal: 'basics', time: null, done: true, at: 10, sf: 'associate' }, sf: { 'sf-a1': { done: true, u: 1000 }, 'sf-a2': { done: true, u: 1000 }, bad: { done: 'yes' } } } });
  await lea.call('PUT', '/api/progress', { data: { ...data, sf: { 'sf-a1': { done: false, u: 2000 } } } });
  const sfm = (await lea.call('GET', '/api/progress')).j?.data;
  check('salesforce level is saved', sfm?.profile?.sf === 'associate');
  check('salesforce untick wins when newer, other ticks stay', sfm?.sf?.['sf-a1']?.done === false && sfm?.sf?.['sf-a2']?.done === true);
  check('salesforce junk entries are dropped', sfm?.sf?.bad === undefined);
  await lea.call('PUT', '/api/progress', { data: { ...data, sfFinal: { score: 11, total: 12, passed: true, at: 5, attempts: 1 } } });
  await lea.call('PUT', '/api/progress', { data: { ...data, sfFinal: { score: 6, total: 12, passed: false, at: 9, attempts: 3 } } });
  const sff = (await lea.call('GET', '/api/progress')).j?.data?.sfFinal;
  check('salesforce exam keeps the pass and the best score', sff?.passed === true && sff?.score === 11 && sff?.attempts === 3, JSON.stringify(sff));

  // ---- admin cohort (still by ADMIN_EMAILS) ----
  check('normal user cannot read the cohort', (await lea.call('GET', '/api/admin/cohort')).s === 403);
  const boss = new Client(); await boss.google('boss');
  check('admin email is flagged admin', (await boss.call('GET', '/api/auth/me')).j?.user?.admin === true);
  const cohort = await boss.call('GET', '/api/admin/cohort');
  check('admin can read the cohort', cohort.s === 200 && cohort.j?.learners?.length === 4, String(cohort.j?.learners?.length));
  check('cohort never leaks password hashes or google ids', !JSON.stringify(cohort.j).includes('passwordHash') && !JSON.stringify(cohort.j).includes('$2a$') && !JSON.stringify(cohort.j).includes('g-lea'));

  // ---- roles: admin, manager, learner ----
  check('a new account is a learner', (await lea.call('GET', '/api/auth/me')).j?.user?.role === 'learner');
  check('an ADMIN_EMAILS account is an admin', (await boss.call('GET', '/api/auth/me')).j?.user?.role === 'admin');
  check('an old account without a role is a learner', (await old.call('GET', '/api/auth/me')).j?.user?.role === 'learner');
  check('a learner cannot list users', (await lea.call('GET', '/api/admin/users')).s === 403);
  const users = (await boss.call('GET', '/api/admin/users')).j?.users ?? [];
  const idOf = (email: string) => users.find((x: { email: string }) => x.email === email)?.id as string;
  const leaId = idOf('lea@concret.io'), patId = idOf('pat@concret.io'), bossId = idOf('boss@concret.io');
  check('admin lists every user with role, no secrets', users.length === 4 && !!leaId && !!patId && !JSON.stringify(users).includes('$2a$') && !JSON.stringify(users).includes('g-lea'));
  check('a learner cannot change roles', (await lea.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'admin' })).s === 403);
  check('an unknown role is refused', (await boss.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'owner' })).s === 400);
  check('an unknown user is 404', (await boss.call('PATCH', '/api/admin/users/nobody/role', { role: 'manager' })).s === 404);
  check('an admin cannot demote themselves', (await boss.call('PATCH', `/api/admin/users/${bossId}/role`, { role: 'learner' })).s === 409);
  check('a learner cannot be set as a manager', (await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: leaId })).s === 400);
  check('admin makes lea a manager', (await boss.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'manager' })).s === 200);
  check('the new role applies on the next request, no sign out', (await lea.call('GET', '/api/auth/me')).j?.user?.role === 'manager');
  const empty = await lea.call('GET', '/api/admin/cohort');
  check('a manager with no reports sees an empty team', empty.s === 200 && empty.j?.scope === 'team' && empty.j?.learners?.length === 0, JSON.stringify(empty.j));
  check('admin assigns pat to lea', (await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: leaId })).s === 200);
  check('nobody is their own manager', (await boss.call('PATCH', `/api/admin/users/${leaId}/manager`, { managerId: leaId })).s === 400);
  const team = (await lea.call('GET', '/api/admin/cohort')).j?.learners ?? [];
  check('a manager sees only direct reports', team.length === 1 && team[0].email === 'pat@concret.io', JSON.stringify(team.map((x: { email: string }) => x.email)));
  check('a manager cannot list users or change roles', (await lea.call('GET', '/api/admin/users')).s === 403 && (await lea.call('PATCH', `/api/admin/users/${patId}/role`, { role: 'admin' })).s === 403);
  check('a learner still cannot read the cohort', (await pw.call('GET', '/api/admin/cohort')).s === 403);
  check('admin still sees everyone', (await boss.call('GET', '/api/admin/cohort')).j?.learners?.length === 4);
  check('the manager link can be removed', (await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: null })).s === 200 && (await lea.call('GET', '/api/admin/cohort')).j?.learners?.length === 0);
  // ---- notifications ----
  check('notifications need login', (await new Client().call('GET', '/api/notifications')).s === 401);
  const ln = (await lea.call('GET', '/api/notifications')).j;
  const texts = (ln?.notifications ?? []).map((x: { text: string }) => x.text).join(' | ');
  check('a role change notifies the person', texts.includes('changed your role to Manager'), texts);
  check('a new report notifies the manager', texts.includes('Pat Password now reports to you') && texts.includes('no longer reports to you'), texts);
  check('unread count is right', ln?.unread === ln?.notifications?.length && ln?.unread >= 3, JSON.stringify(ln?.unread));
  check('notifications never carry another user id', !JSON.stringify(ln).includes('userId'));
  check('pat hears who they report to', (await pw.call('GET', '/api/notifications')).j?.notifications?.some((x: { text: string }) => x.text.includes('You now report to Lea Learner')));
  const firstId = ln.notifications[0].id as string;
  check('bad read request is refused', (await lea.call('POST', '/api/notifications/read', { ids: 'x' })).s === 400);
  check('someone else cannot mark my notification read', (await pw.call('POST', '/api/notifications/read', { ids: [firstId] })).s === 200 && (await lea.call('GET', '/api/notifications')).j?.unread === ln.unread);
  await lea.call('POST', '/api/notifications/read', { ids: [firstId] });
  check('one notification can be marked read', (await lea.call('GET', '/api/notifications')).j?.unread === ln.unread - 1);
  await lea.call('POST', '/api/notifications/read', {});
  check('mark all read', (await lea.call('GET', '/api/notifications')).j?.unread === 0);
  await new Client().call('POST', '/api/auth/signup', { email: 'newbie@concret.io', password: 'longenough1', name: 'New Bie' });
  check('admins hear when a new member joins', (await boss.call('GET', '/api/notifications')).j?.notifications?.some((x: { text: string; link: string }) => x.text.includes('New Bie') && x.link === '#/users'));
  check('a learner does not get admin notices', !(await pw.call('GET', '/api/notifications')).j?.notifications?.some((x: { text: string }) => x.text.includes('New Bie')));

  // ---- invites: an admin invites people with a role and manager; the invite applies when they join ----
  check('invites are for admins only', (await lea.call('GET', '/api/admin/invites')).s === 403 && (await lea.call('POST', '/api/admin/invites', { emails: ['x1@concret.io'] })).s === 403 && (await pw.call('POST', '/api/admin/invites', { emails: ['x1@concret.io'] })).s === 403);
  check('an invite needs at least one email', (await boss.call('POST', '/api/admin/invites', { emails: [] })).s === 400);
  check('an invite refuses a bad role', (await boss.call('POST', '/api/admin/invites', { emails: ['x1@concret.io'], role: 'owner' })).s === 400);
  check('an invite refuses a learner as manager', (await boss.call('POST', '/api/admin/invites', { emails: ['x1@concret.io'], managerId: patId })).s === 400);
  check('an invite refuses more than 50 at once', (await boss.call('POST', '/api/admin/invites', { emails: Array.from({ length: 51 }, (_, i) => `many${i}@concret.io`) })).s === 400);
  const sentInv = await boss.call('POST', '/api/admin/invites', { emails: ['Ana.Invite@concret.io', 'ana.invite@concret.io', 'gina@concret.io', 'pat@concret.io', 'out@gmail.com', 'not-an-email'], role: 'manager', managerId: leaId });
  check('an invite goes to new, allowed emails only, once each', sentInv.s === 201 && JSON.stringify(sentInv.j?.invited) === JSON.stringify(['ana.invite@concret.io', 'gina@concret.io']) && sentInv.j?.skipped?.length === 3, JSON.stringify(sentInv.j));
  check('an invite says why someone was left out', ['Already a member', 'Only @concret.io can join', 'Not a valid email address'].every((w) => sentInv.j?.skipped?.some((x: { why: string }) => x.why === w)), JSON.stringify(sentInv.j?.skipped));
  await settle();
  const anaMail = mailTo('ana.invite@concret.io', /invited you/);
  check('the invite email names the role, the manager and the join link', !!anaMail && /as a manager, reporting to Lea Learner/.test(anaMail.text) && anaMail.text.includes('/#/?invite=ana.invite%40concret.io'), anaMail?.text);
  const pending = (await boss.call('GET', '/api/admin/invites')).j?.invites ?? [];
  check('pending invites list role, manager and who invited', pending.length === 2 && pending.every((i: { role: string; manager: string; invitedBy: string }) => i.role === 'manager' && i.manager === 'Lea Learner' && i.invitedBy === 'Boss'), JSON.stringify(pending));
  check('inviting again updates the invite', (await boss.call('POST', '/api/admin/invites', { emails: 'ana.invite@concret.io', role: 'learner', managerId: leaId })).s === 201 && (await boss.call('GET', '/api/admin/invites')).j?.invites?.find((i: { email: string }) => i.email === 'ana.invite@concret.io')?.role === 'learner');
  const ana = new Client();
  check('an invited person signs up with a password', (await ana.call('POST', '/api/auth/signup', { email: 'ana.invite@concret.io', password: 'longenough1', name: 'Ana Invite' })).s === 201);
  const anaMe = (await ana.call('GET', '/api/auth/me')).j?.user;
  check('the invite gives them their role and manager', anaMe?.role === 'learner' && anaMe?.managerId === leaId, JSON.stringify(anaMe));
  const gina = new Client(); await gina.google('gina');
  const ginaMe = (await gina.call('GET', '/api/auth/me')).j?.user;
  check('an invited person joining with Google gets the role too', ginaMe?.role === 'manager' && ginaMe?.managerId === leaId, JSON.stringify(ginaMe));
  check('a used invite leaves the pending list', ((await boss.call('GET', '/api/admin/invites')).j?.invites ?? []).length === 0);
  check('the inviter hears when an invite is accepted', (await boss.call('GET', '/api/notifications')).j?.notifications?.some((x: { text: string }) => x.text.includes('Gina Google accepted your invite and joined as Manager')));
  check('the manager sees the invited people at once', ((await lea.call('GET', '/api/admin/cohort')).j?.learners ?? []).filter((x: { email: string }) => x.email === 'ana.invite@concret.io' || x.email === 'gina@concret.io').length === 2);
  await boss.call('POST', '/api/admin/invites', { emails: ['cancel.me@concret.io'] });
  check('an invite can be cancelled', (await boss.call('DELETE', '/api/admin/invites/cancel.me%40concret.io')).s === 200 && (await boss.call('DELETE', '/api/admin/invites/cancel.me%40concret.io')).s === 404);
  const cm = new Client(); await cm.call('POST', '/api/auth/signup', { email: 'cancel.me@concret.io', password: 'longenough1', name: 'Cancel Me' });
  check('after a cancel, they join as a learner with no manager', (await cm.call('GET', '/api/auth/me')).j?.user?.role === 'learner' && !(await cm.call('GET', '/api/auth/me')).j?.user?.managerId);
  // Leave the people the rest of the test counts as they were: Ana, Gina and Cancel Me are disabled, and Lea has no reports.
  const ids = ((await boss.call('GET', '/api/admin/users')).j?.users ?? []).filter((x: { email: string }) => ['ana.invite@concret.io', 'gina@concret.io', 'cancel.me@concret.io'].includes(x.email)).map((x: { id: string }) => x.id);
  for (const id of ids) { await boss.call('PATCH', `/api/admin/users/${id}/manager`, { managerId: null }); await boss.call('PATCH', `/api/admin/users/${id}/status`, { disabled: true, reason: 'Left the company' }); }
  clearRateLimits(); // the invite checks used three of the ten sign ups an address may make in 15 minutes

  // ---- joining without an invite: anyone on an allowed domain joins as a learner, then an admin sets role and manager ----
  const inv = new Client();
  check('someone on an allowed domain joins without an invite', (await inv.call('POST', '/api/auth/signup', { email: 'Invited@concret.io', password: 'longenough1', name: 'Ivy Invited' })).s === 201);
  const ivyId = (await inv.call('GET', '/api/auth/me')).j?.user?.id as string;
  check('they join at the lowest role, with no manager', (await inv.call('GET', '/api/auth/me')).j?.user?.role === 'learner' && !(await inv.call('GET', '/api/auth/me')).j?.user?.managerId);
  check('a new learner cannot open admin pages', (await inv.call('GET', '/api/admin/users')).s === 403);
  check('an admin then sets their role and manager', (await boss.call('PATCH', `/api/admin/users/${ivyId}/role`, { role: 'manager' })).s === 200 && (await boss.call('PATCH', `/api/admin/users/${ivyId}/manager`, { managerId: leaId })).s === 200);
  const ivy = (await inv.call('GET', '/api/auth/me')).j?.user;
  check('the new role applies at once', ivy?.role === 'manager' && ivy?.managerId === leaId, JSON.stringify(ivy));

  // ---- disable and enable ----
  check('admin cannot disable themselves', (await boss.call('PATCH', `/api/admin/users/${bossId}/status`, { disabled: true, reason: 'Left the company' })).s === 409);
  check('a manager cannot disable anyone', (await lea.call('PATCH', `/api/admin/users/${patId}/status`, { disabled: true, reason: 'Left the company' })).s === 403);
  for (const bad of [{ disabled: true }, { disabled: true, reason: '   ' }, { disabled: true, reason: 7 }]) check('disable needs a reason: 400', (await boss.call('PATCH', `/api/admin/users/${patId}/status`, bad)).s === 400);
  check('a rejected disable changes nothing', (await pw.call('GET', '/api/auth/me')).s === 200);
  await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: leaId });
  check('admin disables pat', (await boss.call('PATCH', `/api/admin/users/${patId}/status`, { disabled: true, reason: 'Left the company' })).s === 200);
  await settle();
  check('disabled: the manager is emailed too, and both emails give the reason', !!mailTo('lea@concret.io', /account of Pat Password has been disabled/) && /Left the company/.test(mailTo('lea@concret.io', /has been disabled/)?.text ?? '') && /Left the company/.test(mailTo('pat@concret.io', /has been disabled/)?.text ?? ''));
  check('disabled: the person is emailed that the account is disabled', !!mailTo('pat@concret.io', /has been disabled/));
  await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: null });
  check('a disabled person is shut out at once', (await pw.call('GET', '/api/auth/me')).s === 403 && (await pw.call('GET', '/api/progress')).s === 403);
  check('a disabled person cannot sign in', (await new Client().call('POST', '/api/auth/login', { email: 'pat@concret.io', password: 'longenough1' })).s === 403);
  check('the member list shows the disabled status', (await boss.call('GET', '/api/admin/users')).j?.users?.find((x: { id: string }) => x.id === patId)?.disabled === true);
  check('admin enables pat again', (await boss.call('PATCH', `/api/admin/users/${patId}/status`, { disabled: false })).s === 200 && (await pw.call('GET', '/api/auth/me')).s === 200);
  await settle();
  check('disabled: and is emailed when active again', !!mailTo('pat@concret.io', /is active again/));

  // ---- activity log ----
  check('a manager cannot read the activity log', (await lea.call('GET', '/api/admin/activity')).s === 403);
  const log = ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).map((a: { text: string }) => a.text).join(' | ');
  check('the log records role, team, status and joins', ['changed the role of Lea Learner from Learner to Manager', 'set Pat Password to report to Lea Learner', 'invited@concret.io) joined as Learner', 'changed the role of Ivy Invited from Learner to Manager', 'disabled the account of Pat Password'].every((t) => log.includes(t)), log);

  check('role writes need JSON', (await fetch(base + `/api/admin/users/${leaId}/role`, { method: 'PATCH', headers: { 'Content-Type': 'text/plain', Cookie: boss.cookie }, body: 'role=admin' })).status === 415);

  // ---- courses as data ----
  const slugs = async (c: Client) => ((await c.call('GET', '/api/courses')).j?.courses ?? []).map((x: { slug: string }) => x.slug);
  check('the catalog starts with the sample Onboarding course only: the old built-in FDE Program is gone', JSON.stringify(await slugs(pw)) === '["onboarding"]', JSON.stringify(await slugs(pw)));
  const onb = (await pw.call('GET', '/api/courses/onboarding')).j?.course;
  check('the sample Onboarding course is published with lessons and a quiz, no answers', onb?.status === 'published' && onb?.body?.lessons?.length === 5 && onb?.body?.quiz?.length === 5 && onb.body.quiz.every((q: { answer: number }) => q.answer === -1));
  check('the sample Onboarding course can be taken', (await pw.call('POST', '/api/courses/onboarding/quiz', { answers: [1, 2, 1, 1, 1] })).j?.passed === true);
  {
    const miss = (await pw.call('POST', '/api/courses/onboarding/quiz', { answers: [0, 0, 0, 0, 0] })).j;
    check('L-3: a failed quiz does not reveal the right answers', miss?.passed === false && miss?.key === null, JSON.stringify(miss));
    const hit = (await pw.call('POST', '/api/courses/onboarding/quiz', { answers: [0, 2, 1, 1, 1] })).j;
    check('L-3: a passed quiz shows the right answer to each question', hit?.passed === true && JSON.stringify(hit?.key) === '[[1],[2],[1],[1],[1]]', JSON.stringify(hit));
  }
  check('the old built-in FDE slug is gone', (await pw.call('GET', '/api/courses/fde')).s === 404);
  const draftBody = { title: 'Security basics', summary: 'Short course', body: { lessons: [{ title: 'Passwords', body: 'Use a manager.' }, { title: 'Phishing', body: 'Check the sender.' }], quiz: [{ q: 'Reuse passwords?', options: ['Yes', 'No'], answer: 1 }, { q: 'Click unknown links?', options: ['Yes', 'No', 'Maybe'], answer: 1 }], passMark: 50 } };
  check('a learner cannot create a course', (await pw.call('POST', '/api/admin/courses', draftBody)).s === 403);
  check('a manager cannot create a course', (await lea.call('POST', '/api/admin/courses', draftBody)).s === 403);
  check('a course needs a title', (await boss.call('POST', '/api/admin/courses', { ...draftBody, title: 'x' })).s === 400);
  check('a quiz answer must be one of the options', (await boss.call('POST', '/api/admin/courses', { ...draftBody, body: { ...draftBody.body, quiz: [{ q: 'Q', options: ['a', 'b'], answer: 5 }] } })).s === 400);
  const created = await boss.call('POST', '/api/admin/courses', draftBody);
  const course = created.j?.course;
  check('admin creates a draft course', created.s === 201 && course?.status === 'draft' && course?.slug === 'security-basics' && course?.body?.lessons?.length === 2, JSON.stringify(created.j));
  check('the same title gets its own link', (await boss.call('POST', '/api/admin/courses', { ...draftBody, body: { lessons: [], quiz: [] } })).j?.course?.slug === 'security-basics-2');
  check('a draft is hidden from learners', !(await slugs(pw)).includes('security-basics') && (await pw.call('GET', '/api/courses/security-basics')).s === 404);
  check('admins see drafts in the catalog', (await slugs(boss)).includes('security-basics-2'));
  check('the old FDE course id cannot be edited or archived', (await boss.call('PUT', '/api/admin/courses/fde', draftBody)).s === 404 && (await boss.call('PATCH', '/api/admin/courses/fde/status', { status: 'archived' })).s === 404);
  const bare = (await boss.call('GET', '/api/courses/security-basics-2')).j?.course;
  check('a course with no lessons cannot be published', (await boss.call('PATCH', `/api/admin/courses/${bare?.id}/status`, { status: 'published' })).s === 400);
  // An optional YouTube video per lesson: any usual link form is kept as one short link; anything else is refused.
  { const withVideos = (videos: string[]) => ({ title: bare?.title, summary: '', body: { lessons: videos.map((v, n) => ({ title: `L${n}`, body: '', video: v })), quiz: [], passMark: 70 } });
    const put = await boss.call('PUT', `/api/admin/courses/${bare?.id}`, withVideos(['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s', 'youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ?start=42', '  ']));
    const vids = (put.j?.course?.body?.lessons ?? []).map((l: { video?: string }) => l.video ?? null);
    check('lesson videos: YouTube links are kept in one short form, an empty one is no video', JSON.stringify(vids) === JSON.stringify(['https://youtu.be/dQw4w9WgXcQ?t=90', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=42', null]), JSON.stringify(put.j).slice(0, 300));
    for (const bad of ['https://vimeo.com/123', 'https://www.youtube.com/playlist?list=PL123', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtu.be/short'])
      check(`lesson videos: refuses ${bad}`, (await boss.call('PUT', `/api/admin/courses/${bare?.id}`, withVideos([bad]))).s === 400);
    await boss.call('PUT', `/api/admin/courses/${bare?.id}`, { title: bare?.title, summary: '', body: { lessons: [], quiz: [], passMark: 70 } }); }
  check('a learner cannot publish', (await pw.call('PATCH', `/api/admin/courses/${course?.id}/status`, { status: 'published' })).s === 403);
  check('admin publishes the course', (await boss.call('PATCH', `/api/admin/courses/${course?.id}/status`, { status: 'published' })).j?.course?.publishedAt > 0);
  check('everyone hears about a new course', (await pw.call('GET', '/api/notifications')).j?.notifications?.some((x: { text: string }) => x.text === 'New course: Security basics'));
  const seen = (await pw.call('GET', '/api/courses/security-basics')).j?.course;
  check('a learner reads the course without the answers', seen?.body?.lessons?.length === 2 && seen.body.quiz.every((q: { answer: number }) => q.answer === -1));
  const lessonIds: string[] = seen?.body?.lessons?.map((l: { id: string }) => l.id) ?? [];
  check('an edit keeps lesson ids, so progress survives', (await boss.call('PUT', `/api/admin/courses/${course?.id}`, { ...draftBody, title: 'Security basics 2025', body: { ...course.body, lessons: [...course.body.lessons, { title: 'Wifi', body: 'Use the VPN.' }] } })).j?.course?.body?.lessons?.slice(0, 2).map((l: { id: string }) => l.id).join() === lessonIds.join());
  check('a rename keeps the link', (await pw.call('GET', '/api/courses/security-basics')).j?.course?.title === 'Security basics 2025');
  check('a quiz needs one answer per question', (await pw.call('POST', '/api/courses/security-basics/quiz', { answers: [1] })).s === 400);
  const fail = await pw.call('POST', '/api/courses/security-basics/quiz', { answers: [0, 0] });
  check('the server grades a failed attempt', fail.j?.score === 0 && fail.j?.passed === false && fail.j?.results === null && fail.j?.key === null, JSON.stringify(fail.j));
  const pass = await pw.call('POST', '/api/courses/security-basics/quiz', { answers: [1, 1] });
  check('the server grades a pass and saves it', pass.j?.score === 2 && pass.j?.passed === true && pass.j?.progress?.quiz?.attempts === 2);
  const after = (await pw.call('GET', '/api/progress')).j?.data;
  check('the quiz result is in the learner progress', after?.courses?.[course?.id]?.quiz?.passed === true);
  // A browser marks a lesson done, and also tries to forge a pass on a quiz it never took.
  const forged = { ...after, courses: { ...after.courses, [course?.id]: { lessons: { [lessonIds[0]!]: 1000 }, quiz: after.courses[course?.id].quiz }, [bare?.id]: { lessons: {}, quiz: { best: 9, total: 9, passed: true, at: 1, attempts: 1 } } } };
  const put = (await pw.call('PUT', '/api/progress', { data: forged })).j?.data;
  check('lesson progress from the browser is saved', put?.courses?.[course?.id]?.lessons?.[lessonIds[0]!] === 1000 && put?.courses?.[course?.id]?.quiz?.passed === true);
  check('a browser cannot forge a quiz pass', put?.courses?.[bare?.id]?.quiz === null, JSON.stringify(put?.courses?.[bare?.id]));
  check('archiving removes it from the catalog but keeps the link', (await boss.call('PATCH', `/api/admin/courses/${course?.id}/status`, { status: 'archived' })).s === 200 && !(await slugs(pw)).includes('security-basics') && (await pw.call('GET', '/api/courses/security-basics')).s === 200);
  check('an archived course takes no new quiz attempts', (await pw.call('POST', '/api/courses/security-basics/quiz', { answers: [1, 1] })).s === 404);

  // ---- IN3-T554: the course builder, end to end as the editor uses it ----
  const writes = async (c: Client) => [
    (await c.call('POST', '/api/admin/courses', draftBody)).s,
    (await c.call('PUT', `/api/admin/courses/${course?.id}`, draftBody)).s,
    (await c.call('PATCH', `/api/admin/courses/${course?.id}/status`, { status: 'published' })).s,
  ];
  check('IN3-T554: a manager gets 403 on every course write', (await writes(lea)).every((s) => s === 403), JSON.stringify(await writes(lea)));
  check('IN3-T554: a learner gets 403 on every course write', (await writes(pw)).every((s) => s === 403), JSON.stringify(await writes(pw)));
  const noAnswer = await boss.call('POST', '/api/admin/courses', { ...draftBody, body: { ...draftBody.body, quiz: [{ q: 'Pick one', options: ['a', 'b'], answer: -1 }] } });
  check('IN3-T554: a question with no right answer is refused with a clear message', noAnswer.s === 400 && noAnswer.j?.error === 'Question 1 needs one correct answer', JSON.stringify(noAnswer.j));
  const blankTitle = await boss.call('POST', '/api/admin/courses', { ...draftBody, title: '   ' });
  check('IN3-T554: an empty title is refused with a clear message', blankTitle.s === 400 && /^Title must be/.test(blankTitle.j?.error ?? ''), JSON.stringify(blankTitle.j));
  const blankOpt = await boss.call('POST', '/api/admin/courses', { ...draftBody, body: { ...draftBody.body, quiz: [{ q: 'Pick one', options: ['a', ''], answer: 0 }] } });
  check('IN3-T554: an empty option is refused', blankOpt.s === 400 && /filled in options/.test(blankOpt.j?.error ?? ''));
  const built = {
    title: 'Expense policy', summary: 'How to claim travel and equipment.',
    body: {
      lessons: [{ id: 'claims', title: 'What you can claim', body: '## Travel\n- trains\n- hotels' }, { id: 'how', title: 'How to claim', body: 'Use [the portal](https://example.com).\n\n```\nsubmit receipt\n```' }, { id: 'limits', title: 'Limits', body: 'Ask your manager first.' }],
      quiz: [1, 2, 3, 4, 5].map((n) => ({ id: `q${n}`, q: `Question ${n}`, options: ['Right', 'Wrong', 'Also wrong'], answer: 0 })), passMark: 80,
    },
  };
  const made = (await boss.call('POST', '/api/admin/courses', built)).j?.course;
  check('IN3-T554: admin saves a draft with 3 lessons and a 5 question quiz', made?.status === 'draft' && made?.body?.lessons?.length === 3 && made?.body?.quiz?.length === 5 && made?.body?.passMark === 80);
  check('IN3-T554: lesson and question ids from the editor are kept', made?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'claims,how,limits' && made?.body?.quiz?.[0]?.id === 'q1');
  check('IN3-T554: the draft is not in the learner catalog yet', !(await slugs(pw)).includes('expense-policy'));
  await boss.call('PATCH', `/api/admin/courses/${made?.id}/status`, { status: 'published' });
  check('IN3-T554: once published, a learner sees it on the next load', (await slugs(pw)).includes('expense-policy'));
  // The learner finishes the first lesson; then the admin reorders lessons, edits a question and adds a lesson.
  const mine = (await pw.call('GET', '/api/progress')).j?.data;
  await pw.call('PUT', '/api/progress', { data: { ...mine, courses: { ...mine.courses, [made?.id]: { lessons: { claims: 1234 }, quiz: null } } } });
  const reordered = { ...built, body: { ...built.body, lessons: [built.body.lessons[2], built.body.lessons[0], built.body.lessons[1], { title: 'New rules', body: 'From January.' }], quiz: built.body.quiz.map((q, i) => (i === 0 ? { ...q, q: 'Question 1, reworded' } : q)) } };
  const edited = (await boss.call('PUT', `/api/admin/courses/${made?.id}`, reordered)).j?.course;
  check('IN3-T554: editing a published course keeps it published with the new order', edited?.status === 'published' && edited?.body?.lessons?.map((l: { id: string }) => l.id).slice(0, 3).join() === 'limits,claims,how' && edited?.body?.lessons?.length === 4);
  check('IN3-T554: editing a published course does not wipe learner progress', (await pw.call('GET', '/api/progress')).j?.data?.courses?.[made?.id]?.lessons?.claims === 1234);
  check('IN3-T554: a published course cannot be emptied of lessons', (await boss.call('PUT', `/api/admin/courses/${made?.id}`, { ...built, body: { ...built.body, lessons: [] } })).s === 400);
  check('IN3-T554: the learner can pass the edited quiz', (await pw.call('POST', '/api/courses/expense-policy/quiz', { answers: [0, 0, 0, 0, 0] })).j?.passed === true);

  // ---- Quizzes among the lessons, with "select all that apply" questions, and assignment steps ----
  const chap = {
    title: 'Chapter quizzes', summary: 'Steps of every kind.',
    body: {
      lessons: [
        { id: 'read', title: 'Read this', body: 'Some text.' },
        { id: 'cq', title: 'Chapter 1 quiz', body: 'Check what you read.', kind: 'quiz', passMark: 100, questions: [
          { id: 'm', q: 'Which are colours?', options: ['Red', 'Table', 'Blue'], answer: 0, multi: true, answers: [0, 2] },
          { id: 's', q: 'Two plus two?', options: ['3', '4'], answer: 1 },
        ] },
        { id: 'task', title: 'Write a summary', body: 'Hand in five lines.', kind: 'assignment' },
      ],
      quiz: [], passMark: 70,
    },
  };
  const noRight = { ...chap, title: 'Unmarked quiz', body: { ...chap.body, lessons: [chap.body.lessons[0], { ...chap.body.lessons[1], questions: [{ id: 'm', q: 'Pick', options: ['a', 'b'], answer: -1, multi: true, answers: [] }] }] } };
  const unmarked = (await boss.call('POST', '/api/admin/courses', noRight)).j?.course;
  check('a chapter quiz can be saved as a draft before its right answers are set', unmarked?.status === 'draft' && unmarked?.body?.lessons?.[1]?.questions?.[0]?.answers?.length === 0, JSON.stringify(unmarked?.body?.lessons?.[1]));
  const unpub = await boss.call('PATCH', `/api/admin/courses/${unmarked?.id}/status`, { status: 'published' });
  check('a chapter quiz without right answers cannot be published', unpub.s === 400 && /has no right answer yet/.test(unpub.j?.error ?? ''), JSON.stringify(unpub.j));
  await boss.call('DELETE', `/api/admin/courses/${unmarked?.id}`, { confirm: 'Unmarked quiz' });
  const cq = (await boss.call('POST', '/api/admin/courses', chap)).j?.course;
  const steps = cq?.body?.lessons ?? [];
  check('a course keeps quiz and assignment steps in order', steps.map((l: { kind?: string }) => l.kind ?? 'lesson').join() === 'lesson,quiz,assignment' && steps[1]?.passMark === 100 && steps[1]?.questions?.[0]?.answers?.join() === '0,2', JSON.stringify(steps.map((l: { kind?: string }) => l.kind)));
  await boss.call('PATCH', `/api/admin/courses/${cq?.id}/status`, { status: 'published' });
  const cqCard = (await pw.call('GET', '/api/courses')).j?.courses?.find((c: { slug: string }) => c.slug === 'chapter-quizzes');
  check('the course card counts quiz and assignment steps', cqCard?.lessons === 3 && cqCard?.quizzes === 1 && cqCard?.assignments === 1, JSON.stringify(cqCard));
  const seenCq = (await pw.call('GET', '/api/courses/chapter-quizzes')).j?.course;
  const seenQ = seenCq?.body?.lessons?.[1]?.questions ?? [];
  check('a learner sees the chapter quiz without its answers', seenQ.length === 2 && seenQ[0]?.multi === true && seenQ[0]?.answers === undefined && seenQ.every((q: { answer: number }) => q.answer === -1), JSON.stringify(seenQ));
  const lq = (answers: unknown, lesson = 'cq') => pw.call('POST', `/api/courses/chapter-quizzes/lessons/${lesson}/quiz`, { answers });
  check('a select-all question takes a list of picks', (await lq([0, 1])).s === 400);
  check('a single-answer question takes one pick', (await lq([[0, 2], [1]])).s === 400);
  check('only quiz steps can be taken as a quiz', (await lq([[0, 2], 1], 'read')).s === 404);
  const half = await lq([[0], 1]);
  check('picking only some right options is wrong', half.j?.results === null && half.j?.passed === false && !half.j?.progress?.lessons?.cq, JSON.stringify(half.j));
  check('picking a wrong option too is wrong', (await lq([[0, 1, 2], 1])).j?.passed === false);
  const full = await lq([[2, 0], 1]);
  check('exactly the right options pass and the step counts as done', full.j?.score === 2 && full.j?.passed === true && full.j?.progress?.quizzes?.cq?.passed === true && full.j?.progress?.quizzes?.cq?.attempts === 3 && !!full.j?.progress?.lessons?.cq, JSON.stringify(full.j?.progress));
  const pwp = (await pw.call('GET', '/api/progress')).j?.data;
  const forgedQ = { ...pwp, courses: { ...pwp.courses, [cq?.id]: { ...pwp.courses[cq?.id], quizzes: { cq: { best: 0, total: 2, passed: false, at: 1, attempts: 9 }, task: { best: 9, total: 9, passed: true, at: 1, attempts: 1 } } } } };
  const keptQ = (await pw.call('PUT', '/api/progress', { data: forgedQ })).j?.data?.courses?.[cq?.id]?.quizzes;
  check('a browser cannot change chapter quiz results', keptQ?.cq?.passed === true && keptQ?.cq?.attempts === 3 && !keptQ?.task, JSON.stringify(keptQ));
  // Assignment hand-ins and their review.
  const subUrl = (lesson = 'task') => `/api/courses/chapter-quizzes/lessons/${lesson}/submission`;
  check('no hand-in yet', (await pw.call('GET', subUrl())).j?.submission === null);
  check('only assignment steps take a hand-in', (await pw.call('POST', subUrl('read'), { text: 'x' })).s === 404);
  check('a hand-in needs an answer or a link', (await pw.call('POST', subUrl(), { text: '  ', link: '' })).s === 400);
  check('a hand-in link must be a web link', (await pw.call('POST', subUrl(), { link: 'javascript:alert(1)' })).s === 400);
  const handed = await pw.call('POST', subUrl(), { text: 'My five lines.', link: 'https://example.com/doc' });
  check('a learner hands in and the step counts as done', handed.j?.submission?.status === 'submitted' && handed.j?.submission?.attempts === 1 && !!handed.j?.progress?.lessons?.task, JSON.stringify(handed.j));
  await settle();
  const listed = (await boss.call('GET', `/api/admin/courses/${cq?.id}/submissions`)).j?.submissions ?? [];
  check('the admin sees the hand-in with the learner and step names', listed.length === 1 && listed[0]?.lessonTitle === 'Write a summary' && listed[0]?.text === 'My five lines.' && !!listed[0]?.name, JSON.stringify(listed));
  check('a learner cannot list hand-ins', (await pw.call('GET', `/api/admin/courses/${cq?.id}/submissions`)).s === 403);
  const pwId = listed[0]?.userId;
  const revUrl = `/api/admin/courses/${cq?.id}/submissions/${pwId}/task`;
  check('asking for changes needs feedback', (await boss.call('PUT', revUrl, { status: 'redo', feedback: '' })).s === 400);
  check('asking for changes is saved', (await boss.call('PUT', revUrl, { status: 'redo', feedback: 'Add an example.' })).j?.submission?.status === 'redo');
  const mineNow = (await pw.call('GET', subUrl())).j?.submission;
  check('the learner sees what to change and who asked', mineNow?.status === 'redo' && mineNow?.feedback === 'Add an example.' && !!mineNow?.reviewer, JSON.stringify(mineNow));
  const nc = '/api/handins/needs-changes';
  const sentBack = (await pw.call('GET', nc)).j?.handins ?? [];
  check('home: a hand-in sent back is listed for its owner, with the step, course and feedback', sentBack.length === 1 && sentBack[0]?.slug === 'chapter-quizzes' && sentBack[0]?.lessonId === 'task' && sentBack[0]?.title === 'Write a summary' && sentBack[0]?.feedback === 'Add an example.' && sentBack[0]?.isFinal === false, JSON.stringify(sentBack));
  check('home: it is private to its owner and needs a session', ((await boss.call('GET', nc)).j?.handins ?? []).length === 0 && ((await lea.call('GET', nc)).j?.handins ?? []).length === 0 && (await new Client().call('GET', nc)).s === 401);
  const handed2 = await pw.call('POST', subUrl(), { text: 'My five lines, with an example.' });
  check('handing in again asks for a new review', handed2.j?.submission?.status === 'submitted' && handed2.j?.submission?.attempts === 2 && handed2.j?.submission?.link === null);
  check('home: handing in again clears it from the list', ((await pw.call('GET', nc)).j?.handins ?? []).length === 0);
  check('accepting is saved', (await boss.call('PUT', revUrl, { status: 'reviewed', feedback: 'Good.' })).j?.submission?.status === 'reviewed');
  check('an accepted hand-in cannot be changed', (await pw.call('POST', subUrl(), { text: 'changed' })).s === 409);
  check('rejecting needs a reason', (await boss.call('PUT', revUrl, { status: 'rejected', feedback: '' })).s === 400);
  check('feedback cannot embed external media or a picture of another course', (await boss.call('PUT', revUrl, { status: 'redo', feedback: '!video[x](https://evil.example/v.mp4)' })).s === 400 && (await boss.call('PUT', revUrl, { status: 'redo', feedback: '> !pdf[x](https://evil.example/)' })).s === 400 && (await boss.call('PUT', revUrl, { status: 'redo', feedback: '![x](media:not-a-real-id)' })).s === 400);
  check('a rejection is saved', (await boss.call('PUT', revUrl, { status: 'rejected', feedback: 'Not the brief.' })).j?.submission?.status === 'rejected');
  check('a rejected step no longer counts as done', !(await pw.call('GET', '/api/progress')).j?.data?.courses?.[cq?.id]?.lessons?.task);
  check('a rejected hand-in cannot be handed in again', (await pw.call('POST', subUrl(), { text: 'again' })).s === 409);
  check('the reviewer can reopen a rejection by accepting', (await boss.call('PUT', revUrl, { status: 'reviewed', feedback: 'On second look, fine.' })).j?.submission?.status === 'reviewed');
  check('accepting after a rejection counts the step again', !!(await pw.call('GET', '/api/progress')).j?.data?.courses?.[cq?.id]?.lessons?.task);
  await boss.call('POST', subUrl(), { text: 'The admin own work.' });
  const ownRow = ((await boss.call('GET', `/api/admin/courses/${cq?.id}/submissions`)).j?.submissions ?? []).find((x: { own: boolean }) => x.own === false && x.userId !== pwId);
  check('an admin can accept and ask for changes on their own hand-in', !!ownRow && (await boss.call('PUT', `/api/admin/courses/${cq?.id}/submissions/${ownRow.userId}/task`, { status: 'redo', feedback: 'Self check.' })).s === 200, JSON.stringify(ownRow));
  const fb = await boss.call('POST', `/api/courses/${cq?.id}/feedback-image`, { name: 'a.png', type: 'image/png', size: 10 });
  const fbUrl = `/api/courses/${cq?.id}/feedback-image`;
  check('a reviewer can add a picture to feedback; a learner and a non-image cannot', fb.s === 201 && (await pw.call('POST', fbUrl, { name: 'a.png', type: 'image/png', size: 10 })).s === 403 && (await boss.call('POST', fbUrl, { name: 'a.pdf', type: 'application/pdf', size: 10 })).s === 400, JSON.stringify(fb));

  // ---- A course reviewer and a final assessment: approval is what completes the course ----
  const riya = new Client(); await riya.google('riya');
  const revId: string = (await riya.call('GET', '/api/auth/me')).j?.user?.id;
  const fin = {
    title: 'Reviewed course', summary: 'Needs a reviewer.',
    body: { lessons: [{ id: 'one', title: 'The only lesson', body: 'Read it.' }, { id: 'hw', title: 'Homework', body: 'Hand in.', kind: 'assignment' }], quiz: [], passMark: 70,
      final: { title: 'Capstone', brief: 'Build the thing and hand in a link.', criteria: ['It runs', 'It is explained'] } },
  };
  const rc = (await boss.call('POST', '/api/admin/courses', fin)).j?.course;
  check('review: a course keeps its final assessment', rc?.body?.final?.title === 'Capstone' && rc?.body?.final?.criteria?.length === 2, JSON.stringify(rc?.body?.final));
  const noRev = await boss.call('PATCH', `/api/admin/courses/${rc?.id}/status`, { status: 'published' });
  check('review: a final assessment needs a reviewer before publishing', noRev.s === 400 && /pick a reviewer/.test(noRev.j?.error ?? ''), JSON.stringify(noRev.j));
  check('review: only an admin picks the reviewer', (await riya.call('PATCH', `/api/admin/courses/${rc?.id}/reviewer`, { reviewerId: revId })).s === 403);
  check('review: the reviewer must be a real member', (await boss.call('PATCH', `/api/admin/courses/${rc?.id}/reviewer`, { reviewerId: 'nobody' })).s === 400);
  check('review: an admin picks the reviewer', (await boss.call('PATCH', `/api/admin/courses/${rc?.id}/reviewer`, { reviewerId: revId })).j?.reviewerName === 'Riya Reviewer');
  check('review: the course publishes with a reviewer', (await boss.call('PATCH', `/api/admin/courses/${rc?.id}/status`, { status: 'published' })).j?.course?.status === 'published');
  check('review: the reviewer hears they were picked', ((await riya.call('GET', '/api/notifications')).j?.notifications ?? []).some((n: { text: string }) => /made you the reviewer of Reviewed course/.test(n.text)));
  await settle();
  check('review: the new reviewer is emailed', !!mailTo('riya@concret.io', /^You are now the reviewer of Reviewed course$/));
  const seenRc = (await pw.call('GET', '/api/courses/reviewed-course')).j?.course;
  check('review: a learner sees the reviewer name and the final assessment', seenRc?.reviewerName === 'Riya Reviewer' && seenRc?.body?.final?.title === 'Capstone');
  const fUrl = '/api/courses/reviewed-course/final/submission';
  const early2 = await pw.call('POST', fUrl, { text: 'too early' });
  check('review: the final assessment waits until every step is done', early2.s === 400 && /Finish the course first: 2 steps to finish/.test(early2.j?.error ?? ''), JSON.stringify(early2.j));
  const rd = (await pw.call('GET', '/api/progress')).j?.data;
  await pw.call('PUT', '/api/progress', { data: { ...rd, courses: { ...rd.courses, [rc?.id]: { lessons: { one: Date.now() }, quiz: null, finalApproved: Date.now() } } } });
  const hw = await pw.call('POST', '/api/courses/reviewed-course/lessons/hw/submission', { text: 'Homework done.' });
  check('review: a browser cannot approve its own final assessment', !hw.j?.progress?.finalApproved && (await claim2(pw)).s === 400, JSON.stringify(hw.j?.progress));
  async function claim2(c: Client) { return c.call('POST', '/api/courses/reviewed-course/certificate', {}); }
  const sent = await pw.call('POST', fUrl, { text: 'Here is my capstone.', link: 'https://example.com/capstone' });
  check('review: the learner hands in the final assessment', sent.s === 200 && sent.j?.submission?.status === 'submitted', JSON.stringify(sent.j));
  check('review: no certificate while the final assessment waits', /final assessment to be approved/.test((await claim2(pw)).j?.error ?? ''));
  await settle();
  { const m = mailTo('riya@concret.io', /^Hand-in waiting for your review: Reviewed course$/);
    check('review: the reviewer is emailed about the hand-in, with a link to the queue', !!m && /#\/reviews/.test(m.html), m?.subject); }
  const queue = (await riya.call('GET', '/api/reviews')).j;
  const qf = (queue?.items ?? []).find((x: { isFinal: boolean }) => x.isFinal);
  check('review: the reviewer queue holds the final assessment with its task', queue?.reviewer === true && queue?.pending === 2 && qf?.lessonTitle === 'Capstone' && qf?.task?.startsWith('Build the thing') && qf?.criteria?.length === 2, JSON.stringify(queue));
  check('review: the menu summary counts what waits', (await riya.call('GET', '/api/reviews/summary')).j?.pending === 2);
  check('review: someone who reviews nothing has an empty queue', (await lea.call('GET', '/api/reviews')).j?.reviewer === false && (await lea.call('GET', '/api/reviews/summary')).j?.reviewer === false);
  const rUrl = `/api/courses/${rc?.id}/submissions/${pwId}/final`;
  check('review: a learner cannot review', (await lea.call('PUT', rUrl, { status: 'reviewed' })).s === 403);
  check('review: asking for changes needs feedback', (await riya.call('PUT', rUrl, { status: 'redo', feedback: '' })).s === 400);
  check('review: the reviewer sends it back', (await riya.call('PUT', rUrl, { status: 'redo', feedback: 'Explain how it runs.' })).j?.submission?.status === 'redo');
  const finalBack = ((await pw.call('GET', nc)).j?.handins ?? []).find((h: { isFinal: boolean }) => h.isFinal);
  check('home: a final assessment sent back is listed too', finalBack?.slug === 'reviewed-course' && finalBack?.lessonId === 'final' && finalBack?.feedback === 'Explain how it runs.', JSON.stringify(finalBack));
  check('review: sent back, the course is still not complete', (await claim2(pw)).s === 400);
  const resent = await pw.call('POST', fUrl, { text: 'Now with an explanation.' });
  check('review: the learner hands in again', resent.j?.submission?.status === 'submitted' && resent.j?.submission?.attempts === 2);
  const approved = await riya.call('PUT', rUrl, { status: 'reviewed', feedback: 'Well done.' });
  check('review: the reviewer approves', approved.j?.submission?.status === 'reviewed' && approved.j?.submission?.reviewer === 'Riya Reviewer');
  check('review: the learner is told the course is complete', ((await pw.call('GET', '/api/notifications')).j?.notifications ?? []).some((n: { text: string; link: string }) => /approved your final assessment/.test(n.text) && /certificate/.test(n.link)));
  check('review: approval is saved in the learner progress', typeof (await pw.call('GET', '/api/progress')).j?.data?.courses?.[rc?.id]?.finalApproved === 'number');
  const got = await claim2(pw);
  check('review: only after approval does the course issue a certificate', got.s === 201 && got.j?.certificate?.course === 'Reviewed course', JSON.stringify(got.j));
  check('review: an approved final cannot be handed in again', (await pw.call('POST', fUrl, { text: 'again' })).s === 409);
  // Nobody reviews their own hand-in.
  await riya.call('PUT', '/api/progress', { data: { ...emptyProgress('light'), courses: { [rc?.id]: { lessons: { one: Date.now() }, quiz: null } } } });
  await riya.call('POST', '/api/courses/reviewed-course/lessons/hw/submission', { text: 'My own homework.' });
  check('review: the reviewer cannot hand in the final of the course they review (R1-18)', (await riya.call('POST', fUrl, { text: 'My own capstone.' })).s === 409);
  const hwRow = ((await riya.call('GET', '/api/reviews')).j?.items ?? []).find((x: { lessonId: string; name: string }) => x.lessonId === 'hw' && x.name !== 'Riya Reviewer');
  check('review: the reviewer also decides on an assignment step', (await riya.call('PUT', `/api/courses/${rc?.id}/submissions/${hwRow?.userId}/hw`, { status: 'reviewed', feedback: 'Good.' })).j?.submission?.status === 'reviewed');
  const rv = await boss.call('PATCH', `/api/admin/courses/${rc?.id}/reviewer`, { reviewerId: null });
  check('review: an admin can remove the reviewer', rv.j?.reviewerName === null && rv.j?.course?.reviewerId === null);

  // ---- an optional step never holds a course back, even when its hand-in is rejected ----
  {
    const oc = (await boss.call('POST', '/api/admin/courses', { title: 'Optional step course', summary: 'One required lesson and an optional assignment.',
      body: { lessons: [{ id: 'req', title: 'The required lesson', body: 'Read it.' }, { id: 'opt', title: 'Optional assignment', body: 'Hand in if you like.', kind: 'assignment', optional: true }], quiz: [], passMark: 70 } })).j?.course;
    check('optional: the course keeps the optional flag', oc?.body?.lessons?.[1]?.optional === true && oc?.body?.lessons?.[0]?.optional === undefined, JSON.stringify(oc?.body?.lessons));
    await boss.call('PATCH', `/api/admin/courses/${oc?.id}/status`, { status: 'published' });
    const card = ((await boss.call('GET', '/api/courses')).j?.courses ?? []).find((x: { slug: string }) => x.slug === 'optional-step-course');
    check('optional: the catalog counts only the required step and lists the optional one', card?.lessons === 1 && JSON.stringify(card?.optional) === '["opt"]', JSON.stringify(card));
    const ola = new Client(); await ola.google('ola');
    const oUrl = '/api/courses/optional-step-course/lessons/opt/submission';
    const oHand = await ola.call('POST', oUrl, { text: 'Please match me to Developer: Foundations.' });
    check('optional: a learner hands in the optional assignment', oHand.s === 200, JSON.stringify(oHand));
    await settle();
    const olaId: string = (await ola.call('GET', '/api/auth/me')).j?.user?.id;
    check('optional: the admin rejects it', (await boss.call('PUT', `/api/admin/courses/${oc?.id}/submissions/${olaId}/opt`, { status: 'rejected', feedback: 'Not now.' })).j?.submission?.status === 'rejected');
    const od = (await ola.call('GET', '/api/progress')).j?.data;
    await ola.call('PUT', '/api/progress', { data: { ...od, courses: { ...od.courses, [oc?.id]: { lessons: { req: Date.now() }, quiz: null } } } });
    const oCert = await ola.call('POST', '/api/courses/optional-step-course/certificate', {});
    check('optional: finishing the required step earns the certificate, rejected optional hand-in or not', oCert.s === 201, JSON.stringify(oCert.j));
  }

  // ---- IN3-T557: certificates with a public verify page ----
  const claim = (c: Client, slug = 'expense-policy') => c.call('POST', `/api/courses/${slug}/certificate`, {});
  const early = await claim(pw);
  check('IN3-T557: claiming with lessons left is refused and says what is left', early.s === 400 && early.j?.error === 'Not complete yet: 3 lessons to finish.', JSON.stringify(early.j));
  check('IN3-T557: claiming with nothing done is refused', (await claim(lea)).j?.error === 'Not complete yet: 4 lessons to finish and the quiz to pass.');
  check('IN3-T557: a draft course issues no certificate', (await claim(boss, 'security-basics-2')).s === 404);
  check('IN3-T557: claiming needs a session', (await claim(new Client())).s === 401);
  const allIds: string[] = ((await pw.call('GET', '/api/courses/expense-policy')).j?.course?.body?.lessons ?? []).map((l: { id: string }) => l.id);
  const pdata = (await pw.call('GET', '/api/progress')).j?.data;
  await pw.call('PUT', '/api/progress', { data: { ...pdata, courses: { ...pdata.courses, [made?.id]: { ...pdata.courses[made?.id], lessons: Object.fromEntries(allIds.map((id) => [id, 2000])) } } } });
  // ---- certificate templates: settings, assignment, and the template a certificate is issued with ----
  const cs0 = await boss.call('GET', '/api/admin/cert-settings');
  check('templates: an admin reads the settings, six templates and the defaults', cs0.s === 200 && cs0.j?.templates?.length === 6 && cs0.j?.settings?.defaultCertificate === 'classic' && cs0.j?.settings?.defaultBadge === 'seal', JSON.stringify(cs0.j));
  check('templates: nothing is assigned yet', Object.values(cs0.j?.usage ?? {}).every((l) => (l as unknown[]).length === 0) && Object.keys(cs0.j?.usage ?? {}).length === 6);
  check('templates: a learner cannot read or change the settings', (await pw.call('GET', '/api/admin/cert-settings')).s === 403 && (await pw.call('PUT', '/api/admin/cert-settings', cs0.j?.settings)).s === 403 && (await new Client().call('GET', '/api/admin/cert-settings')).s === 401);
  const tweaked = { defaultCertificate: 'classic', defaultBadge: 'shield', tweaks: { modern: { accent: 'teal', showLogo: false, heading: 'Well done', intro: 'Awarded to', signature: 'Head of Learning' } } };
  const csPut = await boss.call('PUT', '/api/admin/cert-settings', tweaked);
  check('templates: valid settings save and come back', csPut.s === 200 && csPut.j?.settings?.defaultBadge === 'shield' && JSON.stringify((await boss.call('GET', '/api/admin/cert-settings')).j?.settings) === JSON.stringify(tweaked), JSON.stringify(csPut.j));
  const csBad = await boss.call('PUT', '/api/admin/cert-settings', { ...tweaked, defaultCertificate: 'seal' });
  check('templates: a badge as the default certificate is refused with the message', csBad.s === 400 && csBad.j?.error === 'The default certificate must be a certificate template.', JSON.stringify(csBad.j));
  check('templates: the refused save changed nothing', (await boss.call('GET', '/api/admin/cert-settings')).j?.settings?.defaultCertificate === 'classic');
  check('templates: the change is in the activity log', ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).some((a: { text: string }) => a.text === 'Boss changed the certificate templates'));
  check('templates: the bulk route is admin only and needs a known template and course', (await pw.call('PUT', '/api/admin/cert-templates/modern/courses', { courseIds: [made?.id] })).s === 403
    && (await boss.call('PUT', '/api/admin/cert-templates/nope/courses', { courseIds: [] })).s === 404
    && (await boss.call('PUT', '/api/admin/cert-templates/modern/courses', { courseIds: ['no-such-course'] })).s === 400
    && (await boss.call('PUT', '/api/admin/cert-templates/modern/courses', {})).s === 400);
  const readMade = async () => (await boss.call('GET', '/api/courses/expense-policy')).j?.course;
  const asSaved = async () => { const c = await readMade(); return { title: c.title, summary: c.summary, body: c.body }; };
  const assign = await boss.call('PUT', '/api/admin/cert-templates/modern/courses', { courseIds: [made?.id] });
  check('templates: the bulk route assigns a template to a course', assign.s === 200 && assign.j?.courses?.[0]?.id === made?.id, JSON.stringify(assign.j));
  check('templates: the assignment reads back on the course and in usage', (await readMade())?.certTemplateId === 'modern' && (await boss.call('GET', '/api/admin/cert-settings')).j?.usage?.modern?.some((c: { id: string }) => c.id === made?.id));
  check('templates: a badge cannot be put in the certificate slot of a course', (await boss.call('PUT', `/api/admin/courses/${made?.id}`, { ...(await asSaved()), certTemplateId: 'seal' })).s === 400);
  check('templates: saving a course without template fields keeps its template', (await boss.call('PUT', `/api/admin/courses/${made?.id}`, await asSaved())).s === 200 && (await readMade())?.certTemplateId === 'modern');
  const first = await claim(pw);
  const cid: string = first.j?.certificate?.id ?? '';
  await settle();
  { const m = mailTo('pat@concret.io', /^Congratulations: you completed Expense policy$/);
    check('certificate: the learner is emailed the credential id and links', !!m && m.text.includes(cid) && /\/verify\//.test(m.text) && /View your certificate/.test(m.html), m?.text); }
  await claim(pw); await settle();
  check('certificate: claiming again does not email twice', mails.filter((m) => m.to === 'pat@concret.io' && /^Congratulations: you completed Expense policy$/.test(m.subject)).length === 1);
  check('templates: the certificate is issued with the course template', first.j?.certificate?.template?.id === 'modern' && first.j?.certificate?.template?.shape === 'certificate' && first.j?.certificate?.template?.tweaks?.accent === 'teal' && first.j?.certificate?.template?.tweaks?.heading === 'Well done', JSON.stringify(first.j));
  check('templates: the learner response also carries the badge, default when the course has none', first.j?.certificate?.badge?.id === 'shield' && first.j?.certificate?.badge?.tweaks?.heading === 'Course complete', JSON.stringify(first.j?.certificate?.badge));
  check('templates: the stored certificate carries templateId', (await boss.call('GET', '/api/admin/certificates')).j?.certificates?.some((c: { id: string }) => c.id === cid) === true && JSON.parse(readFileSync(DATA_FILE, 'utf8')).certificates.find((c: { id: string }) => c.id === cid)?.templateId === 'modern');
  check('templates: the learner list carries the template too', ((await pw.call('GET', '/api/certificates/mine')).j?.certificates ?? []).find((c: { id: string }) => c.id === cid)?.template?.id === 'modern');
  const unassign = await boss.call('PUT', '/api/admin/cert-templates/modern/courses', { courseIds: [] });
  check('templates: an empty list clears the course, and an issued certificate keeps its template', unassign.s === 200 && (await readMade())?.certTemplateId === null && ((await pw.call('GET', '/api/certificates/mine')).j?.certificates ?? []).find((c: { id: string }) => c.id === cid)?.template?.id === 'modern');
  check('templates: the public verify answer keeps its keys', JSON.stringify(Object.keys((await new Client().call('GET', `/api/verify/${cid}`)).j?.certificate ?? {}).sort()) === JSON.stringify(['course', 'id', 'issuedAt', 'name', 'revokedAt', 'status']));

  check('IN3-T557: completing the course issues a certificate', first.s === 201 && /^CIO-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/.test(cid) && first.j?.certificate?.status === 'valid' && first.j?.certificate?.name === 'Pat Password', JSON.stringify(first.j));
  const again = await claim(pw);
  check('IN3-T557: claiming twice returns the same certificate', again.s === 200 && again.j?.created === false && again.j?.certificate?.id === cid);
  check('IN3-T557: the learner lists their certificate', ((await pw.call('GET', '/api/certificates/mine')).j?.certificates ?? []).some((c: { id: string }) => c.id === cid));
  const pub = await new Client().call('GET', `/api/verify/${cid}`);
  check('IN3-T557: anyone can verify without signing in', pub.s === 200 && pub.j?.certificate?.status === 'valid' && pub.j?.certificate?.course === 'Expense policy' && pub.j?.certificate?.name === 'Pat Password', JSON.stringify(pub.j));
  check('IN3-T557: the verify answer has no email, score or user id', !/@|score|best|userId|email|courseId/i.test(JSON.stringify(pub.j)), JSON.stringify(pub.j));
  check('IN3-T557: a typed id in lower case with spaces still verifies', (await new Client().call('GET', `/api/verify/${encodeURIComponent(cid.toLowerCase().replace('cio-', 'cio ').slice(0, 9) + ' ' + cid.toLowerCase().slice(9))}`)).j?.certificate?.id === cid);
  check('IN3-T557: an unknown id is not found', (await new Client().call('GET', '/api/verify/CIO-2222222222')).s === 404 && (await new Client().call('GET', '/api/verify/nonsense')).s === 404);
  check('IN3-T557: a learner or manager cannot revoke', (await pw.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: true, reason: 'Issued by mistake' })).s === 403 && (await lea.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: true, reason: 'Issued by mistake' })).s === 403);
  check('IN3-T557: a learner cannot list every certificate', (await pw.call('GET', '/api/admin/certificates')).s === 403);
  const adminList = (await boss.call('GET', '/api/admin/certificates')).j?.certificates ?? [];
  check('IN3-T557: admins list certificates with the email', adminList.some((c: { id: string; email: string }) => c.id === cid && c.email === 'pat@concret.io'), JSON.stringify(adminList));
  check('certificates: every admin row carries its owner userId', adminList.length > 0 && adminList.every((c: { userId: unknown }) => typeof c.userId === 'string' && c.userId.length > 0));
  for (const bad of [{ revoked: true }, { revoked: true, reason: ' ' }]) check('revoke needs a reason: 400', (await boss.call('PATCH', `/api/admin/certificates/${cid}`, bad)).s === 400);
  check('a rejected revoke changes nothing', (await new Client().call('GET', `/api/verify/${cid}`)).j?.certificate?.status === 'valid');
  await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: leaId });
  check('IN3-T557: an admin revokes a certificate', (await boss.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: true, reason: 'Issued by mistake' })).j?.certificate?.status === 'revoked');
  await settle();
  check('revoke: the learner and the manager are emailed with the reason', /Issued by mistake/.test(mailTo('pat@concret.io', /certificate has been revoked/)?.text ?? '') && /Issued by mistake/.test(mailTo('lea@concret.io', /certificate of Pat Password has been revoked/)?.text ?? ''));
  await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: null });
  const rev = (await new Client().call('GET', `/api/verify/${cid}`)).j?.certificate;
  check('IN3-T557: the verify page shows revoked at once', rev?.status === 'revoked' && rev?.revokedAt > 0);
  check('IN3-T557: claiming again does not issue a fresh valid one', (await claim(pw)).j?.certificate?.id === cid && (await claim(pw)).j?.certificate?.status === 'revoked');
  check('IN3-T557: the learner is told about the revoke', (await pw.call('GET', '/api/notifications')).j?.notifications?.some((n: { text: string }) => n.text === 'Your certificate for Expense policy was revoked by an admin.'));
  const reasonOn = async (via: Client) => (await via.call('GET', '/api/admin/certificates')).j?.certificates?.find((c: { id: string }) => c.id === cid)?.revokeReason;
  const storedReason = () => JSON.parse(readFileSync(DATA_FILE, 'utf8')).certificates.find((c: { id: string }) => c.id === cid)?.revokeReason;
  check('revoke reason: stored on revoke and visible in the admin listing', (await reasonOn(boss)) === 'Issued by mistake' && storedReason() === 'Issued by mistake');
  check('revoke reason: not in the public verify view or the learner list', !JSON.stringify((await new Client().call('GET', `/api/verify/${cid}`)).j).includes('Issued by mistake') && !JSON.stringify((await pw.call('GET', '/api/certificates/mine')).j).includes('Issued by mistake'));
  const lbId: string = (await pw.call('GET', '/api/auth/me')).j?.user?.id;
  const heldBy = async (via: Client) => ((await via.call('GET', '/api/leaderboard')).j?.people ?? []).find((x: { id: string }) => x.id === lbId)?.certificates;
  const heldWhileRevoked: number = await heldBy(pw);
  const lb = await pw.call('GET', '/api/leaderboard');
  check('leaderboard: a learner can read it, and a signed-out visitor cannot', lb.s === 200 && (await new Client().call('GET', '/api/leaderboard')).s === 401);
  check('leaderboard: names and certificate counts only, no email, course or progress', (lb.j?.people ?? []).every((x: Record<string, unknown>) => Object.keys(x).sort().join() === 'certificates,id,name') && !JSON.stringify(lb.j).includes('@') && lb.j?.me === lbId);
  check('leaderboard: a revoked certificate does not count', typeof heldWhileRevoked === 'number');
  check('IN3-T557: an admin reinstates it', (await boss.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: false })).j?.certificate?.status === 'valid' && (await new Client().call('GET', `/api/verify/${cid}`)).j?.certificate?.status === 'valid');
  check('revoke reason: cleared on reinstate (listing and stored)', (await reasonOn(boss)) === null && storedReason() === null);
  check('leaderboard: reinstating gives the certificate back, and a manager and an admin see the same board', (await heldBy(pw)) === heldWhileRevoked + 1 && (await heldBy(boss)) === heldWhileRevoked + 1);
  check('IN3-T557: revoke needs a true or false', (await boss.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: 'yes' })).s === 400);
  // ---- A certificate of the old built-in FDE Program (now removed) still verifies and still shows in the lists ----
  const fia = new Client();
  check('legacy FDE cert: a learner signs up', (await fia.call('POST', '/api/auth/signup', { email: 'fia@concret.io', password: 'longenough1', name: 'Fia Final' })).s === 201);
  const fiaId: string = (await fia.call('GET', '/api/auth/me')).j?.user?.id;
  const fcid = 'CIO-FDE2345678';
  await (await (await import('../server/store.js')).getStore()).issueCertificate({ id: fcid, userId: fiaId, courseId: 'fde', name: 'Fia Final', courseTitle: 'FDE Program: AI assisted engineering with Claude Code', issuedAt: Date.now(), revokedAt: null, revokedBy: null, templateId: null });
  const fpub = (await new Client().call('GET', `/api/verify/${fcid}`)).j?.certificate;
  check('legacy FDE cert: anyone can still verify it', fpub?.status === 'valid' && fpub?.name === 'Fia Final' && /^FDE Program/.test(fpub?.course), JSON.stringify(fpub));
  check('legacy FDE cert: it is still in the learner list (no course page) and the admin list', (await fia.call('GET', '/api/certificates/mine')).j?.certificates?.some((c: { id: string; slug: string | null }) => c.id === fcid && c.slug === null) && (await boss.call('GET', '/api/admin/certificates')).j?.certificates?.some((c: { id: string }) => c.id === fcid));
  check('legacy FDE cert: an admin can still revoke it', (await boss.call('PATCH', `/api/admin/certificates/${fcid}`, { revoked: true, reason: 'Issued by mistake' })).s === 200 && (await new Client().call('GET', `/api/verify/${fcid}`)).j?.certificate?.status === 'revoked');
  await boss.call('PATCH', `/api/admin/certificates/${fcid}`, { revoked: false });
  // ---- IN3-T558: learner insights, checked against a seeded set of events ----
  const ins = new Client();
  check('IN3-T558: a fresh learner signs up', (await ins.call('POST', '/api/auth/signup', { email: 'ines@concret.io', password: 'longenough1', name: 'Ines Insight' })).s === 201);
  const insId: string = (await ins.call('GET', '/api/auth/me')).j?.user?.id;
  await boss.call('PATCH', `/api/admin/users/${insId}/manager`, { managerId: leaId });
  const T = utcDay(Date.now());
  const tq = `?today=${T}`;
  check('IN3-T558: with no events every number is zero', ((j) => j?.time?.total === 0 && j?.streak?.current === 0 && j?.quiz?.accuracy === null && j?.completed?.length === 0)((await ins.call('GET', `/api/insights/me${tq}`)).j?.insights));
  // Seeded events: 600 + 300 today, 120 yesterday, 60 two days ago, 1000 nine days ago (outside the 7 day week).
  const seeded: [string, string | null, number, number][] = [['fde', 'm1-l1', 600, 0], [made?.id, 'claims', 300, 0], ['fde', 'm1-l2', 120, -1], [made?.id, 'how', 60, -2], ['fde', 'm2-l1', 1000, -9]];
  const { getStore } = await import('../server/store.js');
  await (await getStore()).addEvents(seeded.map(([course, lesson, seconds, d], i) => ({ id: `seed-${i}`, userId: insId, course, lesson, seconds, day: dayShift(T, d), at: Date.now() + d * 86_400_000 })));
  // FDE quizzes come from the browser (with the options picked); the course quiz is graded by the server: 0 of 5.
  const ip = (await ins.call('GET', '/api/progress')).j?.data;
  await ins.call('PUT', '/api/progress', { data: { ...ip, days: [], quiz: { 'm1-l1': { best: 2, last: 2, total: 4, attempts: 1, at: 1, answers: [0, 1, 2, 3] }, 'm1-l2': { best: 4, last: 4, total: 4, attempts: 2, at: 2, answers: [1, 1, 1, 1] } } } });
  await ins.call('POST', '/api/courses/expense-policy/quiz', { answers: [1, 1, 1, 1, 1] });
  const mi = (await ins.call('GET', `/api/insights/me${tq}`)).j?.insights;
  check('IN3-T558: time spent: 2080 s in all, 1080 s this week', mi?.time?.total === 2080 && mi?.time?.week === 1080, JSON.stringify(mi?.time));
  check('IN3-T558: time per course: FDE 1720 s, the course 360 s', mi?.time?.byCourse?.fde === 1720 && mi?.time?.byCourse?.[made?.id] === 360);
  check('IN3-T558: 14 days of daily time, today 900 s, yesterday 120 s', mi?.time?.daily?.length === 14 && mi.time.daily[13].seconds === 900 && mi.time.daily[12].seconds === 120 && mi.time.daily[11].seconds === 60 && mi.time.daily[4].seconds === 1000 && mi.time.daily[13].day === T);
  check('IN3-T558: streak of 3 days, best 3, 4 active days', mi?.streak?.current === 3 && mi?.streak?.best === 3 && mi?.activeDays === 4, JSON.stringify([mi?.streak, mi?.activeDays]));
  check('IN3-T558: quiz accuracy counts the course quiz only: 0 of 5 right', mi?.quiz?.right === 0 && mi?.quiz?.questions === 5 && mi?.quiz?.accuracy === 0 && mi?.quiz?.quizzes === 1, JSON.stringify(mi?.quiz));
  check('IN3-T558: weak topics: the failed course quiz', mi?.weak?.map((w: { id: string }) => w.id).join() === `${made?.id}`, JSON.stringify(mi?.weak));
  check('IN3-T558: nothing completed yet', mi?.completed?.length === 0);
  const teamIns = (await lea.call('GET', `/api/insights/people${tq}`)).j;
  const leaReports = ((await boss.call('GET', '/api/admin/cohort')).j?.learners ?? []).filter((l: { managerId: string }) => l.managerId === leaId).map((l: { id: string }) => l.id).sort().join();
  check('IN3-T558: a manager gets time for direct reports only', teamIns?.scope === 'team' && teamIns?.people?.map((x: { id: string }) => x.id).sort().join() === leaReports && leaReports.includes(insId), JSON.stringify(teamIns));
  const inTeam = teamIns?.people?.find((x: { id: string }) => x.id === insId);
  check('IN3-T558: the team numbers match the seeded events', inTeam?.total === 2080 && inTeam?.week === 1080 && inTeam?.byCourse?.fde === 1720 && inTeam?.lastAt > 0);
  check('IN3-T558: the cohort API scope for a manager is direct reports only', ((await lea.call('GET', '/api/admin/cohort')).j?.learners ?? []).map((l: { id: string }) => l.id).sort().join() === leaReports);
  const leaView = JSON.stringify((await lea.call('GET', '/api/admin/cohort')).j);
  check('IN3-T558: a manager never receives quiz answers', leaView.includes('"m1-l1"') && !leaView.includes('"answers"'), leaView.slice(0, 200));
  check('IN3-T558: neither does the insights API', !JSON.stringify(teamIns).includes('answers'));
  check('IN3-T558: a learner cannot read team or org insights', (await pw.call('GET', '/api/insights/people')).s === 403);
  check('IN3-T558: nor the cohort list', (await pw.call('GET', '/api/admin/cohort')).s === 403);
  const allIns = (await boss.call('GET', `/api/insights/people${tq}`)).j;
  check('IN3-T558: an admin gets everyone', allIns?.scope === 'all' && allIns?.people?.length === (await boss.call('GET', '/api/admin/cohort')).j?.learners?.length);
  check('IN3-T558: the learner still sees their own answers', (await ins.call('GET', '/api/progress')).j?.data?.quiz?.['m1-l1']?.answers?.join() === '0,1,2,3');
  // The heartbeat endpoint.
  const beat = (events: unknown) => ins.call('POST', '/api/events', { events });
  check('IN3-T558: a heartbeat is saved', (await beat([{ course: made?.id, lesson: 'claims', seconds: 30, day: T }])).j?.saved === 1);
  check('IN3-T558: and counted', (await ins.call('GET', `/api/insights/me${tq}`)).j?.insights?.time?.total === 2110);
  check('IN3-T558: heartbeats need a session', (await new Client().call('POST', '/api/events', { events: [{ course: made?.id, lesson: null, seconds: 30, day: T }] })).s === 401);
  check('IN3-T558: too many seconds are refused', (await beat([{ course: made?.id, lesson: null, seconds: 5000, day: T }])).s === 400);
  check('IN3-T558: an unknown course is refused', (await beat([{ course: 'nope', lesson: null, seconds: 30, day: T }])).s === 400);
  check('IN3-T558: so is the retired built-in FDE Program', (await beat([{ course: 'fde', lesson: null, seconds: 30, day: T }])).s === 400);
  check('IN3-T558: a far away day is refused', (await beat([{ course: made?.id, lesson: null, seconds: 30, day: dayShift(T, -5) }])).s === 400);
  check('IN3-T558: a huge batch is refused', (await beat(Array.from({ length: 21 }, () => ({ course: made?.id, lesson: null, seconds: 1, day: T })))).s === 400);
  check('IN3-T558: the funnel counts started, halfway and completed', JSON.stringify(funnel([0, 10, 50, 99, 100])) === '{"people":5,"started":4,"halfway":3,"completed":1}');
  check('IN3-T558: CSV cells are quoted and formulas made safe', toCsv([['a,b', '=SUM(A1)', 'say "hi"', 3]]) === '"a,b","\'=SUM(A1)","say ""hi""","3"\r\n');
  // ---- report exports ----
  const csvRows = (b: string) => b.replace(/^\uFEFF/, '').trim().split('\r\n');
  check('exports: signed out is refused', (await new Client().call('GET', '/api/exports')).s === 401 && (await new Client().text('/api/exports/progress')).s === 401);
  check('exports: a learner gets nothing', (await pw.call('GET', '/api/exports')).s === 403 && (await pw.text('/api/exports/progress')).s === 403);
  const expAdmin = (await boss.call('GET', '/api/exports')).j, expMgr = (await lea.call('GET', '/api/exports')).j;
  check('exports: an admin is offered all 11 reports, a manager the 6 about their team', expAdmin?.scope === 'all' && expAdmin?.exports?.length === 11 && expMgr?.scope === 'team' && expMgr?.exports?.map((e: { kind: string }) => e.kind).sort().join() === 'certificates,due,people,progress,quizzes,reviews', JSON.stringify([expAdmin?.exports?.length, expMgr?.exports?.map((e: { kind: string }) => e.kind)]));
  const xp = await boss.text(`/api/exports/progress${tq}`);
  check('exports: progress is a CSV download with a header row and a file name', xp.s === 200 && xp.type.startsWith('text/csv') && xp.disp.includes(`academy-progress-${T}.csv`) && csvRows(xp.body)[0]!.startsWith('"Name","Email","Manager","Course"'), xp.disp);
  check('exports: progress lists Ines in the course she started, with her time and quiz', xp.body.includes('"Ines Insight","ines@concret.io","Lea Learner","Expense policy"') && xp.body.includes('"0 of 5, not passed"'), xp.body.slice(0, 600));
  const xq = await boss.text(`/api/exports/quizzes${tq}`);
  check('exports: quiz scores list the course quiz result, never answers', xq.body.includes('"Ines Insight"') && xq.body.includes('"Course quiz"') && xq.body.includes('"Not passed"') && !/answers/i.test(xq.body));
  const xm = await lea.text(`/api/exports/progress${tq}`);
  check('exports: a manager gets their own report only (Ines, nobody else)', xm.s === 200 && xm.body.includes('ines@concret.io') && !xm.body.includes('boss@concret.io') && !xm.body.includes('pat@concret.io'), xm.body.slice(0, 400));
  const xpeople = await lea.text(`/api/exports/people${tq}`);
  check('exports: the people summary for a manager holds only direct reports', xpeople.s === 200 && csvRows(xpeople.body).length === 1 + leaReports.split(',').filter(Boolean).length && csvRows(xpeople.body).slice(1).every((r) => r.includes('"Lea Learner"')), xpeople.body.slice(0, 300));
  check('exports: an admin-only report is refused for a manager', (await Promise.all(['courses', 'users', 'invites', 'groups', 'activity'].map((k) => lea.text(`/api/exports/${k}`)))).every((r) => r.s === 403));
  const xc = await boss.text('/api/exports/courses');
  const xr = await boss.text(`/api/exports/reviews${tq}`);
  check('exports: reviews show the hand-in, the reviewer and the decision, but not the hand-in text', xr.body.includes('"Reviewed course"') && xr.body.includes('"Riya Reviewer"') && xr.body.includes('"Approved"') && !xr.body.includes('Homework done.'), xr.body.slice(0, 500));
  check('exports: courses list status, reviewer and counts', xc.s === 200 && xc.body.includes('"Expense policy"') && xc.body.includes('"Reviewer"') && csvRows(xc.body).length >= 2, xc.body.slice(0, 300));
  const xu = await boss.text('/api/exports/users');
  check('exports: members list roles and sign in methods, never a hash or a Google id', xu.body.includes('"ines@concret.io"') && xu.body.includes('"Password"') && !xu.body.includes('$2a$') && !xu.body.includes('g-lea'));
  check('exports: the other admin reports work', (await Promise.all(['invites', 'groups', 'activity', 'people', 'reviews', 'due', 'certificates'].map((k) => boss.text(`/api/exports/${k}${tq}`)))).every((r) => r.s === 200 && csvRows(r.body).length >= 1));
  check('exports: an unknown report is a 404', (await boss.call('GET', '/api/exports/nope')).s === 404);
  check('exports: a course filter needs a real course, and only on reports that can narrow', (await boss.call('GET', '/api/exports/progress?course=nope')).s === 404 && (await boss.call('GET', `/api/exports/users?course=${made?.id}`)).s === 400);
  const xf = await boss.text(`/api/exports/progress${tq}&course=${made?.id}`);
  check('exports: narrowing to one course keeps only that course', xf.s === 200 && csvRows(xf.body).slice(1).every((r) => r.includes('"Expense policy"')) && csvRows(xf.body).length > 1);
  const exLog = ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).map((a: { text: string }) => a.text).join(' | ');
  check('exports: every download is written to the activity log', exLog.includes('exported learner progress by course') && exLog.includes('(their team)'), exLog.slice(0, 300));
  // ---- learner profile ----
  const prof = (await boss.call('GET', `/api/people/${insId}/profile${tq}`)).j;
  check('profile: an admin opens anyone and gets the person, courses and journey', prof?.person?.email === 'ines@concret.io' && prof?.person?.manager?.name === 'Lea Learner' && prof?.courses?.some((c: { title: string }) => c.title === 'Expense policy') && prof?.journey?.some((x: { title: string }) => x.title === 'Joined the academy'), JSON.stringify(prof)?.slice(0, 400));
  check('profile: the journey holds the quiz result and is newest first', prof?.journey?.some((x: { kind: string; title: string }) => x.kind === 'quiz' && /0 of 5/.test(x.title)) && prof.journey.every((x: { at: number }, k: number, a: { at: number }[]) => k === 0 || a[k - 1]!.at >= x.at));
  check('profile: time and quiz numbers match the insights', prof?.insights?.time?.total === 2110 && prof?.insights?.quiz?.questions === 5, JSON.stringify(prof?.insights?.time));
  check('profile: a manager opens their own report', (await lea.call('GET', `/api/people/${insId}/profile${tq}`)).s === 200);
  check('profile: a manager cannot open anyone else, nor an admin', (await lea.call('GET', `/api/people/${bossId}/profile`)).s === 403 && (await lea.call('GET', `/api/people/${patId}/profile`)).s === 403);
  check('profile: a learner and a signed out visitor are refused', (await pw.call('GET', `/api/people/${insId}/profile`)).s === 403 && (await new Client().call('GET', `/api/people/${insId}/profile`)).s === 401);
  check('profile: an unknown person is a 404', (await boss.call('GET', '/api/people/nobody/profile')).s === 404);
  const profText = JSON.stringify(prof) + JSON.stringify((await lea.call('GET', `/api/people/${insId}/profile${tq}`)).j);
  check('profile: no hash, Google id or quiz answers', !profText.includes('$2a$') && !profText.includes('g-') && !/"answers"/.test(profText));
  check('profile: account activity lines are for admins only', !(await lea.call('GET', `/api/people/${insId}/profile${tq}`)).j?.journey?.some((x: { kind: string }) => x.kind === 'account'));
  // ---- learners of one course ----
  const cl = (await boss.call('GET', `/api/admin/courses/${made?.id}/learners`)).j?.learners ?? [];
  const ines = cl.find((x: { userId: string }) => x.userId === insId);
  check('course learners: an admin sees who started the course, with progress and status', !!ines && ines.status === 'In progress' && ines.stepsTotal > 0 && ines.manager === 'Lea Learner' && !ines.assigned, JSON.stringify(ines));
  check('course learners: managers and learners are refused, an unknown course is a 404', (await lea.call('GET', `/api/admin/courses/${made?.id}/learners`)).s === 403 && (await pw.call('GET', `/api/admin/courses/${made?.id}/learners`)).s === 403 && (await boss.call('GET', '/api/admin/courses/nope/learners')).s === 404);
  const madeCard = (await boss.call('GET', '/api/courses')).j?.courses?.find((c: { id: string }) => c.id === made?.id);
  check('course list: an admin gets started and completed counts per course', madeCard?.started >= 1 && typeof madeCard?.completed === 'number', JSON.stringify(madeCard));
  check('course list: a learner does not get those counts', (await pw.call('GET', '/api/courses')).j?.courses?.every((c: { started?: number }) => c.started === undefined));
  await boss.call('PATCH', `/api/admin/users/${insId}/manager`, { managerId: null }); // leave Lea's team as the later checks expect

  const certLog = ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).map((a: { text: string }) => a.text).join(' | ');
  check('IN3-T557: the log records earn, revoke and reinstate', [`earned the certificate for Expense policy (${cid})`, `revoked the certificate ${cid}`, `reinstated the certificate ${cid}`].every((t) => certLog.includes(t)), certLog);
  // ---- profile ----
  const ivyProf = (await inv.call('GET', '/api/profile')).j;
  check('the profile shows role and manager name, no secrets', ivyProf?.user?.role === 'manager' && ivyProf?.manager?.name === 'Lea Learner' && ivyProf?.signIn === 'password' && !JSON.stringify(ivyProf).includes('$2a$'), JSON.stringify(ivyProf));
  check('a manager profile counts direct reports', (await lea.call('GET', '/api/profile')).j?.reports === 1);
  check('a learner with no manager sees none', (await pw.call('GET', '/api/profile')).j?.manager === null);
  check('the profile needs a session', (await new Client().call('GET', '/api/profile')).s === 401);
  const clog = ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).map((a: { text: string }) => a.text).join(' | ');
  check('the log records course create, edit, publish and archive', ['created the course Security basics', 'edited the course Security basics 2025', 'published the course Security basics', 'archived the course'].every((t) => clog.includes(t)), clog);

  // ---- dashboards: the cohort carries role and manager, the admin overview sums up the platform ----
  const coh = (await boss.call('GET', '/api/admin/cohort')).j?.learners ?? [];
  const ivyRow = coh.find((x: { email: string }) => x.email === 'invited@concret.io');
  check('the cohort carries role and manager for the dashboards', ivyRow?.role === 'manager' && ivyRow?.managerId === leaId && ivyRow?.disabled === false, JSON.stringify(ivyRow && { role: ivyRow.role, managerId: ivyRow.managerId }));
  check('a learner cannot read the admin overview', (await pw.call('GET', '/api/admin/overview')).s === 403);
  check('a manager cannot read the admin overview', (await lea.call('GET', '/api/admin/overview')).s === 403);
  check('the admin overview needs a session', (await new Client().call('GET', '/api/admin/overview')).s === 401);
  const ov = await boss.call('GET', '/api/admin/overview');
  const allUsers = (await boss.call('GET', '/api/admin/users')).j?.users ?? [];
  check('the admin overview counts members by role', ov.s === 200 && ov.j?.members?.total === allUsers.length && ov.j?.members?.admin >= 1 && ov.j?.members?.manager >= 2 && ov.j?.members?.admin + ov.j?.members?.manager + ov.j?.members?.learner === ov.j?.members?.active, JSON.stringify(ov.j?.members));
  const sec = ov.j?.courses?.find((c: { slug: string }) => c.slug === 'security-basics');
  check('the admin overview shows course health', sec?.status === 'archived' && sec?.enrolled === 1 && sec?.quizTakers === 1 && sec?.quizPassed === 1 && sec?.avgScore === 100 && ov.j?.courses?.some((c: { slug: string; quizPassed: number }) => c.slug === 'onboarding' && c.quizPassed === 1), JSON.stringify(sec));
  check('the admin overview lists teams with report counts', ov.j?.teams?.some((t: { name: string; reports: number }) => t.name === 'Lea Learner' && t.reports === 1), JSON.stringify(ov.j?.teams));
  check('the admin overview has recent activity and no invites', Array.isArray(ov.j?.activity) && ov.j.activity.length > 0 && ov.j.activity.length <= 30 && ov.j?.invites === undefined);
  check('the admin overview never leaks secrets', !JSON.stringify(ov.j).includes('$2a$') && !JSON.stringify(ov.j).includes('g-lea') && !JSON.stringify(ov.j).includes('passwordHash'));

  // ---- ADMIN_EMAILS only bootstraps the first admins: after that, roles are managed in the app with no restart ----
  check('an ADMIN_EMAILS admin is stored as an admin', allUsers.find((x: { id: string }) => x.id === bossId)?.role === 'admin');
  check('admin makes lea an admin', (await boss.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'admin' })).s === 200);
  check('another admin can demote an ADMIN_EMAILS admin in the app', (await lea.call('PATCH', `/api/admin/users/${bossId}/role`, { role: 'learner' })).s === 200);
  check('the demotion applies at once, ADMIN_EMAILS does not bring it back', (await boss.call('GET', '/api/auth/me')).j?.user?.role === 'learner' && (await boss.call('GET', '/api/admin/users')).s === 403);
  check('and a signed in again ADMIN_EMAILS account stays demoted', (await (async () => { const b2 = new Client(); await b2.google('boss'); return (await b2.call('GET', '/api/auth/me')).j?.user?.role; })()) === 'learner');
  check('an ADMIN_EMAILS account can be made admin again in the app', (await lea.call('PATCH', `/api/admin/users/${bossId}/role`, { role: 'admin' })).s === 200 && (await boss.call('GET', '/api/admin/users')).s === 200);
  check('the second admin is turned back into a manager', (await boss.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'manager' })).s === 200);
  check('the log notes the ADMIN_EMAILS bootstrap', ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).some((a: { text: string }) => a.text.includes('became an admin through ADMIN_EMAILS')));

  // ---- demo seed: local only ----
  check('demo seed refuses NODE_ENV=production', !!seedRefusal({ NODE_ENV: 'production' }, []) && !!seedRefusal({ NODE_ENV: 'production' }, ['--allow-remote']));
  check('demo seed refuses a hosted platform', !!seedRefusal({ VERCEL: '1' }, []) && !!seedRefusal({ RENDER: 'true' }, []) && !!seedRefusal({ FLY_APP_NAME: 'x' }, []));
  check('demo seed refuses a remote database without the flag', !!seedRefusal({ DATABASE_URL: 'postgres://u:p@db.example.neon.tech/app' }, []));
  check('demo seed allows a remote database with the flag', seedRefusal({ DATABASE_URL: 'postgres://u:p@staging.example.com/app' }, ['--allow-remote']) === null);
  check('demo seed allows a local database and the file store', seedRefusal({ DATABASE_URL: 'postgres://u:p@localhost:5433/academy' }, []) === null && seedRefusal({ DATABASE_URL: 'postgresql://u:p@127.0.0.1/academy' }, []) === null && seedRefusal({}, []) === null);
  check('demo seed refuses a database URL it cannot read', !!seedRefusal({ DATABASE_URL: 'not a url' }, []));

  // ---- IN3-T552: an existing learner's FDE progress is identical before and after courses were added ----
  {
    const old = new Client();
    await old.call('POST', '/api/auth/signup', { email: 'legacy@concret.io', password: 'longenough1', name: 'Lena Legacy' });
    // Saved the way a browser from before courses existed saves it: every FDE field filled, no courses key.
    const legacy = {
      theme: 'dark', track: 'some',
      profile: { goal: 'client', time: 'steady', done: true, at: 1700000000000, sf: 'fde', all: false, share: true },
      sf: { 'sf-1': { done: true, u: 1700000000100 } },
      lessonsViewed: { 'm1-l1': 1700000000200, 'm1-l2': 1700000000300 }, lessonsManual: { 'm1-l1': true },
      quiz: { 'm1-l1': { best: 4, last: 3, total: 5, attempts: 2, at: 1700000000400, answers: [1, 0, 2, 1, 3] } },
      exercises: { 'ex-1': { done: true, attempts: 3 } },
      assignments: { 'as-1': { checked: [0, 2], done: true, notes: 'Shipped', at: 1700000000500, u: 1700000000600 } },
      final: { score: 34, total: 40, passed: true, at: 1700000000700, attempts: 1 }, sfFinal: null,
      finalPractical: { 'fp-1': [0, 1] }, finalPracticalAt: { 'fp-1': 1700000000800 },
      days: ['2026-11-01', '2026-11-02'], history: [{ t: 1700000000900, text: 'Completed lesson: One' }],
    };
    await old.call('PUT', '/api/progress', { data: legacy });
    const back = (await old.call('GET', '/api/progress')).j?.data ?? {};
    const { courses, ...fde } = back;
    check('IN3-T552: existing FDE progress comes back identical, with only an empty courses key added', JSON.stringify(fde) === JSON.stringify(legacy) && JSON.stringify(courses) === '{}', JSON.stringify(back));
  }


  // ---- IN3-T559: account security: lockout, forgot password, admin reset ----
  {
    const { getStore } = await import('../server/store.js');
    const { createHash } = await import('node:crypto');
    const st = await getStore();
    // Made in the store: the signup rate limit (10 an address) is already used up by the checks above.
    const mk = async (id: string, email: string, name: string, pass: string) => st.createUser({ id, email, name, passwordHash: await bcrypt.hash(pass, 4), googleSub: null, createdAt: Date.now() });
    await mk('u-lou', 'lou@concret.io', 'Lou Lock', 'rightpass1');
    const louId = 'u-lou';
    const lou = new Client();
    check('T559: a learner signs in', (await lou.call('POST', '/api/auth/login', { email: 'lou@concret.io', password: 'rightpass1' })).s === 200);
    const tryLogin = (password: string, email = 'lou@concret.io') => new Client().call('POST', '/api/auth/login', { email, password });
    const wrong4 = [];
    for (let i = 0; i < 4; i++) wrong4.push((await tryLogin('wrongpass1')).s);
    check('T559: four wrong passwords are refused, not locked', wrong4.every((x) => x === 401), wrong4.join());
    const fifth = await tryLogin('wrongpass1');
    check('T559: the fifth wrong password locks the account', fifth.s === 423 && fifth.j?.locked === true && /locked for about 15 more minutes/.test(fifth.j?.error), JSON.stringify(fifth.j));
    check('T559: a locked account refuses the right password too', (await tryLogin('rightpass1')).s === 423);
    await settle();
    check('T559: the learner is emailed about the lock', !!mailTo('lou@concret.io', /locked/));
    check('T559: admins are told in the bell', (await boss.call('GET', '/api/notifications')).j?.notifications?.some((n: { text: string }) => /Lou Lock is locked out/.test(n.text)));
    const listed = (await boss.call('GET', '/api/admin/users')).j?.users?.find((u: { id: string }) => u.id === louId);
    check('T559: the members list shows the lock', listed?.lockedUntil > Date.now() + 14 * 60_000 && listed?.password === true, JSON.stringify(listed));
    check('T559: a learner cannot unlock', (await lou.call('POST', `/api/admin/users/${louId}/unlock`)).s === 403);
    check('T559: an admin unlocks', (await boss.call('POST', `/api/admin/users/${louId}/unlock`)).j?.unlocked === true);
    check('T559: after the unlock the right password works', (await tryLogin('rightpass1')).s === 200);
    clearRateLimits();
    for (let i = 0; i < 4; i++) await tryLogin('wrongpass1');
    check('T559: a right password resets the count', (await tryLogin('rightpass1')).s === 200 && (await tryLogin('wrongpass1')).s === 401);
    clearRateLimits();
    await st.clearLoginFailures(louId);
    await st.recordFailedLogin(louId, 1, Date.now() - 1000);
    check('T559: a lock that has ended lets the right password in', (await tryLogin('rightpass1')).s === 200);

    // Admins are never locked (they keep the rate limit).
    await mk('u-ada', 'ada@concret.io', 'Ada Admin', 'adapass12');
    const adaId = 'u-ada';
    await boss.call('PATCH', `/api/admin/users/${adaId}/role`, { role: 'admin' });
    const adaTries = [];
    for (let i = 0; i < 6; i++) adaTries.push((await tryLogin('wrongpass1', 'ada@concret.io')).s);
    check('T559: an admin is not locked by wrong passwords', adaTries.every((x) => x === 401) && (await tryLogin('adapass12', 'ada@concret.io')).s === 200, adaTries.join());

    clearRateLimits();
    // Forgot password.
    for (let i = 0; i < 5; i++) await tryLogin('wrongpass1');
    const louOld = lou.cookie;
    const known = await new Client().call('POST', '/api/auth/forgot', { email: 'lou@concret.io' });
    const unknown = await new Client().call('POST', '/api/auth/forgot', { email: 'nobody-here@concret.io' });
    check('T559: forgot password answers the same for known and unknown emails', known.s === 200 && unknown.s === 200 && known.j?.message === unknown.j?.message, JSON.stringify([known.j, unknown.j]));
    check('T559: forgot password needs a valid email', (await new Client().call('POST', '/api/auth/forgot', { email: 'nope' })).s === 400);
    await settle();
    const resetMail = mailTo('lou@concret.io', /Reset/);
    const tok = tokenIn(resetMail?.text);
    check('T559: the reset email has a one-time link', tok.length >= 40 && /expires in 1 hour/.test(resetMail?.text ?? ''), resetMail?.text);
    check('T559: no email goes to an unknown address', !mails.some((m) => m.to === 'nobody-here@concret.io'));
    check('T559: a short new password is refused', (await new Client().call('POST', '/api/auth/reset', { token: tok, password: 'short' })).s === 400);
    check('T559: a made up token is refused', (await new Client().call('POST', '/api/auth/reset', { token: 'x'.repeat(43), password: 'newpass123' })).s === 400);
    const viaLink = new Client();
    const done = await viaLink.call('POST', '/api/auth/reset', { token: tok, password: 'newpass123' });
    check('T559: the link sets a new password and signs in', done.s === 200 && done.j?.user?.email === 'lou@concret.io' && (await viaLink.call('GET', '/api/auth/me')).s === 200);
    check('T559: the link works only once', (await new Client().call('POST', '/api/auth/reset', { token: tok, password: 'another123' })).s === 400);
    const stale = new Client(); stale.jar = Object.fromEntries(louOld.split('; ').map((kv) => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]));
    check('T559: sessions from before the reset are signed out', (await stale.call('GET', '/api/auth/me')).s === 401);
    clearRateLimits();
    check('T559: the reset unlocked the account and the old password is gone', (await tryLogin('newpass123')).s === 200 && (await tryLogin('rightpass1')).s === 401);
    await settle();
    check('T559: the learner is told the password changed', !!mailTo('lou@concret.io', /was changed/) && (await viaLink.call('GET', '/api/notifications')).j?.notifications?.some((n: { text: string }) => /password was changed/.test(n.text)));
    const expired = 'E'.repeat(43);
    await st.addResetToken({ hash: createHash('sha256').update(expired).digest('hex'), userId: louId, expiresAt: Date.now() - 1, usedAt: null, createdAt: Date.now() - 3600_000, createdBy: null });
    check('T559: an expired link is refused', (await new Client().call('POST', '/api/auth/reset', { token: expired, password: 'newpass456' })).s === 400);

    // An admin sends a reset link.
    check('T559: a learner cannot send reset links', (await viaLink.call('POST', `/api/admin/users/${louId}/reset`)).s === 403);
    check('T559: an admin cannot send one to an admin', (await boss.call('POST', `/api/admin/users/${adaId}/reset`)).s === 400);
    const sent = await boss.call('POST', `/api/admin/users/${louId}/reset`);
    await settle();
    const adminMail = mailTo('lou@concret.io', /Reset/);
    check('T559: an admin emails a learner a reset link that lasts 24 hours', sent.s === 200 && /an admin/.test(adminMail?.text ?? '') && /24 hours/.test(adminMail?.text ?? '') && tokenIn(adminMail?.text) !== tok, JSON.stringify(sent.j));
    clearRateLimits();
    check('T559: the admin link works', (await new Client().call('POST', '/api/auth/reset', { token: tokenIn(adminMail?.text), password: 'adminset123' })).s === 200 && (await tryLogin('adminset123')).s === 200);
    for (let i = 0; i < 9; i++) await tryLogin('wrongpass1', 'ada@concret.io');
    check('T559: many wrong passwords hit the rate limit', (await tryLogin('adapass12', 'ada@concret.io')).s === 429);
    await new Client().call('POST', '/api/auth/forgot', { email: 'ada@concret.io' });
    await settle();
    await new Client().call('POST', '/api/auth/reset', { token: tokenIn(mailTo('ada@concret.io', /Reset/)?.text), password: 'adanew1234' });
    check('T559: after a reset the rate limit no longer blocks that email', (await tryLogin('adanew1234', 'ada@concret.io')).s === 200);
    check('T559: the activity log records the reset and the lock', ((t) => /sent a password reset link to Lou Lock/.test(t) && /was locked out/.test(t))(JSON.stringify((await boss.call('GET', '/api/admin/activity')).j)));
  }


  // ---- IN3-T560: bell notifications for every role ----
  {
    clearRateLimits();
    const bell = async (c: Client) => ((await c.call('GET', '/api/notifications')).j?.notifications ?? []).map((n: { text: string }) => n.text) as string[];
    const has = (list: string[], re: RegExp) => list.some((t) => re.test(t));
    const ada = new Client();
    check('T560: a second admin signs in', (await ada.call('POST', '/api/auth/login', { email: 'ada@concret.io', password: 'adanew1234' })).s === 200);
    const nia = new Client();
    check('T560: a learner signs up', (await nia.call('POST', '/api/auth/signup', { email: 'nia@concret.io', password: 'niapass123', name: 'Nia Note' })).s === 201);
    const niaId: string = (await nia.call('GET', '/api/auth/me')).j?.user?.id;
    check('T560: a new learner is welcomed in the bell', has(await bell(nia), /Welcome to Concretio Academy\. Start with Onboarding/));
    check('T560: admins hear about the new member, the learner does not', has(await bell(ada), /New member joined: Nia Note/) && !has(await bell(nia), /New member joined/));

    // The manager hears when a report is locked out; another manager does not.
    const mo = new Client();
    await mo.call('POST', '/api/auth/signup', { email: 'mo@concret.io', password: 'mopass1234', name: 'Mo Manager' });
    const moId: string = (await mo.call('GET', '/api/auth/me')).j?.user?.id;
    await boss.call('PATCH', `/api/admin/users/${moId}/role`, { role: 'manager' });
    await boss.call('PATCH', `/api/admin/users/${niaId}/manager`, { managerId: moId });
    for (let i = 0; i < 5; i++) await new Client().call('POST', '/api/auth/login', { email: 'nia@concret.io', password: 'wrongpass1' });
    check('T560: the manager hears that a report is locked out', has(await bell(mo), /Nia Note, who reports to you, is locked out/));
    check('T560: another manager does not', !has(await bell(lea), /Nia Note, who reports to you/));
    await boss.call('POST', `/api/admin/users/${niaId}/unlock`);

    // Admin rights: every other admin hears; the admin who did it does not.
    await boss.call('PATCH', `/api/admin/users/${niaId}/role`, { role: 'admin' });
    check('T560: other admins hear when someone is made admin', has(await bell(ada), /made Nia Note an admin/) && !has(await bell(boss), /made Nia Note an admin/));
    await boss.call('PATCH', `/api/admin/users/${niaId}/status`, { disabled: true, reason: 'Left the company' });
    check('T560: other admins hear when an admin account is disabled', has(await bell(ada), /disabled the admin account of Nia Note/));
    await boss.call('PATCH', `/api/admin/users/${niaId}/status`, { disabled: false });
    await boss.call('PATCH', `/api/admin/users/${niaId}/role`, { role: 'learner' });
    check('T560: other admins hear when admin rights are removed', has(await bell(ada), /removed admin rights from Nia Note \(now Learner\)/));
    { const pwBell = await bell(pw); check('T560: learners never see admin notes', !has(pwBell, /made .* an admin|admin rights|admin account|New member joined/), JSON.stringify(pwBell.filter((t) => /admin/i.test(t)))); }

    // Certificates: the learner hears; the other admins hear about a revoke.
    check('T560: a learner hears that their course certificate is ready', has(await bell(pw), /Your certificate for Expense policy is ready\. Credential ID CIO-/));
    await boss.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: true, reason: 'Issued by mistake' });
    check('T560: other admins hear about a revoke', has(await bell(ada), new RegExp(`revoked the certificate of Pat Password for Expense policy \\(${cid}\\)`)));
    await boss.call('PATCH', `/api/admin/certificates/${cid}`, { revoked: false });

    // Archiving a course: people who started it are told; people who did not are not; other admins are told.
    const courseId: string = (await boss.call('GET', '/api/courses/expense-policy')).j?.course?.id;
    check('T560: the course is archived', (await boss.call('PATCH', `/api/admin/courses/${courseId}/status`, { status: 'archived' })).s === 200);
    check('T560: a learner who started it is told it is no longer offered', has(await bell(pw), /Expense policy is no longer offered/));
    check('T560: a learner who never started it is not', !has(await bell(nia), /no longer offered/));
    check('T560: other admins hear about the archive', has(await bell(ada), /archived the course Expense policy/));
    await boss.call('PATCH', `/api/admin/courses/${courseId}/status`, { status: 'published' });
    const notes = (await nia.call('GET', '/api/notifications')).j?.notifications ?? [];
    check('T560: a notification never carries the person id', notes.length > 0 && notes.every((n: object) => !('userId' in n)));
  }


  // ---- IN3-T561: course due dates and reminders ----
  {
    clearRateLimits();
    const DAY = 86_400_000;
    const dayPlus = (n: number, from = Date.now()) => new Date(from + n * DAY).toISOString().slice(0, 10);
    const sweep = smokeApp.locals.dueSweep as (now?: number) => Promise<number>;
    const bell = async (c: Client) => ((await c.call('GET', '/api/notifications')).j?.notifications ?? []).map((n: { text: string }) => n.text) as string[];
    const count = (list: string[], re: RegExp) => list.filter((t) => re.test(t)).length;
    const nia = new Client();
    await nia.call('POST', '/api/auth/login', { email: 'nia@concret.io', password: 'niapass123' });
    const mo = new Client();
    await mo.call('POST', '/api/auth/login', { email: 'mo@concret.io', password: 'mopass1234' });
    const niaId: string = (await nia.call('GET', '/api/auth/me')).j?.user?.id;
    const moId: string = (await mo.call('GET', '/api/auth/me')).j?.user?.id;
    const patUser: string = (await pw.call('GET', '/api/auth/me')).j?.user?.id;
    const courseId: string = (await boss.call('GET', '/api/courses/expense-policy')).j?.course?.id;
    const due5 = dayPlus(5);
    const set = (c: Client, body: object) => c.call('POST', '/api/due', { courseId, ...body });

    // Who may set what.
    check('T561: a learner cannot set due dates', (await set(nia, { due: due5, target: { kind: 'user', id: niaId } })).s === 403);
    check('T561: a manager cannot set one for someone outside the team', (await set(mo, { due: due5, target: { kind: 'user', id: patUser } })).s === 403);
    check('T561: a manager cannot set one for another team', (await set(mo, { due: due5, target: { kind: 'team', managerId: 'someone-else' } })).s === 403);
    check('T561: a manager cannot set one for everyone', (await set(mo, { due: due5, target: { kind: 'all' } })).s === 403);
    check('T561: a past date is refused', (await set(mo, { due: dayPlus(-1), target: { kind: 'user', id: niaId } })).s === 400);
    check('T561: a date more than 2 years ahead is refused', (await set(mo, { due: dayPlus(800), target: { kind: 'user', id: niaId } })).s === 400);
    check('T561: a nonsense date is refused', (await set(mo, { due: '2027-02-30', target: { kind: 'user', id: niaId } })).s === 400);
    check('T561: an unknown course is refused', (await mo.call('POST', '/api/due', { courseId: 'nope', due: due5, target: { kind: 'user', id: niaId } })).s === 400);
    const r1 = await set(mo, { due: due5, target: { kind: 'user', id: niaId } });
    check('T561: a manager sets a date for a direct report', r1.s === 200 && r1.j?.count === 1, JSON.stringify(r1.j));
    check('T561: the learner is told in the bell', count(await bell(nia), /Mo Manager set a due date: finish Expense policy by/) === 1);
    const mine = (await nia.call('GET', '/api/due/mine')).j?.due ?? [];
    check('T561: the learner sees their own due date', mine.length === 1 && mine[0].due === due5 && mine[0].slug === 'expense-policy' && mine[0].done === false, JSON.stringify(mine));
    check('T561: a learner cannot list everyone\'s due dates', (await nia.call('GET', '/api/due')).s === 403);
    const team = (await mo.call('GET', '/api/due')).j?.due ?? [];
    check('T561: a manager lists only their reports', team.length >= 1 && team.every((d: { name: string }) => d.name === 'Nia Note'), JSON.stringify(team));

    // The admin sets one for a person who already finished: no reminders for them.
    check('T561: the admin sets a date for anyone', (await set(boss, { due: dayPlus(3), target: { kind: 'user', id: patUser } })).s === 200);
    const all = (await boss.call('GET', '/api/due')).j?.due ?? [];
    check('T561: the admin list shows who has finished', all.some((d: { name: string; done: boolean }) => d.name === 'Pat Password' && d.done) && all.some((d: { name: string; done: boolean }) => d.name === 'Nia Note' && !d.done), JSON.stringify(all));

    // Reminders: 7 days before, 1 day before, once overdue; each once.
    const now = Date.now();
    await sweep(now);
    check('T561: the 7 day reminder reaches the bell', count(await bell(nia), /^Reminder: Expense policy is due on .*within a week/) === 1);
    await settle();
    check('T561: the 7 day reminder is emailed', !!mailTo('nia@concret.io', /^Due soon: Expense policy$/));
    check('T561: a finished course gets no reminder', count(await bell(pw), /^Reminder: Expense policy/) === 0);
    await sweep(now);
    check('T561: a second sweep sends nothing new', count(await bell(nia), /^Reminder: Expense policy is due on/) === 1);
    await set(mo, { due: due5, target: { kind: 'team', managerId: moId } });
    await sweep(now);
    check('T561: setting the same date again does not repeat a reminder', count(await bell(nia), /^Reminder: Expense policy is due on/) === 1);
    await sweep(now + 4 * DAY);
    check('T561: the 1 day reminder says tomorrow', count(await bell(nia), /^Reminder: Expense policy is due tomorrow/) === 1);
    await sweep(now + 6 * DAY);
    await sweep(now + 7 * DAY);
    check('T561: the overdue note goes out once', count(await bell(nia), /^Expense policy was due on .* and is not finished yet/) === 1);
    check('T561: the manager hears once when a report is overdue', count(await bell(mo), /Nia Note, who reports to you, has not finished Expense policy/) === 1);
    await settle();
    check('T561: the overdue email goes out', !!mailTo('nia@concret.io', /^Overdue: Expense policy$/));

    // A new date starts the reminders over; removing the date tells the learner.
    await set(boss, { due: dayPlus(2), target: { kind: 'user', id: niaId } });
    await sweep(now);
    check('T561: a new date starts reminders over', count(await bell(nia), /^Reminder: Expense policy is due on/) === 2);
    const gone = await set(boss, { due: null, target: { kind: 'team', managerId: moId } });
    check('T561: removing a team date counts the people', gone.s === 200 && gone.j?.count === 1, JSON.stringify(gone.j));
    check('T561: the learner is told the date was removed', count(await bell(nia), /removed the due date for Expense policy/) === 1);
    check('T561: no date left for the learner', ((await nia.call('GET', '/api/due/mine')).j?.due ?? []).length === 0);
    await set(boss, { due: null, target: { kind: 'user', id: patUser } });
  }

  // ---- Assigning courses to chosen people (Zoho Learn: enrolling) ----
  {
    clearRateLimits();
    const DAY = 86_400_000;
    const dayPlus = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
    const bell = async (c: Client) => ((await c.call('GET', '/api/notifications')).j?.notifications ?? []).map((n: { text: string }) => n.text) as string[];
    const has = (list: string[], re: RegExp) => list.some((t) => re.test(t));
    const slugs = async (c: Client) => ((await c.call('GET', '/api/courses')).j?.courses ?? []) as { slug: string; assigned?: boolean; open?: boolean; access?: string; members?: number }[];
    const nia = new Client(); await nia.call('POST', '/api/auth/login', { email: 'nia@concret.io', password: 'niapass123' });
    const mo = new Client(); await mo.call('POST', '/api/auth/login', { email: 'mo@concret.io', password: 'mopass1234' });
    const niaId: string = (await nia.call('GET', '/api/auth/me')).j?.user?.id;
    const moId: string = (await mo.call('GET', '/api/auth/me')).j?.user?.id;
    const patId: string = (await pw.call('GET', '/api/auth/me')).j?.user?.id;

    // A draft made for assigned people only, with Nia on its list before it is published.
    const made = await boss.call('POST', '/api/admin/courses', { title: 'Client NDA basics', summary: 'What you may share.', body: { lessons: [{ title: 'The rules', body: 'Never share client code.' }], quiz: [{ q: 'Share client code?', options: ['No', 'Yes'], answer: 0 }], passMark: 100 } });
    const cid: string = made.j?.course?.id;
    const members = (path = '') => `/api/admin/courses/${cid}/members${path}`;
    check('assign: the removed FDE Program cannot be assigned or restricted', (await boss.call('PATCH', '/api/admin/courses/fde/access', { access: 'assigned' })).s === 404);
    check('assign: an unknown access value is refused', (await boss.call('PATCH', `/api/admin/courses/${cid}/access`, { access: 'secret' })).s === 400);
    check('assign: the admin restricts the course to assigned people', (await boss.call('PATCH', `/api/admin/courses/${cid}/access`, { access: 'assigned' })).j?.course?.access === 'assigned');
    check('assign: a learner cannot assign courses', (await nia.call('POST', members(), { target: { kind: 'user', id: niaId } })).s === 403);
    check('assign: a manager cannot assign courses', (await mo.call('POST', members(), { target: { kind: 'user', id: niaId } })).s === 403);
    check('assign: a learner cannot read the list', (await nia.call('GET', members())).s === 403);
    check('assign: an unknown person is refused', (await boss.call('POST', members(), { target: { kind: 'users', ids: [niaId, 'nobody'] } })).s === 404);
    check('assign: a target is required', (await boss.call('POST', members(), {})).s === 400);
    const a1 = await boss.call('POST', members(), { target: { kind: 'users', ids: [niaId] } });
    check('assign: the admin assigns a draft to one person', a1.s === 200 && a1.j?.added === 1, JSON.stringify(a1.j));
    check('assign: nobody hears about a draft', !has(await bell(nia), /Client NDA basics/));
    check('assign: an assigned draft stays hidden from the learner', !(await slugs(nia)).some((c) => c.slug === 'client-nda-basics'));
    await boss.call('PATCH', `/api/admin/courses/${cid}/status`, { status: 'published' });
    check('assign: on publish the assigned person hears it was assigned', has(await bell(nia), /^Boss assigned you Client NDA basics\.$/));
    await settle();
    check('assign: and gets an email', !!mailTo('nia@concret.io', /^New course for you: Client NDA basics$/));
    { const cb = made.j?.course?.body;
      const edit = (title: string) => boss.call('PUT', `/api/admin/courses/${cid}`, { title: 'Client NDA basics', summary: 'What you may share.', body: { ...cb, lessons: [...cb.lessons, { title, body: 'Ask first.' }] } });
      check('update: saving a published course with new content works', (await edit('Extra rules')).s === 200);
      await settle();
      const u = mailTo('nia@concret.io', /^Updated: Client NDA basics$/);
      check('update: an assigned person is emailed what changed', !!u && /Extra rules/.test(u.text), u?.text);
      check('update: and gets a notification', has(await bell(nia), /Client NDA basics was updated/));
      check('update: people not assigned and the editor are not emailed', !mailTo('pat@concret.io', /^Updated: Client NDA basics$/) && !mailTo('boss@concret.io', /^Updated: Client NDA basics$/));
      const before = mails.length;
      await edit('Another rule'); await settle();
      check('update: a second save within the hour sends nothing more', mails.length === before); }
    check('assign: people not on the list hear nothing', !has(await bell(pw), /Client NDA basics/));

    // Who sees it.
    const niaCards = await slugs(nia);
    check('assign: the assigned learner sees it, marked assigned', niaCards.some((c) => c.slug === 'client-nda-basics' && c.assigned === true && c.open === true), JSON.stringify(niaCards));
    check('assign: another learner does not', !(await slugs(pw)).some((c) => c.slug === 'client-nda-basics'));
    check('assign: and cannot open it by link', (await pw.call('GET', '/api/courses/client-nda-basics')).s === 404);
    check('assign: or take its quiz', (await pw.call('POST', '/api/courses/client-nda-basics/quiz', { answers: [0] })).s === 404);
    check('assign: or claim its certificate', (await pw.call('POST', '/api/courses/client-nda-basics/certificate')).s === 404);
    check('assign: the assigned learner opens it', (await nia.call('GET', '/api/courses/client-nda-basics')).s === 200);
    check('assign: the assigned learner takes the quiz', (await nia.call('POST', '/api/courses/client-nda-basics/quiz', { answers: [0] })).j?.passed === true);
    const moCards = await slugs(mo);
    check('assign: the manager of the learner gets it for team views, not to take', moCards.some((c) => c.slug === 'client-nda-basics' && c.open === false), JSON.stringify(moCards.map((c) => [c.slug, c.open])));
    check('assign: the manager cannot open it', (await mo.call('GET', '/api/courses/client-nda-basics')).s === 404);
    check('assign: the admin sees how many people it is assigned to', (await slugs(boss)).find((c) => c.slug === 'client-nda-basics')?.members === 1);

    // Assigning again, a team with a due date, and due dates by others.
    const again = await boss.call('POST', members(), { target: { kind: 'user', id: niaId } });
    check('assign: assigning the same person twice adds nobody', again.j?.added === 0 && again.j?.already === 1, JSON.stringify(again.j));
    check('assign: a past due date is refused', (await boss.call('POST', members(), { target: { kind: 'team', managerId: moId }, due: dayPlus(-1) })).s === 400);
    const withDue = await boss.call('POST', members(), { target: { kind: 'team', managerId: moId }, due: dayPlus(10) });
    check('assign: a team with a due date', withDue.s === 200, JSON.stringify(withDue.j));
    const list = (await boss.call('GET', members())).j?.members ?? [];
    // Nia passed the quiz but has not marked the lesson read: started, not finished.
    check('assign: the list shows the person, the date and where they are', list.length === 1 && list[0].name === 'Nia Note' && list[0].due === dayPlus(10) && list[0].started === true && list[0].done === false && list[0].by === 'Boss', JSON.stringify(list));
    check('assign: an already assigned person hears about the new date', has(await bell(nia), /Boss set a due date: finish Client NDA basics by/));
    check('assign: a due date for someone not on the list is refused', (await boss.call('POST', '/api/due', { courseId: cid, due: dayPlus(5), target: { kind: 'user', id: patId } })).s === 400);
    check('assign: a manager may date a report who is on the list', (await mo.call('POST', '/api/due', { courseId: cid, due: dayPlus(6), target: { kind: 'user', id: niaId } })).s === 200);

    // Taking someone off the list.
    check('assign: removing someone not on the list says so', (await boss.call('DELETE', members(`/${patId}`))).s === 404);
    check('assign: the admin takes the learner off', (await boss.call('DELETE', members(`/${niaId}`))).s === 200);
    check('assign: the course leaves the learner\'s catalog', !(await slugs(nia)).some((c) => c.slug === 'client-nda-basics'));
    check('assign: the learner is told and keeps progress', has(await bell(nia), /Client NDA basics is no longer assigned to you.*progress and any certificate are kept/));
    check('assign: their due date goes too', !((await nia.call('GET', '/api/due/mine')).j?.due ?? []).some((d: { slug: string }) => d.slug === 'client-nda-basics'));
    check('assign: the activity log records it', ((t) => /assigned Client NDA basics to Nia Note/.test(t) && /took Nia Note off Client NDA basics/.test(t))(JSON.stringify((await boss.call('GET', '/api/admin/activity')).j)));

    // Restricting a course people already take keeps them on it.
    const exp: string = (await boss.call('GET', '/api/courses/expense-policy')).j?.course?.id;
    const r = await boss.call('PATCH', `/api/admin/courses/${exp}/access`, { access: 'assigned' });
    check('assign: restricting a live course keeps the people who started it', r.s === 200 && r.j?.kept >= 1, JSON.stringify(r.j));
    check('assign: so Pat still has Expense policy', (await slugs(pw)).some((c) => c.slug === 'expense-policy' && c.assigned === true));
    check('assign: someone who never started it loses it', !(await slugs(lea)).some((c) => c.slug === 'expense-policy'));
    await boss.call('PATCH', `/api/admin/courses/${exp}/access`, { access: 'everyone' });
    check('assign: opening it again gives it back to everyone', (await slugs(lea)).some((c) => c.slug === 'expense-policy'));

    // ---- Groups: people across managers, as a target for assigning and due dates ----
    check('groups: a learner cannot list groups', (await nia.call('GET', '/api/admin/groups')).s === 403);
    check('groups: a manager cannot create one', (await mo.call('POST', '/api/admin/groups', { name: 'Sales' })).s === 403);
    check('groups: a name is required', (await boss.call('POST', '/api/admin/groups', { name: ' ' })).s === 400);
    const g1 = await boss.call('POST', '/api/admin/groups', { name: 'Salesforce  team', description: 'Everyone on Salesforce work' });
    const gid: string = g1.j?.group?.id;
    check('groups: the admin creates a group, spaces tidied', g1.s === 201 && g1.j?.group?.name === 'Salesforce team', JSON.stringify(g1.j));
    check('groups: the same name twice is refused, any case', (await boss.call('POST', '/api/admin/groups', { name: 'salesforce TEAM' })).s === 409);
    check('groups: an unknown person is refused', (await boss.call('POST', `/api/admin/groups/${gid}/members`, { userIds: ['nobody'] })).s === 404);
    const add = await boss.call('POST', `/api/admin/groups/${gid}/members`, { userIds: [niaId, patId, niaId] });
    check('groups: people from two managers join one group', add.s === 200 && add.j?.added === 2, JSON.stringify(add.j));
    check('groups: adding them again adds nobody', (await boss.call('POST', `/api/admin/groups/${gid}/members`, { userIds: [patId] })).j?.added === 0);
    const listed = ((await boss.call('GET', '/api/admin/groups')).j?.groups ?? []).find((g: { id: string }) => g.id === gid);
    check('groups: the list carries the members', listed?.memberIds?.length === 2 && listed.description === 'Everyone on Salesforce work', JSON.stringify(listed));
    check('groups: rename', (await boss.call('PATCH', `/api/admin/groups/${gid}`, { name: 'SF team' })).s === 200 && ((await boss.call('GET', '/api/admin/groups')).j?.groups ?? []).some((g: { name: string }) => g.name === 'SF team'));
    const empty = (await boss.call('POST', '/api/admin/groups', { name: 'Empty group' })).j?.group?.id;
    check('groups: assigning to an empty group says so', (await boss.call('POST', members(), { target: { kind: 'group', groupId: empty } })).j?.error === 'Nobody to assign: this group has no members yet');
    const ag = await boss.call('POST', members(), { target: { kind: 'group', groupId: gid }, due: dayPlus(9) });
    check('groups: the admin assigns a course to a group', ag.s === 200 && ag.j?.added === 2, JSON.stringify(ag.j));
    check('groups: every member now sees it', (await slugs(pw)).some((c) => c.slug === 'client-nda-basics') && (await slugs(nia)).some((c) => c.slug === 'client-nda-basics'));
    check('groups: the activity log names the group', /assigned Client NDA basics to the group SF team \(2 new, due/.test(JSON.stringify((await boss.call('GET', '/api/admin/activity')).j)));
    check('groups: a due date for a group', (await boss.call('POST', '/api/due', { courseId: cid, due: dayPlus(4), target: { kind: 'group', groupId: gid } })).j?.count === 2);
    check('groups: a manager cannot pick a group', (await mo.call('POST', '/api/due', { courseId: cid, due: dayPlus(4), target: { kind: 'group', groupId: gid } })).s === 403);
    check('groups: an unknown group is refused', (await boss.call('POST', members(), { target: { kind: 'group', groupId: 'nope' } })).s === 404);
    check('groups: take one person out', (await boss.call('DELETE', `/api/admin/groups/${gid}/members/${patId}`)).s === 200 && (await boss.call('DELETE', `/api/admin/groups/${gid}/members/${patId}`)).s === 404);
    check('groups: delete a group; the course list stays', (await boss.call('DELETE', `/api/admin/groups/${gid}`)).s === 200 && (await slugs(pw)).some((c) => c.slug === 'client-nda-basics'));
    await boss.call('DELETE', `/api/admin/groups/${empty}`);
    check('groups: deleted groups are gone', ((await boss.call('GET', '/api/admin/groups')).j?.groups ?? []).length === 0);

    // ---- Search over courses made by admins, limited to what the person may open ----
    {
      const found = async (c: Client) => ((await c.call('GET', '/api/search/courses')).j?.courses ?? []) as { slug: string; status: string; lessons: { title: string; text: string }[] }[];
      const niaS = await found(nia), leaS = await found(lea), bossS = await found(boss);
      check('search: an assigned learner finds the assigned course and its lesson text', niaS.some((c) => c.slug === 'client-nda-basics' && c.lessons[0]?.text.includes('Never share client code')), JSON.stringify(niaS.map((c) => c.slug)));
      check('search: someone not assigned does not', !leaS.some((c) => c.slug === 'client-nda-basics'));
      check('search: open courses are found by everyone', leaS.some((c) => c.slug === 'expense-policy'));
      check('search: admins also find drafts', (await boss.call('POST', '/api/admin/courses', { title: 'Draft for search', body: { lessons: [] } })).s === 201 && (await found(boss)).some((c) => c.slug === 'draft-for-search' && c.status === 'draft') && !(await found(nia)).some((c) => c.slug === 'draft-for-search'));
      check('search: never carries quiz answers', !JSON.stringify(bossS).includes('"answer"'));
      check('search: needs sign in', (await fetch(`${base}/api/search/courses`)).status === 401);
    }

    // ---- Lesson media: upload by signed link, read only by people who may open the course ----
    {
      const st = (await boss.call('GET', '/api/admin/media/status')).j;
      check('media: storage reports enabled to admins', st?.enabled === true && st?.max?.video === 500 * 1024 * 1024, JSON.stringify(st));
      check('media: a learner cannot see the storage status', (await nia.call('GET', '/api/admin/media/status')).s === 403);
      const up = (body: object) => boss.call('POST', `/api/admin/courses/${cid}/media`, body);
      check('media: a learner cannot upload', (await nia.call('POST', `/api/admin/courses/${cid}/media`, { name: 'a.png', type: 'image/png', size: 10 })).s === 403);
      check('media: an SVG is refused', (await up({ name: 'x.svg', type: 'image/svg+xml', size: 100 })).s === 400);
      check('media: an image over 10 MB is refused', /most is 10 MB/.test((await up({ name: 'big.png', type: 'image/png', size: 11 * 1024 * 1024 })).j?.error ?? ''));
      check('media: an empty file is refused', (await up({ name: 'e.pdf', type: 'application/pdf', size: 0 })).s === 400);
      check('media: an unknown course is refused', (await boss.call('POST', '/api/admin/courses/nope/media', { name: 'a.png', type: 'image/png', size: 10 })).s === 404);
      const v = await up({ name: 'Intro to NDAs.mp4', type: 'video/mp4', size: 4_000_000 });
      const vid: string = v.j?.media?.id;
      check('media: an upload gets a signed link for its own key', v.s === 201 && /^https:\/\/bucket\.test\/put\/courses%2F/.test(v.j?.uploadUrl) && v.j?.media?.status === 'pending', JSON.stringify(v.j));
      check('media: done before the file arrived is refused', (await boss.call('POST', `/api/admin/media/${vid}/complete`)).s === 400);
      const key = decodeURIComponent(/put\/([^?]+)/.exec(v.j.uploadUrl)![1]!);
      check('media: the key keeps a safe file name', /^courses\/[\w-]+\/[\w-]+\/Intro-to-NDAs\.mp4$/.test(key), key);
      bucket.set(key, 3_900_000);
      const done = await boss.call('POST', `/api/admin/media/${vid}/complete`);
      check('media: done after it arrived marks it ready with the real size', done.j?.media?.status === 'ready' && done.j?.media?.size === 3_900_000, JSON.stringify(done.j));
      // A file larger than allowed that still reaches the bucket is removed.
      const big = await up({ name: 'big.png', type: 'image/png', size: 1000 });
      const bigKey = decodeURIComponent(/put\/([^?]+)/.exec(big.j.uploadUrl)![1]!);
      bucket.set(bigKey, 20 * 1024 * 1024);
      check('media: an oversized arrival is refused and removed', (await boss.call('POST', `/api/admin/media/${big.j.media.id}/complete`)).s === 400 && !bucket.has(bigKey));
      const doc = await up({ name: 'NDA template.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 5000 });
      bucket.set(decodeURIComponent(/put\/([^?]+)/.exec(doc.j.uploadUrl)![1]!), 5000);
      await boss.call('POST', `/api/admin/media/${doc.j.media.id}/complete`);

      // Reading: the course is assigned to the SF group members (Nia, Pat after the group step). Lea is not on it.
      const read = async (c: Client, id: string) => { const r = await fetch(`${base}/api/media/${id}`, { headers: { Cookie: c.cookie }, redirect: 'manual' }); return { s: r.status, loc: r.headers.get('location') ?? '' }; };
      const nr = await read(nia, vid);
      check('media: someone on the course is sent to a signed read link', nr.s === 302 && nr.loc.startsWith('https://bucket.test/get/'), JSON.stringify(nr));
      check('media: a document is offered as a download with its name', (await read(nia, doc.j.media.id)).loc.includes('download=NDA%20template.docx'));
      // A PDF is read inside the lesson: its line says !pdf, and ?view=1 asks for an inline link (no download name).
      const pdf = await up({ name: 'Handbook.pdf', type: 'application/pdf', size: 8000 });
      bucket.set(decodeURIComponent(/put\/([^?]+)/.exec(pdf.j.uploadUrl)![1]!), 8000);
      await boss.call('POST', `/api/admin/media/${pdf.j.media.id}/complete`);
      const viewPdf = await fetch(`${base}/api/media/${pdf.j.media.id}?view=1`, { headers: { Cookie: nia.cookie }, redirect: 'manual' });
      check('pdf: the lesson viewer gets an inline link, a plain read still downloads with the name', viewPdf.status === 302 && !(viewPdf.headers.get('location') ?? '').includes('download=') && (await read(nia, pdf.j.media.id)).loc.includes('download=Handbook.pdf'));
      check('pdf: ?view=1 does not turn other documents inline', (await fetch(`${base}/api/media/${doc.j.media.id}?view=1`, { headers: { Cookie: nia.cookie }, redirect: 'manual' })).headers.get('location')?.includes('download=') === true);
      const { mediaMarkup, MEDIA_LINE } = await import('../shared/media');
      check('pdf: a PDF upload is written as a !pdf line, other documents as !file, pictures as plain images', mediaMarkup({ id: 'x1', kind: 'file', name: 'Hand book.pdf', type: 'application/pdf' }) === '!pdf[Hand book](media:x1)' && mediaMarkup({ id: 'x2', kind: 'file', name: 'a.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) === '!file[a](media:x2)' && mediaMarkup({ id: 'x3', kind: 'image', name: 'p.png', type: 'image/png' }) === '![p](media:x3)' && !!MEDIA_LINE.exec('!pdf[Hand book](media:x1)'));
      await boss.call('DELETE', `/api/admin/media/${pdf.j.media.id}`); // keep the later library and storage counts as they were
      check('media: someone not on the course gets not found', (await read(lea, vid)).s === 404);
      check('media: signed out gets nothing', (await fetch(`${base}/api/media/${vid}`, { redirect: 'manual' })).status === 401);
      check('media: a pending upload cannot be read', (await read(boss, big.j.media.id)).s === 404);

      // The library knows which files a lesson uses, and will not delete one in use.
      const course = (await boss.call('GET', `/api/courses/client-nda-basics`)).j?.course;
      await boss.call('PUT', `/api/admin/courses/${cid}`, { title: course.title, summary: course.summary, body: { ...course.body, lessons: [{ ...course.body.lessons[0], body: `Watch this first.

!video[Intro to NDAs](media:${vid})` }] } });
      const lib = (await boss.call('GET', `/api/admin/courses/${cid}/media`)).j?.media ?? [];
      check('media: the library lists ready files and which are in use', lib.length === 2 && lib.find((m: { id: string }) => m.id === vid)?.used === true && lib.find((m: { id: string }) => m.id === doc.j.media.id)?.used === false, JSON.stringify(lib));
      check('media: a file in use cannot be deleted', /Lesson 1 still shows this file/.test((await boss.call('DELETE', `/api/admin/media/${vid}`)).j?.error ?? ''));
      check('media: an unused file is deleted from storage too', (await boss.call('DELETE', `/api/admin/media/${doc.j.media.id}`)).s === 200 && bucket.size === 1);

      // Cover picture: an image of this course, set by an admin, shown on its card, kept while it is the cover.
      const img = await up({ name: 'cover.png', type: 'image/png', size: 2000 });
      bucket.set(decodeURIComponent(/put\/([^?]+)/.exec(img.j.uploadUrl)![1]!), 2000);
      await boss.call('POST', `/api/admin/media/${img.j.media.id}/complete`);
      const cover = (c: Client, mediaId: string | null) => c.call('PUT', `/api/admin/courses/${cid}/cover`, { mediaId });
      const cardOf = async () => ((await boss.call('GET', '/api/courses')).j?.courses ?? []).find((c: { id: string }) => c.id === cid);
      check('cover: a learner cannot set a cover', (await cover(nia, img.j.media.id)).s === 403);
      check('cover: a video cannot be the cover', /must be a picture/.test((await cover(boss, vid)).j?.error ?? ''));
      check('cover: a file that is not in this course is refused', (await cover(boss, 'nope')).s === 400);
      const setCover = await cover(boss, img.j.media.id);
      const withCover = await cardOf();
      check('cover: the admin sets it and the card shows it with the author', setCover.s === 200 && withCover?.cover === `/api/media/${img.j.media.id}` && typeof withCover?.author === 'string', JSON.stringify(withCover));
      check('cover: a learner on the course can load the cover', (await read(nia, img.j.media.id)).s === 302);
      check('cover: the cover cannot be deleted while it is the cover', /course cover/.test((await boss.call('DELETE', `/api/admin/media/${img.j.media.id}`)).j?.error ?? ''));
      check('cover: removing it leaves the plain card', (await cover(boss, null)).s === 200 && (await cardOf())?.cover === null);
      await boss.call('DELETE', `/api/admin/media/${img.j.media.id}`);
    }

    // ---- Deleting a course: admins only, typed title to confirm; files, assignments and due dates go, certificates stay ----
    {
      const del = (c: Client, id: string, confirm?: string) => c.call('DELETE', `/api/admin/courses/${id}`, confirm === undefined ? {} : { confirm });
      check('delete: the removed FDE Program id is not found', (await del(boss, 'fde', 'FDE Program')).s === 404);
      check('delete: a learner cannot delete a course', (await del(nia, cid, 'Client NDA basics')).s === 403);
      check('delete: a manager cannot delete a course', (await del(mo, cid, 'Client NDA basics')).s === 403);
      check('delete: an unknown course is not found', (await del(boss, 'nope', 'x')).s === 404);
      check('delete: the title must be typed exactly', (await del(boss, cid)).s === 400 && (await del(boss, cid, 'client nda basics')).s === 400);
      check('delete: nothing was removed by a refused delete', (await boss.call('GET', '/api/courses/client-nda-basics')).s === 200 && bucket.size === 1);
      await boss.call('POST', members(), { target: { kind: 'users', ids: [niaId] } });
      await boss.call('POST', '/api/due', { courseId: cid, due: dayPlus(9), target: { kind: 'user', id: niaId } });
      const fileId: string = ((await boss.call('GET', `/api/admin/courses/${cid}/media`)).j?.media ?? [])[0]?.id ?? 'none';
      const gone = await del(boss, cid, '  Client NDA basics ');
      check('delete: the admin deletes the course and its files', gone.s === 200 && gone.j?.files === 1 && bucket.size === 0, JSON.stringify(gone.j));
      check('delete: the course is gone for everyone', (await boss.call('GET', '/api/courses/client-nda-basics')).s === 404 && (await nia.call('GET', '/api/courses/client-nda-basics')).s === 404 && !(await slugs(boss)).some((c) => c.slug === 'client-nda-basics'));
      check('delete: its assignments and due dates are gone', (await boss.call('GET', members())).s === 404 && !((await nia.call('GET', '/api/due/mine')).j?.due ?? []).some((d: { slug: string }) => d.slug === 'client-nda-basics'));
      check('delete: its files cannot be read any more', (await fetch(`${base}/api/media/${fileId}`, { redirect: 'manual', headers: { Cookie: boss.cookie } })).status === 404);
      check('delete: the same slug can be used again', (await boss.call('POST', '/api/admin/courses', { title: 'Client NDA basics', summary: '', body: { lessons: [], quiz: [] } })).j?.course?.slug === 'client-nda-basics');
      check('delete: the activity log records it', ((await boss.call('GET', '/api/admin/activity')).j?.activity ?? []).some((x: { text: string }) => /deleted the course Client NDA basics and its 1 file/.test(x.text)));

      // A certificate earned on a course that is later deleted stays valid and listed.
      const made = await boss.call('POST', '/api/admin/courses', { title: 'Short lived', summary: '', body: { lessons: [{ title: 'Only lesson', body: 'Read me.' }], quiz: [] } });
      const sid: string = made.j?.course?.id; const lid: string = made.j?.course?.body?.lessons?.[0]?.id;
      await boss.call('PATCH', `/api/admin/courses/${sid}/status`, { status: 'published' });
      const pd = (await pw.call('GET', '/api/progress')).j?.data;
      await pw.call('PUT', '/api/progress', { data: { ...pd, courses: { ...pd.courses, [sid]: { lessons: { [lid]: Date.now() } } } } });
      const cert = await pw.call('POST', '/api/courses/short-lived/certificate', {});
      const certId: string = cert.j?.certificate?.id ?? '';
      check('delete: setup, a certificate is earned', cert.s === 201 && !!certId, JSON.stringify(cert.j));
      check('delete: a published course can be deleted', (await del(boss, sid, 'Short lived')).s === 200);
      check('delete: people who started it are told and keep their certificate', (await bell(pw)).some((t) => /Short lived was removed\. Any certificate you earned for it is kept/.test(t)));
      const v = await new Client().call('GET', `/api/verify/${certId}`);
      check('delete: the certificate still verifies with the course title', v.s === 200 && v.j?.certificate?.status === 'valid' && v.j?.certificate?.course === 'Short lived', JSON.stringify(v.j));
      check('delete: the learner still lists the certificate', (await pw.call('GET', '/api/certificates/mine')).j?.certificates?.some((c: { id: string; slug: string | null }) => c.id === certId && c.slug === null), JSON.stringify((await pw.call('GET', '/api/certificates/mine')).j));
    }
  }

  // ---- Shared modules: written once, used by any course ----
  const pubA = { title: 'Mods A', summary: 'Owns the first copy.', body: { lessons: [
    { id: 'a-own', title: 'Intro to A', body: 'Only in A.' },
    { id: 'x1', title: 'Shared reading', body: 'Read me.', section: 'Basics' },
    { id: 'x2', title: 'Shared homework', body: 'Hand in.', kind: 'assignment', section: 'Basics' },
  ], quiz: [], passMark: 70 } };
  const ca = (await boss.call('POST', '/api/admin/courses', pubA)).j?.course;
  const list1 = (await boss.call('GET', '/api/admin/modules')).j?.modules ?? [];
  const secM = list1.find((m: { title: string; moduleId: string | null }) => m.title === 'Basics' && !m.moduleId);
  check('modules: a named section of a course can be reused', !!secM && secM.steps === 2 && secM.assignments === 1 && secM.courses[0]?.title === 'Mods A', JSON.stringify(list1));
  check('modules: a loose step is not offered', !list1.some((m: { title: string }) => m.title === 'Intro to A'));
  check('modules: only an admin lists them', (await lea.call('GET', '/api/admin/modules')).s === 403 && (await lea.call('POST', '/api/admin/modules/take', {})).s === 403);
  const took = (await boss.call('POST', '/api/admin/modules/take', { courseId: ca?.id, firstId: secM?.firstId })).j?.module;
  check('modules: taking a section makes it a shared module with the same step ids', !!took?.id && took.lessons.map((l: { id: string }) => l.id).join() === 'x1,x2' && took.lessons.every((l: { moduleId: string; section: string }) => l.moduleId === took.id && l.section === 'Basics'), JSON.stringify(took));
  const aNow = (await boss.call('GET', `/api/admin/courses/${ca?.id}`)).j?.course ?? (await boss.call('GET', '/api/courses/mods-a')).j?.course;
  check('modules: the course it came from is unchanged', aNow?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'a-own,x1,x2' && aNow?.body?.lessons?.[1]?.section === 'Basics', JSON.stringify(aNow?.body?.lessons));
  const list2 = (await boss.call('GET', '/api/admin/modules')).j?.modules ?? [];
  check('modules: it is listed once as shared, with the course using it', list2.filter((m: { title: string }) => m.title === 'Basics').length === 1 && list2.find((m: { moduleId: string }) => m.moduleId === took?.id)?.courses?.length === 1);
  const pubB = { title: 'Mods B', summary: 'Reuses a module.', body: { lessons: [{ id: 'b-own', title: 'Intro to B', body: 'Only in B.' }, ...took.lessons], quiz: [], passMark: 70 } };
  const cb = (await boss.call('POST', '/api/admin/courses', pubB)).j?.course;
  const bGot = (await boss.call('GET', '/api/courses/mods-b')).j?.course;
  check('modules: another course shows the same steps, grouped under the module', bGot?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'b-own,x1,x2' && bGot.body.lessons[2].section === 'Basics', JSON.stringify(bGot?.body?.lessons));
  check('modules: it now lists both courses', (await boss.call('GET', '/api/admin/modules')).j?.modules?.find((m: { moduleId: string }) => m.moduleId === took?.id)?.courses?.length === 2);
  const editedB = { ...pubB, body: { ...pubB.body, lessons: pubB.body.lessons.map((l: { id: string; title: string }) => (l.id === 'x1' ? { ...l, title: 'Shared reading, updated' } : l)) } };
  check('modules: saving a course writes a changed shared step through', (await boss.call('PUT', `/api/admin/courses/${cb?.id}`, editedB)).s === 200);
  check('modules: the other course shows the change', (await boss.call('GET', '/api/courses/mods-a')).j?.course?.body?.lessons?.find((l: { id: string }) => l.id === 'x1')?.title === 'Shared reading, updated');
  const split = { ...pubB, body: { ...pubB.body, lessons: [took.lessons[0], pubB.body.lessons[0], took.lessons[1]] } };
  check('modules: a shared module cannot be split', /cannot be split or used twice/.test((await boss.call('PUT', `/api/admin/courses/${cb?.id}`, split)).j?.error ?? ''));
  const renamed = { ...pubB, body: { ...pubB.body, lessons: pubB.body.lessons.map((l: { id: string }) => (l.id === 'x1' ? { ...l, section: 'Other name' } : l)) } };
  check('modules: the steps of one module must share a section name', (await boss.call('PUT', `/api/admin/courses/${cb?.id}`, renamed)).s === 400);
  // Learner: finished work in one course counts in the other.
  await boss.call('PATCH', `/api/admin/courses/${ca?.id}/status`, { status: 'published' });
  await boss.call('PATCH', `/api/admin/courses/${cb?.id}/status`, { status: 'published' });
  const pd2 = (await pw.call('GET', '/api/progress')).j?.data;
  await pw.call('PUT', '/api/progress', { data: { ...pd2, courses: { ...pd2.courses, [ca?.id]: { lessons: { 'x1': Date.now() }, quiz: null }, [cb?.id]: { lessons: {}, quiz: null } } } });
  const hwA = await pw.call('POST', '/api/courses/mods-a/lessons/x2/submission', { text: 'Done in A.' });
  check('modules: setup, a hand-in in the first course', hwA.s === 200, JSON.stringify(hwA.j));
  const pwUser = (await pw.call('GET', '/api/auth/me')).j?.user?.id;
  check('modules: setup, the admin accepts it', (await boss.call('PUT', `/api/admin/courses/${ca?.id}/submissions/${pwUser}/x2`, { status: 'reviewed', feedback: 'Fine.' })).j?.submission?.status === 'reviewed');
  const carried = (await pw.call('GET', '/api/progress')).j?.data?.courses?.[cb?.id];
  check('modules: a step finished in one course counts in the other', !!carried?.lessons?.x1 && !!carried?.lessons?.x2 && !carried?.lessons?.['b-own'], JSON.stringify(carried));
  const handB = (await pw.call('GET', '/api/courses/mods-b/lessons/x2/submission')).j?.submission;
  check('modules: an accepted hand-in carries over too', handB?.status === 'reviewed' && handB?.text === 'Done in A.', JSON.stringify(handB));
  check('modules: a course the learner has not started gets nothing', !(await (async () => { const c3 = (await boss.call('POST', '/api/admin/courses', { title: 'Mods C', summary: '', body: { lessons: took.lessons, quiz: [], passMark: 70 } })).j?.course; return (await pw.call('GET', '/api/progress')).j?.data?.courses?.[c3?.id]; })()));
  // Taking an existing shared module, and leaving a course keeps it for the others.
  check('modules: a shared module can be taken again by id', (await boss.call('POST', '/api/admin/modules/take', { moduleId: took?.id })).j?.module?.lessons?.length === 2);
  const oneLess = { ...pubB, body: { ...pubB.body, lessons: [pubB.body.lessons[0]] } };
  check('modules: dropping the module from a course keeps it for the others', (await boss.call('PUT', `/api/admin/courses/${cb?.id}`, oneLess)).s === 200 && (await boss.call('GET', '/api/courses/mods-a')).j?.course?.body?.lessons?.length === 3);

  // ---- Reusing only some lessons of a module (a partial link) ----
  const mid: string = took?.id;
  check('partial: lessons the module does not have are refused', (await boss.call('POST', '/api/admin/modules/take', { moduleId: mid, only: ['x2', 'nope'] })).s === 400);
  const part = (await boss.call('POST', '/api/admin/modules/take', { moduleId: mid, only: ['x2'] })).j?.module;
  check('partial: taking one lesson gives just that lesson, marked partial', part?.lessons?.length === 1 && part.lessons[0].id === 'x2' && part.lessons[0].partial === true && part.lessons[0].moduleId === mid, JSON.stringify(part));
  const modItem = (await boss.call('GET', '/api/admin/modules')).j?.modules?.find((m: { moduleId: string }) => m.moduleId === mid);
  check('partial: the list shows every lesson of a module so some can be picked', modItem?.lessons?.map((l: { id: string }) => l.id).join() === 'x1,x2', JSON.stringify(modItem?.lessons));
  const pubD = { title: 'Mods D', summary: 'Uses one lesson.', body: { lessons: [{ id: 'd-own', title: 'Intro to D', body: 'Only in D.' }, ...part.lessons], quiz: [], passMark: 70 } };
  const cd = (await boss.call('POST', '/api/admin/courses', pubD)).j?.course;
  const dGot = (await boss.call('GET', '/api/courses/mods-d')).j?.course;
  check('partial: the course shows only the chosen lesson', dGot?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'd-own,x2' && dGot.body.lessons[1].partial === true, JSON.stringify(dGot?.body?.lessons));
  check('partial: the module is still whole for the other course', (await boss.call('GET', '/api/courses/mods-a')).j?.course?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'a-own,x1,x2');
  const dEdit = { ...pubD, body: { ...pubD.body, lessons: dGot.body.lessons.map((l: { id: string; title: string }) => (l.id === 'x2' ? { ...l, title: 'Homework, reworded' } : l)) } };
  check('partial: saving writes the shown lesson through and keeps the other lessons of the module', (await boss.call('PUT', `/api/admin/courses/${cd?.id}`, dEdit)).s === 200);
  const aAfter = (await boss.call('GET', '/api/courses/mods-a')).j?.course?.body?.lessons;
  check('partial: the other course shows the reworded lesson and still has the rest', aAfter?.map((l: { id: string }) => l.id).join() === 'a-own,x1,x2' && aAfter?.find((l: { id: string }) => l.id === 'x2')?.title === 'Homework, reworded', JSON.stringify(aAfter));
  const dAdd = { ...pubD, body: { ...pubD.body, lessons: [...dEdit.body.lessons, { id: 'x3', title: 'A new shared lesson', body: 'Added from D.', section: 'Basics', moduleId: mid, partial: true }] } };
  check('partial: a lesson added to a partial block joins the module', (await boss.call('PUT', `/api/admin/courses/${cd?.id}`, dAdd)).s === 200);
  check('partial: a whole-module course gets it, the partial one keeps only its own', (await boss.call('GET', '/api/courses/mods-a')).j?.course?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'a-own,x1,x2,x3' && (await boss.call('GET', '/api/courses/mods-d')).j?.course?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'd-own,x2,x3');
  const dDrop = { ...pubD, body: { ...pubD.body, lessons: dAdd.body.lessons.filter((l: { id: string }) => l.id !== 'x2') } };
  check('partial: taking a lesson out of a partial block removes it only from that course', (await boss.call('PUT', `/api/admin/courses/${cd?.id}`, dDrop)).s === 200 && (await boss.call('GET', '/api/courses/mods-d')).j?.course?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'd-own,x3' && (await boss.call('GET', '/api/courses/mods-a')).j?.course?.body?.lessons?.map((l: { id: string }) => l.id).join() === 'a-own,x1,x2,x3');

  // ---- stale progress in a browser must not leak into another account ----
  const done = (): ProgressData => ({ ...emptyProgress('light'), profile: { ...emptyProgress('light').profile, done: true } });
  const fresh = emptyProgress('light');
  check('stale browser: finished setup, no owner tag, new account is foreign', isForeignLocal(null, 'u2', done(), fresh));
  check('stale browser: owner is another account is foreign', isForeignLocal('u1', 'u2', fresh, fresh));
  check('same account on the same browser is kept', !isForeignLocal('u1', 'u1', done(), done()));
  check('guest progress, no setup, is carried into the first account', !isForeignLocal(null, 'u2', fresh, fresh));
  check('older browser, existing account with its own setup, is merged not wiped', !isForeignLocal(null, 'u2', done(), done()));

  // ---- the sample course stays deleted (persona review M-2) ----
  {
    const { getStore } = await import('../server/store.js');
    const { seedCourses } = await import('../server/seed.js');
    const st = await getStore();
    const sample = await st.getCourseBySlug('onboarding');
    if (sample) await st.deleteCourse(sample.id);
    await seedCourses(st);
    check('M-2: a deleted sample course is not added back on the next start', !(await st.getCourseBySlug('onboarding')));
  }

  // ---- signed-out session check answers without an error (persona review L-4) ----
  {
    const s = await new Client().call('GET', '/api/auth/session');
    check('L-4: signed out, the session check is 200 with no user', s.s === 200 && s.j?.user === null, JSON.stringify(s));
    const m = await pw.call('GET', '/api/auth/session');
    check('L-4: signed in, the session check returns the user', m.s === 200 && !!m.j?.user?.id, JSON.stringify(m.j));
  }

  // ---- QA round 1 fixes (R1-xx are the ids of the break session) ----
  clearRateLimits();
  const ghostMail = 'ghost@concret.io';
  check('R1-01: an ADMIN_EMAILS address cannot be created with a password', (await new Client().call('POST', '/api/auth/signup', { email: 'boss@concret.io', password: 'longenough1', name: 'Squatter' })).s === 403);
  check('R1-01: ...and it is still the real admin', (await boss.call('GET', '/api/auth/me')).j?.user?.role === 'admin');
  // An invite above learner needs the token from the email when the person signs up with a password.
  await boss.call('POST', '/api/admin/invites', { emails: ['tok.admin@concret.io', 'tok.squat@concret.io'], role: 'admin' });
  await settle();
  const tokOf = (to: string) => /[?&]t=([A-Za-z0-9_-]+)/.exec(mailTo(to, /invited you/)?.text ?? '')?.[1] ?? '';
  const squat = new Client();
  check('R1-08: signing up with an invited admin address and no token gives a learner', (await squat.call('POST', '/api/auth/signup', { email: 'tok.squat@concret.io', password: 'longenough1', name: 'Squat' })).s === 201 && (await squat.call('GET', '/api/auth/me')).j?.user?.role === 'learner');
  check('R1-08: ...and a wrong token does not help', (await new Client().call('POST', '/api/auth/signup', { email: 'tok.wrong@concret.io', password: 'longenough1', inviteToken: tokOf('tok.admin@concret.io') })).s === 201);
  const owner = new Client();
  check('R1-08: with the token from the email the invite applies', !!tokOf('tok.admin@concret.io') && (await owner.call('POST', '/api/auth/signup', { email: 'tok.admin@concret.io', password: 'longenough1', name: 'Real Owner', inviteToken: tokOf('tok.admin@concret.io') })).s === 201 && (await owner.call('GET', '/api/auth/me')).j?.user?.role === 'admin');
  // Google proves the address, so a plain invite for a manager applies without a token.
  await boss.call('POST', '/api/admin/invites', { emails: ['late@concret.io'], role: 'manager' });
  const lateClient = new Client();
  await lateClient.call('POST', '/api/auth/signup', { email: 'late@concret.io', password: 'longenough1', name: 'Pre Hijack' });
  check('R1-02: someone signed up with the address first (as a learner)', (await lateClient.call('GET', '/api/auth/me')).j?.user?.role === 'learner');
  const lateOwner = new Client(); await lateOwner.google('late');
  check('R1-02: the owner links Google; the earlier password stops working and its session ends', (await new Client().call('POST', '/api/auth/login', { email: 'late@concret.io', password: 'longenough1' })).s === 401 && (await lateClient.call('GET', '/api/auth/me')).s === 401);
  check('R1-02: the owner is in', (await lateOwner.call('GET', '/api/auth/me')).j?.user?.email === 'late@concret.io');
  // R1-11: demoting an ADMIN_EMAILS account that has not made a request yet sticks.
  process.env.ADMIN_EMAILS = 'boss@concret.io,boss2@concret.io';
  const b2 = new Client(); await b2.google('boss2');
  const b2Id = ((await boss.call('GET', '/api/admin/users')).j?.users ?? []).find((x: { email: string }) => x.email === 'boss2@concret.io')?.id;
  check('R1-11: demoting a pending ADMIN_EMAILS account answers 200', (await boss.call('PATCH', `/api/admin/users/${b2Id}/role`, { role: 'learner' })).s === 200);
  check('R1-11: and it stays demoted', (await b2.call('GET', '/api/auth/me')).j?.user?.role === 'learner');
  process.env.ADMIN_EMAILS = 'boss@concret.io';
  // R1-06 / R1-07 / R1-03
  const long = 'a'.repeat(72);
  check('R1-06: a password over 72 bytes is refused', (await new Client().call('POST', '/api/auth/signup', { email: 'long.pw@concret.io', password: long + 'XXXX1' })).s === 400);
  check('R1-07: a huge email is refused before it is counted', (await new Client().call('POST', '/api/auth/login', { email: 'x'.repeat(300) + '@concret.io', password: 'whatever1' })).s === 400);
  let last = 0;
  for (let i = 0; i < 45; i++) last = (await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.9.${i}.1`, 'Fly-Client-IP': `10.8.${i}.1` }, body: JSON.stringify({ email: ghostMail, password: 'wrong-pass-1' }) })).status;
  check('R1-03: rotating the client address does not reset the per-email limit', last === 429, String(last));
  clearRateLimits();
  // R1-04: signing out ends the session for good.
  const sess = new Client(); await sess.call('POST', '/api/auth/signup', { email: 'sess@concret.io', password: 'longenough1', name: 'Sess' });
  const saved = sess.cookie;
  check('R1-04: the cookie works before sign out', (await fetch(base + '/api/auth/me', { headers: { Cookie: saved } })).status === 200);
  await sess.call('POST', '/api/auth/logout');
  check('R1-04: a copy of the cookie does not work after sign out', (await fetch(base + '/api/auth/me', { headers: { Cookie: saved } })).status === 401);
  check('R1-04: signing in again works at once', (await new Client().call('POST', '/api/auth/login', { email: 'sess@concret.io', password: 'longenough1' })).s === 200);
  // R1-05: asking for resets for an address with no account does not use up its owner's three.
  clearRateLimits();
  for (let i = 0; i < 5; i++) await new Client().call('POST', '/api/auth/forgot', { email: 'nobody-at-all@concret.io' });
  const before = mails.length;
  await new Client().call('POST', '/api/auth/forgot', { email: 'sess@concret.io' });
  await settle();
  check('R1-05: the owner still gets their reset mail', mails.length > before && mails.slice(before).some((m) => m.to === 'sess@concret.io'));
  // R1-13 / R1-12: an assignment step is done only after a real hand-in.
  const cheat = new Client(); await cheat.call('POST', '/api/auth/login', { email: 'sess@concret.io', password: 'longenough1' });
  const forgedPut = await cheat.call('PUT', '/api/progress', { data: { ...emptyProgress('light'), courses: { [cq?.id]: { lessons: { task: Date.now(), read: Date.now() }, quiz: null } } } });
  const afterForge = (await cheat.call('GET', '/api/progress')).j?.data?.courses?.[cq?.id]?.lessons ?? {};
  check('R1-13: an assignment step cannot be marked done from the browser', forgedPut.s === 200 && !afterForge.task, JSON.stringify(afterForge));
  check('R1-13: an ordinary lesson still can', !!afterForge.read, JSON.stringify(afterForge));
  // R1-15: a pass mark of 0 is refused.
  check('R1-15: a course with a pass mark of 0 is refused', (await boss.call('POST', '/api/admin/courses', { ...chap, title: 'Zero pass mark', body: { ...chap.body, passMark: 0 } })).s === 400);
  // R1-09 / R1-10: manager scope.
  check('R1-09: pat reports to lea', (await boss.call('PATCH', `/api/admin/users/${patId}/manager`, { managerId: leaId })).s === 200);
  await pw.call('PUT', '/api/progress', { data: { ...emptyProgress('light'), assignments: { a1: { checked: [], done: false, notes: 'SECRET PRIVATE NOTE' } }, history: [{ t: 1, text: 'private history' }] } });
  const mgrSees = JSON.stringify((await lea.call('GET', '/api/admin/cohort')).j);
  check('R1-09: a manager does not get the learner notes or history', mgrSees.includes('"id":"' + patId + '"') && !mgrSees.includes('SECRET PRIVATE NOTE') && !mgrSees.includes('private history'));
  check('R1-09: an admin still does', JSON.stringify((await boss.call('GET', '/api/admin/cohort')).j).includes('SECRET PRIVATE NOTE'));
  await boss.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'learner' });
  check('R1-10: a demoted manager no longer has reports', ((await boss.call('GET', '/api/admin/users')).j?.users ?? []).find((x: { id: string }) => x.id === patId)?.managerId === null);
  await boss.call('PATCH', `/api/admin/users/${leaId}/role`, { role: 'manager' });
  check('R1-10: promoting them again does not bring the team back', ((await lea.call('GET', '/api/admin/cohort')).j?.learners ?? []).length === 0);
  // R1-17: a reset keeps a reviewed hand-in counted.
  check('R1-17: reset keeps the reviewed final approval', (await pw.call('DELETE', '/api/progress')).s === 200 && typeof (await pw.call('GET', '/api/progress')).j?.data?.courses?.[rc?.id]?.finalApproved === 'number');

  // ---- other protections ----
  check('cross origin write is blocked', (await fetch(base + '/api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', Cookie: lea.cookie }, body: '{}' })).status === 403);
  check('logout works', (await lea.call('POST', '/api/auth/logout')).s === 200 && (await lea.call('GET', '/api/auth/me')).s === 401);
} finally {
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll API checks passed');
process.exit(failed ? 1 : 0);
