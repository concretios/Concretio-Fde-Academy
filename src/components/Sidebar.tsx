import { memo, useEffect, useState, type ReactNode } from 'react';
import { roleOf, useAuth, type Role } from '../lib/auth';
import { href } from '../lib/router';
import { actions, useProgress } from '../lib/store';
import { Icon, type IconName } from '../ui/icons';
import { modKey, setSearchOpen } from './SearchPalette';
import { ProfileMenu } from './ProfileMenu';
import { useMenuCourses } from '../pages/Courses';
import { isFdeRoute } from '../lib/fde';
import { overall } from '../lib/stats';
import { coursePct } from '../lib/people';

const BASE = import.meta.env.BASE_URL;
export const LOGO_FULL = `${BASE}brand/concretio-logo-white.webp`;
export const LOGO_MARK = `${BASE}brand/concretio-balloon.webp`;

interface Props {
  active: string; // first part of the route, updates immediately on click
  /** Second part of the route, for example the course link in #/courses/onboarding. */
  activeSub?: string;
  open: boolean; // mobile drawer
  collapsed: boolean;
  /** The sidebar is unlocked (collapsed to a rail) but open for now because the pointer is over it. */
  peeking?: boolean;
  onToggleCollapsed: () => void;
  onPeek?: (on: boolean) => void;
  onHelp: () => void;
}

/** Does this person review any course, and how many hand-ins wait for them. Looked up again when the page changes. */
function useReviewSummary(enabled: boolean, page: string): { reviewer: boolean; pending: number } {
  const [s, set] = useState({ reviewer: false, pending: 0 });
  useEffect(() => {
    if (!enabled) { set({ reviewer: false, pending: 0 }); return; }
    let live = true;
    fetch('/api/reviews/summary', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j) set({ reviewer: !!j.reviewer, pending: Number(j.pending) || 0 }); }).catch(() => undefined);
    return () => { live = false; };
  }, [enabled, page]);
  return s;
}

type Link = { to: string; label: string; icon: IconName; title: string; on: boolean };

/** How many courses the menu lists before "View all": the rest are one click away in My courses, which has search. */
const MENU_COURSES = 5;

// Open or closed, per group, remembered in this browser. Every group starts open.
const OPEN_KEY = 'nav-groups-closed';
const readClosed = (): string[] => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '[]') as string[]; } catch { return []; } };

/**
 * A titled group that folds, like the sections of Hire: a header with its count and a chevron. Going to a page in a
 * folded group opens it, so the highlight is never hidden; it can be folded again. On the icon rail there is no
 * header to click, so the items always show.
 */
function NavGroup({ id, title, count, rail, holdsActive, children }: { id: string; title: string; count: number; rail: boolean; holdsActive: boolean; children: ReactNode }) {
  const [closed, setClosed] = useState(() => readClosed().includes(id) && !holdsActive);
  const save = (next: boolean) => {
    setClosed(next);
    try { const all = readClosed().filter((x) => x !== id); localStorage.setItem(OPEN_KEY, JSON.stringify(next ? [...all, id] : all)); } catch { /* private mode */ }
  };
  useEffect(() => { if (holdsActive && closed) save(false); }, [holdsActive]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = rail || !closed;
  const toggle = () => save(!closed);
  const bodyId = `navgroup-${id}`;
  return (
    <div className={`navgroup fold${open ? ' open' : ''}`}>
      <button type="button" className="navtoggle lbl" onClick={toggle} aria-expanded={open} aria-controls={bodyId}
        title={open ? `Fold ${title}` : `Show ${title}`}>
        <span className="navtoggle-name">{title}</span>
        <span className="navcount">{count}</span>
        <Icon name="chevronDown" size={14} />
      </button>
      {open && <div className="navbody" id={bodyId}>{children}</div>}
    </div>
  );
}

// The menu is the same on every page. A course never expands inside it: the FDE Program has its own bar on its pages.
// What changes is the role: a learner sees Home and courses, a manager adds the team, an admin adds the admin pages.
function linksFor(role: Role, active: string, sub?: string): { home: Link[]; manage: Link[] } {
  const home: Link[] = [{ to: '#/', label: 'Home', icon: 'home', title: role === 'admin' ? 'Admin dashboard' : role === 'manager' ? 'Team dashboard' : 'Home: your courses', on: active === '' }];
  home.push({ to: '#/insights', label: 'Insights', icon: 'chart', title: role === 'learner' ? 'Your time, streak and quiz results' : role === 'manager' ? 'Your insights and your team' : 'Your insights and the whole organisation', on: active === 'insights' });
  if (role !== 'learner') home.push({ to: '#/courses', label: 'My learning', icon: 'book', title: 'Your own courses and progress', on: active === 'courses' && !sub });
  const manage: Link[] = [];
  if (role === 'admin') manage.push({ to: '#/team', label: 'Teams', icon: 'users', title: 'Every team: attention list and progress by course', on: active === 'team' });
  if (role === 'admin') manage.push({ to: '#/groups', label: 'Groups', icon: 'grid', title: 'People grouped across managers, to assign courses and due dates at once', on: active === 'groups' });
  if (role !== 'learner') manage.push({ to: '#/due', label: 'Due dates', icon: 'calendar', title: role === 'admin' ? 'Set when a course should be finished, with reminders' : 'Set when your team should finish a course, with reminders', on: active === 'due' });
  if (role !== 'learner') manage.push({ to: '#/admin', label: 'FDE detail', icon: 'chart', title: role === 'admin' ? 'FDE Program progress of every learner' : 'FDE Program progress of your direct reports', on: active === 'admin' });
  if (role === 'admin') {
    manage.push({ to: '#/build', label: 'Course builder', icon: 'layers', title: 'Create, edit, publish and archive courses', on: active === 'build' });
    manage.push({ to: '#/certificates', label: 'Certificates', icon: 'award', title: 'Every certificate issued, with revoke', on: active === 'certificates' });
    manage.push({ to: '#/users', label: 'Members and roles', icon: 'pencil', title: 'Members, roles and teams', on: active === 'users' });
    manage.push({ to: '#/activity', label: 'Activity log', icon: 'list', title: 'Who changed what', on: active === 'activity' });
  }
  return { home, manage };
}

function SidebarView({ active, activeSub, open, collapsed, peeking = false, onToggleCollapsed, onPeek, onHelp }: Props) {
  const p = useProgress();
  const auth = useAuth();
  const dark = p.theme === 'dark';
  const role = roleOf(auth.user);
  const signedIn = auth.status === 'user' && !!auth.user;
  const inFde = isFdeRoute(active);
  const listed = useMenuCourses(signedIn);
  const courses = listed.length ? listed : [{ id: 'fde', slug: 'fde', title: 'FDE Program', builtin: true, status: 'published' } as (typeof listed)[number]];
  const { home, manage } = linksFor(role, active, activeSub);
  const reviews = useReviewSummary(signedIn, active);
  if (reviews.reviewer) home.push({ to: '#/reviews', label: reviews.pending ? `Reviews (${reviews.pending})` : 'Reviews', icon: 'check', title: 'Hand-ins and final assessments waiting for your review', on: active === 'reviews' });
  const rail = collapsed && !peeking && !open;
  // In progress first, then not started, then finished; the course you are on always shows, even past the limit.
  const fdePct = overall(p).pct;
  const pctOf = (c: (typeof courses)[number]) => (c.builtin ? fdePct : coursePct(c, p.courses[c.id]));
  const started = (c: (typeof courses)[number]) => (c.builtin ? fdePct > 0 || p.profile.done : !!p.courses[c.id]);
  const rank = (c: (typeof courses)[number]) => { const v = pctOf(c); return v >= 100 ? 2 : started(c) ? 0 : 1; };
  const isOn = (c: (typeof courses)[number]) => (c.builtin ? inFde : active === 'courses' && activeSub === c.slug);
  const ordered = courses.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);
  const shown = ordered.slice(0, MENU_COURSES);
  const current = ordered.find(isOn);
  if (current && !shown.includes(current)) shown.push(current);
  const hidden = ordered.length - shown.length;
  const link = (l: Link) => (
    <a key={l.to} href={l.to} className={l.on ? 'active' : ''} title={l.title} aria-current={l.on ? 'page' : undefined}>
      <Icon name={l.icon} /><span className="lbl">{l.label}</span>
    </a>
  );
  return (
    <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Main navigation" onMouseEnter={() => onPeek?.(true)} onMouseLeave={() => onPeek?.(false)}>
      <div className="brand">
        <a href="#/" className="brandlink" aria-label="Concretio Academy, home">
          <img className="logo-full" src={LOGO_FULL} alt="Concretio" height={24} />
          <img className="logo-mark" src={LOGO_MARK} alt="Concretio" width={28} height={28} />
        </a>
        <button className="iconbtn collapse-btn" onClick={onToggleCollapsed}
          aria-label={collapsed || peeking ? 'Lock the sidebar open' : 'Unlock: collapse the sidebar, open it on hover'}
          title={collapsed || peeking ? 'Lock the sidebar open ([)' : 'Collapse; it opens when you hover ([)'}>
          <Icon name={collapsed || peeking ? 'chevronsRight' : 'chevronsLeft'} />
        </button>
      </div>
      <div className="product lbl">Academy</div>

      <button className="searchbtn" onClick={() => setSearchOpen(true)} title={`Search (${modKey} K)`}>
        <Icon name="search" /><span className="lbl">Search</span><kbd className="lbl">{modKey} K</kbd>
      </button>

      <nav className="nav" aria-label="Pages">
        <div className="navgroup">{home.map(link)}</div>
        <NavGroup id="courses" title="Courses" count={courses.length} rail={rail} holdsActive={!!current}>
          {shown.map((c) => {
            const on = isOn(c);
            const v = pctOf(c);
            return (
              <a key={c.id} href={c.builtin ? '#/fde' : href('courses', c.slug)} className={on ? 'active' : ''} title={`${c.title}${v ? `, ${v}% done` : ''}`} aria-current={on ? 'page' : undefined}>
                <Icon name={c.builtin ? 'award' : 'book'} /><span className="lbl">{c.builtin ? 'FDE Program' : shortTitle(c.title)}</span>
                {v >= 100 && <span className="navdone lbl" aria-label="finished"><Icon name="check" size={13} /></span>}
              </a>
            );
          })}
          {hidden > 0 && (
            <a href="#/courses" className={`navmore${active === 'courses' && !activeSub && role === 'learner' ? ' active' : ''}`} title="Every course, with search">
              <Icon name="more" /><span className="lbl">View all {courses.length} courses</span>
            </a>
          )}
        </NavGroup>
        {manage.length > 0 && (
          <NavGroup id="manage" title={role === 'admin' ? 'Manage' : 'My team'} count={manage.length} rail={rail} holdsActive={manage.some((l) => l.on)}>
            {manage.map(link)}
          </NavGroup>
        )}
      </nav>

      <div className="side-foot">
        {signedIn ? (
          <ProfileMenu onHelp={onHelp} />
        ) : (
          <>
            <a className="account" href="#/login" title="Sign in to save progress across devices">
              <span className="avatar"><Icon name="login" size={16} /></span>
              <span className="lbl"><b>Sign in</b><small>{auth.status === 'unavailable' ? 'Server offline, saving locally' : 'Save progress to your account'}</small></span>
            </a>
            {/* Signed-in people get the theme and shortcuts in the profile menu; guests have no menu, so they keep these. */}
            <div className="footbtns">
              <button className="iconbtn" onClick={() => actions.setTheme(dark ? 'light' : 'dark')} title={dark ? 'Switch to light theme' : 'Switch to dark theme'} aria-label="Toggle theme">
                <Icon name={dark ? 'sun' : 'moon'} />
              </button>
              <button className="iconbtn" onClick={onHelp} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
                <Icon name="keyboard" />
              </button>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

// The menu has little room: "Onboarding: your first week at Concretio" shows as "Onboarding".
const shortTitle = (t: string) => t.split(':')[0]!.trim();

// Re-render only when navigation or progress actually changes, not when the page content does.
export const Sidebar = memo(SidebarView);
