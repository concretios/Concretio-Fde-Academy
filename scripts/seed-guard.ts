// Safety rules for the demo seed (npm run seed:demo). Demo people and progress belong on a developer machine or a
// staging copy, never in production. Kept apart from the seed so the API smoke test can check the rules.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal']);

/** Why the seed must not run here, or null when it may. --allow-remote lets it reach a non-local database (staging). */
export function seedRefusal(env: Record<string, string | undefined>, argv: string[]): string | null {
  if (env.NODE_ENV === 'production') return 'NODE_ENV is production. The demo seed never runs in production.';
  if (env.VERCEL || env.RENDER || env.FLY_APP_NAME) return 'This looks like a hosted server (Vercel, Render or Fly). The demo seed never runs there.';
  const url = env.DATABASE_URL;
  if (!url) return null; // the local JSON file store
  let host: string;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return 'DATABASE_URL is not a valid URL.'; }
  const local = LOCAL_HOSTS.has(host) || host.startsWith('127.');
  if (!local && !argv.includes('--allow-remote')) {
    return `DATABASE_URL points at ${host}, which is not this machine. For a staging database, run again with --allow-remote.`;
  }
  return null;
}
