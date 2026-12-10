import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { actions, useProgress } from '../lib/store';
import { SF_LABEL } from '../lib/sfProgram';
import type { SfLevel } from '../../shared/progress';
import { Badge, EmptyState, PageHead, Progress, Skeleton } from '../ui';
import { Icon } from '../ui/icons';

interface Row {
  id: string; name: string; me: boolean; program: 'sf' | 'academy'; academy: { final: boolean; day1: boolean; assignments: number; exercises: number }; level: SfLevel | null; pct: Record<SfLevel, number>;
  recent: { id: string; title: string; at: number }[]; count: number; at: number;
}
const LEVELS: SfLevel[] = ['associate', 'fde', 'senior'];
const rank = (r: Row) => (r.level ? LEVELS.indexOf(r.level) + 2 : r.academy.final ? 1 : 0);
const shortDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** The program wall. Learners opt in; only a name, their level and their milestones are ever shown. */
export function WallPage() {
  const p = useProgress();
  const auth = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (auth.status !== 'user') return;
    // Reload after the learner changes their choice, once it has had time to save to the account.
    const t = setTimeout(() => {
      fetch('/api/wall', { credentials: 'same-origin' })
        .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); setRows(j.learners); setErr(''); })
        .catch((e) => setErr(e.message));
    }, rows ? 1800 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.status, p.profile.share]);

  const sorted = [...(rows ?? [])].sort((a, b) => rank(b) - rank(a) || b.count - a.count || b.at - a.at);

  return (
    <div className="stack page-gap">
      <PageHead kicker="Learners" title="Program wall">Who is learning with you, in the Salesforce FDE program and the Claude academy, and what they have finished. Only people who chose to appear are listed.</PageHead>
      <div className="card lc-optin">
        <div className="lc-titleblock">
          <h2 className="t-card">{p.profile.share ? 'You are on the wall' : 'You are not on the wall'}</h2>
          <span className="t-meta">We show your name, your program and what you have finished. No email, no scores, no hours.</span>
        </div>
        <label className="lc-switch">
          <input type="checkbox" checked={!!p.profile.share} onChange={(e) => actions.setShare(e.target.checked)} />
          <span>Show me on the wall</span>
        </label>
      </div>
      {err && <p className="muted">{err}</p>}
      {!rows && !err && <div role="status" aria-label="Loading the wall"><ul className="tcards">{[0, 1, 2].map((i) => <li key={i} className="tcard"><Skeleton lines={4} /></li>)}</ul></div>}
      {rows && sorted.length === 0 && <EmptyState title="Nobody is on the wall yet. Be the first: turn on the switch above." />}
      {sorted.length > 0 && (
        <ul className="tcards">
          {sorted.map((r) => (
            <li key={r.id} className={`tcard lc-wall ${r.me ? 'wallme' : ''}`}>
              <div className="tcard-top">
                <span className="tcard-ic tone-navy lc-initial" aria-hidden="true">{r.name.trim().charAt(0).toUpperCase()}</span>
                {r.program === 'sf'
                  ? (r.level ? <Badge tone="ok">{SF_LABEL[r.level]} complete</Badge> : <Badge>In progress</Badge>)
                  : (r.academy.final ? <Badge tone="ok">Final passed</Badge> : <Badge>In progress</Badge>)}
              </div>
              <div className="lc-titleblock">
                <h3 className="tcard-title" title={r.name}>{r.name}{r.me && <> <Badge tone="accent">You</Badge></>}</h3>
                <span className="t-meta">{r.program === 'sf' ? 'Salesforce FDE program' : 'Claude academy'}</span>
              </div>
              {r.program === 'sf' ? (
                <div className="lc-wallbars">
                  {LEVELS.map((l) => <div key={l} className="wallbar"><span className="t-meta">{SF_LABEL[l]}</span><Progress value={r.pct[l]} tone={r.pct[l] === 100 ? 'ok' : undefined} /><span className="t-meta lc-num-r">{r.pct[l]}%</span></div>)}
                </div>
              ) : (
                <div className="lc-wallac t-meta">
                  <div>{r.academy.day1 ? '✓' : '○'} Day 1 proof</div>
                  <div>{r.academy.final ? '✓' : '○'} Final assessment</div>
                  <div>{r.academy.assignments} assignment{r.academy.assignments === 1 ? '' : 's'}, {r.academy.exercises} exercise{r.academy.exercises === 1 ? '' : 's'} done</div>
                </div>
              )}
              {r.recent.length > 0
                ? <ul className="lc-recent">{r.recent.map((m) => <li key={m.id}><Icon name="award" size={14} /><span title={m.title}>{m.title}</span><time className="t-meta">{shortDate(m.at)}</time></li>)}</ul>
                : r.program === 'sf' ? <div className="t-meta lc-recent">First milestone coming up.</div> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
