// The one overlay primitive: drawers and centered dialogs. Portal to body, scroll lock, focus trap, Esc closes the top one only.
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { isTopLayer, useFocusTrap, useScrollLock } from '../lib/dialog';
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

export function Modal({ open, onClose, label, kind, onKeyDown, className = '', initialFocus, children }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, onKeyDown });
  latest.current = { onClose, onKeyDown };
  useScrollLock(open);
  useFocusTrap(panel, open, initialFocus);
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
  return createPortal(
    <>
      <div className={`overlay mk-${kind}`} onClick={onClose} />
      <div ref={panel} className={`modal mk-${kind} ${className}`} role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </>,
    document.body,
  );
}

/** The close control for a Modal header. */
export function CloseButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return <button type="button" className={`iconbtn plain ${className}`} onClick={onClick} aria-label="Close"><Icon name="x" size={18} /></button>;
}
