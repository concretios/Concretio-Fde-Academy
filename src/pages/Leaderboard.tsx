// Leaderboard (#/insights/leaderboard, every role): who holds how many certificates. It shows names and a count only,
// never which courses were completed or any progress. The server sends nothing else (/api/leaderboard).
import { useMemo } from 'react';
import { useApi } from '../lib/api';
import { useQueryText } from '../lib/hashQuery';
import { splitLeaders, type LeaderInput, type LeaderRow as LeaderRowData } from '../lib/leaderboard';
import { Button, EmptyState, LoadError, PagedList, Skeleton, StatCard } from '../ui';
import { Icon } from '../ui/icons';
import { Avatar, Panel } from './Dashboards';

export function LeaderboardView() {
  const board = useApi('/api/leaderboard', (j) => ({ people: (j.people ?? []) as LeaderInput[], me: String(j.me ?? '') }));
  const [q, setQ] = useQueryText();
  const split = useMemo(() => (board.state === 'ok' ? splitLeaders(board.data.people) : { ranked: [], unranked: [] }), [board]);
  if (board.state !== 'ok') {
    return board.state === 'error' ? <LoadError error={board.error} onRetry={board.reload} /> : <><div className="kpis">{[0, 1, 2].map((i) => <div key={i} className="kpi skel" />)}</div><Skeleton lines={6} /></>;
  }
  const { ranked, unranked } = split;
  const me = board.data.me;
  const mine = ranked.find((r) => r.id === me);
  const n = q.trim().toLowerCase();
  const match = (r: LeaderRowData) => !n || r.name.toLowerCase().includes(n);
  const shown = ranked.filter(match);
  const myRow = unranked.find((r) => r.id === me && match(r)); // the viewer with no certificate: one row after the list
  const others = unranked.filter((r) => r.id !== me && match(r));
  const none = shown.length === 0 && !myRow && others.length === 0;
  const total = ranked.reduce((a, r) => a + r.certificates, 0);
  const top = ranked[0]?.certificates ?? 0;
  const leaders = ranked.filter((r) => r.certificates === top);
  return (
    <>
      <div className="kpis lb-kpis">
        <StatCard icon="award" label="Your certificates" value={mine?.certificates ?? 0} hint={mine ? `You are ranked ${mine.rank} of ${ranked.length}` : 'Earn a certificate to join the ranking'} tone="ok" />
        <StatCard icon="users" label="People ranked" value={ranked.length} hint={`${total} certificate${total === 1 ? '' : 's'} earned in all`} />
        <StatCard icon="trophy" label="Most certificates" value={top} hint={top === 0 ? 'Nobody has earned one yet' : leaders.length === 1 ? leaders[0]!.name : `${leaders.length} people share the top`} />
      </div>
      <Panel title="Leaderboard">
        <div className="ins-pad"><input className="input catq" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" /></div>
        {(ranked.length > 0 || unranked.length > 0) && <p className="muted small lb-note">Ranked by the number of certificates held. A revoked certificate does not count.</p>}
        {none ? (n ? <EmptyState title="No people match this search." action={<Button size="sm" onClick={() => setQ('')}>Clear search</Button>} /> : <EmptyState title="Nobody has earned a certificate yet." />) : (
          <div className="lb-body">
            {shown.length > 0 ? <PagedList label="Leaderboard" items={shown} pageSize={15} getKey={(r) => r.id} render={(r) => <LeaderRow r={r} you={r.id === me} />} /> : ranked.length === 0 && <EmptyState title="Nobody has earned a certificate yet." />}
            {myRow && <div className="lb-after"><LeaderRow r={myRow} you unranked /></div>}
            {others.length > 0 && (
              <details className="lb-more">
                <summary>{others.length} more {others.length === 1 ? 'person has' : 'people have'} not earned a certificate yet</summary>
                <ul>{others.map((r) => <li key={r.id}>{r.name}</li>)}</ul>
              </details>
            )}
          </div>
        )}
      </Panel>
    </>
  );
}

const PLACE = ['First place', 'Second place', 'Third place'];

/** One person: rank, name, and how many certificates they hold. Rank 1 (shared by ties) is the only blue one. */
function LeaderRow({ r, you, unranked = false }: { r: LeaderRowData; you: boolean; unranked?: boolean }) {
  const medal = !unranked && r.rank <= 3 && r.certificates > 0;
  return (
    <div className={`lb-row${you ? ' is-you' : ''}${unranked ? ' is-unranked' : ''}`}>
      {unranked ? <span className="lb-rank is-none">Not ranked</span> : <span className={`lb-rank${r.rank === 1 && r.certificates > 0 ? ' is-first' : ''}`}><span className="sr-only">Rank </span>{r.rank}</span>}
      <span className="pwho lb-who"><Avatar name={r.name} /><span><b title={r.name}>{r.name}{you && <span className="lb-you"> (you)</span>}</b></span>{medal && <span className={`lb-trophy p${r.rank}`} role="img" aria-label={PLACE[r.rank - 1]}><Icon name="trophy" size={18} /></span>}</span>
      <span className="lb-count"><b>{r.certificates}</b><small>{r.certificates === 1 ? 'certificate' : 'certificates'}</small></span>
    </div>
  );
}
