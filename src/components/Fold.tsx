// A card whose body folds away under its heading. Used by the course builder so a long page becomes a short list.
// The heading row stays visible when folded and can show a one-line summary, so nothing is hidden without a hint.
import { useState, type ReactNode } from 'react';
import { Icon } from '../ui/icons';

export function Fold({ id, title, count, summary, defaultOpen = false, right, className = '', children }: {
  id: string; title: ReactNode; count?: number; summary?: ReactNode; defaultOpen?: boolean;
  /** Controls shown at the end of the heading while the card is open. */
  right?: ReactNode; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`card stack bld-sec bld-foldsec ${className}`.trim()} aria-labelledby={id}>
      <div className="bld-sechead">
        <button type="button" className="iconbtn plain bld-fold" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={`${id}-body`} aria-label={`${open ? 'Collapse' : 'Expand'} ${typeof title === 'string' ? title : 'this section'}`} title={open ? 'Collapse' : 'Expand'}><Icon name="chevronDown" size={18} /></button>
        <h2 id={id} className="grow"><button type="button" className="bld-sectoggle" onClick={() => setOpen(!open)} tabIndex={-1}>{title}{count !== undefined && <> <span className="count">{count}</span></>}</button></h2>
        {!open && summary && <span className="muted small bld-secsum">{summary}</span>}
        {open && right}
      </div>
      {open && <div id={`${id}-body`} className="stack">{children}</div>}
    </section>
  );
}
