// Imperative confirm dialog: `if (!(await ask({ ... }))) return;`. Mount <ConfirmHost /> once at the app root (App.tsx).
// Only one dialog at a time: a second ask() while one is open resolves false at once (so a double click on a trigger cannot stack dialogs or run the action twice).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './Modal';
import { Button } from './index';

export interface AskOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  /** The person must type this exactly before Confirm turns on. */
  typeToConfirm?: string;
  /** Start on Cancel even when the action is not dangerous, so a stray Enter changes nothing. */
  cancelFirst?: boolean;
}
interface Pending extends AskOptions { id: number; done: (ok: boolean) => void }

let pending: Pending | null = null;
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function ask(o: AskOptions): Promise<boolean> {
  if (pending) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    pending = { ...o, id: ++seq, done: (ok) => { pending = null; emit(); resolve(ok); } };
    emit();
  });
}

const SHIELD_MS = 350;
const stopDefault = (e: { preventDefault: () => void }) => e.preventDefault(); // a click on the shield must not move focus to body

export function ConfirmHost() {
  const p = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pending);
  // After the dialog closes, a transparent layer eats pointer events for a moment: the second click of a fast double click
  // would otherwise land on whatever sits under the dialog. Keyboard and focus are untouched (it is not focusable).
  const [shield, setShield] = useState(false);
  const wasOpen = useRef(false);
  useLayoutEffect(() => {
    if (p) { wasOpen.current = true; setShield(false); return; }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setShield(true);
    const t = setTimeout(() => setShield(false), SHIELD_MS);
    return () => clearTimeout(t);
  }, [p]);
  // If the host goes away with a dialog open, settle it as Cancel so the caller does not hang and the next ask() is not refused.
  useEffect(() => () => { pending?.done(false); }, []);
  return (
    <>
      {p && <ConfirmDialog key={p.id} p={p} />}
      {shield && !p && createPortal(<div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 280 }} onMouseDown={stopDefault} onPointerDown={stopDefault} onClick={stopDefault} />, document.body)}
    </>
  );
}

function ConfirmDialog({ p }: { p: Pending }) {
  const [typed, setTyped] = useState('');
  const settled = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const danger = p.tone !== 'primary';
  const ready = !p.typeToConfirm || typed.trim() === p.typeToConfirm;
  const finish = (ok: boolean) => { if (settled.current) return; settled.current = true; p.done(ok); };
  return (
    <Modal open onClose={() => finish(false)} label={p.title} kind="dialog" className="confirm" initialFocus={p.typeToConfirm ? field : danger || p.cancelFirst ? cancel : confirm}>
      <h2>{p.title}</h2>
      {p.body && <div className="cbody">{p.body}</div>}
      {p.typeToConfirm && (
        <label className="bld-field"><span>Type <b>{p.typeToConfirm}</b> to confirm</span>
          <input ref={field} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Type ${p.typeToConfirm} to confirm`}
            onKeyDown={(e) => { if (e.key === 'Enter' && ready) finish(true); }} />
        </label>
      )}
      <div className="cfoot">
        <Button ref={cancel} onClick={() => finish(false)}>Cancel</Button>
        <Button ref={confirm} variant={danger ? 'danger' : 'primary'} className={danger ? 'solid' : ''} disabled={!ready} onClick={() => finish(true)}>{p.confirmLabel}</Button>
      </div>
    </Modal>
  );
}
