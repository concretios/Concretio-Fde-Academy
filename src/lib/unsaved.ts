// Leaving a page with unsaved edits: `useUnsavedGuard(dirty)` asks first. It covers a tab close or reload (the
// browser's own prompt), a click on an in-app link to another page, and the browser Back and Forward buttons. A change
// of the query alone (a filter, an open drawer) is the same page and never asks. Cancel keeps everything as it was.
import { useEffect, useRef } from 'react';
import { isPageHash, popKind, sameRoute, undoStep } from './hashQuery';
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

    // Browser Back, Forward, or a hash set by code. The URL has already changed, so undo the step with history.go (the entries,
    // history.length and any Forward entry stay exactly as they were). While the undo is on its way `undoing` is set and this
    // popstate and its hashchange are swallowed (see onHashSwallow), so the router never draws the other page and this one never
    // unmounts. Then ask. Leave repeats the step the other way.
    let undoing = false;
    let undoTimer: ReturnType<typeof setTimeout> | undefined;
    const onPop = (e: PopStateEvent) => {
      if (!top(me)) return;
      const target = window.location.hash;
      if (!isPageHash(target)) return; // an in-page anchor entry, never another page
      if (sameRoute(target, cur.hash)) { // the undo has landed, or a drawer or filter entry of this same page
        if (undoing) { undoing = false; clearTimeout(undoTimer); e.stopImmediatePropagation(); } else snap();
        return;
      }
      e.stopImmediatePropagation(); // hooks that read the query must not see the other page either
      if (undoing) return;
      const kind = popKind(e.state, cur.state);
      const undo = undoStep(kind);
      undoing = true;
      undoTimer = setTimeout(() => { undoing = false; }, 500); // never swallow for good if the undo cannot land
      window.history.go(undo);
      if (asking) return;
      void confirmLeave().then((ok) => {
        if (!ok) return;
        releaseGuard();
        undoing = false;
        window.history.go(-undo); // the step we undid is still there to redo
        // A hash set by code: if no entry was there to redo, set it instead.
        if (kind === 'new') setTimeout(() => { if (sameRoute(window.location.hash, cur.hash)) window.location.hash = target; }, 250);
      });
    };
    // The hashchange that follows a swallowed popstate (and the one of the undo) must not reach the router.
    const onHashSwallow = (e: Event) => { if (undoing && !me.off) e.stopImmediatePropagation(); };
    // Entries of this page change when a drawer opens (hashchange) or a filter writes the URL (hashq); the router stamps
    // history.state after its own hashchange, so read it a tick later.
    const later = () => { setTimeout(snap, 0); };

    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop, true);
    window.addEventListener('hashchange', onHashSwallow, true);
    window.addEventListener('hashchange', later);
    window.addEventListener('hashq', snap);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop, true);
      window.removeEventListener('hashchange', onHashSwallow, true);
      window.removeEventListener('hashchange', later);
      clearTimeout(undoTimer);
      window.removeEventListener('hashq', snap);
      guards.splice(guards.indexOf(me), 1);
    };
  }, [dirty]);
}
