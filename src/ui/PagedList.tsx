import { useEffect, useRef, useState, type ReactNode } from 'react';

/** A long list that shows `pageSize` items, then "Show N more" reveals the next page in place (focus moves to the first new item).
 *  Once expanded the list keeps a maximum height and scrolls inside itself, so the page below never jumps. */
export function PagedList<T>({ items, pageSize = 6, render, getKey, moreHref, empty, label }: {
  items: T[];
  pageSize?: number;
  render: (item: T) => ReactNode;
  getKey: (item: T) => string;
  moreHref?: { href: string; label: string };
  empty?: ReactNode;
  label: string;
}) {
  const [shown, setShown] = useState(pageSize);
  const list = useRef<HTMLUListElement>(null);
  const focusAt = useRef(-1);
  const total = items.length;
  const count = Math.min(shown, total);
  const next = Math.min(pageSize, total - count);
  useEffect(() => {
    if (focusAt.current < 0) return;
    list.current?.children[focusAt.current]?.scrollIntoView({ block: 'nearest' });
    (list.current?.children[focusAt.current] as HTMLElement | undefined)?.focus({ preventScroll: true });
    focusAt.current = -1;
  }, [count]);
  if (total === 0) return <>{empty ?? null}</>;
  return (
    <div className="paged">
      <ul ref={list} className={`paged-list${count > pageSize ? ' expanded' : ''}`} aria-label={label}>
        {items.slice(0, count).map((it) => <li key={getKey(it)} tabIndex={-1}>{render(it)}</li>)}
      </ul>
      {(total > pageSize || moreHref) && (
        <div className="paged-foot">
          <span className="muted small" aria-live="polite">Showing {count} of {total}</span>
          {next > 0 && <button type="button" className="btn ghost sm" onClick={() => { focusAt.current = count; setShown(count + pageSize); }}>Show {next} more</button>}
          {moreHref && <a className="btn ghost sm" href={moreHref.href}>{moreHref.label}</a>}
        </div>
      )}
    </div>
  );
}
