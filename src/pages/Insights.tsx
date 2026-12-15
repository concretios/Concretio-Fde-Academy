// Insights (#/insights). Me (every role): time spent, streak, quiz accuracy, weak topics, courses completed. My team (managers
// only): direct reports only, with completion, last active and time spent. Organisation (admins only): the funnel of every
// course and a CSV export. Leaderboard (every role): names and certificate counts. The tab of another role is not listed, and
// its address is refused in App.tsx (ROUTE_ROLES) and by the server. Time comes from learning events; progress comes from saved
// progress. Quiz answers are never sent to anyone but their owner, so they cannot show here.
import { useMemo, type ReactNode } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { fmtSeconds, funnel, toCsv, type MyInsights, type PersonTime } from '../../shared/insights';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import { ago, pctOf, shortTitle, summarize, type CohortRow, type CourseCard, type Person } from '../lib/people';
import { href } from '../lib/router';
import { useQueryText } from '../lib/hashQuery';
import { Badge, Button, EmptyState, LoadError, PageHead, PagedList, Progress, Skeleton, StatCard } from '../ui';
import { Icon, type IconName } from '../ui/icons';
import { Avatar, Panel, useTablePage } from './Dashboards';
import { LeaderboardView } from './Leaderboard';
import { PersonLink, personRow } from '../components/PersonProfile';

export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateOf = (day: string) => new Date(day + 'T00:00:00');
/** "Mon 8 Dec" */
const fullDay = (day: string) => { const d = dateOf(day); return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()} ${d.toLocaleDateString(undefined, { month: 'short' })}`; };
const courseName = (c: CourseCard) => shortTitle(c.title);

type Tab = 'me' | 'team' | 'org' | 'leaderboard';

export function InsightsPage({ tab }: { tab?: string }) {
  const role = roleOf(useAuth().user);
  const tabs: [Tab, string][] = [['me', 'Me'], ...(role === 'manager' ? [['team', 'My team'] as [Tab, string]] : []), ...(role === 'admin' ? [['org', 'Organisation'] as [Tab, string]] : []), ['leaderboard', 'Leaderboard'] as [Tab, string]];
  const on: Tab = tabs.some(([k]) => k === tab) ? (tab as Tab) : 'me';
  return (
    <div className="stack page-gap">
      <PageHead kicker={on === 'me' ? 'Concretio Academy' : 'Insights'} title={on === 'me' ? 'Insights' : on === 'team' ? 'My team' : on === 'leaderboard' ? 'Leaderboard' : 'Organisation'}>
        {on === 'me' ? 'Your own numbers: where your time goes, how your quizzes are going, and what to look at again.' : on === 'team' ? 'Your direct reports only: completion, last active and time spent on lessons.' : on === 'leaderboard' ? 'Who has earned the most certificates. Names and counts only: no emails, courses or progress. Everyone signed in sees the same list.' : 'Everyone in the academy: every course from started to completed, with time spent and a CSV export.'}
      </PageHead>
      {tabs.length > 1 && (
        <div className="bld-filter" role="group" aria-label="Insights view">
          {tabs.map(([k, label]) => <a key={k} aria-current={on === k ? 'page' : undefined} className={`bld-tab${on === k ? ' on' : ''}`} href={k === 'me' ? href('insights') : href('insights', k)}>{label}</a>)}
        </div>
      )}
      {on === 'me' ? <MeView /> : on === 'leaderboard' ? <LeaderboardView /> : <PeopleView org={on === 'org'} />}
    </div>
  );
}

/* ---------------- one bar chart for the page ---------------- */
export interface Bar { key: string; value: number; top: string; bottom: string; tip: string; today?: boolean; weekend?: boolean }

/** A round top for the y-axis, so the half tick is a round number too: whole minutes, 5 minutes or half hours. */
function niceTop(max: number) {
  const unit = max <= 600 ? 60 : max <= 3600 ? 300 : 1800;
  return Math.max(2 * unit, Math.ceil(max / (2 * unit)) * 2 * unit);
}

/** Bars on a labelled y-axis (0, half, top), an optional dashed average line, today in the accent, empty days as a small
 *  neutral tick. Every bar is focusable and has a tooltip; `summary` is the label of the whole chart. */
export function BarChart({ bars, fmt, avg, avgLabel, summary }: { bars: Bar[]; fmt: (v: number) => string; avg?: number; avgLabel?: string; summary: string }) {
  const top = niceTop(Math.max(0, ...bars.map((b) => b.value)));
  const pct = (v: number) => `${Math.min(100, (v / top) * 100)}%`;
  return (
    <div className="bc">
      <div className="bc-plot">
        <div className="bc-y" aria-hidden="true">
          <span style={{ bottom: '100%' }}>{fmt(top)}</span><span style={{ bottom: '50%' }}>{fmt(top / 2)}</span><span style={{ bottom: '0%' }}>0</span>
        </div>
        <div className="bc-area">
          <div className="bc-grid" role="img" aria-label={summary}>
            <i style={{ bottom: '100%' }} /><i style={{ bottom: '50%' }} /><i style={{ bottom: '0%' }} />
            {avg !== undefined && avg > 0 && <span className="bc-avg" style={{ bottom: pct(avg) }} />}
          </div>
          <ul className="bc-bars" aria-label="Days" style={{ ['--n' as string]: bars.length }}>
            {bars.map((b, i) => (
              <li key={b.key} className={`bc-bar${b.today ? ' today' : ''}${b.value ? '' : ' zero'}`}>
                <Tooltip.Root>
                  <Tooltip.Trigger asChild>
                    <span className="bc-hit" role="img" tabIndex={0} aria-label={b.tip}>
                      <i style={{ height: b.value ? pct(b.value) : undefined, ['--i' as string]: i }} />
                    </span>
                  </Tooltip.Trigger>
                  <Tooltip.Portal><Tooltip.Content className="ui-tip" side="top" sideOffset={6}>{b.tip}</Tooltip.Content></Tooltip.Portal>
                </Tooltip.Root>
              </li>
            ))}
          </ul>
        </div>
        <div className="bc-g" aria-hidden="true">{avg !== undefined && avg > 0 && <small style={{ bottom: pct(avg) }}>{avgLabel}</small>}</div>
      </div>
      <div className="bc-x" aria-hidden="true" style={{ ['--n' as string]: bars.length }}>
        {bars.map((b) => <span key={b.key} className={`${b.today ? 'today' : ''}${b.weekend ? ' weekend' : ''}${/\D/.test(b.bottom) ? ' mon' : ''}`}><small>{b.top}</small>{b.bottom}</span>)}
      </div>
    </div>
  );
}

/** An empty panel still looks intentional: a centred icon over the existing message. */
function InsEmpty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return <div className="ins-empty"><span className="ins-empty-ic" aria-hidden="true"><Icon name={icon} size={20} /></span><p className="muted">{children}</p></div>;
}

/* ---------------- Me ---------------- */
function Last14({ daily, today }: { daily: { day: string; seconds: number }[]; today: string }) {
  const total = daily.reduce((a, d) => a + d.seconds, 0);
  const avg = Math.round(total / daily.length);
  const best = daily.reduce((a, d) => (d.seconds > a.seconds ? d : a), daily[0]!);
  const active = daily.filter((d) => d.seconds > 0).length;
  const half = (from: number) => daily.slice(from, from + 7).reduce((a, d) => a + d.seconds, 0);
  const before = half(0), now = half(7);
  const change = before ? Math.round(((now - before) / before) * 100) : 0;
  const insight = !total ? 'No time recorded in the last 14 days.'
    : !before ? `You spent ${fmtSeconds(now)} this week.`
    : change === 0 ? `You spent ${fmtSeconds(now)} this week, about the same as last week.`
    : `You spent ${fmtSeconds(now)} this week, ${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than last week.`;
  const bars: Bar[] = daily.map((d, i) => {
    const dt = dateOf(d.day);
    const month = i === 0 || dt.getDate() === 1 || dateOf(daily[i - 1]!.day).getMonth() !== dt.getMonth();
    return {
      key: d.day, value: d.seconds, today: d.day === today, weekend: dt.getDay() === 0 || dt.getDay() === 6,
      top: dt.toLocaleDateString(undefined, { weekday: 'narrow' }),
      bottom: month ? `${dt.toLocaleDateString(undefined, { month: 'short' })} ${dt.getDate()}` : String(dt.getDate()),
      tip: `${fullDay(d.day)}: ${fmtSeconds(d.seconds)}`,
    };
  });
  const summary = `Time on lessons per day for the last 14 days. Today ${fmtSeconds(daily[daily.length - 1]!.seconds)}. Total ${fmtSeconds(total)}${best.seconds ? `, best day ${fullDay(best.day)} with ${fmtSeconds(best.seconds)}` : ''}.`;
  return (
    <>
      <dl className="bc-sum">
        <div><dt>Total</dt><dd>{fmtSeconds(total)}</dd></div>
        <div><dt>Daily average</dt><dd>{fmtSeconds(avg)}</dd></div>
        <div><dt>Best day</dt><dd>{best.seconds ? <>{fullDay(best.day)} <span className="muted">{fmtSeconds(best.seconds)}</span></> : '-'}</dd></div>
        <div><dt>Active days</dt><dd>{active} of {daily.length}</dd></div>
      </dl>
      <BarChart bars={bars} fmt={(v) => (v ? fmtSeconds(Math.round(v)) : '0')} avg={avg} avgLabel={`Avg ${fmtSeconds(avg)}`} summary={summary} />
      <p className="bc-insight">{insight}</p>
    </>
  );
}

/** "Time by course": the total, one stacked bar of each course's share, then a row per course (name, time, share).
 *  The five biggest courses get their own tint, the rest share a neutral one. Shares and the takeaway come from the same numbers. */
function TimeByCourse({ total, rows }: { total: number; rows: { id: string; s: number; name: string }[] }) {
  const share = (s: number) => { const p = Math.round((s / total) * 100); return s > 0 && p < 1 ? '<1%' : `${p}%`; };
  const tint = (i: number) => `r${Math.min(i, 4)}`;
  const [one, two] = rows;
  const takeaway = !two ? `All your time so far went to ${one!.name}.`
    : rows.length === 2 ? `${one!.name} took ${share(one!.s)} of your time, ${two.name} the rest.`
    : `${one!.name} and ${two.name} make up ${pctOf(one!.s + two.s, total)}% of your time.`;
  const summary = `Share of your ${fmtSeconds(total)} by course: ${rows.map((r) => `${r.name} ${share(r.s)}`).join(', ')}.`;
  return (
    <div className="tbc">
      <div className="tbc-head"><b>{fmtSeconds(total)}</b><span className="muted small">all time, {rows.length} course{rows.length === 1 ? '' : 's'}</span></div>
      <div className="tbc-bar" role="img" aria-label={summary}>
        {rows.map((r, i) => <i key={r.id} className={tint(i)} style={{ flexGrow: r.s, ['--i' as string]: i }} title={`${r.name}: ${fmtSeconds(r.s)}`} />)}
      </div>
      <PagedList items={rows.map((r, i) => ({ ...r, i }))} pageSize={5} label="Time by course" getKey={(r) => r.id}
        render={(r) => <div className={`tbc-row${r.i === 0 ? ' top' : ''}`}><span className={`tbc-sw ${tint(r.i)}`} aria-hidden="true" /><span className="tbc-name" title={r.name}>{r.name}</span><b className="tbc-time">{fmtSeconds(r.s)}</b><span className="tbc-pct">{share(r.s)}</span></div>} />
      <p className="bc-insight tbc-take">{takeaway}</p>
    </div>
  );
}

function MeView() {
  const res = useApi(`/api/insights/me?today=${localDay()}`, (j) => j.insights as MyInsights);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.open !== false));
  if (res.state === 'loading') return (
    <>
      <div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="kpi skel" />)}</div>
      <div className="ins-row"><Skeleton className="adm-skel ins-skel" lines={6} /><Skeleton className="adm-skel ins-skel" lines={4} /></div>
      <Skeleton className="adm-skel" lines={3} />
    </>
  );
  if (res.state === 'error') return <LoadError error={res.error === 'not-found' ? 'Insights are not available.' : res.error} onRetry={res.error === 'not-found' ? undefined : res.reload} />;
  const m = res.data;
  const list = courses.state === 'ok' ? courses.data : [];
  const byId = new Map(list.map((c) => [c.id, c]));
  const perCourse = Object.entries(m.time.byCourse).sort((a, b) => b[1] - a[1]);
  return (
    <>
      {courses.state === 'error' && <LoadError error={courses.error} onRetry={courses.reload} title="Course names could not load, so some rows say “a course”" />}
      <div className="kpis">
        <StatCard icon="chart" label="Time this week" value={fmtSeconds(m.time.week)} hint={`${fmtSeconds(m.time.total)} in all`} />
        <StatCard icon="flag" label="Streak" value={`${m.streak.current} day${m.streak.current === 1 ? '' : 's'}`} hint={`Best ${m.streak.best}, ${m.activeDays} active day${m.activeDays === 1 ? '' : 's'}`} tone={m.streak.current >= 3 ? 'ok' : undefined} />
        <StatCard icon="help" label="Quiz accuracy" value={m.quiz.accuracy === null ? 'No quizzes yet' : `${m.quiz.accuracy}%`} hint={m.quiz.questions ? `${m.quiz.right} of ${m.quiz.questions} right, best attempts of ${m.quiz.quizzes} quiz${m.quiz.quizzes === 1 ? '' : 'zes'}` : 'Take a quiz to see this'} tone={m.quiz.accuracy !== null && m.quiz.accuracy < 70 ? 'warn' : undefined} />
        <StatCard icon="award" label="Courses completed" value={m.completed.length} hint={m.completed.length ? m.completed.map((id) => (byId.get(id) ? courseName(byId.get(id)!) : 'A course')).join(', ') : 'None yet'} tone={m.completed.length ? 'ok' : undefined} />
      </div>
      <div className="ins-row">
        <Panel title="Last 14 days" className="ins-chart">
          <div className="ins-chartbody">
            <Last14 daily={m.time.daily} today={m.today} />
            <p className="muted small ins-note">Time counts while a lesson is open and the tab is visible.</p>
          </div>
        </Panel>
        <Panel title="Time by course">
          {perCourse.length === 0 ? <InsEmpty icon="chart">No time recorded yet. Open a lesson to start.</InsEmpty> : (
            <TimeByCourse total={m.time.total} rows={perCourse.map(([id, s]) => ({ id, s, name: byId.get(id) ? courseName(byId.get(id)!) : 'Other course' }))} />
          )}
        </Panel>
      </div>
      <Panel title="Look at these again">
        {m.weak.length === 0 ? <InsEmpty icon="check">{m.quiz.quizzes ? 'No weak topics: every quiz is at 70% or more.' : 'Take some quizzes, and topics that need another look show up here.'}</InsEmpty> : (
          <ul className="ins-list ins-weak">
            {m.weak.map((w) => {
              const c = byId.get(w.id);
              const link = c ? href('courses', c.slug) : null;
              const name = c ? `${courseName(c)} quiz` : 'A quiz';
              return (
                <li key={w.id}>
                  <span className="ins-name" title={name}>{link ? <a href={link}>{name}</a> : name}</span>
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
    return err && err.state === 'error' ? <LoadError error={err.error} onRetry={() => [cohort, courses, times].forEach((x) => x.state === 'error' && x.reload())} /> : <><div className="kpis">{[0, 1, 2].map((i) => <div key={i} className="kpi skel" />)}</div><Skeleton className="adm-skel" lines={8} /></>;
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
        <StatCard icon="users" label={org ? 'Members' : 'Direct reports'} value={people.length} hint={`${activeWeek} active in the last 7 days`} />
        <StatCard icon="chart" label="Time this week" value={fmtSeconds(teamWeek)} hint={people.length ? `${fmtSeconds(Math.round(teamWeek / people.length))} per person` : undefined} />
        <StatCard icon="award" label="Course completions" value={people.reduce((a, p) => a + completedOf(p), 0)} hint={`Across ${list.length} published course${list.length === 1 ? '' : 's'}`} tone="ok" />
      </div>
      {org && (
        <Panel title="Course funnel" action={<Button size="sm" onClick={exportCsv}><Icon name="list" size={15} />Export CSV</Button>}>
          <div className="ins-funnels">
            {list.map((c) => {
              const f = funnel(people.map((p) => p.course[c.id]?.pct ?? 0));
              const mins = people.reduce((a, p) => a + (time.get(p.id)?.byCourse[c.id] ?? 0), 0);
              return (
                <div key={c.id} className="ins-funnel">
                  <div className="ins-fhead"><b className="clamp-2" title={courseName(c)}>{courseName(c)}</b><span className="muted small">{mins ? `${fmtSeconds(mins)} spent` : 'No time yet'}</span></div>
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
        {people.length === 0 ? <EmptyState title={org ? 'No learners yet.' : 'Nobody reports to you yet. An admin sets this on Members and roles.'} /> : shown.length === 0 ? <EmptyState title="No people match this search." action={<Button size="sm" onClick={() => setQ('')}>Clear search</Button>} /> : (
          <PeopleTable shown={shown} list={list} time={time} lastActive={lastActive} completedOf={completedOf} />
        )}
      </Panel>
    </>
  );
}

/** The people table: one line per person (name and email truncate), fixed column widths, 15 rows then "Show more". */
function PeopleTable({ shown, list, time, lastActive, completedOf }: { shown: Person[]; list: CourseCard[]; time: Map<string, PersonTime>; lastActive: (p: Person) => number; completedOf: (p: Person) => number }) {
  const pg = useTablePage(shown, 15);
  return (
    <>
      <div className={`matrixwrap${pg.wrap}`}>
        <table className="matrix ins-table compact">
          <thead><tr><th>Person</th><th className="num">Last active</th><th className="num">Time this week</th><th className="num">Time in all</th>{list.map((c) => <th key={c.id} title={courseName(c)}><span className="th-trunc">{courseName(c)}</span></th>)}<th className="num">Completed</th></tr></thead>
          <tbody ref={pg.body}>
            {pg.rows.map((p) => {
              const t = time.get(p.id);
              return (
                <tr key={p.id} {...personRow(p.id)}>
                  <td><span className="pwho ins-who"><Avatar name={p.name} /><span><b title={p.name}><PersonLink id={p.id}>{p.name}</PersonLink></b><small title={p.email}>{p.email}</small></span></span></td>
                  <td className="num" data-label="Last active">{ago(lastActive(p))}</td>
                  <td className="num" data-label="Time this week">{fmtSeconds(t?.week ?? 0)}</td>
                  <td className="num" data-label="Time in all">{fmtSeconds(t?.total ?? 0)}</td>
                  {list.map((c) => { const v = p.course[c.id]?.pct ?? 0; return <td key={c.id} className="mcell" data-label={courseName(c)}><Progress value={v} tone={v >= 100 ? 'ok' : undefined} /><span>{v}%</span></td>; })}
                  <td className="num" data-label="Completed">{completedOf(p)} of {list.length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pg.foot}
    </>
  );
}
