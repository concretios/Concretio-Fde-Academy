import { useEffect, useMemo, useRef, useState } from 'react';
import { roleOf, useAuth, type Role } from '../lib/auth';
import { Button, EmptyState, IconButton, LoadError, PageHead, ResultCount, SearchSelect, Skeleton } from '../ui';
import { Icon } from '../ui/icons';
import { CloseButton, Modal } from '../ui/Modal';
import '../styles/cert-templates.css';
import { oneOf, orNull, useHashQuery, useQueryText } from '../lib/hashQuery';
import { ask, askReason } from '../ui/confirm';
import { useTablePage } from './Dashboards';
import { PersonLink, personRow } from '../components/PersonProfile';

interface Person { id: string; name: string; email: string; joined: number; lastActive: number; role: Role; managerId: string | null; disabled: boolean; lockedUntil: number | null; password: boolean }
type Tab = 'members' | 'teams' | 'roles';
interface Invite { email: string; role: Role; managerId: string | null; manager: string | null; invitedBy: string | null; at: number }
interface InviteResult { invited: string[]; skipped: { email: string; why: string }[]; emailed: boolean }

const ROLE_TIP: Record<Role, string> = { learner: 'Takes courses and tracks their own progress.', manager: 'Sees and assigns courses to their team, and sets due dates for their direct reports.', admin: 'Manages every member, course and setting, and can see all progress.' };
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

async function post<T>(url: string, body: unknown): Promise<{ data: T | null; error: string | null }> {
  try {
    const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { data: j as T, error: null } : { data: null, error: j.error || 'Could not send' };
  } catch {
    return { data: null, error: 'The server is not reachable' };
  }
}
const splitEmails = (t: string) => [...new Set(t.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What the admin is told after sending: who got an invite, and why anyone was left out. */
function resultText(r: InviteResult): string {
  const parts: string[] = [];
  if (r.invited.length) parts.push(`Invited ${r.invited.length === 1 ? r.invited[0] : plural(r.invited.length, 'person', 'people')}.`);
  if (r.skipped.length) parts.push(`Not invited: ${r.skipped.map((x) => `${x.email} (${x.why.toLowerCase()})`).join(', ')}.`);
  if (r.invited.length && !r.emailed) parts.push('Email is not set up on this server, so no email went out; they still get this role when they sign up with that address.');
  return parts.join(' ');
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
  ['Invite members with their role and manager set', true, false, false],
  ['Change roles and set who reports to whom', true, false, false],
  ['Disable and enable members, send reset links, unlock', true, false, false],
  ['Read the activity log', true, false, false],
];

/** Invite members: emails, the role they get and, optionally, who they report to. Nothing is created until they join. */
function InviteModal({ managers, onClose, onSent }: { managers: Person[]; onClose: () => void; onSent: (r: InviteResult) => void }) {
  const [text, setText] = useState('');
  const [role, setRole] = useState<Role>('learner');
  const [managerId, setManagerId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLTextAreaElement>(null);
  const [typing, setTyping] = useState(false); // true while the cursor may still be inside the last address
  const [tried, setTried] = useState(false); // Send was pressed with a bad address: show every problem
  const emails = splitEmails(text);
  const bad = emails.filter((e) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const good = emails.length - bad.length;
  // Do not call the address being typed invalid until the person moves on (separator, blur or Send).
  const inProgress = typing && !tried && !/[\s,;]$/.test(text) ? text.split(/[\s,;]+/).pop()!.toLowerCase() : '';
  const shownBad = bad.filter((e) => e !== inProgress);
  const submit = async () => {
    if (bad.length) { setTried(true); first.current?.focus(); return; }
    setBusy(true); setErr('');
    const { data, error } = await post<InviteResult>('/api/admin/invites', { emails, role, managerId: managerId || null });
    setBusy(false);
    if (error || !data) { setErr(error ?? 'Could not send'); return; }
    if (!data.invited.length) { setErr(resultText(data)); return; } // nobody invited: keep the dialog open to fix the list
    onSent(data);
  };
  return (
    <Modal open onClose={onClose} label="Invite members" kind="dialog" className="ctt-modal ctt-assign" initialFocus={first}>
      <div className="ctt-mhead">
        <div><h2>Invite members</h2><p className="t-meta">Each person gets an email with a link to join. Their role and manager are set the moment they create their account.</p></div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="ctt-mbody inv-body">
        <label className="inv-field">
          <span>Work emails</span>
          <textarea ref={first} className="input inv-emails" rows={4} value={text} onChange={(e) => { setText(e.target.value); setErr(''); setTyping(true); setTried(false); }} onBlur={() => setTyping(false)} placeholder="name@concret.io, another@concret.io" aria-invalid={shownBad.length > 0} aria-describedby={shownBad.length ? 'inv-bad inv-hint' : 'inv-hint'} />
          {shownBad.length > 0 && <p id="inv-bad" className="field-error">{shownBad.length === 1 ? 'This is not a valid email address' : 'These are not valid email addresses'}: {shownBad.join(', ')}</p>}
          <small id="inv-hint" className="t-meta">One per line, or separated by commas. Up to 50 at a time.</small>
        </label>
        <div className="inv-row">
          <label className="inv-field">
            <span>Role</span>
            <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="learner">Learner</option><option value="manager">Manager</option><option value="admin">Admin</option>
            </select>
          </label>
          <div className="inv-field">
            <span>Reports to (optional)</span>
            <SearchSelect
              className="mbrrole" value={managerId} onChange={setManagerId} aria-label="Reports to"
              options={[{ value: '', label: 'No manager' }, ...managers.map((m) => ({ value: m.id, label: `${m.name}${m.role === 'admin' ? ' (admin)' : ''}`, hint: m.email }))]}
            />
          </div>
        </div>
        <p className={`inv-roletip${role === 'admin' ? ' warn' : ''}`} role="note"><b>{ROLE_LABEL[role]}.</b> {ROLE_TIP[role]}</p>
      </div>
      <div className="ctt-mfoot">
        {err && <p className="ctt-err" role="alert">{err}</p>}
        <span className="t-meta ctt-grow" role="status">{good ? plural(good, 'person', 'people') : emails.length ? 'No valid emails yet' : 'No emails yet'}</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={busy || !good} onClick={() => void submit()}><Icon name="send" size={16} />Send {good > 1 ? 'invites' : 'invite'}</Button>
      </div>
    </Modal>
  );
}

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
  const [q, setQ] = useQueryText();
  const setTab = (t: Tab) => setQs({ tab: orNull(t, 'members') });
  const setRoleFilter = (v: 'all' | Role) => setQs({ role: orNull(v, 'all') });

  const [invites, setInvites] = useState<Invite[]>([]);
  // #/users?invite=1 (the admin Home's Invite people button) opens the invite form at once; the key is dropped so a reload does not reopen it.
  const [inviting, setInviting] = useState(() => qs.get('invite') === '1');
  useEffect(() => { if (qs.get('invite')) setQs({ invite: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const loadInvites = () => {
    fetch('/api/admin/invites', { credentials: 'same-origin' })
      .then(async (r) => { const j = await r.json(); if (r.ok) setInvites(j.invites ?? []); })
      .catch(() => { /* the members list still works without it */ });
  };
  const load = () => {
    setErr('');
    fetch('/api/admin/users', { credentials: 'same-origin' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); setPeople(j.users); })
      .catch((e) => { setErr(e.message); setNote({ text: `Could not refresh the list: ${e.message}`, bad: true }); });
    loadInvites();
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
  // A failed first load replaces the page; a failed Refresh keeps the list that is already on screen (the note above it says so).
  if (err && !people) return <div className="stack page-gap"><PageHead title={title} /><LoadError error={err} onRetry={load} /></div>;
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
    let reason = '';
    if (disabled) {
      const r = await askReason({ title: `Disable ${p.name}?`, body: 'They are signed out now and cannot sign in until you enable them again.', facts: [['Member', `${p.name} (${p.email})`], ['Emailed', `${p.name} and their manager`]], presets: ['Left the organization', 'Security concern', 'Account created in error', 'Policy violation'], confirmLabel: 'Disable', tone: 'danger', reasonLabel: 'Reason for disabling' });
      if (r === null) return;
      reason = r;
    }
    if (!disabled && !(await ask({ title: `Enable ${p.name}?`, confirmLabel: 'Enable', tone: 'primary' }))) return;
    const e = await send('PATCH', `/api/admin/users/${encodeURIComponent(p.id)}/status`, disabled ? { disabled, reason } : { disabled });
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
  const resend = async (i: Invite) => {
    const { data, error } = await post<InviteResult>('/api/admin/invites', { emails: [i.email], role: i.role, managerId: i.managerId });
    setNote({ text: error ?? (data ? (data.invited.length ? `The invite was emailed to ${i.email} again.${data.emailed ? '' : ' Email is not set up on this server, so nothing went out.'}` : resultText(data)) : ''), bad: !!error || !data?.invited.length });
    loadInvites();
  };
  const cancelInvite = async (i: Invite) => {
    if (!(await ask({ title: `Cancel the invite for ${i.email}?`, body: 'The link in their email stops giving them a role. They can still join as a learner if their email domain is allowed.', confirmLabel: 'Cancel invite', tone: 'danger' }))) return;
    const e = await send('DELETE', `/api/admin/invites/${encodeURIComponent(i.email)}`);
    setNote({ text: e ?? `The invite for ${i.email} is cancelled.`, bad: !!e });
    if (!e) setInvites((all) => all.filter((x) => x.email !== i.email));
  };
  const who = (p: Person) => (
    <div className="mbrwho">
      <span className="mbravatar" aria-hidden="true">{initials(p.name)}</span>
      <span><b title={p.name}><PersonLink id={p.id}>{p.name}</PersonLink>{p.id === auth.user?.id && <span className="muted"> (you)</span>}</b><small title={p.email}>{p.email}</small></span>
    </div>
  );
  const tabBtn = (t: Tab, label: string, count?: number) => (
    <button type="button" aria-pressed={tab === t} className={`mbrtab${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>
      {label}{count !== undefined && <span className="mbrcount">{count}</span>}
    </button>
  );
  const filters = (
    <div className="admbar mbrbar">
      <input type="text" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
      <ResultCount n={shown.length} what="members" />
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
        <PageHead kicker="Manage" title={title} actions={<Button variant="primary" onClick={() => setInviting(true)}><Icon name="send" size={16} />Invite members</Button>}>Who is on the platform and what they can do. Invite people with their role and manager set in advance, or let anyone with a work email on an allowed domain join as a learner and change their role here. Changes apply at once, with no restart.</PageHead>
      </div>

      <div className="mbrtabs" role="group" aria-label="Members view">
        {tabBtn('members', 'Members', people.length)}
        {tabBtn('teams', 'Teams', managers.filter((m) => m.role === 'manager').length)}
        {tabBtn('roles', 'Roles')}
      </div>

      {note && <p className={`small ${note.bad ? 'warnText' : 'muted'}`} role="status">{note.text}</p>}

      {inviting && <InviteModal managers={managers} onClose={() => setInviting(false)} onSent={(r) => { setInviting(false); setNote({ text: resultText(r), bad: false }); setTab('members'); loadInvites(); }} />}

      {tab === 'members' && (<>
        {invites.length > 0 && (
          <section className="inv-pending" aria-label="Pending invites">
            <h2 className="inv-title">Pending invites <span className="mbrcount">{invites.length}</span></h2>
            <ul className="inv-list">
              {invites.map((i) => (
                <li key={i.email}>
                  <span className="mbravatar inv-avatar" aria-hidden="true"><Icon name="mail" size={16} /></span>
                  <span className="inv-who"><b title={i.email}>{i.email}</b><small>{ROLE_LABEL[i.role]}{i.manager ? `, reports to ${i.manager}` : ''} · invited {dateOf(i.at)}{i.invitedBy ? ` by ${i.invitedBy}` : ''}</small></span>
                  <span className="mbracts">
                    <IconButton icon="send" label={`Send the invite to ${i.email} again`} onClick={() => void resend(i)} />
                    <IconButton icon="x" label={`Cancel the invite for ${i.email}`} tone="danger" onClick={() => void cancelInvite(i)} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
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
                    <tr key={p.id} {...personRow(p.id)} className={`rowlink${p.disabled ? ' mbroff' : ''}`}>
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
                  <tr key={p.id} {...personRow(p.id)}>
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
