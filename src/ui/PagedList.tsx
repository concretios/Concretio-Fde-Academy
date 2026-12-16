import { useRef, type ReactNode } from 'react';
import { Pager, usePaging } from './Pager';

/** A long list shown `pageSize` items at a time with a Pager footer. After a page change focus moves to the first item.
 *  `moreHref` adds a link ("View all") beside the count, even when everything fits one page. */
export function PagedList<T>({ items, pageSize = 6, render, getKey, moreHref, empty, label }: {
  items: T[];
  pageSize?: number;
  render: (item: T) => ReactNode;
  getKey: (item: T) => string;
  moreHref?: { href: string; label: string };
  empty?: ReactNode;
  label: string;
}) {
  const list = useRef<HTMLUListElement>(null);
  const p = usePaging(items.length, pageSize);
  p.onMoved.current = () => {
    const first = list.current?.children[0] as HTMLElement | undefined;
    first?.scrollIntoView({ block: 'nearest' });
    first?.focus({ preventScroll: true });
  };
  if (items.length === 0) return <>{empty ?? null}</>;
  return (
    <div className="paged">
      <ul ref={list} className="paged-list" aria-label={label}>
        {items.slice(p.start, p.end).map((it) => <li key={getKey(it)} tabIndex={-1}>{render(it)}</li>)}
      </ul>
      <Pager
        total={items.length} size={pageSize} page={p.page} onPage={p.go} label={label}
        extra={moreHref && <a className="btn ghost sm" href={moreHref.href}>{moreHref.label}</a>}
      />
    </div>
  );
}
