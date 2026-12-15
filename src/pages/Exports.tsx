// Exports (#/exports). Managers and admins download reports as CSV: learner progress, people, reviews and reviewers, quiz
// scores, due dates and certificates (managers: their direct reports only); admins also get courses, members, invites,
// groups and the activity log. The file is built by the server, which enforces the scope; this page only asks for it.
import { useState } from 'react';
import { localDay } from './Insights';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import type { CourseCard } from '../lib/people';
import { Button, LoadError, PageHead, Skeleton } from '../ui';
import { Icon } from '../ui/icons';
import { Panel } from './Dashboards';

interface Info { kind: string; label: string; about: string; byCourse: boolean }

async function download(kind: string, course: string): Promise<string | null> {
  try {
    const q = new URLSearchParams({ today: localDay() });
    if (course) q.set('course', course);
    const r = await fetch(`/api/exports/${kind}?${q}`, { credentials: 'same-origin' });
    if (!r.ok) return ((await r.json().catch(() => ({}))) as { error?: string }).error || `Could not export (${r.status})`;
    const name = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') ?? '')?.[1] ?? `academy-${kind}.csv`;
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return null;
  } catch { return 'The server is not reachable. Check your connection and try again.'; }
}

export function ExportsPage() {
  const admin = roleOf(useAuth().user) === 'admin';
  const list = useApi('/api/exports', (j) => (j.exports ?? []) as Info[]);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status !== 'draft'));
  const [course, setCourse] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ kind: string; text: string } | null>(null);

  const go = async (kind: string, byCourse: boolean) => {
    setBusy(kind); setMsg(null);
    const err = await download(kind, byCourse ? course : '');
    setBusy('');
    if (err) setMsg({ kind, text: err });
  };

  return (
    <div className="stack page-gap">
      <PageHead kicker="Reports" title="Exports">
        {admin ? 'Download any report as a CSV file that opens in Excel or Google Sheets. You get everyone in the academy.' : 'Download reports about your direct reports as CSV files that open in Excel or Google Sheets.'}
      </PageHead>
      {list.state === 'loading' ? <Skeleton className="adm-skel" lines={8} /> : list.state === 'error' ? <LoadError error={list.error} onRetry={list.reload} /> : (
        <>
          <Panel title="Narrow by course">
            <div className="ins-pad">
              <label className="muted small" htmlFor="exp-course">Reports that can be narrowed (marked below) will only hold this course.</label>
              <select id="exp-course" className="input" value={course} onChange={(e) => setCourse(e.target.value)}>
                <option value="">All courses</option>
                {courses.state === 'ok' && courses.data.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
          </Panel>
          <Panel title="Reports">
            <ul className="exp-list">
              {list.data.map((e) => (
                <li key={e.kind} className="exp-row">
                  <div>
                    <b>{e.label}</b>{e.byCourse && <span className="muted small"> (can narrow by course)</span>}
                    <p className="muted small">{e.about}</p>
                    {msg?.kind === e.kind && <p className="small" role="alert" style={{ color: 'var(--bad, #b42318)' }}>{msg.text}</p>}
                  </div>
                  <Button size="sm" onClick={() => go(e.kind, e.byCourse)} disabled={!!busy}><Icon name="list" size={15} />{busy === e.kind ? 'Preparing...' : 'Download CSV'}</Button>
                </li>
              ))}
            </ul>
            <p className="muted small ins-note">Files never hold passwords, quiz answers or the text of a hand-in. Each download is recorded in the activity log. Dates are UTC.</p>
          </Panel>
        </>
      )}
    </div>
  );
}
