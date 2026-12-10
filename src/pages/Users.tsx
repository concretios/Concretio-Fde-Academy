import { useEffect, useMemo, useState } from 'react';
import { roleOf, useAuth, type Role } from '../lib/auth';
import { Button, EmptyState, IconButton, PageHead, SearchSelect, Skeleton } from '../ui';
import { oneOf, orNull, useHashQuery } from '../lib/hashQuery';
import { ask } from '../ui/confirm';
import { useTablePage } from './Dashboards';

interface Person { id: string; name: string; email: string; joined: number; lastActive: number; role: Role; managerId: string | null; disabled: boolean; lockedUntil: number | null; password: boolean }
type Tab = 'members' | 'teams' | 'roles';

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', manager: 'Manager', learner: 'Learner' };
const DAY = 86_400_000;

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
const dateOf = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function lastSeen(t: number): { text: string; old: boolean } {
  if (!t) return { text: 'Never', old: true };
  const d = new Date(t), now = new Date();
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return { text: `Today, ${time}`, old: false };
  if (d.toDateString() === new Date(now.getTime() - DAY).toDateString()) return { text: 'Yesterday', old: false };
  return { text: dateOf(t), old: Date.now() - t > 14 * DAY };
}

async function send(method: string, url: string, body?: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (r.ok) return null;
    const j = await r.json().catch(() => ({}));
    return j.error || 'Could not save';
  } catch {
    return 'The server is not reachable';
  }
}

const CAPS: [string, boolean, boolean, boolean][] = [
  ['Take courses, lessons, quizzes and assignments', true, true, true],
  ['See own progress, due dates and profile', true, true, true],
  ['Earn and download own certificates', true, true, true],
  ['See progress of direct reports (My team)', true, true, false],
  ['Set due dates for direct reports', true, true, false],
  ['See progress of everyone (Teams, Insights)', true, false, false],
  ['Set due dates for anyone, a team or a group', true, false, false],
  ['Create, edit, publish and delete courses', true, false, false],
  ['Choose who can open a course and add members to it', true, false, false],
  ['Review and grade assignment submissions', true, false, false],
  ['Create groups and manage their members', true, false, false],
  ['Revoke and reinstate certificates', true, false, false],
  ['Change roles and set who reports to whom', true, false, false],
  ['Disable and enable members, send reset links, unlock', true, false, false],
  ['Read the activity log', true, false, false],
];

// Admins manage members here: roles on the Members tab, who reports to whom on the Teams tab.
// The server checks every change again; this page only offers what an admin may do.
export function UsersPage() {
  const auth = useAuth();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  // Tab, search and role filter live in the URL (#/users?tab=teams&role=manager&q=ana) so a reload keeps the view.
  const [qs, setQs] = useHashQuery();
  const tab = oneOf<Tab>(qs, 'tab', ['members', 'teams', 'roles'], 'members');
  const roleFilter = oneOf<'all' | Role>(qs, 'role', ['all', 'admin', 'manager', 'learner'], 'all');
  const q = qs.get('q') ?? '';
  const setTab = (t: Tab) => setQs({ tab: orNull(t, 'members') });
  const setQ = (v: string) => setQs({ q: orNull(v) });
  const setRoleFilter = (v: 'all' | Role) => setQs({ role: orNull(v, 'all') });

  const load = () => {
    setErr('');
    fetch('/api/admin/users', { credentials: 'same-origin' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); setPeople(j.users); })
      .catch((e) => setErr(e.message));
  };
  useEffect(() => { if (auth.status === 'user') load(); }, [auth.status]);

  const byId = useMemo(() => new Map((people ?? []).map((p) => [p.id, p])), [people]);
  const managers = useMemo(() => (people ?? []).filter((p) => p.role !== 'learner').sort((a, b) => a.name.localeCompare(b.name)), [people]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (people ?? [])
      .filter((p) => (roleFilter === 'all' || p.role === roleFilter) && (!n || p.name.toLowerCase().includes(n) || p.email.toLowerCase().includes(n)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [people, q, roleFilter]);
  const pg = useTablePage(shown, 10);

  const title = 'Members and roles';
  if (auth.status !== 'user') return <PageHead title={title}>Sign in with an admin account to see this page.</PageHead>;
  if (roleOf(auth.user) !== 'admin' || err === 'Admins only') return <PageHead title={title}>This page is for admins only.</PageHead>;
  if (err) return <PageHead title={title}>{err}</PageHead>;
  if (!people) return <div className="admwide"><PageHead title={title}>Loading...</PageHead><Skeleton className="adm-skel" lines={8} /></div>;

  const setRole = async (p: Person, role: Role) => {
    // Every role change asks; the select is controlled, so on Cancel it shows the old role again.
    if (role === 'admin' && !(await ask({ title: `Make ${p.name} an admin?`, body: 'Admins manage every member, course and setting, and can see all progress.', confirmLabel: 'Make admin', tone: 'danger' }))) return;
    if (p.role === 'admin' && !(await ask({ title: `Take admin access from ${p.name}?`, body: `They become a ${ROLE_LABEL[role].toLowerCase()} and lose access to the admin pages.`, confirmLabel: `Make ${ROLE_LABEL[role].toLowerCase()}`, tone: 'danger' }))) return;
    if (role !== 'admin' && p.role !== 'admin' && !(await ask({ title: `Make ${p.name} a ${ROLE_LABEL[role].toLowerCase()}?`, confirmLabel: `Make ${ROLE_LABEL[role]}`, tone: 'primary', cancelFirst: true }))) return;
    const e = await send('PATCH', `/api/admin/users/${encodeURIComponent(p.id)}/role`, { role });
    setNote({ text: e ?? `${p.name} is now ${ROLE_LABEL[role].toLowerCase()}.`, bad: !!e });
    if (!e) setPeople((all) => all && all.map((x) => (x.id === p.id ? { ...x, role } : x)));
  };
  const setManager = async (p: Person, managerId: string | null) => {
    const e = await send('PATCH', `/api/admin/users/${encodeURIComponent(p.id)}/manager`, { managerId });
    setNote({ text: e ?? (managerId ? `${p.name} now reports to ${byId.get(managerId)?.name}.` : `${p.name} has no manager.`), bad: !!e });
    if (!e) setPeople((all) => all && all.map((x) => (x.id === p.id ? { ...x, managerId } : x)));
  };
  const setStatus = async (p: Person, disabled: boolean) => {
    if (disabled && !(await ask({ title: `Disable ${p.name}?`, body: 'They are signed out now and cannot sign in until you enable them again.', confirmLabel: 'Disable', tone: 'danger' }))) return;
    if (!disabled && !(await ask({ title: `Enable ${p.name}?`, confirmLabel: 'Enable', tone: 'primary' }))) return;
    const e = await send('PATCH', `/api/admin/users/${encodeURIComponent(p.id)}/status`, { disabled });
    setNote({ text: e ?? `${p.name} is now ${disabled ? 'disabled and signed out' : 'active again'}.`, bad: !!e });
    if (!e) setPeople((all) => all && all.map((x) => (x.id === p.id ? { ...x, disabled } : x)));
  };
  const sendReset = async (p: Person) => {
    const e = await send('POST', `/api/admin/users/${encodeURIComponent(p.id)}/reset`);
    setNote({ text: e ?? `A link to set a new password was emailed to ${p.email}. It works once, for 24 hours.`, bad: !!e });
  };
  // Send reset link and Unlock ask first; the handlers below them are unchanged.
  const askReset = async (p: Person) => {
    if (await ask({ title: `Send a reset link to ${p.name}?`, body: `A link to set a new password is emailed to ${p.email}. It works once, for 24 hours.`, confirmLabel: 'Send link', tone: 'primary' })) void sendReset(p);
  };
  const askUnlock = async (p: Person) => {
    if (await ask({ title: `Unlock ${p.name}?`, confirmLabel: 'Unlock', tone: 'primary' })) void unlock(p);
  };
  const unlock = async (p: Person) => {
    const e = await send('POST', `/api/admin/users/${encodeURIComponent(p.id)}/unlock`);
    setNote({ text: e ?? `${p.name} is unlocked and can sign in again.`, bad: !!e });
    if (!e) setPeople((all) => all && all.map((x) => (x.id === p.id ? { ...x, lockedUntil: null } : x)));
  };
  const who = (p: Person) => (
    <div className="mbrwho">
      <span className="mbravatar" aria-hidden="true">{initials(p.name)}</span>
      <span><b title={p.name}>{p.name}{p.id === auth.user?.id && <span className="muted"> (you)</span>}</b><small title={p.email}>{p.email}</small></span>
    </div>
  );
  const tabBtn = (t: Tab, label: string, count?: number) => (
    <button type="button" role="tab" aria-selected={tab === t} className={`mbrtab${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>
      {label}{count !== undefined && <span className="mbrcount">{count}</span>}
    </button>
  );
  const filters = (
    <div className="admbar mbrbar">
      <input type="text" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
      <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as 'all' | Role)} aria-label="Role">
        <option value="all">All members</option><option value="admin">Admins</option><option value="manager">Managers</option><option value="learner">Learners</option>
      </select>
      <span className="admspacer" />
      <Button size="sm" variant="ghost" onClick={load}>Refresh</Button>
    </div>
  );

  return (
    <div className="admwide">
      <div className="mbrhead">
        <PageHead kicker="Manage" title={title}>Who is on the platform and what they can do. Anyone with a work email on an allowed domain joins as a learner the first time they sign in; change their role or manager here. Changes apply at once, with no restart.</PageHead>
      </div>

      <div className="mbrtabs" role="tablist">
        {tabBtn('members', 'Members', people.length)}
        {tabBtn('teams', 'Teams', managers.filter((m) => m.role === 'manager').length)}
        {tabBtn('roles', 'Roles')}
      </div>

      {note && <p className={`small ${note.bad ? 'warnText' : 'muted'}`} role="status">{note.text}</p>}

      {tab === 'members' && (<>
        {filters}
        {shown.length === 0 ? <EmptyState title="No one matches this search." /> : (<>
          <div className={`admtablewrap${pg.wrap}`}>
            <table className="admtable mbrtable mbrgrid">
              <thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Last active</th><th>Joined</th><th className="end mbr-act">Actions</th></tr></thead>
              <tbody ref={pg.body}>
                {pg.rows.map((p) => {
                  const seen = lastSeen(p.lastActive);
                  const locked = p.id === auth.user?.id; // nobody changes or disables their own account, so an admin always remains
                  return (
                    <tr key={p.id} className={p.disabled ? 'mbroff' : ''}>
                      <td>{who(p)}</td>
                      <td data-label="Role">
                        {locked
                          ? <span className="mbrrole-static" title="You cannot change your own role">{ROLE_LABEL[p.role]}</span>
                          : <select className="mbrrole" value={p.role} onChange={(e) => void setRole(p, e.target.value as Role)} aria-label={`Role for ${p.name}`}>
                              <option value="learner">Learner</option><option value="manager">Manager</option><option value="admin">Admin</option>
                            </select>}
                      </td>
                      <td data-label="Status">
                        {p.disabled ? <span className="mbrstatus off">Disabled</span>
                          : p.lockedUntil ? <span className="mbrstatus lock" title={`Locked until ${new Date(p.lockedUntil).toLocaleString()}`}>Locked</span>
                          : <span className="mbrstatus on">Active</span>}
                      </td>
                      <td data-label="Last active" className={seen.old ? 'mbrold' : undefined}>{seen.text}</td>
                      <td data-label="Joined">{dateOf(p.joined)}</td>
                      <td data-label="Actions" className="end">
                        {!locked && (
                          <span className="mbracts">
                            {p.lockedUntil && !p.disabled && <IconButton icon="unlock" label={`Unlock ${p.name}`} onClick={() => void askUnlock(p)} />}
                            {p.role !== 'admin' && !p.disabled && <IconButton icon="send" label={`Send reset link to ${p.name}`} onClick={() => void askReset(p)} />}
                            {p.disabled
                              ? <IconButton icon="userCheck" label={`Enable ${p.name}`} onClick={() => void setStatus(p, false)} />
                              : <IconButton icon="userX" label={`Disable ${p.name}`} tone="danger" onClick={() => void setStatus(p, true)} />}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pg.foot}
        </>)}
      </>)}

      {tab === 'teams' && (<>
        <p className="muted">A manager sees the progress of the people who report to them on their team dashboard (Home). Make someone a Manager on the Members tab first, then pick who reports to them here.</p>
        {filters}
        {shown.length === 0 ? <EmptyState title="No one matches this search." /> : (<>
        <div className={`admtablewrap${pg.wrap}`}>
          <table className="admtable mbrtable teamtable mbrgrid">
            <thead><tr><th>Member</th><th>Role</th><th>Reports to</th><th>Direct reports</th></tr></thead>
            <tbody ref={pg.body}>
              {pg.rows.map((p) => {
                const reports = people.filter((x) => x.managerId === p.id).length;
                return (
                  <tr key={p.id}>
                    <td>{who(p)}</td>
                    <td data-label="Role">{ROLE_LABEL[p.role]}</td>
                    <td data-label="Reports to">
                      <SearchSelect
                        className="mbrrole" value={p.managerId ?? ''} onChange={(v) => void setManager(p, v || null)} aria-label={`Manager for ${p.name}`}
                        options={[
                          { value: '', label: 'No manager' },
                          ...managers.filter((m) => m.id !== p.id).map((m) => ({ value: m.id, label: `${m.name}${m.role === 'admin' ? ' (admin)' : ''}`, hint: m.email })),
                          ...(p.managerId && !managers.some((m) => m.id === p.managerId) ? [{ value: p.managerId, label: `${byId.get(p.managerId)?.name ?? 'Unknown'} (not a manager)` }] : []),
                        ]}
                      />
                    </td>
                    <td data-label="Direct reports">{p.role === 'learner' ? <span className="muted">None</span> : reports}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {pg.foot}
        </>)}
      </>)}

      {tab === 'roles' && (
        <div className="admtablewrap">
          <table className="admtable mbrtable roletable mbrgrid">
            <thead><tr><th>What they can do</th><th>Admin</th><th>Manager</th><th>Learner</th></tr></thead>
            <tbody>
              {CAPS.map(([what, ...on]) => (
                <tr key={what}><td>{what}</td>{on.map((v, i) => <td key={i} data-label={['Admin', 'Manager', 'Learner'][i]} className={v ? 'mbryes' : 'muted'}>{v ? 'Yes' : 'No'}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
