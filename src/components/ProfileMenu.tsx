import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchOpen } from './SearchPalette';
import { roleOf, signOut, useAuth } from '../lib/auth';
import { useFocusTrap, useScrollLock } from '../lib/dialog';
import { actions, useProgress } from '../lib/store';
import { ask } from '../ui/confirm';
import { Icon } from '../ui/icons';

const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', learner: 'Learner' } as const;

/**
 * The signed-in person's card at the foot of the sidebar. Clicking it opens a menu with My account,
 * Switch account, the theme switch and Sign out. The menu is fixed to the screen because the sidebar clips overflow.
 */
export function ProfileMenu({ onHelp }: { onHelp: () => void }) {
  const auth = useAuth();
  const p = useProgress();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; bottom: number }>({ left: 12, bottom: 80 });
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const dark = p.theme === 'dark';
  const searching = useSearchOpen();
  useEffect(() => { if (searching) setOpen(false); }, [searching]);
  // The page behind cannot scroll while the menu is open (a wheel turn or scroll closes it instead), and focus returns to the chip on close.
  useScrollLock(open);
  useFocusTrap(menu, open);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    document.addEventListener('wheel', close, { passive: true });
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
      document.removeEventListener('wheel', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('hashchange', close);
    };
  }, [open]);

  if (auth.status !== 'user' || !auth.user) return null;
  const u = auth.user;

  const toggle = () => {
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 268)), bottom: window.innerHeight - r.top + 8 });
    setOpen((o) => !o);
  };
  const out = async (next: string) => { setOpen(false); await signOut(); window.location.hash = next; };
  const leave = async () => { setOpen(false); if (!(await ask({ title: 'Sign out?', body: 'You will need to sign in again to continue your courses. Your progress is saved.', confirmLabel: 'Sign out', tone: 'primary', cancelFirst: true }))) return; await out('/'); };

  return (
    <>
      <button ref={btn} type="button" className="account profbtn" onClick={toggle} aria-haspopup="menu" aria-expanded={open} title={`${u.name}, ${u.email}`}>
        <span className="avatar">{(u.name || u.email)[0]!.toUpperCase()}</span>
        {/* The role, not "Saved to your account": saving is silent and only shows up here when it is slow or fails. */}
        <span className="lbl"><b>{u.name}</b><small className={auth.sync === 'error' ? 'warnText' : ''}>{auth.sync === 'error' ? 'Not saved, retrying' : auth.sync === 'saving' ? 'Saving...' : ROLE_LABEL[roleOf(u)]}</small></span>
        <span className="lbl profchev" aria-hidden="true">⌃</span>
      </button>
      {/* In a portal: the sidebar clips and contains fixed children, which cut the menu at its edge. */}
      {open && createPortal(
        <div ref={menu} className="profmenu" role="menu" aria-label="Account menu" style={{ left: pos.left, bottom: pos.bottom }}>
          <div className="profhead">
            <b>{u.name}</b>
            <small>{u.email}</small>
            <span className="profrole">{ROLE_LABEL[roleOf(u)]}</span>
          </div>
          <a role="menuitem" href="#/profile" onClick={() => setOpen(false)}><Icon name="users" size={16} />My profile</a>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onHelp(); }}><Icon name="keyboard" size={16} />Keyboard shortcuts</button>
          <button type="button" role="menuitemcheckbox" aria-checked={dark} onClick={() => actions.setTheme(dark ? 'light' : 'dark')}>
            <Icon name="moon" size={16} />Dark theme<span className={`profswitch${dark ? ' on' : ''}`} aria-hidden="true"><i /></span>
          </button>
          <hr />
          <button type="button" role="menuitem" onClick={() => void out('/login')}><Icon name="users" size={16} />Switch account</button>
          <button type="button" role="menuitem" className="profout" onClick={() => void leave()}><Icon name="login" size={16} />Sign out</button>
        </div>,
        document.body,
      )}
    </>
  );
}
