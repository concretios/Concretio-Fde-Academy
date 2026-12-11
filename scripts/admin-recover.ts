// Emergency admin recovery, for when no admin can sign in (forgotten password with email not working, accounts
// disabled or changed in the database by hand). Runs on the server, never through the web:
//
//   npm run admin:recover -- someone@concret.io          make this account an admin, enable it, end any lockout
//   npm run admin:recover -- someone@concret.io --link   also print a one-time link to set a new password (1 hour)
//
// On Fly: fly ssh console -a concretio-fde-academy, then cd /app and run the command above.
// It uses the same database as the app (DATABASE_URL, or the local file store). Every use is written to the
// activity log and every other admin is told in their notifications.
import '../server/env.js'; // reads .env when there is one, so it uses the same database as the app
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { getStore } from '../server/store.js';

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith('--'))?.trim().toLowerCase();
const wantLink = args.includes('--link');
const baseArg = args.find((a) => a.startsWith('--base='))?.slice('--base='.length);

async function main() {
  if (!email) {
    console.error('Usage: npm run admin:recover -- <email> [--link] [--base=https://academy.example.com]');
    process.exit(2);
  }
  const store = await getStore();
  const u = await store.findByEmail(email);
  if (!u) {
    console.error(`No account uses ${email}. Sign up with that email first (or use Continue with Google), then run this again.`);
    process.exit(1);
  }
  const before = { role: u.role ?? 'learner', disabled: !!u.disabled, locked: !!(u.lockedUntil && u.lockedUntil > Date.now()) };
  await store.setRole(u.id, 'admin');
  await store.setDisabled(u.id, false);
  await store.clearLoginFailures(u.id);
  const now = Date.now();
  const changes = [before.role !== 'admin' && `role ${before.role} to admin`, before.disabled && 'enabled', before.locked && 'unlocked'].filter(Boolean).join(', ') || 'already an active admin';
  await store.addActivity({ id: randomUUID(), actorId: null, text: `Emergency admin recovery on the server for ${u.name} (${u.email}): ${changes}`, at: now });
  const admins = (await store.listAll()).filter((r) => (r.user.role ?? 'learner') === 'admin' && r.user.id !== u.id && !r.user.disabled);
  await store.addNotifications(admins.map((r) => ({ id: randomUUID(), userId: r.user.id, text: `Emergency admin recovery was used on the server for ${u.name} (${u.email}).`, link: '#/users', at: now, read: false })));
  console.log(`Done: ${u.name} (${u.email}) is an active admin (${changes}).`);

  if (wantLink) {
    const base = (baseArg || process.env.APP_URL || '').replace(/\/$/, '');
    if (!base) {
      console.error('No link printed: set APP_URL or pass --base=https://your-academy-address');
      process.exit(1);
    }
    const token = randomBytes(32).toString('base64url');
    await store.addResetToken({ hash: createHash('sha256').update(token).digest('hex'), userId: u.id, expiresAt: now + 60 * 60_000, usedAt: null, createdAt: now, createdBy: null });
    await store.addActivity({ id: randomUUID(), actorId: null, text: `Emergency admin recovery printed a password link for ${u.email}`, at: now });
    console.log(`\nOne-time link to set a new password (works once, for 1 hour). Share it only with ${u.email}:\n${base}/#/reset/${token}\n`);
  }
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
