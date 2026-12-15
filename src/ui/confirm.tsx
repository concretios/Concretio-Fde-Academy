// Imperative confirm dialog: `if (!(await ask({ ... }))) return;`. Mount <ConfirmHost /> once at the app root (App.tsx).
// Only one dialog at a time: a second ask() while one is open resolves false at once (so a double click on a trigger cannot stack dialogs or run the action twice).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './Modal';
import { Button } from './index';
import '../styles/confirm.css';

export interface AskOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  /** The person must type this exactly before Confirm turns on. */
  typeToConfirm?: string;
  /** Start on Cancel even when the action is not dangerous, so a stray Enter changes nothing. */
  cancelFirst?: boolean;
  /** Ask for a written reason; Confirm stays off until it is not blank. Use askReason, which returns the text. */
  reasonLabel?: string;
  /** Label and value pairs shown in a box above the reason, e.g. who is affected and who will be emailed. */
  facts?: [string, string][];
  /** One click reasons for the textarea; the person can still edit the text. */
  presets?: string[];
}
interface Pending extends AskOptions { id: number; done: (ok: boolean, reason?: string) => void }

let pending: Pending | null = null;
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function ask(o: AskOptions): Promise<boolean> {
  return open(o).then((r) => r !== null);
}

/** Like ask, but the person must write a reason first. Resolves to the trimmed reason, or null on Cancel. */
export function askReason(o: Omit<AskOptions, 'reasonLabel'> & { reasonLabel?: string }): Promise<string | null> {
  return open({ ...o, reasonLabel: o.reasonLabel ?? 'Reason' });
}

function open(o: AskOptions): Promise<string | null> {
  if (pending) return Promise.resolve(null);
  return new Promise<string | null>((resolve) => {
    pending = { ...o, id: ++seq, done: (ok, reason) => { pending = null; emit(); resolve(ok ? reason ?? '' : null); } };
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
  const [reason, setReason] = useState('');
  const settled = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const why = useRef<HTMLTextAreaElement>(null);
  const danger = p.tone !== 'primary';
  const ready = (!p.typeToConfirm || typed.trim() === p.typeToConfirm) && (!p.reasonLabel || !!reason.trim());
  const finish = (ok: boolean) => { if (settled.current) return; settled.current = true; p.done(ok, reason.trim()); };
  return (
    <Modal open onClose={() => finish(false)} label={p.title} kind="dialog" className={`cfm ${danger ? 'danger' : 'primary'}`} initialFocus={p.typeToConfirm ? field : p.reasonLabel ? why : danger || p.cancelFirst ? cancel : confirm}>
      <div className="cfm-main">
        <span className="cfm-ic" aria-hidden="true">
          {danger
            ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></svg>
            : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9.5" /><path d="M12 11v5M12 8h.01" /></svg>}
        </span>
        <div className="cfm-text">
          <h2 className="cfm-title">{p.title}</h2>
          {p.body && <div className="cfm-body">{p.body}</div>}
          {p.typeToConfirm && (
            <label className="cfm-field"><span>Type <b>{p.typeToConfirm}</b> to confirm</span>
              <input ref={field} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Type ${p.typeToConfirm} to confirm`}
                onKeyDown={(e) => { if (e.key === 'Enter' && ready) finish(true); }} />
            </label>
          )}
          {p.facts?.length ? (
            <dl className="cfm-facts">{p.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          ) : null}
          {p.reasonLabel && (
            <div className="cfm-field">
              <label htmlFor="cfm-reason"><span>{p.reasonLabel} <em>(required)</em></span></label>
              {p.presets?.length ? (
                <div className="cfm-chips" role="group" aria-label="Quick reasons">
                  {p.presets.map((t) => <button key={t} type="button" className="cfm-chip" aria-pressed={reason === t} onClick={() => { setReason(t); why.current?.focus(); }}>{t}</button>)}
                </div>
              ) : null}
              <textarea id="cfm-reason" ref={why} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} aria-required="true" aria-describedby="cfm-count" placeholder="Say why. This is sent in the email." />
              <small id="cfm-count" className="cfm-count">{reason.length} / 500</small>
            </div>
          )}
        </div>
      </div>
      <div className="cfm-foot">
        <Button ref={cancel} onClick={() => finish(false)}>Cancel</Button>
        <Button ref={confirm} variant={danger ? 'danger' : 'primary'} className={danger ? 'solid' : ''} disabled={!ready} onClick={() => finish(true)}>{p.confirmLabel}</Button>
      </div>
    </Modal>
  );
}
