// The learner profile: one drawer for one person, opened from anywhere an admin or manager sees a name. It is kept in the
// URL (?person=<id>) so a link, Back and a reload all bring it back, and one host in App.tsx shows it on every page.
// Everything in it comes from one call, /api/people/:id/profile; the server decides who may open whom (admins anyone,
// managers their direct reports), so a hidden link does nothing for anyone else.
import { useMemo, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import { closeKey, patchHash, setQuery, useHashQuery } from '../lib/hashQuery';
import { ago, agoShort } from '../lib/people';
import { fmtSeconds } from '../../shared/insights';
import { localDay } from '../pages/Insights';
import { Avatar } from '../pages/Dashboards';
import { Badge, Button, EmptyState, LoadError, Progress, Skeleton } from '../ui';
import { Icon, type IconName } from '../ui/icons';
import { CloseButton, Modal } from '../ui/Modal';

/** Opens the profile of this person on top of the current page. */
export const openPerson = (id: string) => setQuery({ person: id }, { push: true });

/** A name that opens the profile. Plain text for learners, who cannot open anyone. */
export function PersonLink({ id, children, className = '' }: { id: string | null | undefined; children: ReactNode; className?: string }) {
  const role = roleOf(useAuth().user);
  if (!id || role === 'learner') return <>{children}</>;
  return (
    <a className={`plink ${className}`} href={patchHash(window.location.hash || '#/', { person: id })}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); openPerson(id); }}>
      {children}
    </a>
  );
}

/** Props that make a table row open this person's profile when clicked or when Enter is pressed on it. Clicks on links, buttons,
 *  menus and inputs inside the row keep doing their own thing. */
export function personRow(id: string | null | undefined, enabled = true) {
  if (!id || !enabled) return {};
  const inner = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('a,button,select,input,textarea,label,summary,[role=combobox],[role=listbox],[role=menu]');
  return {
    className: 'rowlink', tabIndex: 0, title: 'Open profile',
    onClick: (e: MouseEvent<HTMLElement>) => { if (!inner(e.target) && !window.getSelection()?.toString()) openPerson(id); },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); openPerson(id); } },
  };
}

export function PersonProfileHost() {
  const role = roleOf(useAuth().user);
  const [qs] = useHashQuery();
  const id = qs.get('person');
  if (!id || (role !== 'admin' && role !== 'manager')) return null;
  return <Profile key={id} id={id} admin={role === 'admin'} />;
}

interface Step { id: string; title: string; kind: string; section: string | null; doneAt: number | null; score: string | null }
interface CourseRow {
  id: string; slug: string; title: string; status: string; pct: number; stepsDone: number; stepsTotal: number;
  quiz: { best: number; total: number; passed: boolean; attempts: number } | null; final: string | null;
  assigned: boolean; assignedBy: string | null; assignedAt: number; due: string | null; dueState: string | null;
  minutes: number; lastAt: number; reviewer: string | null; certificate: { id: string; revoked: boolean } | null; steps: Step[];
}
interface Item { at: number; kind: string; title: string; detail: string | null; course: string | null; tone?: 'ok' | 'bad' | 'warn' }
interface Data {
  person: { id: string; name: string; email: string; role: string; manager: { id: string; name: string } | null; status: string; signIn: string; joined: number; lastActive: number; reports: { id: string; name: string }[]; groups: string[] };
  courses: CourseRow[]; journey: Item[];
  insights: { time: { total: number; week: number }; streak: { current: number; best: number }; activeDays: number; quiz: { right: number; questions: number; quizzes: number; accuracy: number | null }; weak: { title: string; best: number; total: number }[] };
  totals: { completed: number; inProgress: number; certificates: number; overdue: number };
}

const ICON: Record<string, IconName> = { joined: 'users', assigned: 'book', due: 'calendar', steps: 'check', quiz: 'list', handin: 'send', review: 'check', final: 'award', done: 'award', certificate: 'award', account: 'pencil' };
const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const ROLE = { admin: 'Admin', manager: 'Manager', learner: 'Learner' } as Record<string, string>;
const statusTone = (s: string) => (s === 'Completed' ? 'ok' : s === 'In progress' ? 'accent' : undefined);

function Profile({ id, admin }: { id: string; admin: boolean }) {
  const res = useApi(`/api/people/${encodeURIComponent(id)}/profile?today=${localDay()}`, (j) => j as Data);
  const close = () => closeKey('person');
  const [tab, setTab] = useState<'journey' | 'courses'>('journey');
  return (
    <Modal open onClose={close} label="Learner profile" kind="drawer" className="admdrawer ppdrawer">
      {res.state === 'loading' ? <div className="admdbody"><Skeleton className="adm-skel" lines={10} /></div>
        : res.state === 'error' ? <div className="admdbody"><div className="admdhead"><b>Learner profile</b><CloseButton onClick={close} /></div><LoadError error={res.error === 'not-found' ? 'This person no longer exists.' : res.error} onRetry={res.error === 'not-found' ? undefined : res.reload} /></div>
        : <Body d={res.data} admin={admin} tab={tab} setTab={setTab} close={close} />}
    </Modal>
  );
}

function Body({ d, admin, tab, setTab, close }: { d: Data; admin: boolean; tab: 'journey' | 'courses'; setTab: (t: 'journey' | 'courses') => void; close: () => void }) {
  const p = d.person, i = d.insights;
  const [note, setNote] = useState('');
  // A mailto link does nothing on a computer with no mail app, and says nothing either way. So the address is copied as
  // well, and the page says what happened.
  const email = async (to: string) => {
    let copied = false;
    try { await navigator.clipboard.writeText(to); copied = true; } catch { /* no clipboard access: the address is shown instead */ }
    setNote(copied ? `Copied ${to}. Your mail app opens now; if nothing opens, paste the address into a new email.` : `Email address: ${to}. Your mail app opens now; if nothing opens, copy it by hand.`);
    window.location.href = `mailto:${to}`;
    setTimeout(() => setNote(''), 8000);
  };
  return (
    <>
      <div className="admdhead pp-head">
        <div className="pwho"><Avatar name={p.name} /><span><b>{p.name}</b><small>{p.email}</small></span></div>
        <CloseButton onClick={close} />
      </div>
      <div className="admdbody">
        <div className="pp-badges">
          <span title="What this person can do in the academy"><Badge tone="info">Role: {ROLE[p.role] ?? p.role}</Badge></span>
          <span title={p.status === 'Active' ? 'The account can sign in' : p.status === 'Disabled' ? 'An admin disabled this account, so it cannot sign in' : 'Locked after wrong passwords, unlocks by itself or by an admin'}><Badge tone={p.status === 'Active' ? 'ok' : 'bad'}>Account: {p.status}</Badge></span>
          {p.groups.map((g) => <span key={g} title="A group this person belongs to. Groups are managed on the Groups page"><Badge>Group: {g}</Badge></span>)}
        </div>
        <dl className="pp-facts">
          <div><dt>Manager</dt><dd>{p.manager ? <PersonLink id={p.manager.id}>{p.manager.name}</PersonLink> : 'None'}</dd></div>
          <div><dt>Joined</dt><dd>{dateOf(p.joined)}</dd></div>
          <div><dt>Last active</dt><dd>{p.lastActive ? `${ago(p.lastActive)}` : 'Never'}</dd></div>
          {admin && <div><dt>Signs in with</dt><dd>{p.signIn}</dd></div>}
          {p.reports.length > 0 && <div className="wide"><dt>Direct reports ({p.reports.length})</dt><dd>{p.reports.map((r, k) => <span key={r.id}>{k > 0 && ', '}<PersonLink id={r.id}>{r.name}</PersonLink></span>)}</dd></div>}
        </dl>
        <div className="pp-kpis">
          <div><b>{d.totals.completed}</b><span>Completed</span></div>
          <div><b>{d.totals.inProgress}</b><span>In progress</span></div>
          <div className={d.totals.overdue ? 'bad' : ''}><b>{d.totals.overdue}</b><span>Overdue</span></div>
          <div><b>{d.totals.certificates}</b><span>Certificates</span></div>
          <div><b>{fmtSeconds(i.time.total)}</b><span>Time spent</span></div>
          <div><b>{i.streak.current}</b><span>Day streak (best {i.streak.best})</span></div>
          <div><b>{i.quiz.accuracy === null ? '-' : `${i.quiz.accuracy}%`}</b><span>Quiz accuracy</span></div>
          <div><b>{fmtSeconds(i.time.week)}</b><span>This week</span></div>
        </div>
        {i.weak.length > 0 && <p className="small pp-weak"><b>Needs another look:</b> {i.weak.map((w) => `${w.title} (${w.best} of ${w.total})`).join(', ')}</p>}
        <div className="bld-filter" role="group" aria-label="Profile view">
          <button type="button" className={`bld-tab${tab === 'journey' ? ' on' : ''}`} aria-pressed={tab === 'journey'} onClick={() => setTab('journey')}>Journey ({d.journey.length})</button>
          <button type="button" className={`bld-tab${tab === 'courses' ? ' on' : ''}`} aria-pressed={tab === 'courses'} onClick={() => setTab('courses')}>Courses ({d.courses.length})</button>
        </div>
        {tab === 'journey' ? <Journey items={d.journey} /> : <Courses rows={d.courses} admin={admin} />}
      </div>
      {note && <p className="small pp-note" role="status">{note}</p>}
      <div className="admdfoot">
        <Button size="sm" onClick={() => void email(p.email)} title={`Opens your mail app, and copies ${p.email}`}><Icon name="mail" size={14} />Email {p.name.split(' ')[0]}</Button>
        {admin && <a className="btn sm" href={`#/users?q=${encodeURIComponent(p.email)}`} title="Change this person's role, manager or status">
          <Icon name="users" size={14} />Members and roles</a>}
        <span className="admspacer" />
      </div>
    </>
  );
}

const JOURNEY_FIRST = 6;
function Journey({ items }: { items: Item[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return <EmptyState title="Nothing has happened yet." />;
  const shown = all ? items : items.slice(0, JOURNEY_FIRST);
  let lastYear = '';
  return (
    <>
    <ol className="pp-line">
      {shown.map((it, k) => {
        const year = new Date(it.at).getFullYear().toString();
        const head = year !== lastYear ? year : '';
        lastYear = year;
        return (
          <li key={k} className={`pp-ev ${it.tone ?? ''}`}>
            {head && <div className="pp-year">{head}</div>}
            <span className="pp-dot" aria-hidden="true"><Icon name={ICON[it.kind] ?? 'list'} size={13} /></span>
            <div className="pp-body">
              <b>{it.title}</b>
              {it.detail && <p className="small muted">{it.detail}</p>}
              <time className="small muted" dateTime={new Date(it.at).toISOString()} title={new Date(it.at).toLocaleString()}>{dateOf(it.at)}, {agoShort(it.at)}</time>
            </div>
          </li>
        );
      })}
    </ol>
    {items.length > JOURNEY_FIRST && (
      <div className="pp-more"><Button size="sm" onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show less' : `Show ${items.length - JOURNEY_FIRST} more`}</Button></div>
    )}
    </>
  );
}

const COURSE_PAGE = 6;
const FILTERS = [['all', 'All'], ['progress', 'In progress'], ['new', 'Not started'], ['done', 'Completed'], ['late', 'Overdue']] as const;
type CourseFilter = (typeof FILTERS)[number][0];
const fits = (c: CourseRow, f: CourseFilter) => f === 'all' || (f === 'progress' && c.status === 'In progress') || (f === 'new' && c.status === 'Not started') || (f === 'done' && c.status === 'Completed') || (f === 'late' && c.dueState === 'Overdue');

/** Many courses stay easy to scan: filter by state, search by name, and six at a time with "Show more". */
function Courses({ rows, admin }: { rows: CourseRow[]; admin: boolean }) {
  const [f, setF] = useState<CourseFilter>('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(COURSE_PAGE);
  const n = q.trim().toLowerCase();
  const list = useMemo(() => rows.filter((c) => fits(c, f) && (!n || c.title.toLowerCase().includes(n))), [rows, f, n]);
  if (!rows.length) return <EmptyState title="Not on any course yet." />;
  const shown = list.slice(0, limit);
  return (
    <div className="pp-courses">
      {rows.length > 3 && (
        <div className="pp-tools">
          <div className="pp-chips" role="group" aria-label="Filter courses">
            {FILTERS.map(([k, label]) => {
              const count = rows.filter((c) => fits(c, k)).length;
              return count === 0 && k !== 'all' ? null : <button key={k} type="button" className={`pp-chip${f === k ? ' on' : ''}`} aria-pressed={f === k} onClick={() => { setF(k); setLimit(COURSE_PAGE); }}>{label} <b>{count}</b></button>;
            })}
          </div>
          {rows.length > COURSE_PAGE && <input className="input" type="search" placeholder="Search courses" aria-label="Search this person's courses" value={q} onChange={(e) => { setQ(e.target.value); setLimit(COURSE_PAGE); }} />}
        </div>
      )}
      {list.length === 0 && <EmptyState title="No course matches." action={<Button size="sm" onClick={() => { setF('all'); setQ(''); }}>Clear filters</Button>} />}
      {shown.map((c) => (
        <section key={c.id} className="pp-course">
          <header>
            <a href={`#/courses/${c.slug}`} onClick={(e) => e.stopPropagation()}><b>{c.title}</b></a>
            <Badge tone={statusTone(c.status)}>{c.status}</Badge>
          </header>
          <Progress value={c.pct} tone={c.pct === 100 ? 'ok' : undefined} />
          <p className="small muted">
            {c.stepsDone} of {c.stepsTotal} steps, {c.pct}%
            {c.quiz && `. Quiz: ${c.quiz.attempts ? `${c.quiz.best} of ${c.quiz.total}, ${c.quiz.passed ? 'passed' : 'not passed'}` : 'not taken'}`}
            {c.final && `. Final assessment: ${c.final.toLowerCase()}`}
          </p>
          <p className="small muted">
            {c.assigned ? `Assigned${c.assignedBy ? ` by ${c.assignedBy}` : ''}${c.assignedAt ? ` on ${dateOf(c.assignedAt)}` : ''}. ` : ''}
            {c.due ? `Due ${c.due} (${c.dueState?.toLowerCase()}). ` : ''}{c.minutes ? `${fmtSeconds(c.minutes * 60)} spent. ` : ''}
            {c.lastAt ? `Last activity ${ago(c.lastAt).toLowerCase()}. ` : ''}{c.reviewer ? `Reviewer: ${c.reviewer}. ` : ''}
            {c.certificate ? `Certificate ${c.certificate.id}${c.certificate.revoked ? ' (revoked)' : ''}.` : ''}
          </p>
          {c.steps.length > 0 && (
            <details className="pp-steps">
              <summary>All {c.steps.length} steps</summary>
              <ul>
                {c.steps.map((s) => (
                  <li key={s.id} className={s.doneAt ? 'done' : ''}>
                    <Icon name={s.doneAt ? 'check' : s.kind === 'quiz' ? 'list' : s.kind === 'assignment' ? 'pencil' : 'book'} size={13} />
                    <span>{s.title}{s.score && <span className="muted"> ({s.score})</span>}</span>
                    <span className="small muted">{s.doneAt && s.doneAt > 1 ? dateOf(s.doneAt) : s.doneAt ? 'Done' : ''}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}
      {list.length > limit && <div className="pp-more"><Button size="sm" onClick={() => setLimit(limit + COURSE_PAGE)}>Show {Math.min(COURSE_PAGE, list.length - limit)} more of {list.length - limit}</Button></div>}
      {admin && <p className="small muted">Quiz answers and the text of hand-ins are never shown here.</p>}
    </div>
  );
}
