// Shared behaviour for anything that covers the page: lock the page scroll, keep Tab inside, give focus back.
import { useEffect, type RefObject } from 'react';

let locks = 0;
/** Stops the page behind from scrolling while `active`. A counter, so with two overlays open the lock stays until both are gone. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (locks++ === 0) {
      root.style.setProperty('--sbw', `${window.innerWidth - root.clientWidth}px`); // measured before overflow turns hidden, so the page does not shift
      root.classList.add('scroll-lock');
    }
    return () => { if (--locks === 0) { root.classList.remove('scroll-lock'); root.style.removeProperty('--sbw'); } };
  }, [active]);
}

let inerts = 0;
/** While `active`, the app root cannot be reached (no focus, no clicks, hidden from screen readers); the overlay itself lives in a portal outside it.
 *  Call this BEFORE useFocusTrap: it waits one frame to switch on, so the trap has recorded the opener first, and it switches off first on close,
 *  so focus can return to the opener. */
export function usePageInert(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.getElementById('root');
    let applied = false;
    const raf = requestAnimationFrame(() => { applied = true; inerts++; root?.setAttribute('inert', ''); });
    return () => {
      cancelAnimationFrame(raf);
      if (applied && --inerts === 0) root?.removeAttribute('inert');
    };
  }, [active]);
}

// Open overlays, oldest first. Only the last one reacts to Tab and Esc.
const layers: RefObject<HTMLElement | null>[] = [];
/** True while any modal, drawer or dialog is open: global shortcuts stay quiet then. */
export const isModalOpen = () => layers.length > 0 || locks > 0;
export const isTopLayer = (ref: RefObject<HTMLElement | null>) => layers[layers.length - 1] === ref;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** While `active`: focus moves into `ref` (the `initial` element, else the first control), Tab and Shift+Tab cycle inside it, and on close focus returns to where it was. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean, initial?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    const opener = document.activeElement as HTMLElement | null;
    const home = opener?.closest('tr, li, article, [role="row"]') ?? opener?.parentElement ?? null;
    const label = (opener?.getAttribute('aria-label') || opener?.textContent || '').trim();
    const items = () => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
    if (!root.hasAttribute('tabindex')) root.tabIndex = -1; // so the panel itself can hold focus when it has no control
    layers.push(ref);
    // Next frame, so the keypress that opened this cannot land on a control inside it (Enter on a row would click Close).
    const raf = requestAnimationFrame(() => (initial?.current ?? items()[0] ?? root).focus({ preventScroll: true }));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !isTopLayer(ref)) return;
      const list = items();
      const first = list[0], last = list[list.length - 1];
      if (!first || !last) { e.preventDefault(); root.focus(); return; }
      const at = document.activeElement;
      if (!root.contains(at) || at === root) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      layers.splice(layers.indexOf(ref), 1);
      if (opener) giveFocusBack(opener, home, label);
    };
  }, [active, ref, initial]);
}

const noScroll = { preventScroll: true };

/** Focus the opener; if it is gone (Revoke became Reinstate), its twin by id or label in the same row, else the main landmark. */
function refocus(opener: HTMLElement, home: Element | null, label: string) {
  if (opener.isConnected) return opener.focus(noScroll);
  const twin = (opener.id && document.getElementById(opener.id))
    || (label && home?.isConnected && [...home.querySelectorAll<HTMLElement>('button, a[href], [role="button"]')].find((el) => (el.getAttribute('aria-label') || el.textContent || '').trim() === label));
  if (twin) return twin.focus(noScroll);
  const main = document.querySelector<HTMLElement>('main, [role="main"]');
  if (main && !main.hasAttribute('tabindex')) main.tabIndex = -1;
  main?.focus(noScroll);
}

const isOff = (el: HTMLElement) => (el as HTMLButtonElement).disabled === true;

/** Give focus back now. The action behind a confirm usually re-renders the page a moment later (the opener is replaced, or stays but is
 *  disabled while busy, and the browser drops focus to body), so for 4 s (6 s while still busy) also watch. Whenever focus is on body:
 *  opener attached and enabled -> focus it; attached but disabled -> wait for it to enable; detached -> fallback. If focus is anywhere
 *  else (the person moved it), stop at once and never steal it. */
function giveFocusBack(opener: HTMLElement, home: Element | null, label: string) {
  refocus(opener, home, label);
  if (!opener.isConnected || opener === document.body) return;
  let slowTimer = 0;
  const stop = () => { mo.disconnect(); clearTimeout(timer); clearTimeout(slowTimer); };
  const check = () => {
    const at = document.activeElement;
    if (at && at !== document.body && at !== opener) return stop();
    if (at === opener || (opener.isConnected && isOff(opener))) return; // still ours, or wait until it is enabled
    refocus(opener, home, label);
    stop();
  };
  const mo = new MutationObserver(check);
  const timer = setTimeout(() => {
    if (opener.isConnected && isOff(opener)) slowTimer = window.setTimeout(stop, 2000); else stop();
  }, 4000);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
}
