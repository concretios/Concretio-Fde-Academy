// Leaderboard (#/insights/leaderboard, admins and managers): who has done how much. The server decides who is listed
// (/api/admin/cohort: everyone for admins, direct reports for managers); this page only ranks and shows them.
import { useMemo } from 'react';
import { useApi } from '../lib/api';
import { useQueryText } from '../lib/hashQuery';
import { rankPeople } from '../lib/leaderboard';
import { summarize, type CohortRow, type CourseCard } from '../lib/people';
import { Badge, Button, EmptyState, Progress, Skeleton, StatCard } from '../ui';
import { Avatar, Panel, useTablePage } from './Dashboards';

export function LeaderboardView({ admin }: { admin: boolean }) {
  const cohort = useApi('/api/admin/cohort', (j) => (j.learners ?? []) as CohortRow[]);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status === 'published'));
  const [q, setQ] = useQueryText();
  const ready = cohort.state === 'ok' && courses.state === 'ok';
  const rows = useMemo(() => (ready ? rankPeople(summarize(cohort.data, courses.data), courses.data) : []), [ready, cohort, courses]);
  if (!ready) {
    const err = [cohort, courses].find((x) => x.state === 'error');
    return err && err.state === 'error' ? <div className="card notice">{err.error}</div> : <><div className="kpis">{[0, 1, 2].map((i) => <div key={i} className="kpi skel" />)}</div><Skeleton className="adm-skel" lines={8} /></>;
  }
  const total = courses.data.length;
  const n = q.trim().toLowerCase();
  const shown = rows.filter((r) => !n || `${r.name} ${r.email}`.toLowerCase().includes(n));
  return (
    <>
      <div className="kpis">
        <StatCard icon="users" label="People ranked" value={rows.length} hint={`Across ${total} published course${total === 1 ? '' : 's'}`} />
        <StatCard icon="award" label="Course completions" value={rows.reduce((a, r) => a + r.completed, 0)} tone="ok" />
        <StatCard icon="chart" label="Best average progress" value={`${Math.max(0, ...rows.map((r) => r.avg))}%`} hint="Over the courses a person started" />
      </div>
      <Panel title="Leaderboard">
        <div className="ins-pad"><input className="input catq" type="search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
        {rows.length === 0 ? <EmptyState title={admin ? 'Nobody to rank yet.' : 'Nobody reports to you yet. An admin sets this on Members and roles.'} /> : shown.length === 0 ? <EmptyState title="No people match this search." action={<Button size="sm" onClick={() => setQ('')}>Clear search</Button>} /> : <LeaderTable shown={shown} total={total} />}
      </Panel>
    </>
  );
}

/** One line per person, 15 rows then a pager. Rank 1 is marked; the rest are plain numbers. */
function LeaderTable({ shown, total }: { shown: ReturnType<typeof rankPeople>; total: number }) {
  const pg = useTablePage(shown, 15);
  return (
    <>
      <div className={`matrixwrap${pg.wrap}`}>
        <table className="matrix ins-table compact">
          <thead><tr><th className="num">Rank</th><th>Person</th><th className="num">Courses completed</th><th className="num">Lessons done</th><th className="num">Quizzes passed</th><th>Average progress</th></tr></thead>
          <tbody ref={pg.body}>
            {pg.rows.map((r) => (
              <tr key={r.id}>
                <td className="num" data-label="Rank">{r.rank === 1 ? <Badge tone="accent">1</Badge> : r.rank}</td>
                <td><span className="pwho ins-who"><Avatar name={r.name} /><span><b title={r.name}>{r.name}</b><small title={r.email}>{r.email}</small></span></span></td>
                <td className="num" data-label="Courses completed">{r.completed} of {total}</td>
                <td className="num" data-label="Lessons done">{r.lessonsDone}</td>
                <td className="num" data-label="Quizzes passed">{r.quizzesPassed}</td>
                <td className="mcell" data-label="Average progress"><Progress value={r.avg} tone={r.avg >= 100 ? 'ok' : undefined} /><span>{r.avg}%</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pg.foot}
    </>
  );
}
