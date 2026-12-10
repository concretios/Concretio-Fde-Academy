import type { MouseEventHandler } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { Icon, type IconName } from './icons';

/** The one pattern for an action in a table row: an icon with its name as a tooltip (hover and keyboard focus, after about 300 ms).
 *  The name is also the accessible label. Needs the one `Tooltip.Provider` at the app root (src/main.tsx). The tooltip is portalled to the body, so a table wrapper with overflow hidden never clips it. */
export function IconButton({ icon, label, onClick, tone = 'default', disabled }: { icon: IconName; label: string; onClick: MouseEventHandler<HTMLButtonElement>; tone?: 'default' | 'danger'; disabled?: boolean }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" className={`rowact${tone === 'danger' ? ' danger' : ''}`} aria-label={label} onClick={onClick} disabled={disabled}>
          <Icon name={icon} size={18} />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="ui-tip" side="top" sideOffset={6}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
