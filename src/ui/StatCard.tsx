import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

/** The one KPI tile: label row, value row, hint row (always two lines tall, so a row of tiles lines up). Same look as the dashboard `Kpi`. */
export function StatCard({ label, value, hint, tone, icon }: { label: string; value: ReactNode; hint?: string; tone?: 'ok' | 'bad' | 'warn'; icon?: IconName }) {
  return (
    <div className={`kpi statcard${icon ? ' withicon' : ''}${tone ? ' ' + tone : ''}`}>
      {icon && <span className="kpi-ic" aria-hidden="true"><Icon name={icon} size={16} /></span>}
      <span className="kpi-label">{label}</span>
      <b className="kpi-value">{value}</b>
      <span className="kpi-sub">{hint}</span>
    </div>
  );
}
