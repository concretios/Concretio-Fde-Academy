import { useSyncExternalStore } from 'react';
import { emptyProgress, isForeignLocal, mergeProgress, sameProgress, sanitize } from '../../shared/progress';
import { clearCourseIndex } from './search';
import { actions, getProgress, onProgressChange } from './store';

export type Role = 'admin' | 'manager' | 'learner';
// role decides which pages the menu offers. The server enforces every rule itself; the menu only hides links.
export interface AuthUser { id: string; email: string; name: string; admin?: boolean; role?: Role; managerId?: string | null }
export const roleOf = (u: AuthUser | null | undefined): Role => u?.role ?? (u?.admin ? 'admin' : 'learner');
export interface AuthState {
  status: 'loading' | 'guest' | 'user' | 'unavailable'; // unavailable = no API (static hosting or server down)
  user: AuthUser | null;
  sync: 'idle' | 'saving' | 'saved' | 'error';
  lastSaved: number | null;
  /** The server stopped accepting this session (401) while the person was signed in: the page stays, and says so. */
  expired: boolean;
}

let state: AuthState = { status: 'loading', user: null, sync: 'idle', lastSaved: null, expired: false };
const subs = new Set<() => void>();
const set = (p: Partial<AuthState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

export const getAuth = (): AuthState => state;
export const useAuth = (): AuthState =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state);

async function api<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T & { error?: string } }> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new Error('API unavailable');
  return { ok: res.ok, status: res.status, body: await res.json() };
}

/* ---------------- who the saved progress belongs to ---------------- */
const OWNER_KEY = 'cca-owner-v1';
const readOwner = (): string | null => { try { return localStorage.getItem(OWNER_KEY); } catch { return null; } };
const writeOwner = (id: string | null) => { try { if (id) localStorage.setItem(OWNER_KEY, id); else localStorage.removeItem(OWNER_KEY); } catch { /* ignore */ } };

/* ---------------- cloud sync ---------------- */
let timer: ReturnType<typeof setTimeout> | undefined;
let applying = false;

/** Saves this device's progress to the account. True when saved (or nothing to save), false when the save failed. */
async function push(keepalive = false): Promise<boolean> {
  if (state.status !== 'user') return true;
  set({ sync: 'saving' });
  try {
    const r = await api<{ data: unknown }>('/api/progress', { method: 'PUT', body: JSON.stringify({ data: getProgress() }), keepalive });
    if (!r.ok) throw new Error(r.body.error || 'Save failed');
    const merged = sanitize(r.body.data);
    // Another device may have added progress: adopt the merged result without triggering another save.
    if (!sameProgress(merged, getProgress())) {
      applying = true;
      actions.replaceProgress({ ...mergeProgress(getProgress(), merged) }, true);
      applying = false;
    }
    set({ sync: 'saved', lastSaved: Date.now() });
    attempts = 0;
    return true;
  } catch {
    set({ sync: 'error' });
    retrySoon();
    return false;
  }
}

/* A failed save tries again by itself: after 5, 15, 45 then every 60 seconds, and at once when the connection or the tab comes back.
   An expired session cannot save, so it waits for a new sign in instead. */
let attempts = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
function retrySoon() {
  clearTimeout(retryTimer);
  if (state.status !== 'user' || state.expired) return;
  retryTimer = setTimeout(() => { void push(); }, Math.min(60_000, 5_000 * 3 ** attempts++));
}
function retryNow() {
  if (state.sync === 'error' && state.status === 'user' && !state.expired) { clearTimeout(retryTimer); void push(); }
}

/** A request the signed-in person made was refused with 401: keep everything on screen and ask them to sign in again. */
function markExpired() { if (state.status === 'user' && !state.expired) set({ expired: true }); }

/** Leaves the page as it is and opens the sign in screen. Progress on this device is kept, so the same account merges it back. */
export function signInAgain() {
  try { localStorage.setItem('cca-has-account', '1'); } catch { /* ignore */ } // they have an account: open Sign in, not Create account
  clearTimeout(timer); clearTimeout(retryTimer); clearCourseIndex(); set({ status: 'guest', user: null, sync: 'idle', expired: false });
}

let fetchWatched = false;
function watchSession() {
  if (fetchWatched) return;
  fetchWatched = true;
  const native = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const r = await native(input, init);
    // Only the app's own data routes: the sign in routes answer 401 for a wrong password.
    if (r.status === 401) {
      const path = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href).pathname;
      if (path.startsWith('/api/') && !path.startsWith('/api/auth/')) markExpired();
    }
    return r;
  };
}

function schedulePush() {
  clearTimeout(timer);
  timer = setTimeout(() => { void push(); }, 1200);
}

async function pullAndMerge() {
  set({ sync: 'saving' });
  try {
    const r = await api<{ data: unknown }>('/api/progress');
    if (!r.ok) throw new Error(r.body.error || 'Load failed');
    const remote = r.body.data ? sanitize(r.body.data) : emptyProgress();
    const uid = state.user?.id ?? '';
    // Progress in this browser may belong to an account that was signed out of, deleted or replaced: never merge it in.
    const local = isForeignLocal(readOwner(), uid, getProgress(), remote) ? emptyProgress(getProgress().theme) : getProgress();
    applying = true;
    actions.replaceProgress(mergeProgress(local, remote), true);
    applying = false;
    if (uid) writeOwner(uid);
    await push();
  } catch {
    set({ sync: 'error' });
  }
}

let started = false;
export async function initAuth(): Promise<void> {
  if (!started) {
    started = true;
    watchSession();
    window.addEventListener('online', retryNow);
    onProgressChange((_s, silent) => { if (!silent && !applying && state.status === 'user') schedulePush(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.status === 'user' && timer) { clearTimeout(timer); timer = undefined; void push(true); }
      if (document.visibilityState === 'visible') retryNow();
    });
  }
  try {
    const r = await api<{ user: AuthUser | null }>('/api/auth/session');
    if (r.ok && r.body.user) { set({ status: 'user', user: r.body.user }); await pullAndMerge(); }
    else set({ status: 'guest', user: null });
  } catch {
    set({ status: 'unavailable', user: null });
  }
}

export async function signIn(mode: 'login' | 'signup', email: string, password: string, name?: string, inviteToken?: string): Promise<string | null> {
  try {
    const r = await api<{ user: AuthUser }>(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify({ email, password, name, inviteToken }) });
    if (!r.ok) return r.body.error || 'Could not sign in';
    clearCourseIndex(); // what the last person on this device could open (courses, reviewer) is not this person's
    set({ status: 'user', user: r.body.user });
    await pullAndMerge();
    return null;
  } catch {
    return 'The server is not reachable. Check your connection and try again.';
  }
}

/** Asks for a reset link by email. The server answers the same for every address. */
export async function requestReset(email: string): Promise<{ ok: boolean; text: string }> {
  try {
    const r = await api<{ message?: string; error?: string }>('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
    return r.ok ? { ok: true, text: r.body.message || 'Check your email.' } : { ok: false, text: r.body.error || 'Could not send the link' };
  } catch {
    return { ok: false, text: 'The server is not reachable. Check your connection and try again.' };
  }
}

/** Sets a new password with the token from a reset link, then signs in. */
export async function resetPassword(token: string, password: string): Promise<string | null> {
  try {
    const r = await api<{ user: AuthUser }>('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password }) });
    if (!r.ok) return r.body.error || 'Could not set the password';
    clearCourseIndex(); // the link may be for another account than the one signed in here
    set({ status: 'user', user: r.body.user });
    await pullAndMerge();
    return null;
  } catch {
    return 'The server is not reachable. Check your connection and try again.';
  }
}

/** Signs out and clears this device. When the last save fails it stops, keeps everything and returns false, unless
 *  force is set; use leaveAccount (lib/leave) from the UI, which asks before forcing. True when signed out. */
export async function signOut(force = false): Promise<boolean> {
  clearTimeout(timer);
  if (state.status === 'user' && !(await push()) && !force) { schedulePush(); return false; } // flush pending changes first
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  // Clear this device so the next person starts fresh; progress stays in the account.
  actions.replaceProgress(emptyProgress(getProgress().theme), true);
  writeOwner(null);
  clearCourseIndex();
  set({ status: 'guest', user: null, sync: 'idle', lastSaved: null, expired: false });
  return true;
}

/** Reset progress. For a signed-in user this also wipes the cloud copy. */
export async function resetAll(): Promise<void> {
  if (state.status === 'user') {
    try { await api('/api/progress', { method: 'DELETE' }); } catch { /* local reset still happens */ }
  }
  actions.replaceProgress(emptyProgress(getProgress().theme), true);
  if (state.status === 'user') set({ sync: 'saved', lastSaved: Date.now() });
}
