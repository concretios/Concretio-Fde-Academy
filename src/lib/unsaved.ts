// Leaving a page with unsaved edits: `useUnsavedGuard(dirty)` asks first. It covers a tab close or reload (the
// browser's own prompt), a click on an in-app link to another page, and the browser Back and Forward buttons. A change
// of the query alone (a filter, an open drawer) is the same page and never asks. Cancel keeps everything as it was.
import { useEffect, useRef } from 'react';
import { isPageHash, popKind, sameRoute } from './hashQuery';
import { ask } from '../ui/confirm';

export interface GuardText { title?: string; body?: string; leaveLabel?: string }
interface Guard { text: { current: GuardText }; off: boolean }

// Newest last. Only the newest guard answers, so a nested page that registers later wins and the one under it resumes when it leaves.
const guards: Guard[] = [];
const top = (g: Guard) => !g.off && guards[guards.length - 1] === g;

/** Switches every guard off at once. Call it right after a successful save, before navigating by code (a new course moves to its own address),
 *  because the page has not re-rendered yet and still looks dirty. */
export const releaseGuard = () => { guards.forEach((g) => { g.off = true; }); };

export function useUnsavedGuard(dirty: boolean, opts: GuardText = {}) {
  const text = useRef(opts);
  text.current = opts;
  useEffect(() => {
    if (!dirty) return;
    const me: Guard = { text, off: false };
    guards.push(me);
    let asking = false;
    // Where we are, kept current so Back or Forward can be undone: the hash and the history.state of this entry.
    let cur = { hash: window.location.hash, state: window.history.state as { t?: number } | null };
    const snap = () => { if (top(me) && isPageHash(window.location.hash)) cur = { hash: window.location.hash, state: window.history.state }; };

    /** Resolves true when the person chooses to leave. A second ask while one is open counts as Cancel. */
    const confirmLeave = async () => {
      if (asking) return false;
      asking = true;
      try {
        const t = me.text.current;
        return await ask({ title: t.title ?? 'Leave without saving?', body: t.body ?? 'You have unsaved changes on this page.', confirmLabel: t.leaveLabel ?? 'Leave without saving', tone: 'danger' });
      } finally { asking = false; }
    };

    // Tab close or reload: the browser shows its own prompt.
    const onUnload = (e: BeforeUnloadEvent) => { if (!top(me)) return; e.preventDefault(); e.returnValue = ''; };

    // A click on a link to another page. Plain clicks only: Ctrl, Meta, Shift, Alt, middle button and target=_blank
    // open elsewhere or keep this page, so they are left alone.
    const onClick = (e: MouseEvent) => {
      if (!top(me) || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const to = a.getAttribute('href') ?? '';
      if (!isPageHash(to)) return; // a jump inside the page, not another page
      if (sameRoute(to, window.location.hash)) return;
      e.preventDefault();
      void confirmLeave().then((ok) => { if (ok) { releaseGuard(); window.location.hash = to; } });
    };

    // Browser Back, Forward, or a hash set by code. The URL has already changed, so put it back at once (React then never
    // draws the other page). Back: push this page again, which leaves the history the same length as before. Forward and
    // a new entry: step back with history.go(-1) so no extra entry is added (that pop is the same page and ignored above).
    // Then ask.
    const onPop = (e: PopStateEvent) => {
      if (!top(me)) return;
      const target = window.location.hash;
      if (!isPageHash(target)) return; // an in-page anchor entry, never another page
      if (sameRoute(target, cur.hash)) { snap(); return; } // a drawer or filter entry of this same page
      const kind = popKind(e.state, cur.state);
      if (kind === 'back') window.history.pushState({ ...cur.state, k: 1 }, '', window.location.pathname + window.location.search + cur.hash);
      else window.history.go(-1);
      if (asking) return;
      void confirmLeave().then((ok) => {
        if (!ok) return;
        releaseGuard();
        if (kind === 'back') window.history.go(-1); // the entry before the one we pushed is the page they were heading to
        else if (kind === 'forward') window.history.go(1); // the entry we stepped back from is still ahead
        else window.location.hash = target; // a new entry: go there as a new step
      });
    };
    // Entries of this page change when a drawer opens (hashchange) or a filter writes the URL (hashq); the router stamps
    // history.state after its own hashchange, so read it a tick later.
    const later = () => { setTimeout(snap, 0); };

    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('hashchange', later);
    window.addEventListener('hashq', snap);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('hashchange', later);
      window.removeEventListener('hashq', snap);
      guards.splice(guards.indexOf(me), 1);
    };
  }, [dirty]);
}
