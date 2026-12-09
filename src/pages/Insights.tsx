// Insights (#/insights). Me: time spent, streak, quiz accuracy, weak topics, courses completed. My team (managers):
// direct reports only, with completion, last active and time spent. Organisation (admins): the funnel of every
// course and a CSV export. Time comes from learning events; progress comes from saved progress. Quiz answers are
// never sent to anyone but their owner, so they cannot show here.
import { useMemo, useState } from 'react';
import { fmtSeconds, funnel, toCsv, type MyInsights, type PersonTime } from '../../shared/insights';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import { ago, pctOf, shortTitle, summarize, type CohortRow, type CourseCard, type Person } from '../lib/people';
import { href } from '../lib/router';
import { useQueryText } from '../lib/hashQuery';
import { lessonById } from '../content';
import { Badge, Button, PageHead, Progress } from '../ui';
import { Icon } from '../ui/icons';
import { Avatar, Kpi, Panel } from './Dashboards';

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayLabel = (day: string) => new Date(day + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
const courseName = (c: CourseCard) => (c.builtin ? 'FDE Program' : shortTitle(c.title));

type Tab = 'me' | 'team' | 'org';

export function InsightsPage({ tab }: { tab?: string }) {
  const role = roleOf(useAuth().user);
  const tabs: [Tab, string][] = [['me', 'Me'], ...(role === 'manager' ? [['team', 'My team'] as [Tab, string]] : []), ...(role === 'admin' ? [['org', 'Organisation'] as [Tab, string]] : [])];
  const on: Tab = tabs.some(([k]) => k === tab) ? (tab as Tab) : 'me';
  return (
    <div className="stack page-gap">
      <PageHead kicker="Insights" title={on === 'me' ? 'My learning insights' : on === 'team' ? 'My team' : 'Organisation'} back={{ href: href(), label: 'Home' }}>
        {on === 'me' ? 'Where your time goes, how your quizzes are going, and what to look at again.' : on === 'team' ? 'Your direct reports: completion, last active and time spent on lessons.' : 'Every course from started to completed, with time spent and a CSV export.'}
      </PageHead>
      {tabs.length > 1 && (
        <div className="bld-filter" role="tablist" aria-label="Insights view">
          {tabs.map(([k, label]) => <a key={k} role="tab" aria-selected={on === k} className={`bld-tab${on === k ? ' on' : ''}`} href={k === 'me' ? href('insights') : href('insights', k)}>{label}</a>)}
        </div>
      )}
      {on === 'me' ? <MeView /> : <PeopleView org={on === 'org'} />}
    </div>
  );
}

/* ---------------- Me ---------------- */
function MeView() {
  const res = useApi(`/api/insights/me?today=${localDay()}`, (j) => j.insights as MyInsights);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.open !== false));
  if (res.state === 'loading') return <div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="kpi skel" />)}</div>;
  if (res.state === 'error') return <div className="card notice">{res.error === 'not-found' ? 'Insights are not available.' : res.error}</div>;
  const m = res.data;
  const list = courses.state === 'ok' ? courses.data : [];
  const byId = new Map(list.map((c) => [c.id, c]));
  const max = Math.max(60, ...m.time.daily.map((d) => d.seconds));
  const perCourse = Object.entries(m.time.byCourse).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="kpis">
        <Kpi i={0} icon="chart" label="Time this week" value={fmtSeconds(m.time.week)} sub={`${fmtSeconds(m.time.total)} in all`} />
        <Kpi i={1} icon="flag" label="Streak" value={`${m.streak.current} day${m.streak.current === 1 ? '' : 's'}`} sub={`Best ${m.streak.best}, ${m.activeDays} active day${m.activeDays === 1 ? '' : 's'}`} tone={m.streak.current >= 3 ? 'ok' : undefined} />
        <Kpi i={2} icon="help" label="Quiz accuracy" value={m.quiz.accuracy === null ? 'No quizzes yet' : `${m.quiz.accuracy}%`} sub={m.quiz.questions ? `${m.quiz.right} of ${m.quiz.questions} right, best attempts of ${m.quiz.quizzes} quiz${m.quiz.quizzes === 1 ? '' : 'zes'}` : 'Take a quiz to see this'} tone={m.quiz.accuracy !== null && m.quiz.accuracy < 70 ? 'warn' : undefined} />
        <Kpi i={3} icon="award" label="Courses completed" value={m.completed.length} sub={m.completed.length ? m.completed.map((id) => (id === 'fde' ? 'FDE Program' : byId.get(id) ? courseName(byId.get(id)!) : 'A course')).join(', ') : 'None yet'} tone={m.completed.length ? 'ok' : undefined} />
      </div>
      <div className="grid c2">
        <Panel title="Last 14 days">
          <div className="ins-bars" role="img" aria-label={`Time on lessons per day for the last 14 days. Today ${fmtSeconds(m.time.daily[13]!.seconds)}.`}>
            {m.time.daily.map((d, i) => (
              <div key={d.day} className={`ins-bar${d.day === m.today ? ' today' : ''}`} title={`${dayLabel(d.day)}: ${fmtSeconds(d.seconds)}`} style={{ ['--h' as string]: `${(d.seconds / max) * 100}%`, ['--i' as string]: i }}>
                <i />
                <small>{i % 2 === 1 || i === 13 ? dayLabel(d.day).split(' ')[1] : ''}</small>
              </div>
            ))}
          </div>
          <p className="muted small ins-note">Time counts while a lesson is open and the tab is visible.</p>
        </Panel>
        <Panel title="Time by course">
          {perCourse.length === 0 ? <p className="muted ins-pad">No time recorded yet. Open a lesson to start.</p> : (
            <ul className="ins-list">
              {perCourse.map(([id, s]) => (
                <li key={id}><span>{id === 'fde' ? 'FDE Program' : byId.get(id) ? courseName(byId.get(id)!) : 'A course no longer listed'}</span><span className="ins-meter"><Progress value={pctOf(s, m.time.total)} /></span><b>{fmtSeconds(s)}</b></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Look at these again">
        {m.weak.length === 0 ? <p className="muted ins-pad">{m.quiz.quizzes ? 'No weak topics: every quiz is at 70% or more.' : 'Take some quizzes, and topics that need another look show up here.'}</p> : (
          <ul className="ins-list">
            {m.weak.map((w) => {
              const fde = w.kind === 'fde' ? lessonById(w.id) : null;
              const c = w.kind === 'course' ? byId.get(w.id) : null;
              const link = fde ? href('lesson', w.id) : c ? href('courses', c.slug) : null;
              const name = fde ? `FDE: ${fde.lesson.title}` : c ? `${courseName(c)} quiz` : 'A quiz';
              return (
                <li key={w.kind + w.id}>
                  <span>{link ? <a href={link}>{name}</a> : name}</span>
                  <span className="ins-meter"><Progress value={pctOf(w.best, w.total)} /></span>
                  <Badge tone="warn">{w.best} of {w.total}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}

/* ---------------- My team and Organisation ---------------- */
function PeopleView({ org }: { org: boolean }) {
  const me = useAuth().user;
  const cohort = useApi('/api/admin/cohort', (j) => (j.learners ?? []) as CohortRow[]);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status === 'published'));
  const times = useApi(`/api/insights/people?today=${localDay()}`, (j) => (j.people ?? []) as PersonTime[]);
  const [q, setQ] = useQueryText();
  const ready = cohort.state === 'ok' && courses.state === 'ok' && times.state === 'ok';
  const people = useMemo(() => (ready ? summarize(cohort.data.filter((r) => !r.disabled), courses.data) : []), [ready, cohort, courses]);
  if (!ready) {
    const err = [cohort, courses, times].find((x) => x.state === 'error');
    return err && err.state === 'error' ? <div className="card notice">{err.error}</div> : <div className="card skel tall" />;
  }
  const list = courses.data;
  const time = new Map(times.data.map((t) => [t.id, t]));
  const lastActive = (p: Person) => Math.max(p.updatedAt, time.get(p.id)?.lastAt ?? 0);
  const completedOf = (p: Person) => list.filter((c) => (p.course[c.id]?.pct ?? 0) >= 100).length;
  const n = q.trim().toLowerCase();
  const shown = people.filter((p) => !n || `${p.name} ${p.email}`.toLowerCase().includes(n)).sort((a, b) => lastActive(b) - lastActive(a));
  const teamWeek = people.reduce((a, p) => a + (time.get(p.id)?.week ?? 0), 0);
  const activeWeek = people.filter((p) => Date.now() - lastActive(p) < 7 * 86_400_000).length;

  const exportCsv = () => {
    // A manager's list holds only their reports, so add the manager too: otherwise the Manager column is empty.
    const managers = new Map(cohort.state === 'ok' ? cohort.data.map((r) => [r.id, r.name]) : []);
    if (me && !managers.has(me.id)) managers.set(me.id, me.name);
    const rows: (string | number | null)[][] = [['Name', 'Email', 'Manager', 'Course', 'Percent complete', 'Status', 'Minutes on this course', 'Minutes this week (all courses)', 'Last active']];
    for (const p of people) {
      const t = time.get(p.id);
      for (const c of list) {
        const pct = p.course[c.id]?.pct ?? 0;
        rows.push([p.name, p.email, p.managerId ? managers.get(p.managerId) ?? '' : '', courseName(c), pct, pct >= 100 ? 'Completed' : pct >= 50 ? 'Halfway' : pct > 0 ? 'Started' : 'Not started',
          Math.round((t?.byCourse[c.id] ?? 0) / 60), Math.round((t?.week ?? 0) / 60), lastActive(p) ? new Date(lastActive(p)).toISOString().slice(0, 10) : '']);
      }
    }
    const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `academy-insights-${localDay()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <>
      <div className="kpis">
        <Kpi i={0} icon="users" label={org ? 'Members' : 'Direct reports'} value={people.length} sub={`${activeWeek} active in the last 7 days`} />
        <Kpi i={1} icon="chart" label="Time this week" value={fmtSeconds(teamWeek)} sub={people.length ? `${fmtSeconds(Math.round(teamWeek / people.length))} per person` : undefined} />
        <Kpi i={2} icon="award" label="Course completions" value={people.reduce((a, p) => a + completedOf(p), 0)} sub={`Across ${list.length} published course${list.length === 1 ? '' : 's'}`} tone="ok" />
      </div>
      {org && (
        <Panel title="Course funnel" action={<Button size="sm" onClick={exportCsv}><Icon name="list" size={15} />Export CSV</Button>}>
          <div className="ins-funnels">
            {list.map((c) => {
              const f = funnel(people.map((p) => p.course[c.id]?.pct ?? 0));
              const mins = people.reduce((a, p) => a + (time.get(p.id)?.byCourse[c.id] ?? 0), 0);
              return (
                <div key={c.id} className="ins-funnel">
                  <div className="row ins-fhead"><b>{courseName(c)}</b><span className="muted small">{mins ? `${fmtSeconds(mins)} spent` : 'No time yet'}</span></div>
                  {([['Started', f.started], ['Halfway', f.halfway], ['Completed', f.completed]] as [string, number][]).map(([label, v], k) => (
                    <div key={label} className="ins-step" style={{ ['--i' as string]: k }}>
                      <span>{label}</span>
                      <span className="ins-meter"><Progress value={pctOf(v, f.people)} tone={label === 'Completed' ? 'ok' : undefined} /></span>
                      <b>{v}</b><span className="muted small">{pctOf(v, f.people)}%</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <p className="muted small ins-note">Of {people.length} active members. Halfway means 50% or more of the course done. The CSV has one row per person and course.</p>
        </Panel>
      )}
      <Panel title={org ? 'Everyone' : 'Direct reports'} action={!org ? <Button size="sm" onClick={exportCsv}><Icon name="list" size={15} />Export CSV</Button> : undefined}>
        <div className="ins-pad"><input className="input catq" type="search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
        {people.length === 0 ? <p className="muted ins-pad">{org ? 'No learners yet.' : 'Nobody reports to you yet. An admin sets this on Members and roles.'}</p> : shown.length === 0 ? <p className="muted ins-pad">No people match this search. <button type="button" className="admlink" onClick={() => setQ('')}>Clear search</button></p> : (
          <div className="matrixwrap">
            <table className="matrix ins-table">
              <thead><tr><th>Person</th><th>Last active</th><th>Time this week</th><th>Time in all</th>{list.map((c) => <th key={c.id}>{courseName(c)}</th>)}<th>Completed</th></tr></thead>
              <tbody>
                {shown.map((p) => {
                  const t = time.get(p.id);
                  return (
                    <tr key={p.id}>
                      <td><span className="row ins-who"><Avatar name={p.name} /><span><b>{p.name}</b><br /><span className="muted small">{p.email}</span></span></span></td>
                      <td>{ago(lastActive(p))}</td>
                      <td>{fmtSeconds(t?.week ?? 0)}</td>
                      <td>{fmtSeconds(t?.total ?? 0)}</td>
                      {list.map((c) => { const v = p.course[c.id]?.pct ?? 0; return <td key={c.id} className="mcell"><Progress value={v} tone={v >= 100 ? 'ok' : undefined} /><span>{v}%</span></td>; })}
                      <td>{completedOf(p)} of {list.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
