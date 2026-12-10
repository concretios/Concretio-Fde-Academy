import type { ReactNode } from 'react';

/** The one KPI tile: label row, value row, hint row (always two lines tall, so a row of tiles lines up). Same look as the dashboard `Kpi`. */
export function StatCard({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: 'ok' | 'bad' | 'warn' }) {
  return (
    <div className={`kpi statcard${tone ? ' ' + tone : ''}`}>
      <span className="kpi-label">{label}</span>
      <b className="kpi-value">{value}</b>
      <span className="kpi-sub">{hint}</span>
    </div>
  );
}
