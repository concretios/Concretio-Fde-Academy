// Imperative confirm dialog: `if (!(await ask({ ... }))) return;`. Mount <ConfirmHost /> once (App.tsx).
// Only one dialog at a time: a second ask() while one is open resolves false at once (so a double click on a trigger cannot stack dialogs or run the action twice).
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal } from './Modal';
import { Button } from './index';

export interface AskOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  /** The person must type this exactly before Confirm turns on. */
  typeToConfirm?: string;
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

export function ConfirmHost() {
  const p = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => pending);
  return p ? <ConfirmDialog key={p.id} p={p} /> : null;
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
    <Modal open onClose={() => finish(false)} label={p.title} kind="dialog" className="confirm" initialFocus={p.typeToConfirm ? field : danger ? cancel : confirm}>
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
