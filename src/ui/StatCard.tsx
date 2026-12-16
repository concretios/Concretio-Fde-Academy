import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

type Status = 'ok' | 'bad' | 'warn';
type Chip = 'blue' | 'green' | 'amber' | 'navy';
const CHIPS: readonly string[] = ['blue', 'green', 'amber', 'navy'];

/** The one KPI tile: label row, value row, hint row (always two lines tall, so a row of tiles lines up). Same look as the dashboard `Kpi`.
 *  `tone` is either a chip colour for the icon (blue, green, amber, navy; default follows the tile's place in the row) or a status
 *  (ok, warn, bad) that also colours the value. `href` makes the whole tile a link to the list behind the number. */
export function StatCard({ label, value, hint, tone, icon, href }: { label: string; value: ReactNode; hint?: string; tone?: Status | Chip; icon?: IconName; href?: string }) {
  const toneClass = !tone ? '' : CHIPS.includes(tone) ? ` tone-${tone}` : ` ${tone}`;
  const cls = `kpi statcard${icon ? ' withicon' : ''}${toneClass}`;
  const body = (
    <>
      {icon && <span className="kpi-ic" aria-hidden="true"><Icon name={icon} size={18} /></span>}
      <span className="kpi-label">{label}</span>
      <b className="kpi-value">{value}</b>
      <span className="kpi-sub">{hint}</span>
    </>
  );
  return href ? <a className={cls} href={href}>{body}</a> : <div className={cls}>{body}</div>;
}
