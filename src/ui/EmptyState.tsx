import type { ReactNode } from 'react';

/** Nothing here yet: say what it is and what to do next. `action` is usually a Button or LinkButton. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <b>{title}</b>
      {hint && <p className="muted">{hint}</p>}
      {action}
    </div>
  );
}
