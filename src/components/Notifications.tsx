import { useEffect, useRef, useState } from 'react';
import { roleOf, useAuth, type Role } from '../lib/auth';
import { Icon } from '../ui/icons';
import { useSearchOpen } from './SearchPalette';

interface Note { id: string; text: string; link: string | null; at: number; read: boolean }

const POLL_MS = 60_000;
// What shows up in the bell, by role, for an empty panel.
const EMPTY: Record<Role, string> = {
  learner: 'Nothing yet. New courses, certificates, due dates and changes to your account show up here.',
  manager: 'Nothing yet. What your team completes, who joins it, and changes to your account show up here.',
  admin: 'Nothing yet. New members, lockouts, role changes and course changes show up here.',
};

function when(t: number) {
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

async function markRead(ids?: string[]) {
  await fetch('/api/notifications/read', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids ? { ids } : {}) }).catch(() => undefined);
}

/** Bell with an unread count and a panel of the signed-in person's notifications. Shown to every role. */
export function NotificationBell({ className = '' }: { className?: string }) {
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  // Search opens over the page; a panel left open would sit on top of it.
  const searching = useSearchOpen();
  useEffect(() => { if (searching) setOpen(false); }, [searching]);

  const load = () => {
    fetch('/api/notifications', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) { setNotes(j.notifications); setUnread(j.unread); } })
      .catch(() => undefined);
  };

  useEffect(() => {
    if (auth.status !== 'user') return;
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    return () => clearInterval(t);
  }, [auth.status, auth.user?.id]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector<HTMLElement>('.notifbtn')?.focus(); } };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('hashchange', close);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); window.removeEventListener('hashchange', close); };
  }, [open]);

  if (auth.status !== 'user') return null;

  const toggle = () => { if (!open) load(); setOpen(!open); };
  const readAll = async () => { setNotes((n) => n.map((x) => ({ ...x, read: true }))); setUnread(0); await markRead(); };
  const go = async (n: Note) => {
    if (!n.read) { setNotes((all) => all.map((x) => (x.id === n.id ? { ...x, read: true } : x))); setUnread((u) => Math.max(0, u - 1)); await markRead([n.id]); }
    setOpen(false);
    if (n.link) window.location.hash = n.link.replace(/^#/, '');
  };

  return (
    <div className={`notif ${className}`} ref={box}>
      <button type="button" className="notifbtn" onClick={toggle} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} aria-expanded={open}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="notifdot">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="notifpanel" role="dialog" aria-label="Notifications">
          <div className="notifhead">
            <b>Notifications</b>
            {unread > 0 && <button type="button" className="admlink" onClick={() => void readAll()}>Mark all read</button>}
          </div>
          {notes.length === 0 ? (
            <p className="notifempty">{EMPTY[roleOf(auth.user)]}</p>
          ) : (
            <ul className="notiflist">
              {notes.map((n) => (
                <li key={n.id}>
                  <button type="button" className={n.read ? '' : 'unread'} title={n.text} onClick={() => void go(n)}>
                    <span className="notiftext">{n.text}</span>
                    <span className="notifwhen">{when(n.at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
