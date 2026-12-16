import { Button } from './index';

/** A request failed: a plain message and a way to try again. `error` is the text useApi gives (server text or a connection message). */
export function LoadError({ error, onRetry, title }: { error: string; onRetry?: () => void; title?: string }) {
  // A server crash or an HTML error page is not something the person can act on: say that, and keep real messages as they are.
  const text = /^Could not load \(5\d\d\)$|^Unexpected token|^Failed to fetch$/.test(error) ? 'Something went wrong on our side. Try again in a moment.' : error;
  return (
    <div className="card notice stack" role="alert">
      {title && <b>{title}</b>}
      <span>{text}</span>
      {onRetry && <div><Button size="sm" onClick={onRetry}>Try again</Button></div>}
    </div>
  );
}
