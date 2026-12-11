import { useCallback, useEffect, useRef, useState } from 'react';

export type Load<T> = { state: 'loading' } | { state: 'error'; error: string } | { state: 'ok'; data: T };

/** GET a JSON API route; returns a loading, error or ok state for the page, and a function to load it again. */
export function useApi<T>(url: string | null, pick: (j: any) => T): Load<T> & { reload: () => void } {
  const [s, set] = useState<Load<T>>({ state: 'loading' });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const same = last.current === url;
    last.current = url;
    set((old) => (same && old.state === 'ok' ? old : { state: 'loading' })); // a reload keeps the old data on screen
    fetch(url, { credentials: 'same-origin' })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) set({ state: 'error', error: r.status === 404 ? 'not-found' : j.error || `Could not load (${r.status})` });
        else set({ state: 'ok', data: pick(j) });
      })
      .catch(() => live && set({ state: 'error', error: 'The server is not reachable. Check your connection and refresh.' }));
    return () => { live = false; };
  }, [url, tick]);
  return { ...s, reload };
}
