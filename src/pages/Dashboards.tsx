// Persona dashboards. A manager lands on their team: who needs a nudge, how each person is doing in every course,
// and the latest quiz results. An admin lands on the health of the academy: what needs action, course health,
// teams and recent changes. Every number comes from the same person summary (lib/people.ts).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import { ago, DAY, initials, pctOf, shortTitle, STALL_DAYS, STATE_LABEL, summarize, type CohortRow, type CourseCard, type Person } from '../lib/people';
import { href } from '../lib/router';
import { closeKey, oneOf, orNull, useHashQuery } from '../lib/hashQuery';
import { Badge, EmptyState, LinkButton, PageHead, PagedList, Pager, Progress, Skeleton, StatCard, usePaging } from '../ui';
import { Icon, type IconName } from '../ui/icons';
import { CloseButton, Modal } from '../ui/Modal';
import { greeting } from './Courses';

/* ---------------- small building blocks ---------------- */
export function Kpi({ label, value, sub, tone, icon, i = 0 }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'warn' | 'ok'; icon: IconName; i?: number }) {
  return (
    <div className={`kpi${tone ? ' ' + tone : ''}`} style={{ ['--i' as string]: i }}>
      <span className="kpi-ic" aria-hidden="true"><Icon name={icon} size={16} /></span>
      <span className="kpi-label">{label}</span>
      <b className="kpi-value">{value}</b>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}

export function Panel({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-head"><h2>{title}</h2>{action}</header>
      {children}
    </section>
  );
}

export function Avatar({ name }: { name: string }) {
  return <span className="pavatar" aria-hidden="true">{initials(name)}</span>;
}

/** Pages the rows of a table: `size` rows per page with a Pager footer (Showing 11-20 of 52, Previous, numbers, Next). After a page
 *  change focus moves to the first row of `body`. A page's height is bounded by `size`, so `wrap` adds nothing. */
export function useTablePage<T>(items: T[], size = 8) {
  const body = useRef<HTMLTableSectionElement>(null);
  const p = usePaging(items.length, size);
  p.onMoved.current = () => {
    const row = body.current?.rows[0];
    if (!row) return;
    if (!row.hasAttribute('tabindex')) row.tabIndex = -1;
    row.scrollIntoView({ block: 'nearest' });
    row.focus({ preventScroll: true });
  };
  const foot = <Pager total={items.length} size={size} page={p.page} onPage={p.go} className="tpager" />;
  return { rows: items.slice(p.start, p.end), body, foot, wrap: '' };
}

/** Loading placeholder in the shape of the page: head, five KPI tiles, then the two stacks. */
function Loading({ title }: { title: string }) {
  return (
    <div className="stack page-gap">
      <PageHead title={title} />
      <div className="kpis">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="kpi skel" />)}</div>
      <div className="adm-home">
        <div className="adm-col"><Skeleton className="adm-skel" lines={4} /><Skeleton className="adm-skel tall" lines={6} /></div>
        <div className="adm-col"><Skeleton className="adm-skel" lines={5} /><Skeleton className="adm-skel" lines={4} /></div>
      </div>
    </div>
  );
}

const cohortUrl = '/api/admin/cohort';
const pickCohort = (j: any) => (j.learners ?? []) as CohortRow[];
/** "1 person reports to you." or "4 people report to you." */
const reportLine = (n: number) => (n === 1 ? '1 person reports to you.' : `${n} people report to you.`);
/** When someone last did anything, said as a full phrase so it never reads as the date of a reason next to it. */
const lastActive = (t: number) => (t ? `Last active ${ago(t).toLowerCase()}` : 'Never active');

const pickCourses = (j: any) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status === 'published');

/* ---------------- person drawer: everything about one person, on demand ---------------- */
function PersonDrawer({ person, courses, onClose }: { person: Person; courses: CourseCard[]; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} label={`Detail for ${person.name}`} kind="drawer" className="admdrawer">
      <div className="admdhead">
        <div className="pwho"><Avatar name={person.name} /><span><b>{person.name}</b><small>{person.email}</small></span></div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="admdbody">
        <div className="admdgrid">
          <div><span className="small muted">Status</span><b>{STATE_LABEL[person.state]}</b></div>
          <div><span className="small muted">Average</span><b>{person.avg}%</b></div>
          <div><span className="small muted">Last active</span><b>{ago(person.updatedAt)}</b></div>
        </div>
        {person.reasons.length > 0 && <div className="reasons">{person.reasons.map((r) => <span key={r} className="reason">{r}</span>)}</div>}
        <h3>Courses</h3>
        {courses.map((c) => {
          const s = person.course[c.id]!;
          return (
            <div key={c.id} className="admmrow">
              <span className="small">{c.builtin ? 'FDE Program' : shortTitle(c.title)}</span>
              <Progress value={s.pct} tone={s.pct === 100 ? 'ok' : undefined} />
              <span className="small">{s.started ? `${s.pct}%` : '-'}</span>
            </div>
          );
        })}
        <h3>Quiz results</h3>
        {person.quizzes.length === 0 ? <p className="small muted">No quiz taken yet.</p> : (
          <ul className="qlist">
            {person.quizzes.slice(0, 12).map((q) => (
              <li key={q.what + q.at}>
                <span className={`qdot ${q.passed ? 'ok' : 'bad'}`} aria-hidden="true" />
                <span className="qwhat">{q.what}</span>
                <span className="qscore">{q.best}/{q.total}</span>
                <span className="qwhen">{ago(q.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="admdfoot">
        <a className="btn sm" href={`mailto:${person.email}`}><Icon name="mail" size={14} />Email {person.name.split(' ')[0]}</a>
        <span className="admspacer" />
      </div>
    </Modal>
  );
}

/** Table filters of the team view, set by the admin home's "Needs your action" rows (#/team?filter=stalled). */
const FILTERS = {
  all: { label: 'Everyone', match: (_: Person) => true },
  stalled: { label: `Stalled ${STALL_DAYS}+ days`, match: (p: Person) => p.state === 'stalled' },
  never: { label: 'Never opened a course', match: (p: Person) => p.idleDays === null },
  attention: { label: 'Needs attention', match: (p: Person) => p.reasons.length > 0 },
};

/* ---------------- shared team view: attention list, quiz feed, progress by course ---------------- */
function TeamBody({ people, courses, scopeLabel }: { people: Person[]; courses: CourseCard[]; scopeLabel: string }) {
  // Drawer (p), search (q), sort and the table filter live in the URL, e.g. #/team?filter=stalled&p=<id>; defaults are left out.
  const [qs, setQs] = useHashQuery();
  const sel = qs.get('p');
  const q = qs.get('q') ?? '';
  const sort = oneOf(qs, 'sort', ['attention', 'name', 'avg', 'active'] as const, 'attention');
  const filter = oneOf(qs, 'filter', ['all', 'stalled', 'never', 'attention'] as const, 'all');
  const setQ = (v: string) => setQs({ q: orNull(v) });
  const setSort = (v: string) => setQs({ sort: orNull(v, 'attention') });
  const setFilter = (v: string) => setQs({ filter: orNull(v, 'all') });
  const openPerson = (id: string) => setQs({ p: id }, { push: true }); // a history entry: Back closes the drawer
  const live = people.filter((p) => !p.disabled);
  const attention = live.filter((p) => p.reasons.length > 0).sort((a, b) => b.reasons.length - a.reasons.length || (b.idleDays ?? 999) - (a.idleDays ?? 999));
  const recent = live.flatMap((p) => p.quizzes).filter((x) => Date.now() - x.at < 30 * DAY).sort((a, b) => b.at - a.at);
  const feed = recent.slice(0, 8);
  const week = live.filter((p) => p.idleDays !== null && p.idleDays < 7).length;
  const started = live.filter((p) => p.state !== 'notstarted');
  const avg = started.length ? Math.round(started.reduce((a, p) => a + p.avg, 0) / started.length) : 0;
  const passRate = pctOf(recent.filter((x) => x.passed).length, recent.length);
  const n = q.trim().toLowerCase();
  const byQ = live.filter((p) => !n || (p.name + ' ' + p.email).toLowerCase().includes(n));
  const rows = byQ.filter(FILTERS[filter].match).sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'avg') return b.avg - a.avg;
    if (sort === 'active') return b.updatedAt - a.updatedAt;
    return b.reasons.length - a.reasons.length || a.name.localeCompare(b.name);
  });
  const cur = people.find((p) => p.id === sel) ?? null;
  const pg = useTablePage(rows, 10);

  if (!live.length) return <EmptyState title={scopeLabel === 'team' ? 'No one reports to you yet. An admin sets who reports to you on the Teams tab of Members and roles.' : 'No one in this team yet.'} />;
  return (
    <>
      <div className="kpis">
        <StatCard icon="users" label="People" value={live.length} hint={`${started.length} learning`} />
        <StatCard icon="chart" label="Active this week" value={week} hint={`${pctOf(week, live.length)}% used the academy in 7 days`} />
        <StatCard icon="route" label="Average progress" value={`${avg}%`} hint="over courses started" />
        <StatCard icon="help" label="Quiz pass rate" value={recent.length ? `${passRate}%` : '-'} hint={`${recent.length} attempt${recent.length === 1 ? '' : 's'}, last 30 days`} />
        <StatCard icon="flag" label="Need attention" value={attention.length} tone={attention.length ? 'warn' : 'ok'} hint={attention.length ? 'see the list below' : 'everyone is on track'} />
      </div>

      <div className="dgrid">
        <Panel title="Needs attention" action={<span className="muted small">Stalled means no activity for {STALL_DAYS}+ days</span>}>
          <div className="plist">
            <PagedList items={attention} getKey={(p) => p.id} label="Needs attention" empty={<EmptyState title="Everyone is on track. Nothing to chase today." />} render={(p) => (
              <>
                <button type="button" className="prow" onClick={() => openPerson(p.id)}>
                  <Avatar name={p.name} />
                  <span className="pmain"><b title={p.name}>{p.name}</b><span className="reasons">{p.reasons.map((r) => <span key={r} className="reason">{r}</span>)}</span></span>
                  <span className="pside">{lastActive(p.updatedAt)}</span>
                </button>
                <a className="iconbtn plain" href={`mailto:${p.email}`} title={`Email ${p.name}`} aria-label={`Email ${p.name}`}><Icon name="mail" size={16} /></a>
              </>
            )} />
            {attention.length > 6 && filter !== 'attention' && <p className="muted small plist-more"><button type="button" className="admlink" onClick={() => setFilter('attention')}>Show only these {attention.length}</button></p>}
          </div>
        </Panel>
        <Panel title="Latest quiz results">
          <div className="qlist">
            <PagedList items={feed} getKey={(x) => x.personId + x.what + x.at} pageSize={4} label="Latest quiz results" empty={<EmptyState title="No quiz taken in the last 30 days." />} render={(x) => (
              <>
                <span className={`qdot ${x.passed ? 'ok' : 'bad'}`} aria-label={x.passed ? 'Passed' : 'Not passed'} />
                <span className="qwhat"><b>{x.person}</b><small>{x.what}</small></span>
                <span className="qscore">{x.best}/{x.total}</span>
                <span className="qwhen">{ago(x.at)}</span>
              </>
            )} />
          </div>
        </Panel>
      </div>

      <Panel title="Progress by course" action={
        <div className="row panel-tools">
          <input type="search" className="input" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort people">
            <option value="attention">Needs attention first</option><option value="avg">Highest progress</option><option value="active">Recently active</option><option value="name">Name A to Z</option>
          </select>
        </div>
      }>
        {filter !== 'all' && (
          <div className="admchips">
            <button type="button" className="admchip on" onClick={() => setFilter('all')} aria-label={`Showing only: ${FILTERS[filter].label}. Clear this filter`}>{FILTERS[filter].label}: {byQ.filter(FILTERS[filter].match).length} <Icon name="x" size={12} /></button>
          </div>
        )}
        <div className={`matrixwrap${pg.wrap}`}>
          <table className="matrix">
            <thead><tr><th>Person</th>{courses.map((c) => { const t = c.builtin ? 'FDE Program' : shortTitle(c.title); return <th key={c.id} title={t}><span className="th-trunc">{t}</span></th>; })}<th className="num">Last active</th></tr></thead>
            <tbody ref={pg.body}>
              {rows.length === 0 && <tr><td colSpan={courses.length + 2} className="muted">{n ? `No people match "${q.trim()}".` : 'No one matches this filter.'}</td></tr>}
              {pg.rows.map((p) => (
                <tr key={p.id} onClick={() => openPerson(p.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPerson(p.id); } }}>
                  <td><span className="pwho"><Avatar name={p.name} /><span><b title={p.name}>{p.name}</b><small className={`st-${p.state}`}>{STATE_LABEL[p.state]}</small></span></span></td>
                  {courses.map((c) => {
                    const s = p.course[c.id]!;
                    return (
                      <td key={c.id} className="mcell" data-label={c.builtin ? 'FDE Program' : shortTitle(c.title)}>
                        {s.started ? <><Progress value={s.pct} tone={s.pct === 100 ? 'ok' : undefined} /><span>{s.pct}%{s.quiz && <i className={s.quiz.passed ? 'qok' : 'qbad'} title={`Quiz ${s.quiz.best} of ${s.quiz.total}`}>{s.quiz.passed ? 'quiz passed' : 'quiz failed'}</i>}</span></> : <span className="muted">Not started</span>}
                      </td>
                    );
                  })}
                  <td data-label="Last active" className={`num ${p.idleDays !== null && p.idleDays >= STALL_DAYS ? 'warnText' : 'muted'}`}>{ago(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pg.foot}
      </Panel>
      {cur && <PersonDrawer person={cur} courses={courses} onClose={() => closeKey('p')} />}
    </>
  );
}

/* ---------------- manager home, and Teams for admins (#/team, #/team/<manager id>) ---------------- */
export function TeamPage({ home = false, teamId }: { home?: boolean; teamId?: string }) {
  const auth = useAuth();
  const admin = roleOf(auth.user) === 'admin';
  const cohort = useApi(cohortUrl, pickCohort);
  const courses = useApi('/api/courses', pickCourses);
  const [team, setTeam] = useState(teamId ?? 'all');
  useEffect(() => { setTeam(teamId ?? 'all'); }, [teamId]);
  const people = useMemo(() => (cohort.state === 'ok' && courses.state === 'ok' ? summarize(cohort.data, courses.data) : []), [cohort, courses]);
  const title = admin ? 'Teams' : home ? greeting(auth.user?.name) : 'My team';
  if (cohort.state === 'error') return <PageHead title={title}>{cohort.error === 'Not allowed for your role' ? 'This page is for managers and admins.' : cohort.error}</PageHead>;
  if (cohort.state !== 'ok' || courses.state !== 'ok') return <Loading title={title} />;

  const managers = people.filter((p) => people.some((x) => x.managerId === p.id)).sort((a, b) => a.name.localeCompare(b.name));
  const shown = !admin ? people : team === 'all' ? people : team === 'none' ? people.filter((p) => !p.managerId && p.role === 'learner') : people.filter((p) => p.managerId === team);
  const lead = managers.find((m) => m.id === team);
  return (
    <div className="stack page-gap dash">
      <PageHead kicker={admin ? 'Manage' : 'Team dashboard'} title={title} trail={admin && teamId ? [{ href: '#/team', label: 'Teams' }] : undefined} actions={admin ? (
        <select className="input teampick" value={team} onChange={(e) => { setTeam(e.target.value); window.location.hash = e.target.value === 'all' ? '#/team' : href('team', e.target.value); }} aria-label="Team">
          <option value="all">Everyone</option>
          {managers.map((m) => <option key={m.id} value={m.id}>{m.name}'s team</option>)}
          <option value="none">No manager</option>
        </select>
      ) : undefined}>
        {admin ? 'Every team at a glance: who needs a nudge, and how each person is doing in each course.' : `${reportLine(people.filter((p) => !p.disabled).length)} Start with the ones who need attention.`}
      </PageHead>
      {admin && lead && <p className="muted small">Showing {lead.name}'s team. Change who reports to whom on <a href="#/users">Members and roles</a>.</p>}
      <TeamBody people={shown} courses={courses.data} scopeLabel={admin ? 'all' : 'team'} />
      {home && <p className="muted small">Your own courses are under <a href="#/courses">My learning</a>.</p>}
    </div>
  );
}

/** Course health: one row per course, paged so a long catalogue never grows the page. */
type HealthRow = { key: string; title: string; href: string | null; status: 'draft' | 'published' | 'archived'; enrolled: number; completed: number; avgScore: number | null; pass: number | null };
function HealthPanel({ health }: { health: HealthRow[] }) {
  const healthPg = useTablePage(health, 8);
  return (
    <Panel title="Course health" action={<a className="small" href="#/build">Course builder</a>}>
      <div className={`matrixwrap${healthPg.wrap}`}>
        <table className="matrix health compact">
          <thead><tr><th>Course</th><th className="num">Learners</th><th>Completed</th><th className="num">Avg quiz score</th><th className="num">Quiz pass rate</th></tr></thead>
          <tbody ref={healthPg.body}>
            {healthPg.rows.map((c) => (
              <tr key={c.key}>
                <td>{c.href ? <a href={c.href} title={c.title}><b>{c.title}</b></a> : <b title={c.title}>{c.title}</b>}{c.status !== 'published' && <> <Badge tone={c.status === 'draft' ? 'warn' : undefined}>{c.status === 'draft' ? 'Draft' : 'Archived'}</Badge></>}</td>
                <td className="num" data-label="Learners">{c.enrolled}</td>
                <td className="mcell" data-label="Completed"><Progress value={pctOf(c.completed, c.enrolled)} tone="ok" /><span>{c.completed} ({pctOf(c.completed, c.enrolled)}%)</span></td>
                <td className="num" data-label="Avg quiz score">{c.avgScore === null ? <span className="muted">-</span> : `${c.avgScore}%`}</td>
                <td className="num" data-label="Quiz pass rate">{c.pass === null ? <span className="muted">-</span> : <span className={c.pass < 60 ? 'warnText' : ''}>{c.pass}%</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {healthPg.foot}
    </Panel>
  );
}

/** Teams: one row per manager, one column per figure, paged. Same table system as Course health so the two panels read alike. */
type TeamRow = { id: string; name: string; reports: number; activeWeek: number; avg: number; need: number };
function TeamsPanel({ teams }: { teams: TeamRow[] }) {
  const pg = useTablePage(teams, 5);
  return (
    <Panel title="Teams" action={<a className="small" href="#/team">Open teams</a>}>
      {teams.length === 0 ? <EmptyState title="No teams yet. Make someone a manager and pick who reports to them in Members and roles." /> : (
        <>
          <div className={`matrixwrap${pg.wrap}`}>
            <table className="matrix teams compact">
              <thead><tr><th>Manager</th><th className="num">People</th><th className="num">Active this week</th><th>Average progress</th><th className="num">Need attention</th></tr></thead>
              <tbody ref={pg.body}>
                {pg.rows.map((t) => (
                  <tr key={t.id} className="rowgo" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) window.location.hash = href('team', t.id); }}>
                    <td><a className="pwho" href={href('team', t.id)}><Avatar name={t.name} /><span><b title={t.name}>{t.name}</b><small>{t.reports ? 'Manager' : 'No reports yet'}</small></span></a></td>
                    <td className="num" data-label="People">{t.reports}</td>
                    <td className="num" data-label="Active this week">{t.activeWeek} <span className="muted">of {t.reports}</span></td>
                    <td className="mcell" data-label="Average progress"><Progress value={t.avg} /><span>{t.avg}%</span></td>
                    <td className="num" data-label="Need attention">{t.need ? <span className="reason">{t.need}</span> : <span className="muted">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pg.foot}
        </>
      )}
    </Panel>
  );
}

/* ---------------- admin home ---------------- */
interface Overview {
  members: { total: number; active: number; disabled: number; admin: number; manager: number; learner: number; activeWeek: number; neverActive: number; joinedMonth: number; noManager: number };
  courses: { id: string; slug: string; title: string; status: 'draft' | 'published' | 'archived'; lessons: number; questions: number; enrolled: number; completed: number; quizTakers: number; quizPassed: number; avgScore: number | null }[];
  teams: { id: string; name: string; email: string; role: string; reports: number; activeWeek: number }[];
  activity: { id: string; at: number; text: string; actor: string }[];
}

export function AdminHome() {
  const auth = useAuth();
  const ov = useApi('/api/admin/overview', (j) => j as Overview);
  const cohort = useApi(cohortUrl, pickCohort);
  const courses = useApi('/api/courses', pickCourses);
  const people = useMemo(() => (cohort.state === 'ok' && courses.state === 'ok' ? summarize(cohort.data, courses.data) : []), [cohort, courses]);
  const title = greeting(auth.user?.name);
  if (ov.state === 'error') return <PageHead title={title}>{ov.error}</PageHead>;
  if (ov.state !== 'ok' || cohort.state !== 'ok' || courses.state !== 'ok') return <Loading title={title} />;
  const o = ov.data, m = o.members;
  const live = people.filter((p) => !p.disabled);
  const started = live.filter((p) => p.state !== 'notstarted');
  const avg = started.length ? Math.round(started.reduce((a, p) => a + p.avg, 0) / started.length) : 0;
  const stalled = live.filter((p) => p.state === 'stalled').length;
  const needs = live.filter((p) => p.reasons.length > 0).length;
  const published = o.courses.filter((c) => c.status === 'published').length + 1; // + the FDE Program
  const drafts = o.courses.filter((c) => c.status === 'draft');
  const managersNoTeam = o.teams.filter((t) => t.role === 'manager' && t.reports === 0);

  const actions: { n: number; text: string; href: string; tone?: 'warn' }[] = [
    { n: m.noManager, text: `learner${m.noManager === 1 ? ' has' : 's have'} no manager`, href: '#/team/none' },
    { n: managersNoTeam.length, text: `manager${managersNoTeam.length === 1 ? ' has' : 's have'} nobody reporting to them`, href: '#/users' },
    { n: stalled, text: `${stalled === 1 ? 'person' : 'people'} stalled for ${STALL_DAYS}+ days`, href: '#/team?filter=stalled', tone: 'warn' as const },
    { n: m.neverActive, text: `member${m.neverActive === 1 ? ' has' : 's have'} never opened a course`, href: '#/team?filter=never' },
    { n: drafts.length, text: `draft course${drafts.length === 1 ? '' : 's'} not published`, href: '#/build' },
  ].filter((a) => a.n > 0);

  // FDE Program row, worked out from the cohort.
  const fdeIn = live.filter((p) => p.course.fde!.started);
  const fdeQuiz = live.flatMap((p) => p.quizzes.filter((x) => x.what.startsWith('FDE')));
  const health = [
    { key: 'fde', title: 'FDE Program (built-in)', href: null as string | null, status: 'published' as const, enrolled: fdeIn.length, completed: fdeIn.filter((p) => p.p.final?.passed).length, avgScore: fdeQuiz.length ? Math.round(fdeQuiz.reduce((a, x) => a + x.best / (x.total || 1), 0) / fdeQuiz.length * 100) : null, pass: fdeQuiz.length ? pctOf(fdeQuiz.filter((x) => x.passed).length, fdeQuiz.length) : null },
    ...o.courses.filter((c) => c.status !== 'archived' || c.enrolled > 0).map((c) => ({ key: c.id, title: shortTitle(c.title), href: href('courses', c.slug), status: c.status, enrolled: c.enrolled, completed: c.completed, avgScore: c.avgScore, pass: c.quizTakers ? pctOf(c.quizPassed, c.quizTakers) : null })),
  ].filter((c) => c.key !== 'fde' || c.enrolled > 0); // the old built-in program shows only while someone has started it
  const teamStats = o.teams.map((t) => {
    const mine = live.filter((p) => p.managerId === t.id);
    const st = mine.filter((p) => p.state !== 'notstarted');
    return { ...t, avg: st.length ? Math.round(st.reduce((a, p) => a + p.avg, 0) / st.length) : 0, need: mine.filter((p) => p.reasons.length).length };
  });

  return (
    <div className="stack page-gap dash">
      <PageHead kicker="Admin dashboard" title={title} actions={<LinkButton variant="primary" href="#/users">Manage members</LinkButton>}>The health of the academy today: what needs you, how courses are doing, and how each team is moving.</PageHead>
      <div className="kpis">
        <StatCard icon="users" label="Members" value={m.active} hint={`${m.admin} admin${m.admin === 1 ? '' : 's'}, ${m.manager} manager${m.manager === 1 ? '' : 's'}, ${m.learner} learner${m.learner === 1 ? '' : 's'}${m.disabled ? `, ${m.disabled} disabled` : ''}`} />
        <StatCard icon="chart" label="Active this week" value={m.activeWeek} hint={`${pctOf(m.activeWeek, m.active)}% of members`} />
        <StatCard icon="route" label="Average progress" value={`${avg}%`} hint={`${needs} need attention`} />
        <StatCard icon="book" label="Courses live" value={published} hint={drafts.length ? `${drafts.length} draft${drafts.length === 1 ? '' : 's'}` : 'no drafts'} />
        <StatCard icon="plus" label="New members" value={m.joinedMonth} hint={m.joinedMonth ? 'joined in the last 30 days' : 'none in the last 30 days'} />
      </div>

      {/* Main column (Course health, Teams) and right rail (Needs your action, Recent changes) are two independent stacks: each panel is as tall as its content, long lists page. */}
      <div className="adm-home">
        <div className="adm-col">
          <HealthPanel health={health} />

          <TeamsPanel teams={teamStats} />
        </div>

        <div className="adm-col">
          <Panel title="Needs your action">
            <div className="alist">
              <PagedList items={actions} getKey={(a) => a.text} label="Needs your action" empty={<EmptyState title="All clear. Nothing waits for an admin." />}
                render={(a) => <a href={a.href} className={a.tone ?? ''}><b>{a.n}</b><span>{a.text}</span><Icon name="arrow" size={16} /></a>} />
            </div>
          </Panel>

          <Panel title="Recent changes" action={<a className="small" href="#/activity">Full log</a>}>
            <div className="feed">
              <PagedList items={o.activity} getKey={(a) => a.id} label="Recent changes" empty={<EmptyState title="No changes yet." />}
                render={(a) => <><span title={a.text}>{a.text}</span><time dateTime={new Date(a.at).toISOString()}>{ago(a.at)}</time></>} />
            </div>
          </Panel>
        </div>
      </div>
      <p className="muted small">Your own courses are under <a href="#/courses">My learning</a>.</p>
    </div>
  );
}
