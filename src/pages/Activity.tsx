import { useEffect, useMemo, useState } from 'react';
import { roleOf, useAuth } from '../lib/auth';
import { Button, EmptyState, LoadError, PageHead, PagedList, Skeleton } from '../ui';
import { useQueryText } from '../lib/hashQuery';

interface Item { id: string; at: number; text: string; actor: string }

const dayKey = (t: number) => new Date(t).toDateString();
const dayLabel = (t: number) => {
  const d = new Date(t), today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === new Date(today.getTime() - 86_400_000).toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};

// Admin activity log: role, team and status changes, and new members. The latest 200 entries.
export function ActivityPage() {
  const auth = useAuth();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useQueryText();

  const load = () => {
    setErr('');
    fetch('/api/admin/activity', { credentials: 'same-origin' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); setItems(j.activity); })
      .catch((e) => setErr(e.message));
  };
  useEffect(() => { if (auth.status === 'user') load(); }, [auth.status]);

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (items ?? []).filter((i) => !n || i.text.toLowerCase().includes(n));
  }, [items, q]);

  const title = 'Activity log';
  if (auth.status !== 'user' || roleOf(auth.user) !== 'admin' || err === 'Admins only') return <PageHead title={title}>This page is for admins only.</PageHead>;
  if (err) return <div className="stack page-gap"><PageHead kicker="Manage" title={title} /><LoadError error={err} onRetry={load} /></div>;
  if (!items) return <div className="stack page-gap"><PageHead kicker="Manage" title={title} /><Skeleton className="adm-skel" lines={8} /></div>;

  return (
    <div className="stack page-gap">
      <PageHead kicker="Manage" title={title}>Who changed roles, teams and account status, and who joined. Newest first.</PageHead>
      <div className="admbar">
        <input type="text" placeholder="Search the log" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the activity log" />
        <span className="admspacer" />
        <Button size="sm" variant="ghost" onClick={load}>Refresh</Button>
      </div>
      {shown.length === 0 ? <EmptyState title={items.length ? 'Nothing matches this search.' : 'No activity yet.'} /> : (
        <div className="actfeed">
          <PagedList items={shown} pageSize={25} getKey={(i) => i.id} label="Activity log" render={(i) => {
            const ix = shown.indexOf(i);
            return (
              <>
                {(ix === 0 || dayKey(shown[ix - 1]!.at) !== dayKey(i.at)) && <div className="actday">{dayLabel(i.at)}</div>}
                <div className="actrow">
                  <time dateTime={new Date(i.at).toISOString()}>{new Date(i.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
                  <span>{i.text}</span>
                </div>
              </>
            );
          }} />
        </div>
      )}
    </div>
  );
}
