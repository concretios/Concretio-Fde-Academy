import { useCallback, useEffect, useRef, useState } from 'react';
import { SearchPalette, ShortcutsHelp, modKey, setSearchOpen } from './components/SearchPalette';
import { Sidebar, LOGO_FULL } from './components/Sidebar';
import { TreeOverlay } from './components/Tree';
import { CourseBar } from './components/CourseBar';
import { initAuth, roleOf, useAuth } from './lib/auth';
import { isModalOpen, useFocusTrap, useScrollLock } from './lib/dialog';
import { href, useRouteState } from './lib/router';
import { nextAction } from './lib/stats';
import { useProgress } from './lib/store';
import { KnowledgePage, LessonPage, PathPage } from './pages/Learn';
import { UsersPage } from './pages/Users';
import { ActivityPage } from './pages/Activity';
import { CatalogPage, CoursePage, ProfilePage } from './pages/Courses';
import { CourseBuilderPage } from './pages/CourseBuilder';
import { ReviewsPage } from './pages/Reviews';
import { VerifyPage } from './pages/Certificates';
import { CertificatesAdminPage } from './pages/CertificatesAdmin';
import { InsightsPage } from './pages/Insights';
import { DueDatesPage } from './pages/DueDates';
import { GroupsPage } from './pages/Groups';
import { startHeartbeat } from './lib/heartbeat';
import { AdminHome, TeamPage } from './pages/Dashboards';
import { NotificationBell } from './components/Notifications';
import { isFdeRoute } from './lib/fde';
import { JourneyPage } from './pages/Journey';
import { AuthScreen, ResetPage } from './pages/AuthScreen';
import { Onboarding } from './pages/Onboarding';
import { SetupPage } from './pages/Setup';
import { TiersPage } from './pages/Tiers';
import { SalesforcePage } from './pages/Salesforce';
import { CertificatePage } from './pages/Certificate';
import { WallPage } from './pages/Wall';
import { Celebration } from './components/Celebration';
import { CourseWatch } from './components/CourseWatch';
import { startAcademyWatch } from './lib/academyMilestones';
import { LoginPage } from './pages/Login';
import { Dashboard, ProgressPage } from './pages/Overview';
import { GlossaryPage, StartPage } from './pages/Start';
import { AssignmentsPage, FinalPage, PlaygroundPage, ResourcesPage } from './pages/Practice';
import { Button, ConceptDrawer, LinkButton, PageHead } from './ui';
import { ConfirmHost } from './ui/confirm';
import { Icon } from './ui/icons';

const COLLAPSE_KEY = 'cca-sidebar-collapsed';

// A verify link typed as a path (/verify/CIO-...) opens the same page as the hash link.
const pathVerify = /^\/verify\/([^/]+)\/?$/.exec(window.location.pathname);
if (pathVerify) window.history.replaceState(null, '', `/#/verify/${pathVerify[1]}`);

function typing(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || !!el.closest?.('[role=combobox],[role=textbox],[role=listbox],[role=dialog]'));
}

/** Routes only some roles may open. Every other route is open to anyone signed in. */
const ROUTE_ROLES: Record<string, readonly ('admin' | 'manager' | 'learner')[]> = {
  users: ['admin'], activity: ['admin'], groups: ['admin'], certificates: ['admin'], build: ['admin'],
  due: ['admin', 'manager'], team: ['admin', 'manager'],
};

/** The two exits of a dead end: Home, and one step back in history. */
function Exits() {
  return <div className="row" style={{ marginTop: 12 }}><LinkButton href={href()}>Back to Home</LinkButton><Button variant="ghost" onClick={() => window.history.back()}>Go back</Button></div>;
}

function NotForYourRole({ admins }: { admins: boolean }) {
  return (
    <>
      <PageHead title="Not available">
        {admins ? 'This page is for admins only.' : 'This page is for managers and admins.'} Ask an admin if you need access.
      </PageHead>
      <Exits />
    </>
  );
}

function AppInner() {
  const { now, page: route } = useRouteState();
  const p = useProgress();
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; } });
  const gPressed = useRef(0);
  // True once the first load of a signed-in learner's saved progress has finished (or failed), so a returning
  // learner never flashes the setup questions while their saved answers are still arriving.
  const [loaded, setLoaded] = useState(false);

  const toggleCollapsed = useCallback(() => setCollapsed((c) => { const n = !c; try { localStorage.setItem(COLLAPSE_KEY, n ? '1' : '0'); } catch { /* ignore */ } return n; }), []);
  const openHelp = useCallback(() => setHelp(true), []);
  // Unlocked sidebar: a slim rail that opens over the page while the pointer is on it (after a short delay, so
  // passing over it does not flicker). The arrow button locks it open or unlocks it again.
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout>>();
  const onPeek = useCallback((on: boolean) => {
    clearTimeout(peekTimer.current);
    if (!window.matchMedia('(hover: hover) and (min-width: 980px)').matches) return;
    peekTimer.current = setTimeout(() => setPeek(on), on ? 120 : 220);
  }, []);
  const lockToggle = useCallback(() => { clearTimeout(peekTimer.current); setPeek(false); toggleCollapsed(); }, [toggleCollapsed]);
  const progressRef = useRef(p);
  progressRef.current = p;
  // A manager or admin who never answered the FDE setup questions goes Home with the shortcuts, not into the wizard.
  const homeFirst = useRef(false);
  homeFirst.current = auth.status === 'user' && roleOf(auth.user) !== 'learner' && !p.profile.done;

  useEffect(() => { document.documentElement.dataset.theme = p.theme; }, [p.theme]);
  useEffect(() => { void initAuth(); startAcademyWatch(); }, []);
  // Time on lessons is counted only for signed-in people (see lib/heartbeat).
  useEffect(() => { if (auth.status === 'user') startHeartbeat(); }, [auth.status]);
  useEffect(() => setOpen(false), [now.join('/')]);
  // The mobile drawer behaves like a modal: the page behind cannot scroll or be reached, Tab stays in the drawer, Esc closes it.
  const drawerRef = useRef<HTMLElement>(null);
  useScrollLock(open);
  useFocusTrap(drawerRef, open);
  useEffect(() => {
    if (!open) return;
    const main = mainRef.current;
    main?.setAttribute('inert', '');
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onEsc);
    return () => { main?.removeAttribute('inert'); window.removeEventListener('keydown', onEsc); };
  }, [open]);
  // Each page gets its own tab title (its heading), and after a move to another page the keyboard starts at the top of it.
  const mainRef = useRef<HTMLElement>(null);
  const routeKey = route.join('/');
  useEffect(() => {
    // Sub-routes share a heading with their parent or sibling (#/insights/team and #/team, #/tiers/1), so they add the route's own label.
    const set = () => {
      const h = document.querySelector('h1')?.textContent?.trim();
      const [a, b] = route;
      const t = !h ? '' : !b ? h : a === 'insights' ? `Insights: ${h}` : a === 'playground' ? `Playground: ${b}` : a === 'tiers' ? `${h}: Tier ${b}` : h;
      document.title = t ? `${t} | Concretio Academy` : 'Concretio Academy';
    };
    set();
    const t = setTimeout(set, 600); // a page that loads its data shows its real heading a moment later
    return () => clearTimeout(t);
  }, [routeKey, auth.status, loaded]);
  const firstRoute = useRef(true);
  useEffect(() => {
    if (firstRoute.current) { firstRoute.current = false; return; }
    mainRef.current?.focus({ preventScroll: true });
  }, [routeKey]);
  useEffect(() => {
    if (auth.status !== 'user') setLoaded(false);
    else if (auth.sync === 'saved' || auth.sync === 'error') setLoaded(true);
  }, [auth.status, auth.sync]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isModalOpen() || e.defaultPrevented || e.repeat) return; // a dialog, drawer or palette owns the keyboard; a control that took the key keeps it
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); return; }
      if (typing(e.target) || mod || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); setSearchOpen(true); }
      else if (e.key === '?') { setHelp(true); }
      else if (e.key === '[') { toggleCollapsed(); }
      else if (e.key === 'Escape') { setHelp(false); }
      else if (e.key.toLowerCase() === 'c') { window.location.hash = homeFirst.current ? '#/' : nextAction(progressRef.current).href; }
      else if (e.key.toLowerCase() === 'g') { gPressed.current = Date.now(); }
      else if (Date.now() - gPressed.current < 1200) {
        const dest: Record<string, string> = { h: '#/', d: homeFirst.current ? '#/' : '#/fde', p: homeFirst.current ? '#/' : '#/path', l: homeFirst.current ? '#/' : '#/playground' };
        const k = e.key.toLowerCase();
        if (dest[k]) { window.location.hash = dest[k]; gPressed.current = 0; }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Anyone can check a certificate, signed in or not, so the verify page stands on its own.
  if (route[0] === 'verify') return <VerifyPage key={route[1] ?? ''} id={route[1]} />;
  // A password reset link works signed in or not.
  if (route[0] === 'reset') return <ResetPage token={route[1]} />;
  // The academy sits behind sign-in. A first-time learner is walked through setup before anything else.
  // If the API is unreachable (static hosting, offline), the app opens as before and saves locally.
  if (auth.status === 'loading' || (auth.status === 'user' && !loaded)) return <div className="splash"><img src={LOGO_FULL} alt="Concretio" height={30} /><div className="spin" aria-label="Loading" /></div>;
  if (auth.status === 'guest') return <AuthScreen />;
  const [a, b, c] = route;
  // The FDE setup questions (level, goal, time) belong to the FDE Program: asked the first time someone opens it,
  // never to a new joiner who only takes Onboarding.
  if (auth.status === 'user' && !p.profile.done && isFdeRoute(a)) return <Onboarding />;

  // Each person lands on the home that fits their role: a learner on their courses, a manager on their team,
  // an admin on the health of the academy.
  const role = roleOf(auth.user);
  // Pages for some roles only. Checked here, before the page renders, so no page can show its controls to the wrong
  // role (the server refuses the calls anyway). Add a route here when it gets a role-only page.
  const allowed = ROUTE_ROLES[a ?? ''];
  let page;
  if (allowed && (auth.status !== 'user' || !allowed.includes(role))) page = <NotForYourRole admins={allowed.length === 1} />;
  else if (!a) page = auth.status !== 'user' ? <CatalogPage home /> : role === 'admin' ? <AdminHome /> : role === 'manager' ? <TeamPage home /> : <CatalogPage home />;
  else if (a === 'fde') page = <Dashboard />;
  else if (a === 'start') page = <StartPage />;
  else if (a === 'glossary') page = <GlossaryPage />;
  else if (a === 'path') page = <PathPage />;
  else if (a === 'journey') page = <JourneyPage />;
  else if (a === 'tiers') page = <TiersPage tier={b} />;
  else if (a === 'salesforce') page = <SalesforcePage />;
  else if (a === 'wall') page = <WallPage />;
  else if (a === 'certificate') page = <CertificatePage level={b} />;
  else if (a === 'setup') page = <SetupPage />;
  else if (a === 'lesson' && b) page = <LessonPage key={b} id={b} scrollToQuiz={c === 'quiz'} />;
  else if (a === 'playground') page = <PlaygroundPage id={b} />;
  else if (a === 'knowledge') page = <KnowledgePage lessonId={b} />;
  else if (a === 'assignments') page = <AssignmentsPage id={b} />;
  else if (a === 'resources') page = <ResourcesPage />;
  else if (a === 'final') page = <FinalPage />;
  else if (a === 'progress') page = <ProgressPage />;
  else if (a === 'reviews') page = <ReviewsPage />;
  else if (a === 'login') page = <LoginPage />;
  else if (a === 'team') page = <TeamPage teamId={b} />;
  else if (a === 'users') page = <UsersPage />;
  else if (a === 'activity') page = <ActivityPage />;
  else if (a === 'due') page = <DueDatesPage />;
  else if (a === 'groups') page = <GroupsPage key={b ?? ''} id={b} />;
  else if (a === 'courses' && b) page = <CoursePage key={b} slug={b} part={c} sub={route[3]} />;
  else if (a === 'courses') page = <CatalogPage />;
  else if (a === 'profile') page = <ProfilePage />;
  else if (a === 'insights') page = <InsightsPage key={b ?? ''} tab={b} />;
  else if (a === 'certificates') page = <CertificatesAdminPage />;
  else if (a === 'build') page = <CourseBuilderPage key={b ?? ''} slug={b} />;
  else page = <><PageHead title="Page not found">This page does not exist.</PageHead><Exits /></>;

  // The highlight follows the click immediately; the page below catches up without blocking it.
  const activeRoute = now[0];
  const active = activeRoute ?? '';
  const inFde = isFdeRoute(a);
  return (
    <div className={`app${collapsed ? ' rail' : ''}${collapsed && !peek ? ' collapsed' : ''}${collapsed && peek ? ' peek' : ''}`}>
      {/* A hash link would be read as a route, so the skip link only moves focus. */}
      <a className="skip" href={window.location.hash || '#/'} onClick={(e) => { e.preventDefault(); mainRef.current?.focus(); }}>Skip to content</a>
      <div className="mobilebar">
        <button className="iconbtn" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}><Icon name="menu" size={20} /></button>
        <a href="#/" className="mobilebrand" aria-label="Concretio Academy, home"><img src={LOGO_FULL} alt="Concretio" height={22} /></a>
        <button className="iconbtn" onClick={() => setSearchOpen(true)} aria-label="Search"><Icon name="search" size={20} /></button>
        <NotificationBell />
        {auth.status !== 'user' && <a className="btn sm primary" href="#/login">Sign in</a>}
      </div>
      <Sidebar active={active} activeSub={now[1]} open={open} collapsed={collapsed && !peek} peeking={collapsed && peek} onToggleCollapsed={lockToggle} onPeek={onPeek} onHelp={openHelp} asideRef={drawerRef} />
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <main className="main" id="main" tabIndex={-1} ref={mainRef}>
        <NotificationBell className="notif-desk" />
        {inFde && <CourseBar active={now[0]!} />}
        {/* A short fade when moving between sections; pages inside one section keep their state. */}
        <div className="page-enter" key={inFde ? 'fde' : a ?? ''}>{page}</div>
      </main>
      <SearchPalette />
      <TreeOverlay />
      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
      <ConceptDrawer />
      <Celebration />
      <CourseWatch />
    </div>
  );
}

// ConfirmHost lives at the root so ask() works in every state: loading, guest, verify and reset pages too.
export function App() {
  return <><AppInner /><ConfirmHost /></>;
}
