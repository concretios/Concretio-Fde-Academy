// The one overlay primitive: drawers and centered dialogs. Portal to body, scroll lock, focus trap, Esc closes the top one only.
// Enter is animated with motion (m.div: scrim fade, panel slide or scale). Exit is a copy of the panel that fades out on its own (see useExitGhost),
// so scroll lock, focus return and the "top layer" all release the moment closing starts.
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { m } from 'motion/react';
import { isTopLayer, useFocusTrap, usePageInert, useScrollLock } from '../lib/dialog';
import { Icon } from './icons';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  label: string;
  kind: 'drawer' | 'dialog';
  /** Other keys while this is the top overlay (listens on window, so it works wherever focus sits inside). */
  onKeyDown?: (e: KeyboardEvent) => void;
  /** Styling of the panel: drawer, admdrawer or palette. */
  className?: string;
  /** Control to focus first; default is the first control in the panel. */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const EASE = [0.16, 1, 0.3, 1] as const; // DESIGN.md: enter about 300 ms, exit about 200 ms
const ENTER_S = 0.3;
const EXIT_MS = 200;

/** Most callers stop rendering a Modal to close it, so there is nothing left for an exit animation to run on. When the Modal goes away, a copy of its
 *  scrim and panel is put back on the page, inert and hidden from screen readers, and fades out in EXIT_MS. */
function useExitGhost(open: boolean, kind: ModalProps['kind'], nodes: RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (!open) return;
    const els = nodes.map((n) => n.current);
    return () => {
      // Still attached means this is only the dev-mode StrictMode re-run, not a real close.
      if (els.some((el) => !el || el.isConnected || typeof el.animate !== 'function')) return;
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      els.forEach((el, i) => {
        const ghost = el!.cloneNode(true) as HTMLElement;
        ghost.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        ghost.removeAttribute('id');
        ghost.setAttribute('inert', '');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.pointerEvents = 'none';
        document.body.appendChild(ghost);
        const to: Keyframe = { opacity: 0 };
        if (i === 1 && !calm) to.transform = kind === 'drawer' ? 'translateX(40px)' : 'translateY(8px) scale(0.98)';
        const done = () => ghost.remove();
        ghost.animate([to], { duration: EXIT_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }).finished.then(done, done);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the refs are stable
  }, [open, kind]);
}

export function Modal({ open, onClose, label, kind, onKeyDown, className = '', initialFocus, children }: ModalProps) {
  const scrim = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, onKeyDown });
  latest.current = { onClose, onKeyDown };
  useScrollLock(open);
  usePageInert(open); // before useFocusTrap, see usePageInert
  useFocusTrap(panel, open, initialFocus);
  useExitGhost(open, kind, [scrim, panel]);
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      if (!isTopLayer(panel)) return;
      if (e.key === 'Escape') { e.preventDefault(); latest.current.onClose(); } else latest.current.onKeyDown?.(e);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open]);
  if (!open) return null;
  // MotionConfig (reducedMotion="user") drops the slide and scale for people who ask for less motion and keeps the fade.
  const from = kind === 'drawer' ? { opacity: 0, x: 40 } : { opacity: 0, y: 12, scale: 0.98 };
  const to = kind === 'drawer' ? { opacity: 1, x: 0 } : { opacity: 1, y: 0, scale: 1 };
  return createPortal(
    <>
      <m.div ref={scrim} className={`overlay mk-${kind}`} onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: ENTER_S, ease: EASE }} />
      <m.div ref={panel} className={`modal mk-${kind} ${className}`} role="dialog" aria-modal="true" aria-label={label} initial={from} animate={to} transition={{ duration: ENTER_S, ease: EASE }}>{children}</m.div>
    </>,
    document.body,
  );
}

/** The close control for a Modal header. */
export function CloseButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return <button type="button" className={`iconbtn plain ${className}`} onClick={onClick} aria-label="Close"><Icon name="x" size={18} /></button>;
}
