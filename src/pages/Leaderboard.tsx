// Leaderboard (#/insights/leaderboard, admins and managers): who has done how much. The server decides who is listed
// (/api/admin/cohort: everyone for admins, direct reports for managers); this page only ranks and shows them.
import { useMemo } from 'react';
import { useApi } from '../lib/api';
import { useQueryText } from '../lib/hashQuery';
import { rankPeople, type LeaderRow as LeaderRowData } from '../lib/leaderboard';
import { summarize, type CohortRow, type CourseCard } from '../lib/people';
import { Button, EmptyState, LoadError, PagedList, Progress, Skeleton, StatCard } from '../ui';
import { Icon } from '../ui/icons';
import { Avatar, Panel } from './Dashboards';

export function LeaderboardView({ admin }: { admin: boolean }) {
  const cohort = useApi('/api/admin/cohort', (j) => (j.learners ?? []) as CohortRow[]);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status === 'published'));
  const [q, setQ] = useQueryText();
  const ready = cohort.state === 'ok' && courses.state === 'ok';
  const rows = useMemo(() => (ready ? rankPeople(summarize(cohort.data, courses.data), courses.data) : []), [ready, cohort, courses]);
  if (!ready) {
    const err = [cohort, courses].find((x) => x.state === 'error');
    return err && err.state === 'error' ? <LoadError error={err.error} onRetry={() => [cohort, courses].forEach((x) => x.state === 'error' && x.reload())} /> : <><div className="kpis">{[0, 1, 2].map((i) => <div key={i} className="kpi skel" />)}</div><Skeleton className="adm-skel" lines={8} /></>;
  }
  const total = courses.data.length;
  const n = q.trim().toLowerCase();
  const shown = rows.filter((r) => !n || `${r.name} ${r.email}`.toLowerCase().includes(n));
  const best = Math.max(0, ...rows.map((r) => r.avg));
  const leaders = rows.filter((r) => r.avg === best);
  const bestHint = best === 0 ? 'Nobody has started a course yet' : `${leaders.length === 1 ? leaders[0]!.name : `${leaders.length} people`}, over the courses started`;
  return (
    <>
      <div className="kpis lb-kpis">
        <StatCard icon="users" label="People ranked" value={rows.length} hint={`Across ${total} published course${total === 1 ? '' : 's'}`} />
        <StatCard icon="award" label="Course completions" value={rows.reduce((a, r) => a + r.completed, 0)} hint={`Out of ${rows.length * total} possible`} tone="ok" />
        <StatCard icon="trophy" label="Top average progress" value={`${best}%`} hint={bestHint} />
      </div>
      <Panel title="Leaderboard">
        <div className="ins-pad"><input className="input catq" type="search" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
        {rows.length > 0 && <p className="muted small lb-note">Ranked by courses completed, then lessons done. The bar shows average progress, so it can differ from the rank.</p>}
        {rows.length === 0 ? <EmptyState title={admin ? 'Nobody to rank yet.' : 'Nobody reports to you yet. An admin sets this on Members and roles.'} /> : shown.length === 0 ? <EmptyState title="No people match this search." action={<Button size="sm" onClick={() => setQ('')}>Clear search</Button>} /> : (
          <div className="lb-body">
            <PagedList label="Leaderboard" items={shown} pageSize={15} getKey={(r) => r.id} render={(r) => <LeaderRow r={r} total={total} />} />
          </div>
        )}
      </Panel>
    </>
  );
}

const PLACE = ['First place', 'Second place', 'Third place'];

/** One person: rank, who, average progress, and three counts. Rank 1 (shared by ties) is the only blue one. */
function LeaderRow({ r, total }: { r: LeaderRowData; total: number }) {
  return (
    <div className="lb-row">
      <span className={`lb-rank${r.rank === 1 ? ' is-first' : ''}`}><span className="sr-only">Rank </span>{r.rank}</span>
      <span className="pwho lb-who"><Avatar name={r.name} /><span><b title={r.name}>{r.name}</b><small title={r.email}>{r.email}</small></span>{r.rank <= 3 && <span className={`lb-trophy p${r.rank}`} role="img" aria-label={PLACE[r.rank - 1]}><Icon name="trophy" size={20} /></span>}</span>
      <div className="lb-progress"><span className="lb-cap">Average progress</span><span className="lb-bar"><Progress value={r.avg} tone={r.avg >= 100 ? 'ok' : undefined} /><b>{r.avg}%</b></span></div>
      <dl className="lb-stats">
        <div><dt>Courses completed</dt><dd>{r.completed} of {total}</dd></div>
        <div><dt>Lessons done</dt><dd>{r.lessonsDone}</dd></div>
        <div><dt>Quizzes passed</dt><dd>{r.quizzesPassed}</dd></div>
      </dl>
    </div>
  );
}
