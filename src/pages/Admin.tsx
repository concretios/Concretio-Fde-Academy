import { useEffect, useMemo, useState, type KeyboardEvent as ReactKey } from 'react';
import { modules } from '../content';
import type { ProgressData } from '../../shared/progress';
import { sanitize } from '../../shared/progress';
import { roleOf, useAuth } from '../lib/auth';
import { day1Done, moduleStats, overall } from '../lib/stats';
import { SF_LEVELS } from '../lib/sfProgram';
import { requiredSfItems } from '../lib/sfPath';
import { sfLevelStats } from './Salesforce';
import { Badge, Button, EmptyState, PageHead, Progress, Skeleton, StatCard } from '../ui';
import { useTablePage } from './Dashboards';
import { CloseButton, Modal } from '../ui/Modal';
import { closeKey, oneOf, orNull, useHashQuery } from '../lib/hashQuery';

interface Learner { id: string; name: string; email: string; joined: number; updatedAt: number; disabled?: boolean; data: ProgressData | null }

const DAY = 86_400_000;
const STALLED_DAYS = 7;
const day = (t: number) => (t ? new Date(t).toISOString().slice(0, 10) : 'never'); // for the CSV file
/** Dates on screen, in the same style as the rest of the app ("9 Dec 2026"). */
const shownDay = (t: number) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never');
const ago = (t: number) => {
  if (!t) return 'never';
  const d = Math.floor((Date.now() - t) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};

type Status = 'all' | 'notstarted' | 'inprogress' | 'stalled' | 'finished';
type SortKey = 'name' | 'pct' | 'sf' | 'cur' | 'active';

const SORTS: { key: SortKey; label: string; dir: 1 | -1 }[] = [
  { key: 'active', label: 'Last active, newest', dir: -1 },
  { key: 'active', label: 'Last active, oldest', dir: 1 },
  { key: 'pct', label: 'Overall, highest', dir: -1 },
  { key: 'pct', label: 'Overall, lowest', dir: 1 },
  { key: 'sf', label: 'Salesforce, highest', dir: -1 },
  { key: 'cur', label: 'Furthest module first', dir: -1 },
  { key: 'name', label: 'Name A to Z', dir: 1 },
];

export function AdminPage() {
  const auth = useAuth();
  const [rows, setRows] = useState<Learner[] | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  // Filters, sort and the open drawer live in the URL (#/admin?status=stalled&u=<id>); defaults are left out, bad values fall back.
  const [qs, setQs] = useHashQuery();
  const q = qs.get('q') ?? '';
  const path = oneOf(qs, 'path', ['all', 'sf', 'claude'] as const, 'all');
  const status = oneOf(qs, 'status', ['all', 'notstarted', 'inprogress', 'stalled', 'finished'] as const, 'all');
  const day1 = oneOf(qs, 'day1', ['all', 'yes', 'no'] as const, 'all');
  const fin = oneOf(qs, 'fin', ['all', 'yes', 'no'] as const, 'all');
  const mod = oneOf(qs, 'mod', ['all', ...Array.from({ length: modules.length + 1 }, (_, i) => String(i))], 'all');
  const recent = oneOf(qs, 'recent', ['all', 'day', 'week', 'older', 'never'] as const, 'all');
  const sortIx = oneOf(qs, 'sort', SORTS.map((_, i) => String(i)), '0');
  const sel = qs.get('u');
  const sort = SORTS[Number(sortIx)];
  const setQ = (v: string) => setQs({ q: orNull(v) });
  const setPath = (v: string) => setQs({ path: orNull(v, 'all') });
  const setStatus = (v: string) => setQs({ status: orNull(v, 'all') });
  const setDay1 = (v: string) => setQs({ day1: orNull(v, 'all') });
  const setFin = (v: string) => setQs({ fin: orNull(v, 'all') });
  const setMod = (v: string) => setQs({ mod: orNull(v, 'all') });
  const setRecent = (v: string) => setQs({ recent: orNull(v, 'all') });
  const setSortIx = (i: number) => setQs({ sort: orNull(String(i), '0') });
  const openRow = (id: string) => setQs({ u: id }, { push: true }); // a history entry: Back closes the drawer and keeps the filters
  const setSel = (id: string) => setQs({ u: id }); // Previous, Next and the arrow keys replace it
  const closeSel = () => closeKey('u');

  const load = () => {
    setErr('');
    fetch('/api/admin/cohort', { credentials: 'same-origin' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); setRows((j.learners as Learner[]).filter((l) => !l.disabled)); })
      .catch((e) => setErr(e.message));
  };
  useEffect(() => { if (auth.status === 'user') load(); }, [auth.status]);

  const table = useMemo(() => (rows ?? []).map((l) => {
    const p = sanitize(l.data);
    const o = overall(p);
    const sf = !!p.profile.sf;
    const req = requiredSfItems();
    const sfDone = req.filter((i) => p.sf[i.id]?.done).length;
    const final = !!p.final?.passed;
    const stalled = o.pct > 0 && !final && (!l.updatedAt || Date.now() - l.updatedAt >= STALLED_DAYS * DAY);
    const state: Status = final ? 'finished' : o.pct === 0 ? 'notstarted' : stalled ? 'stalled' : 'inprogress';
    const mods = modules.map((m) => moduleStats(p, m).pct);
    const firstOpen = mods.findIndex((v) => v < 100);
    return {
      ...l, pct: o.pct, day1: day1Done(p), final, sf, sfDone, sfTotal: req.length, state,
      sfPct: req.length ? Math.round((sfDone / req.length) * 100) : 0,
      sfLevels: SF_LEVELS.map((lv) => sfLevelStats(p, lv).pct),
      mods, modsDone: mods.filter((v) => v === 100).length,
      cur: firstOpen === -1 ? modules.length : firstOpen, // modules.length means all modules done
      active: l.updatedAt,
    };
  }), [rows]);
  type Row = (typeof table)[number];

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const now = Date.now();
    const list = table.filter((r) =>
      (!needle || r.name.toLowerCase().includes(needle) || r.email.toLowerCase().includes(needle)) &&
      (path === 'all' || (path === 'sf') === r.sf) &&
      (status === 'all' || r.state === status) &&
      (day1 === 'all' || (day1 === 'yes') === r.day1) &&
      (fin === 'all' || (fin === 'yes') === r.final) &&
      (mod === 'all' || r.cur === Number(mod)) &&
      (recent === 'all' || (recent === 'never' ? !r.active : recent === 'day' ? r.active && now - r.active < DAY : recent === 'week' ? r.active && now - r.active < 7 * DAY : r.active && now - r.active >= 7 * DAY)));
    const val = (r: Row): number | string => {
      switch (sort.key) {
        case 'name': return r.name.toLowerCase();
        case 'pct': return r.pct;
        case 'sf': return r.sf ? r.sfPct : -1;
        case 'cur': return r.cur * 1000 + r.pct;
        default: return r.active;
      }
    };
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * sort.dir;
    });
  }, [table, q, path, status, day1, fin, mod, recent, sort]);

  const pg = useTablePage(shown, 15);
  const selIx = sel ? shown.findIndex((r) => r.id === sel) : -1;
  const cur = selIx >= 0 ? shown[selIx] : null;
  // Arrow keys step through the people while the drawer is open (Esc is the Modal's).
  const onDrawerKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); const n = shown[Math.min(selIx + 1, shown.length - 1)]; if (n) setSel(n.id); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); const n = shown[Math.max(selIx - 1, 0)]; if (n) setSel(n.id); }
  };
  useEffect(() => { setCopied(false); }, [sel]);
  // A dead drawer key (disabled or unknown person) is dropped from the URL, replacing the entry.
  useEffect(() => { if (sel && rows && !rows.some((r) => r.id === sel)) setQs({ u: null }); }, [sel, rows]);

  const team = roleOf(auth.user) === 'manager';
  const title = team ? 'FDE detail: my team' : 'FDE detail';
  if (auth.status !== 'user') return <PageHead title={title}>Sign in with an admin or manager account to see this page.</PageHead>;
  if (err) return <PageHead title={title}>{err === 'Not allowed for your role' ? 'This page is for admins and managers. Ask an admin to change your role.' : err}</PageHead>;
  if (!rows) return <div className="admwide stack page-gap"><PageHead kicker="Manage" title={title} /><div className="kpis">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="kpi skel" />)}</div><Skeleton className="adm-skel" lines={8} /></div>;

  const anyFilter = !!q || path !== 'all' || status !== 'all' || day1 !== 'all' || fin !== 'all' || mod !== 'all' || recent !== 'all';
  const clear = () => setQs({ q: null, path: null, status: null, day1: null, fin: null, mod: null, recent: null });

  const csv = () => {
    const head = ['name', 'email', 'joined', 'last_active', 'path', 'status', 'overall_pct', 'day1_proof', 'final_passed', 'sf_items_done', 'sf_items_total', 'sf_pct', ...SF_LEVELS.map((lv) => `sf_${lv.id}_pct`), ...modules.map((m) => `m${m.number}_pct`)];
    const q2 = (v: string | number | boolean) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [head.join(','), ...shown.map((r) => [r.name, r.email, day(r.joined), day(r.active), r.sf ? 'Salesforce FDE' : 'Claude academy', r.state, r.pct, r.day1, r.final, r.sf ? r.sfDone : '', r.sf ? r.sfTotal : '', r.sf ? r.sfPct : '', ...r.sfLevels.map((v) => (r.sf ? v : '')), ...r.mods].map(q2).join(','))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = `academy-cohort-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const sfRows = shown.filter((r) => r.sf);
  const sfAvg = sfRows.length ? Math.round(sfRows.reduce((a, r) => a + r.sfPct, 0) / sfRows.length) : 0;
  const avg = shown.length ? Math.round(shown.reduce((a, r) => a + r.pct, 0) / shown.length) : 0;
  const count = (s: Status) => table.filter((r) => r.state === s).length;
  const chip = (label: string, s: Status) => (
    <button type="button" className={`admchip${status === s ? ' on' : ''}`} onClick={() => setStatus(status === s ? 'all' : s)}>{label} <b>{count(s)}</b></button>
  );
  const nowOn = (r: Row) => (r.cur >= modules.length ? 'All done' : `M${modules[r.cur].number}`);
  const copy = (t: string) => { navigator.clipboard?.writeText(t).then(() => setCopied(true)).catch(() => undefined); };
  const keyOpen = (id: string) => (e: ReactKey<HTMLTableRowElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRow(id); } };

  return (
    <div className="admwide stack page-gap">
      <PageHead kicker="Manage" title={title}>{team
        ? 'FDE Program progress of your direct reports, module by module. Click a row for the full detail.'
        : 'FDE Program progress of every learner, module by module. Filter, export, and click a row for the full detail.'}</PageHead>
      {team && table.length === 0 && <EmptyState title="No one reports to you yet. An admin sets who reports to you on the Teams tab of Members and roles." />}

      <div className="kpis">
        <StatCard icon="users" label={shown.length !== table.length ? 'Showing' : 'People'} value={shown.length} hint={shown.length !== table.length ? `of ${table.length}` : undefined} />
        <StatCard icon="route" label="Average progress" value={`${avg}%`} />
        <StatCard icon="layers" label="Salesforce FDE" value={sfRows.length} hint={`avg ${sfAvg}%`} />
        <StatCard icon="check" label="Day 1 proof done" value={shown.filter((r) => r.day1).length} />
        <StatCard icon="award" label="Final passed" value={shown.filter((r) => r.final).length} />
        <StatCard icon="flag" label={`Stalled ${STALLED_DAYS}+ days`} value={shown.filter((r) => r.state === 'stalled').length} tone={shown.some((r) => r.state === 'stalled') ? 'warn' : undefined} />
      </div>

      <div className="admchips">
        {chip('Not started', 'notstarted')}
        {chip('In progress', 'inprogress')}
        {chip(`Stalled ${STALLED_DAYS}+ days`, 'stalled')}
        {chip('Finished', 'finished')}
      </div>

      <div className="admbar">
        <input type="text" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search learners" />
        <select value={path} onChange={(e) => setPath(e.target.value)} aria-label="Program">
          <option value="all">All programs</option><option value="sf">Salesforce FDE</option><option value="claude">Claude academy only</option>
        </select>
        <select value={mod} onChange={(e) => setMod(e.target.value)} aria-label="Currently on module">
          <option value="all">Any module</option>
          {modules.map((m, i) => <option key={m.id} value={i}>Now on M{m.number}</option>)}
          <option value={modules.length}>Finished all modules</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="all">Any status</option><option value="notstarted">Not started</option><option value="inprogress">In progress</option><option value="stalled">Stalled {STALLED_DAYS}+ days</option><option value="finished">Finished</option>
        </select>
        <select value={recent} onChange={(e) => setRecent(e.target.value)} aria-label="Last active">
          <option value="all">Active: any time</option><option value="day">Last 24 hours</option><option value="week">Last 7 days</option><option value="older">Over 7 days ago</option><option value="never">Never</option>
        </select>
        <select value={day1} onChange={(e) => setDay1(e.target.value)} aria-label="Day 1 proof">
          <option value="all">Day 1: any</option><option value="yes">Day 1 done</option><option value="no">Day 1 open</option>
        </select>
        <select value={fin} onChange={(e) => setFin(e.target.value)} aria-label="Final exam">
          <option value="all">Final: any</option><option value="yes">Final passed</option><option value="no">Final open</option>
        </select>
        {anyFilter && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
        <span className="admspacer" />
        <select value={sortIx} onChange={(e) => setSortIx(Number(e.target.value))} aria-label="Sort by">
          {SORTS.map((s, i) => <option key={s.label} value={i}>Sort: {s.label}</option>)}
        </select>
        <Button size="sm" variant="ghost" onClick={load}>Refresh</Button>
        <Button size="sm" onClick={csv}>Download CSV ({shown.length})</Button>
      </div>

      {shown.length === 0 ? (
        <EmptyState title="No learners match these filters." action={<Button size="sm" onClick={clear}>Clear filters</Button>} />
      ) : (
        <>
        <div className={`admtablewrap${pg.wrap}`}>
          <table className="admtable">
            <thead>
              <tr>
                <th>Learner</th><th>Overall</th><th>Salesforce</th><th>Milestones</th><th>Modules</th><th>Now on</th><th className="num">Last active</th>
              </tr>
            </thead>
            <tbody ref={pg.body}>
              {pg.rows.map((r, ri) => (
                <tr key={r.id} className={`admrow${sel === r.id ? ' sel' : ''}`} tabIndex={0} onClick={() => openRow(r.id)} onKeyDown={keyOpen(r.id)} style={{ ['--i' as string]: Math.min(ri, 14) }} aria-label={`Open detail for ${r.name}`}>
                  <td className="admwho">
                    <b title={r.name}>{r.name}</b>
                    <span className="small muted" title={r.email}>{r.email}</span>
                    <span className="admtags">{r.sf ? <Badge tone="ok">Salesforce FDE</Badge> : <Badge>Claude academy</Badge>}{r.state === 'stalled' && <Badge tone="warn">Stalled</Badge>}{r.state === 'finished' && <Badge tone="ok">Finished</Badge>}</span>
                  </td>
                  <td className="admpct" data-label="Overall"><Progress value={r.pct} /><span className="small">{r.pct}%</span></td>
                  <td className="admpct" data-label="Salesforce">{r.sf ? <><Progress value={r.sfPct} /><span className="small">{r.sfDone} of {r.sfTotal}, {r.sfPct}%</span></> : <span className="small muted">Not on the program</span>}</td>
                  <td className="admmile" data-label="Milestones">
                    <span className={`admdot${r.day1 ? ' on' : ''}`} title={r.day1 ? 'Day 1 proof done' : 'Day 1 proof open'}>Day 1</span>
                    <span className={`admdot${r.final ? ' on' : ''}`} title={r.final ? 'Final passed' : 'Final open'}>Final</span>
                  </td>
                  <td data-label="Modules">
                    <span className="admstrip">{r.mods.map((v, i) => <i key={i} className={v === 100 ? 'full' : ''} style={{ ['--pc' as string]: `${v}%` }} title={`M${modules[i].number} ${modules[i].title}: ${v}%`} />)}</span>
                    <span className="small muted admstripn">{r.modsDone} of {modules.length} done</span>
                  </td>
                  <td className="small" data-label="Now on">{nowOn(r)}</td>
                  <td className="small muted num" data-label="Last active" title={shownDay(r.active)}>{ago(r.active)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pg.foot}
        </>
      )}

      {cur && (
        <Modal open onClose={closeSel} label={`Detail for ${cur.name}`} kind="drawer" className="admdrawer" onKeyDown={onDrawerKey}>
          <div className="admdhead">
            <div>
              <h2>{cur.name}</h2>
              <div className="small muted">{cur.email}</div>
              <div className="admtags">{cur.sf ? <Badge tone="ok">Salesforce FDE</Badge> : <Badge>Claude academy</Badge>}{cur.state === 'stalled' && <Badge tone="warn">Stalled</Badge>}{cur.state === 'finished' && <Badge tone="ok">Finished</Badge>}{cur.state === 'notstarted' && <Badge>Not started</Badge>}</div>
            </div>
            <CloseButton onClick={closeSel} />
          </div>
          <div className="admdbody">
            <div className="admdgrid">
              <div><span className="small muted">Overall</span><b>{cur.pct}%</b></div>
              <div><span className="small muted">Now on</span><b>{nowOn(cur)}</b></div>
              <div><span className="small muted">Day 1 proof</span><b>{cur.day1 ? 'Done' : 'Open'}</b></div>
              <div><span className="small muted">Final</span><b>{cur.final ? 'Passed' : 'Open'}</b></div>
              <div><span className="small muted">Joined</span><b>{shownDay(cur.joined)}</b></div>
              <div><span className="small muted">Last active</span><b>{ago(cur.active)}</b></div>
            </div>
            <h3>Modules</h3>
            {modules.map((m, i) => (
              <div key={m.id} className="admmrow"><span className="small">M{m.number} {m.title}</span><Progress value={cur.mods[i]} tone={cur.mods[i] === 100 ? 'ok' : undefined} /><span className="small">{cur.mods[i]}%</span></div>
            ))}
            <h3>Salesforce program</h3>
            {cur.sf ? (
              <>
                <div className="admmrow"><span className="small"><b>Required items</b></span><Progress value={cur.sfPct} /><span className="small">{cur.sfDone} of {cur.sfTotal}</span></div>
                {SF_LEVELS.map((lv, i) => <div key={lv.id} className="admmrow"><span className="small">{lv.title}</span><Progress value={cur.sfLevels[i]} tone={cur.sfLevels[i] === 100 ? 'ok' : undefined} /><span className="small">{cur.sfLevels[i]}%</span></div>)}
              </>
            ) : <p className="small muted">Not on the Salesforce program.</p>}
          </div>
          <div className="admdfoot">
            <Button size="sm" variant="ghost" onClick={() => copy(cur.email)}>{copied ? 'Copied' : 'Copy email'}</Button>
            <span className="admspacer" />
            <Button size="sm" variant="ghost" disabled={selIx <= 0} onClick={() => setSel(shown[selIx - 1].id)}>Previous</Button>
            <Button size="sm" variant="ghost" disabled={selIx >= shown.length - 1} onClick={() => setSel(shown[selIx + 1].id)}>Next</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
