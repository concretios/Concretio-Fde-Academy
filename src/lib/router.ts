import { startTransition, useEffect, useRef, useState } from 'react';

export function parseHash(): string[] {
  const h = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return h.split('/').filter(Boolean).map(decodeURIComponent);
}

// Scroll per route: the position of the page being left is kept in sessionStorage (keyed by the path, never the
// query) so Back and Forward put the reader where they were. New navigations still start at the top, and a change of
// the query alone (typing in a filter, opening a drawer) never moves the page.
const SCROLL_KEY = 'fde.scroll';
const scrollMap = (): Record<string, number> => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) || '{}'); } catch { return {}; } };
const saveScroll = (route: string, y: number) => { try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ ...scrollMap(), [route]: Math.round(y) })); } catch { /* private mode: no restore */ } };
const routeKey = () => parseHash().join('/');
// Jump, never animate: smooth scrolling on every navigation feels like lag.
const jump = (top: number) => window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });

let restoreId = 0;
/** Scrolls to y once the page is tall enough; a page that loads its data is short at first, so retry for a while. */
function restoreScroll(y: number) {
  const id = ++restoreId;
  const t0 = performance.now();
  const step = () => {
    if (id !== restoreId) return;
    const room = document.documentElement.scrollHeight - window.innerHeight;
    jump(Math.min(y, Math.max(room, 0)));
    if (room < y - 1 && performance.now() - t0 < 1500) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * Two views of the current route:
 * - `now` updates immediately, so navigation highlights respond on click.
 * - `page` updates in a low priority transition, so a heavy lesson page never blocks the click.
 * Both follow the path only: a change of the query alone leaves them (and the scroll) alone.
 */
export function useRouteState(): { now: string[]; page: string[] } {
  const [now, setNow] = useState<string[]>(parseHash());
  const [page, setPage] = useState<string[]>(now);
  const pending = useRef<number | null>(null); // a saved position to restore once the new page has rendered
  useEffect(() => {
    let at = routeKey();
    window.history.scrollRestoration = 'manual';
    // Our mark on a history entry. Back and Forward land on marked entries; a new navigation always starts unmarked.
    const stamp = () => { if (!window.history.state?.k) window.history.replaceState({ ...window.history.state, k: 1, t: Date.now() }, ''); }; // t: creation time, so the unsaved guard can tell Back from Forward
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && (nav.type === 'reload' || nav.type === 'back_forward')) pending.current = scrollMap()[at] ?? null;
    stamp();
    const on = () => {
      const route = routeKey();
      const traversal = !!window.history.state?.k;
      stamp(); // also for query-only entries (an opened drawer), so Forward to them later counts as a traversal
      if (route === at) return;
      saveScroll(at, window.scrollY);
      at = route;
      const next = parseHash();
      setNow(next);
      startTransition(() => setPage(next));
      if (traversal) pending.current = scrollMap()[route] ?? 0;
      else { restoreId++; jump(0); }
    };
    const leave = () => saveScroll(at, window.scrollY);
    const stop = () => { restoreId++; }; // the reader took over: stop pulling the page
    const took = ['wheel', 'touchstart', 'keydown'] as const;
    window.addEventListener('hashchange', on);
    window.addEventListener('pagehide', leave);
    for (const e of took) window.addEventListener(e, stop, { passive: true });
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('pagehide', leave);
      for (const e of took) window.removeEventListener(e, stop);
    };
  }, []);
  useEffect(() => {
    if (pending.current === null) return;
    restoreScroll(pending.current);
    pending.current = null;
  }, [page]);
  return { now, page };
}

export function useRoute(): string[] {
  return useRouteState().page;
}

export const href = (...parts: string[]) => '#/' + parts.map(encodeURIComponent).join('/');
export const go = (...parts: string[]) => { window.location.hash = href(...parts); };
