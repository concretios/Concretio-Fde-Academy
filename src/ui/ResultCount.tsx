/** Says how many rows a search or filter left, for screen readers only: the list changes but nothing else on the page announces it. */
export function ResultCount({ n, what = 'people' }: { n: number; what?: string }) {
  return <p className="sr-only" role="status" aria-live="polite">{n === 0 ? `No ${what} match` : `${n} ${what} match`}</p>;
}
