import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Page state for `total` items in pages of `size`. The page resets to 1 when the list shrinks below it (filters, search).
 *  `go` changes page from the pager and flags it, so `onMoved` (set by the caller to focus the first row) runs after that
 *  page has rendered, and only then, never after a filter or the first render. */
export function usePaging(total: number, size: number) {
  const [page, setPage] = useState(1);
  const moved = useRef(false);
  const onMoved = useRef<() => void>(() => {});
  const pages = Math.max(1, Math.ceil(total / size));
  const cur = Math.min(page, pages);
  useEffect(() => { if (page > pages) setPage(1); }, [page, pages]);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    onMoved.current();
  }, [cur]);
  const go = (n: number) => { moved.current = true; setPage(Math.min(Math.max(1, n), pages)); };
  const start = (cur - 1) * size;
  return { page: cur, start, end: Math.min(start + size, total), go, onMoved };
}

/** First, last, the current page and one neighbour each side. `null` is an ellipsis; a single hidden page shows its number instead. */
function pageItems(page: number, pages: number): (number | null)[] {
  const nums = [...new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  nums.forEach((n, i) => {
    const prev = nums[i - 1];
    if (prev !== undefined && n - prev === 2) out.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) out.push(null);
    out.push(n);
  });
  return out;
}

/** Page footer: "Showing 11-20 of 52" on the left; Previous, numbered pages and Next on the right. Hidden when everything fits one
 *  page, unless `extra` is given (e.g. a "View all" link), which then sits beside the count. Buttons, never links. */
export function Pager({ total, size, page, onPage, label, className = '', extra }: {
  total: number; size: number; page: number; onPage: (n: number) => void; label?: string; className?: string; extra?: ReactNode;
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (total <= size && !extra) return null;
  const start = (page - 1) * size + 1;
  const end = Math.min(page * size, total);
  return (
    <nav className={`pager paged-foot ${className}`} aria-label={label ? `Pagination: ${label}` : 'Pagination'}>
      <span className="pager-range muted small" role="status" aria-live="polite">Showing {start === end ? start : `${start}-${end}`} of {total}</span>
      {pages > 1 && (
        <div className="pager-ctl">
          <button type="button" className="pager-btn pager-step" aria-disabled={page <= 1 || undefined} onClick={() => page > 1 && onPage(page - 1)}>Previous</button>
          {pageItems(page, pages).map((it, i) => it === null
            ? <span key={`gap${i}`} className="pager-gap" aria-hidden="true">…</span>
            : <button key={it} type="button" className="pager-btn pager-num" aria-label={`Page ${it}`} aria-current={it === page ? 'page' : undefined} onClick={() => it !== page && onPage(it)}>{it}</button>)}
          <button type="button" className="pager-btn pager-step" aria-disabled={page >= pages || undefined} onClick={() => page < pages && onPage(page + 1)}>Next</button>
        </div>
      )}
      {extra}
    </nav>
  );
}
