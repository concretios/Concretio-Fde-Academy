/** A placeholder for content that is still loading: grey bars that shimmer. Use it instead of a spinner inside a card or list. */
export function Skeleton({ className = '', lines = 1 }: { className?: string; lines?: number }) {
  return (
    <div className={`skeleton ${className}`} aria-hidden="true">
      {Array.from({ length: Math.max(1, lines) }, (_, i) => <i key={i} />)}
    </div>
  );
}
