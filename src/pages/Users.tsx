import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { roleOf, useAuth, type Role } from '../lib/auth';
import { Button, PageHead } from '../ui';

interface Person { id: string; name: string; email: string; joined: number; lastActive: number; role: Role; managerId: string | null; disabled: boolean; lockedUntil: number | null; password: boolean }
interface Invite { email: string; role: Role; managerId: string | null; invitedBy: string | null; at: number }
type Tab = 'members' | 'invites' | 'teams' | 'roles';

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
  ['Take courses, quizzes and exercises', true, true, true],
  ['See own progress and profile', true, true, true],
  ['See progress of direct reports (My team)', true, true, false],
  ['See progress of everyone (Cohort)', true, false, false],
  ['Change roles and set teams', true, false, false],
  ['Invite, disable and enable members', true, false, false],
  ['Read the activity log', true, false, false],
];

// Admins manage members here: roles on the Members tab, who reports to whom on the Teams tab.
// The server checks every change again; this page only offers what an admin may do.
export function UsersPage() {
  const auth = useAuth();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>('members');
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | Role>('all');
  const [invites, setInvites] = useState<Invite[]>([]);
  const [inviting, setInviting] = useState(false);

  const load = () => {
    setErr('');
    fetch('/api/admin/users', { credentials: 'same-origin' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); setPeople(j.users); })
      .catch((e) => setErr(e.message));
    fetch('/api/admin/invites', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) setInvites(j.invites); }).catch(() => undefined);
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

  const title = 'Members and roles';
  if (auth.status !== 'user') return <PageHead title={title}>Sign in with an admin account to see this page.</PageHead>;
  if (roleOf(auth.user) !== 'admin' || err === 'Admins only') return <PageHead title={title}>This page is for admins only.</PageHead>;
  if (err) return <PageHead title={title}>{err}</PageHead>;
  if (!people) return <PageHead title={title}>Loading...</PageHead>;

  const setRole = async (p: Person, role: Role) => {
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
    const e = await send('PATCH', `/api/admin/users/${encodeURIComponent(p.id)}/status`, { disabled });
    setNote({ text: e ?? `${p.name} is now ${disabled ? 'disabled and signed out' : 'active again'}.`, bad: !!e });
    if (!e) setPeople((all) => all && all.map((x) => (x.id === p.id ? { ...x, disabled } : x)));
  };
  const sendReset = async (p: Person) => {
    const e = await send('POST', `/api/admin/users/${encodeURIComponent(p.id)}/reset`);
    setNote({ text: e ?? `A link to set a new password was emailed to ${p.email}. It works once, for 24 hours.`, bad: !!e });
  };
  const unlock = async (p: Person) => {
    const e = await send('POST', `/api/admin/users/${encodeURIComponent(p.id)}/unlock`);
    setNote({ text: e ?? `${p.name} is unlocked and can sign in again.`, bad: !!e });
    if (!e) setPeople((all) => all && all.map((x) => (x.id === p.id ? { ...x, lockedUntil: null } : x)));
  };
  const cancelInvite = async (email: string) => {
    const e = await send('DELETE', `/api/admin/invites/${encodeURIComponent(email)}`);
    setNote({ text: e ?? `Invite for ${email} cancelled.`, bad: !!e });
    if (!e) setInvites((all) => all.filter((i) => i.email !== email));
  };
  const signInUrl = `${window.location.origin}/`;
  const copyLink = (email: string) => {
    navigator.clipboard?.writeText(signInUrl).then(() => setNote({ text: `Sign in link copied. Send it to ${email}; their role applies when they sign in with that email.`, bad: false })).catch(() => undefined);
  };
  const who = (p: Person) => (
    <div className="mbrwho">
      <span className="mbravatar" aria-hidden="true">{initials(p.name)}</span>
      <span><b>{p.name}{p.id === auth.user?.id && <span className="muted"> (you)</span>}</b><small>{p.email}</small></span>
    </div>
  );
  const tabBtn = (t: Tab, label: string, count?: number) => (
    <button type="button" role="tab" aria-selected={tab === t} className={`mbrtab${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>
      {label}{count !== undefined && <span className="mbrcount">{count}</span>}
    </button>
  );
  const filters = (
    <div className="admbar">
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
        <PageHead kicker="Manage" title={title}>Who is on the platform, what they can do, and invites still waiting. Role changes apply at once, with no restart.</PageHead>
        <Button variant="primary" onClick={() => setInviting(true)}>Invite members</Button>
      </div>

      {inviting && <InviteForm managers={managers} onClose={() => setInviting(false)} onDone={(email) => { setInviting(false); setTab('invites'); load(); setNote({ text: `Invite saved and emailed to ${email}. Their role applies the first time they sign in with that email. Inviting them again sends the email again.`, bad: false }); }} />}

      <div className="mbrtabs" role="tablist">
        {tabBtn('members', 'Members', people.length)}
        {tabBtn('invites', 'Pending invites', invites.length)}
        {tabBtn('teams', 'Teams', managers.filter((m) => m.role === 'manager').length)}
        {tabBtn('roles', 'Roles')}
      </div>

      {note && <p className={`small ${note.bad ? 'warnText' : 'muted'}`} role="status">{note.text}</p>}

      {tab === 'members' && (<>
        {filters}
        {shown.length === 0 ? <div className="admempty">No one matches this search.</div> : (
          <div className="admtablewrap">
            <table className="admtable mbrtable">
              <thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Last active</th><th>Joined</th></tr></thead>
              <tbody>
                {shown.map((p) => {
                  const seen = lastSeen(p.lastActive);
                  const locked = p.id === auth.user?.id; // nobody changes or disables their own account, so an admin always remains
                  return (
                    <tr key={p.id} className={p.disabled ? 'mbroff' : ''}>
                      <td>{who(p)}</td>
                      <td data-label="Role">
                        {locked
                          ? <span title="You cannot change your own role">{ROLE_LABEL[p.role]}</span>
                          : <select className="mbrrole" value={p.role} onChange={(e) => void setRole(p, e.target.value as Role)} aria-label={`Role for ${p.name}`}>
                              <option value="learner">Learner</option><option value="manager">Manager</option><option value="admin">Admin</option>
                            </select>}
                      </td>
                      <td data-label="Status">
                        {p.disabled ? <span className="mbrstatus off">Disabled</span>
                          : p.lockedUntil ? <span className="mbrstatus lock" title={`Locked until ${new Date(p.lockedUntil).toLocaleString()}`}>Locked</span>
                          : <span className="mbrstatus on">Active</span>}
                        {!locked && (
                          <span className="mbracts">
                            {p.lockedUntil && !p.disabled && <button type="button" className="admlink mbract show" onClick={() => void unlock(p)}>Unlock</button>}
                            {p.role !== 'admin' && !p.disabled && <button type="button" className="admlink mbract" onClick={() => void sendReset(p)} title="Email a one-time link to set a new password">Send reset link</button>}
                            <button type="button" className="admlink mbract" onClick={() => void setStatus(p, !p.disabled)}>{p.disabled ? 'Enable' : 'Disable'}</button>
                          </span>
                        )}
                      </td>
                      <td data-label="Last active" className={seen.old ? 'mbrold' : ''}>{seen.text}</td>
                      <td data-label="Joined">{dateOf(p.joined)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </>)}

      {tab === 'invites' && (invites.length === 0 ? (
        <div className="admempty">No pending invites. Use Invite members to give someone a role before they first sign in.</div>
      ) : (
        <div className="admtablewrap">
          <table className="admtable mbrtable invtable">
            <thead><tr><th>Email</th><th>Role</th><th>Reports to</th><th>Invited</th><th>Actions</th></tr></thead>
            <tbody>
              {invites.map((i) => (
                <tr key={i.email}>
                  <td><div className="mbrwho"><span className="mbravatar" aria-hidden="true">{i.email[0]!.toUpperCase()}</span><span><b>{i.email}</b><small>Not signed in yet</small></span></div></td>
                  <td data-label="Role">{ROLE_LABEL[i.role]}</td>
                  <td data-label="Reports to">{i.managerId ? byId.get(i.managerId)?.name ?? 'Unknown' : <span className="muted">No manager</span>}</td>
                  <td data-label="Invited">{dateOf(i.at)}<small className="muted" style={{ display: 'block' }}>by {i.invitedBy ? byId.get(i.invitedBy)?.name ?? 'Unknown' : 'Unknown'}</small></td>
                  <td data-label="Actions"><button type="button" className="admlink" onClick={() => copyLink(i.email)}>Copy link</button> <button type="button" className="admlink mbrdanger" onClick={() => void cancelInvite(i.email)}>Cancel</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      {tab === 'teams' && (<>
        <p className="muted">A manager sees the progress of the people who report to them on their My team page. Make someone a Manager on the Members tab first, then pick who reports to them here.</p>
        {filters}
        <div className="admtablewrap">
          <table className="admtable mbrtable teamtable">
            <thead><tr><th>Member</th><th>Role</th><th>Reports to</th><th>Direct reports</th></tr></thead>
            <tbody>
              {shown.map((p) => {
                const reports = people.filter((x) => x.managerId === p.id).length;
                return (
                  <tr key={p.id}>
                    <td>{who(p)}</td>
                    <td data-label="Role">{ROLE_LABEL[p.role]}</td>
                    <td data-label="Reports to">
                      <select className="mbrrole" value={p.managerId ?? ''} onChange={(e) => void setManager(p, e.target.value || null)} aria-label={`Manager for ${p.name}`}>
                        <option value="">No manager</option>
                        {managers.filter((m) => m.id !== p.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                        {p.managerId && !managers.some((m) => m.id === p.managerId) && <option value={p.managerId}>{byId.get(p.managerId)?.name ?? 'Unknown'} (not a manager)</option>}
                      </select>
                    </td>
                    <td data-label="Direct reports">{p.role === 'learner' ? <span className="muted">None</span> : reports}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>)}

      {tab === 'roles' && (
        <div className="admtablewrap">
          <table className="admtable mbrtable roletable">
            <thead><tr><th>What they can do</th><th>Admin</th><th>Manager</th><th>Learner</th></tr></thead>
            <tbody>
              {CAPS.map(([what, ...on]) => (
                <tr key={what}><td>{what}</td>{on.map((v, i) => <td key={i} className={v ? 'mbryes' : 'muted'}>{v ? 'Yes' : 'No'}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function InviteForm({ managers, onClose, onDone }: { managers: Person[]; onClose: () => void; onDone: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('learner');
  const [managerId, setManagerId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const problem = await send('POST', '/api/admin/invites', { email, role, managerId: managerId || null });
    setBusy(false);
    if (problem) setErr(problem); else onDone(email.trim().toLowerCase());
  };
  return (
    <div className="mbrmodal" role="dialog" aria-modal="true" aria-label="Invite a member" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="mbrform" onSubmit={(e) => void submit(e)}>
        <h2>Invite a member</h2>
        <p className="small muted">Their role and manager are saved now and applied the first time they sign in with this email. No email is sent: copy the sign in link afterwards and share it.</p>
        <label>Work email<input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@concret.io" /></label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="learner">Learner</option><option value="manager">Manager</option><option value="admin">Admin</option>
          </select>
        </label>
        <label>Reports to
          <select value={managerId} onChange={(e) => setManagerId(e.target.value)}>
            <option value="">No manager</option>
            {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        {err && <p className="small warnText" role="alert">{err}</p>}
        <div className="mbrformbtns">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Saving...' : 'Save invite'}</Button>
        </div>
      </form>
    </div>
  );
}
