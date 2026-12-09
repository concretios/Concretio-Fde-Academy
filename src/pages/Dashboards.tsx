// Persona dashboards. A manager lands on their team: who needs a nudge, how each person is doing in every course,
// and the latest quiz results. An admin lands on the health of the academy: what needs action, course health,
// teams and recent changes. Every number comes from the same person summary (lib/people.ts).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import { ago, DAY, initials, pctOf, shortTitle, STALL_DAYS, STATE_LABEL, summarize, type CohortRow, type CourseCard, type Person } from '../lib/people';
import { href } from '../lib/router';
import { closeKey, oneOf, orNull, useHashQuery } from '../lib/hashQuery';
import { Badge, LinkButton, PageHead, Progress } from '../ui';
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

function Loading({ title }: { title: string }) {
  return (
    <div className="stack page-gap">
      <PageHead title={title} />
      <div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="kpi skel" />)}</div>
      <div className="card skel tall" />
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
        <a className="btn sm ghost" href={`#/admin?u=${encodeURIComponent(person.id)}`}>FDE detail</a>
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

  if (!live.length) return <div className="admempty">{scopeLabel === 'team' ? 'No one reports to you yet. An admin sets who reports to you on the Teams tab of Members and roles.' : 'No one in this team yet.'}</div>;
  return (
    <>
      <div className="kpis">
        <Kpi i={0} icon="users" label="People" value={live.length} sub={`${started.length} learning`} />
        <Kpi i={1} icon="chart" label="Active this week" value={week} sub={`${pctOf(week, live.length)}% used the academy in 7 days`} />
        <Kpi i={2} icon="route" label="Average progress" value={`${avg}%`} sub="over courses started" />
        <Kpi i={3} icon="help" label="Quiz pass rate" value={recent.length ? `${passRate}%` : '-'} sub={`${recent.length} attempt${recent.length === 1 ? '' : 's'}, last 30 days`} />
        <Kpi i={4} icon="flag" label="Need attention" value={attention.length} tone={attention.length ? 'warn' : 'ok'} sub={attention.length ? 'see the list below' : 'everyone is on track'} />
      </div>

      <div className="dgrid">
        <Panel title="Needs attention" action={<span className="muted small">Stalled means no activity for {STALL_DAYS}+ days</span>}>
          {attention.length === 0 ? <p className="panel-empty">Everyone is on track. Nothing to chase today.</p> : (
            <ul className="plist">
              {attention.slice(0, 8).map((p) => (
                <li key={p.id}>
                  <button type="button" className="prow" onClick={() => openPerson(p.id)}>
                    <Avatar name={p.name} />
                    <span className="pmain"><b>{p.name}</b><span className="reasons">{p.reasons.map((r) => <span key={r} className="reason">{r}</span>)}</span></span>
                    <span className="pside">{lastActive(p.updatedAt)}</span>
                  </button>
                  <a className="iconbtn plain" href={`mailto:${p.email}`} title={`Email ${p.name}`} aria-label={`Email ${p.name}`}><Icon name="mail" size={16} /></a>
                </li>
              ))}
              {attention.length > 8 && <li className="muted small plist-more">And {attention.length - 8} more in the table below.{filter !== 'attention' && <> <button type="button" className="admlink" onClick={() => setFilter('attention')}>Show only these {attention.length}</button></>}</li>}
            </ul>
          )}
        </Panel>
        <Panel title="Latest quiz results">
          {feed.length === 0 ? <p className="panel-empty">No quiz taken in the last 30 days.</p> : (
            <ul className="qlist">
              {feed.map((x) => (
                <li key={x.personId + x.what + x.at}>
                  <span className={`qdot ${x.passed ? 'ok' : 'bad'}`} aria-label={x.passed ? 'Passed' : 'Not passed'} />
                  <span className="qwhat"><b>{x.person}</b><small>{x.what}</small></span>
                  <span className="qscore">{x.best}/{x.total}</span>
                  <span className="qwhen">{ago(x.at)}</span>
                </li>
              ))}
            </ul>
          )}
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
        <div className="matrixwrap">
          <table className="matrix">
            <thead><tr><th>Person</th>{courses.map((c) => <th key={c.id}>{c.builtin ? 'FDE Program' : shortTitle(c.title)}</th>)}<th>Last active</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={courses.length + 2} className="muted">{n ? `No people match "${q.trim()}".` : 'No one matches this filter.'}</td></tr>}
              {rows.map((p) => (
                <tr key={p.id} onClick={() => openPerson(p.id)} tabIndex={0} role="button" aria-label={`Open ${p.name}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPerson(p.id); } }}>
                  <td><span className="pwho"><Avatar name={p.name} /><span><b>{p.name}</b><small className={`st-${p.state}`}>{STATE_LABEL[p.state]}</small></span></span></td>
                  {courses.map((c) => {
                    const s = p.course[c.id]!;
                    return (
                      <td key={c.id} className="mcell">
                        {s.started ? <><Progress value={s.pct} tone={s.pct === 100 ? 'ok' : undefined} /><span>{s.pct}%{s.quiz && <i className={s.quiz.passed ? 'qok' : 'qbad'} title={`Quiz ${s.quiz.best} of ${s.quiz.total}`}>{s.quiz.passed ? 'quiz passed' : 'quiz failed'}</i>}</span></> : <span className="muted">Not started</span>}
                      </td>
                    );
                  })}
                  <td className={p.idleDays !== null && p.idleDays >= STALL_DAYS ? 'warnText' : 'muted'}>{ago(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
      <div className="dash-head">
        <PageHead kicker={admin ? 'Manage' : 'Team dashboard'} title={title} back={admin && teamId ? { href: '#/team', label: 'Teams' } : !home ? { href: '#/', label: 'Home' } : undefined}>
          {admin ? 'Every team at a glance: who needs a nudge, and how each person is doing in each course.' : `${reportLine(people.filter((p) => !p.disabled).length)} Start with the ones who need attention.`}
        </PageHead>
        {admin && (
          <select className="input teampick" value={team} onChange={(e) => { setTeam(e.target.value); window.location.hash = e.target.value === 'all' ? '#/team' : href('team', e.target.value); }} aria-label="Team">
            <option value="all">Everyone</option>
            {managers.map((m) => <option key={m.id} value={m.id}>{m.name}'s team</option>)}
            <option value="none">No manager</option>
          </select>
        )}
      </div>
      {admin && lead && <p className="muted small">Showing {lead.name}'s team. Change who reports to whom on <a href="#/users">Members and roles</a>.</p>}
      <TeamBody people={shown} courses={courses.data} scopeLabel={admin ? 'all' : 'team'} />
      {home && <p className="muted small">Your own courses are under <a href="#/courses">My learning</a>.</p>}
    </div>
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
    { key: 'fde', title: 'FDE Program', href: '#/admin', status: 'published' as const, enrolled: fdeIn.length, completed: fdeIn.filter((p) => p.p.final?.passed).length, avgScore: fdeQuiz.length ? Math.round(fdeQuiz.reduce((a, x) => a + x.best / (x.total || 1), 0) / fdeQuiz.length * 100) : null, pass: fdeQuiz.length ? pctOf(fdeQuiz.filter((x) => x.passed).length, fdeQuiz.length) : null },
    ...o.courses.filter((c) => c.status !== 'archived' || c.enrolled > 0).map((c) => ({ key: c.id, title: shortTitle(c.title), href: href('courses', c.slug), status: c.status, enrolled: c.enrolled, completed: c.completed, avgScore: c.avgScore, pass: c.quizTakers ? pctOf(c.quizPassed, c.quizTakers) : null })),
  ];
  const teamStats = o.teams.map((t) => {
    const mine = live.filter((p) => p.managerId === t.id);
    const st = mine.filter((p) => p.state !== 'notstarted');
    return { ...t, avg: st.length ? Math.round(st.reduce((a, p) => a + p.avg, 0) / st.length) : 0, need: mine.filter((p) => p.reasons.length).length };
  });

  return (
    <div className="stack page-gap dash">
      <div className="dash-head">
        <PageHead kicker="Admin dashboard" title={title}>The health of the academy today: what needs you, how courses are doing, and how each team is moving.</PageHead>
        <LinkButton variant="primary" href="#/users">Manage members</LinkButton>
      </div>
      <div className="kpis">
        <Kpi i={0} icon="users" label="Members" value={m.active} sub={`${m.admin} admin${m.admin === 1 ? '' : 's'}, ${m.manager} manager${m.manager === 1 ? '' : 's'}, ${m.learner} learner${m.learner === 1 ? '' : 's'}${m.disabled ? `, ${m.disabled} disabled` : ''}`} />
        <Kpi i={1} icon="chart" label="Active this week" value={m.activeWeek} sub={`${pctOf(m.activeWeek, m.active)}% of members`} />
        <Kpi i={2} icon="route" label="Average progress" value={`${avg}%`} sub={`${needs} need attention`} />
        <Kpi i={3} icon="book" label="Courses live" value={published} sub={drafts.length ? `${drafts.length} draft${drafts.length === 1 ? '' : 's'}` : 'no drafts'} />
        <Kpi i={4} icon="plus" label="New members" value={m.joinedMonth} sub={m.joinedMonth ? 'joined in the last 30 days' : 'none in the last 30 days'} />
      </div>

      <div className="dgrid">
        <Panel title="Needs your action">
          {actions.length === 0 ? <p className="panel-empty">All clear. Nothing waits for an admin.</p> : (
            <ul className="alist">
              {actions.map((a) => (
                <li key={a.text}><a href={a.href} className={a.tone ?? ''}><b>{a.n}</b><span>{a.text}</span><Icon name="arrow" size={16} /></a></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent changes" action={<a className="small" href="#/activity">Full log</a>}>
          {o.activity.length === 0 ? <p className="panel-empty">No changes yet.</p> : (
            <ul className="feed">
              {o.activity.map((a) => <li key={a.id}><span>{a.text}</span><time>{ago(a.at)}</time></li>)}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Course health" action={<a className="small" href="#/build">Course builder</a>}>
        <div className="matrixwrap">
          <table className="matrix health">
            <thead><tr><th>Course</th><th>Learners</th><th>Completed</th><th>Avg quiz score</th><th>Quiz pass rate</th></tr></thead>
            <tbody>
              {health.map((c) => (
                <tr key={c.key}>
                  <td><a href={c.href}><b>{c.title}</b></a>{c.status !== 'published' && <> <Badge tone={c.status === 'draft' ? 'warn' : undefined}>{c.status === 'draft' ? 'Draft' : 'Archived'}</Badge></>}</td>
                  <td>{c.enrolled}</td>
                  <td className="mcell"><Progress value={pctOf(c.completed, c.enrolled)} tone="ok" /><span>{c.completed} ({pctOf(c.completed, c.enrolled)}%)</span></td>
                  <td>{c.avgScore === null ? <span className="muted">-</span> : `${c.avgScore}%`}</td>
                  <td>{c.pass === null ? <span className="muted">-</span> : <span className={c.pass < 60 ? 'warnText' : ''}>{c.pass}%</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Teams" action={<a className="small" href="#/team">Open teams</a>}>
        {teamStats.length === 0 ? <p className="panel-empty">No teams yet. Make someone a manager and pick who reports to them in Members and roles.</p> : (
          <div className="matrixwrap">
            <table className="matrix teams">
              <thead><tr><th>Team</th><th>People</th><th>Active this week</th><th>Average progress</th><th>Need attention</th></tr></thead>
              <tbody>
                {teamStats.map((t) => (
                  <tr key={t.id} onClick={() => { window.location.hash = href('team', t.id); }} tabIndex={0} role="button" aria-label={`Open ${t.name}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.location.hash = href('team', t.id); } }}>
                    <td><span className="pwho"><Avatar name={t.name} /><span><b>{t.name}</b><small>{t.reports ? 'Manager' : 'No reports yet'}</small></span></span></td>
                    <td>{t.reports}</td>
                    <td>{t.activeWeek} <span className="muted">of {t.reports}</span></td>
                    <td className="mcell"><Progress value={t.avg} /><span>{t.avg}%</span></td>
                    <td>{t.need ? <span className="reason">{t.need}</span> : <span className="muted">0</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className="muted small">Your own courses are under <a href="#/courses">My learning</a>.</p>
    </div>
  );
}
