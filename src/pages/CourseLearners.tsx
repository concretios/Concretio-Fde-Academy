// "Learners and progress" in the course editor: everyone on one course, assigned or self started, with how far they
// are. A row opens that person's profile. Admins only (the course editor is an admin page).
import { useMemo, useState } from 'react';
import { useApi } from '../lib/api';
import { ago } from '../lib/people';
import { Badge, EmptyState, Progress, Skeleton } from '../ui';
import { Fold } from '../components/Fold';
import { PersonLink, personRow } from '../components/PersonProfile';
import { useTablePage } from './Dashboards';

interface Row { userId: string; name: string; email: string; manager: string | null; disabled: boolean; assigned: boolean; status: string; pct: number; stepsDone: number; stepsTotal: number; due: string | null; overdue: boolean; lastAt: number }
const FILTERS = [['all', 'Everyone'], ['progress', 'In progress'], ['new', 'Not started'], ['done', 'Completed'], ['late', 'Overdue']] as const;
type F = (typeof FILTERS)[number][0];
const fits = (r: Row, f: F) => f === 'all' || (f === 'progress' && r.status === 'In progress') || (f === 'new' && r.status === 'Not started') || (f === 'done' && r.status === 'Completed') || (f === 'late' && r.overdue);

export function CourseLearners({ courseId }: { courseId: string }) {
  const res = useApi(`/api/admin/courses/${courseId}/learners`, (j) => (j.learners ?? []) as Row[]);
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const rows = res.state === 'ok' ? res.data : [];
  const n = q.trim().toLowerCase();
  const list = useMemo(() => rows.filter((r) => fits(r, f) && (!n || `${r.name} ${r.email}`.toLowerCase().includes(n))), [rows, f, n]);
  const pg = useTablePage(list, 10);
  const done = rows.filter((r) => r.status === 'Completed').length;
  return (
    <Fold id="bld-learners" title="Learners and progress" count={rows.length} summary={rows.length ? `${rows.length} on it, ${done} completed` : 'Nobody yet'}>
      <p className="muted small">Everyone assigned to this course and everyone who started it, with how far they are. Click a row to open that person's whole journey.</p>
      {res.state === 'loading' ? <Skeleton lines={4} /> : res.state === 'error' ? <p className="warnText">{res.error}</p> : rows.length === 0 ? <EmptyState title="Nobody is on this course yet." /> : (
        <>
          <div className="pp-tools">
            <div className="pp-chips" role="group" aria-label="Filter learners">
              {FILTERS.map(([k, label]) => {
                const count = rows.filter((r) => fits(r, k)).length;
                return count === 0 && k !== 'all' ? null : <button key={k} type="button" className={`pp-chip${f === k ? ' on' : ''}`} aria-pressed={f === k} onClick={() => setF(k)}>{label} <b>{count}</b></button>;
              })}
            </div>
            {rows.length > 6 && <input className="input" type="search" placeholder="Search name or email" aria-label="Search learners of this course" value={q} onChange={(e) => setQ(e.target.value)} />}
          </div>
          {list.length === 0 ? <EmptyState title="Nobody matches." /> : (
            <>
              <div className={`admtablewrap${pg.wrap}`}>
                <table className="admtable">
                  <thead><tr><th>Person</th><th>Progress</th><th>Status</th><th>Last activity</th></tr></thead>
                  <tbody ref={pg.body}>
                    {pg.rows.map((r) => (
                      <tr key={r.userId} {...personRow(r.userId)}>
                        <td><b title={r.name}><PersonLink id={r.userId}>{r.name}</PersonLink></b><div className="small muted" title={r.email}>{r.email}{r.manager ? `, reports to ${r.manager}` : ''}</div></td>
                        <td data-label="Progress"><Progress value={r.pct} tone={r.pct === 100 ? 'ok' : undefined} /><span className="small muted">{r.stepsDone} of {r.stepsTotal} steps, {r.pct}%</span></td>
                        <td data-label="Status">{r.disabled ? <Badge>Disabled</Badge> : r.overdue ? <Badge tone="bad">Overdue</Badge> : r.status === 'Completed' ? <Badge tone="ok">Completed</Badge> : r.status === 'In progress' ? <Badge tone="info">In progress</Badge> : <Badge>Not started</Badge>}{!r.assigned && <span className="small muted"> self started</span>}</td>
                        <td className="small muted" data-label="Last activity">{r.lastAt ? ago(r.lastAt) : 'Not yet'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pg.foot}
            </>
          )}
        </>
      )}
    </Fold>
  );
}
