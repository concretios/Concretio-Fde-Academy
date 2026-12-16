// URL state: filters, tabs, sorts and open drawers live in the query of the hash route (#/admin?q=ana&u=7), so a
// reload, Back or a shared link brings the same view. The router (lib/router.ts) never sees the query.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

/* ---------------- pure helpers (checked by scripts/check-hash-query.ts) ---------------- */

/** The query of a hash such as "#/admin?u=7&path=fde". No query, or a bare "?", gives empty params. A repeated key reads as its first value. */
export function parseQuery(hash: string): URLSearchParams {
  const i = hash.indexOf('?');
  return new URLSearchParams(i < 0 ? '' : hash.slice(i + 1));
}

/** The hash without its query: "#/admin?u=7" gives "#/admin". */
export const hashPath = (hash: string) => (hash.indexOf('?') < 0 ? hash : hash.slice(0, hash.indexOf('?')));

/** True when two hashes are the same page, whatever their query: "#/admin?u=7" and "#/admin" are, "#" and "#/" are, "#/a/" and "#/a" are. */
export const sameRoute = (a: string, b: string) => {
  const n = (h: string) => hashPath(h).replace(/^#\/?/, '').replace(/\/+$/, '');
  return n(a) === n(b);
};

/** True when a hash names a page: Home ("" or "#") or "#/...". Anything else ("#bld-details") is a jump inside the page. */
export const isPageHash = (h: string) => h === '' || h === '#' || h.startsWith('#/');

/** What a popstate means for the unsaved guard. `t` is the creation time the router stamps on each entry: an older or equal one is Back, a newer one is Forward,
 *  and no stamp at all (a hash set by code reaches popstate with state null) is a new navigation, never Back. */
export function popKind(to: { t?: number } | null | undefined, from: { t?: number } | null | undefined): 'back' | 'forward' | 'new' {
  if (to?.t == null) return 'new';
  return to.t <= (from?.t ?? 0) ? 'back' : 'forward';
}

/** The history.go step that undoes a popstate of this kind: Back is redone by going forward, Forward and a new entry by going back. Leave steps the other way. */
export const undoStep = (kind: 'back' | 'forward' | 'new'): 1 | -1 => (kind === 'back' ? 1 : -1);

export function buildHash(path: string, params: URLSearchParams): string {
  const s = params.toString();
  return s ? `${path}?${s}` : path;
}

/** Applies a patch to a hash: a string sets the key, null removes it. Everything else in the query stays. */
export function patchHash(hash: string, patch: Record<string, string | null>): string {
  const params = parseQuery(hash);
  for (const [k, v] of Object.entries(patch)) { if (v === null) params.delete(k); else params.set(k, v); }
  return buildHash(hashPath(hash) || '#/', params);
}

/** A value from the query that must be one of `allowed`; anything else (unknown, missing) is the default. */
export function oneOf<T extends string>(params: URLSearchParams, key: string, allowed: readonly T[], def: T): T {
  const v = params.get(key);
  return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : def;
}

/** For a patch: the default value is not written, so the URL stays clean. */
export const orNull = (v: string, def = '') => (v === def ? null : v);

/* ---------------- browser side ---------------- */

const EVENTS = ['hashq', 'hashchange', 'popstate'] as const;
const subscribe = (cb: () => void) => {
  for (const e of EVENTS) window.addEventListener(e, cb);
  return () => { for (const e of EVENTS) window.removeEventListener(e, cb); };
};
const snapshot = () => { const h = window.location.hash; const i = h.indexOf('?'); return i < 0 ? '' : h.slice(i + 1); };

/**
 * Changes the query of the current route. Filters, search, sort and tabs replace the entry (no history spam) and
 * tell the hooks through a `hashq` event; `push: true` adds a history entry, marked with `dr` so closing can go back.
 * ponytail: replaceState is rate limited in Safari (about 100 calls per 30 s); a failed write is dropped, useQueryText debounces typing.
 */
export function setQuery(patch: Record<string, string | null>, opts: { push?: boolean } = {}) {
  const cur = window.location.hash || '#/';
  const next = patchHash(cur, patch);
  if (next === cur) return;
  try {
    if (opts.push) {
      window.location.hash = next; // adds the entry; hashchange follows
      window.history.replaceState({ ...window.history.state, dr: 1 }, '');
    } else {
      window.history.replaceState(window.history.state, '', next);
    }
  } catch { return; }
  window.dispatchEvent(new Event('hashq'));
}

let closedAt = 0;
/**
 * Closes a drawer opened with `setQuery({ [key]: id }, { push: true })`. If this entry was pushed by the drawer, go
 * back (the entry before it is the same page without the drawer); otherwise just drop the key. A second Esc or click
 * while the first Back is still landing is ignored, so it can never leave the page.
 */
export function closeKey(key: string) {
  if (Date.now() - closedAt < 400) return;
  if (window.history.state?.dr) { closedAt = Date.now(); window.history.back(); } else setQuery({ [key]: null });
}

/** The query of the current route as URLSearchParams, kept current by hashchange, popstate and our own `hashq`. */
export function useHashQuery(): [URLSearchParams, typeof setQuery] {
  const s = useSyncExternalStore(subscribe, snapshot, () => '');
  return [useMemo(() => new URLSearchParams(s), [s]), setQuery];
}

/** A text box (search) kept in the query under `key`; empty text is left out of the URL.
 *  The box shows what is typed at once; the URL (and so every filter reading it) follows after `delay` ms of quiet. */
export function useQueryText(key = 'q', delay = 300): [string, (v: string) => void] {
  const [qs, set] = useHashQuery();
  const url = qs.get(key) ?? '';
  const [text, setText] = useState(url);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => setText(url), [url]); // Back, a tab switch or a cleared filter changes the URL under us
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return [text, (v) => {
    setText(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => set({ [key]: orNull(v) }), delay);
  }];
}
