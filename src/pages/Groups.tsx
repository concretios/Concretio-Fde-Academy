// Groups (#/groups, #/groups/<id>), admins only. A group is a set of people that cuts across managers: a
// department, a project, a cohort of new joiners. A course or a due date can then go to the whole group at once.
import { useEffect, useState } from 'react';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { Badge, Button, EmptyState, IconButton, LinkButton, LoadError, PageHead, Skeleton } from '../ui';
import { ask } from '../ui/confirm';
import { releaseGuard, useUnsavedGuard } from '../lib/unsaved';
import { Icon } from '../ui/icons';
import { PersonLink, personRow } from '../components/PersonProfile';
import { PeoplePicker, type PickPerson } from '../components/PeoplePicker';

export interface Group { id: string; name: string; description: string; createdAt: number; memberIds: string[] }

async function call(method: string, url: string, body?: unknown): Promise<{ error?: string; [k: string]: unknown }> {
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error || `Could not save (${r.status})` };
  } catch { return { error: 'The server is not reachable. Check your connection and try again.' }; }
}

export function GroupsPage({ id }: { id?: string }) {
  const auth = useAuth();
  const groups = useApi('/api/admin/groups', (j) => (j.groups ?? []) as Group[]);
  const people = useApi('/api/admin/users', (j) => (j.users ?? []) as PickPerson[]);
  if (roleOf(auth.user) !== 'admin') return <div className="card stack"><b>Only admins manage groups.</b><div><LinkButton href="#/" size="sm">Back to Home</LinkButton></div></div>;
  if (groups.state === 'loading') return <div className="stack page-gap"><PageHead kicker="Manage" title="Groups" /><Skeleton className="adm-skel" lines={5} /></div>;
  if (groups.state === 'error') return <LoadError error={groups.error} onRetry={groups.reload} title="Could not load groups" />;
  const all = people.state === 'ok' ? people.data : [];
  // Without the people list every group would read "Nobody yet", which looks like lost data: say so above the page.
  const peopleErr = people.state === 'error' ? <LoadError error={people.error} onRetry={people.reload} title="Could not load people, so member names are missing" /> : null;
  if (id) {
    const g = groups.data.find((x) => x.id === id);
    if (!g) return <div className="card stack"><b>This group does not exist any more.</b><div><LinkButton href={href('groups')} size="sm">All groups</LinkButton></div></div>;
    return <>{peopleErr}<GroupDetail key={g.id} g={g} people={all} loading={people.state === 'loading'} reload={groups.reload} /></>;
  }
  return <>{peopleErr}<GroupList groups={groups.data} people={all} reload={groups.reload} /></>;
}

function GroupList({ groups, people, reload }: { groups: Group[]; people: PickPerson[]; reload: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const create = async () => {
    setBusy(true); setErr(null);
    const r = await call('POST', '/api/admin/groups', { name });
    setBusy(false);
    if (r.error) return setErr(r.error);
    setName('');
    window.location.hash = href('groups', (r.group as Group).id);
    reload();
  };
  return (
    <div className="stack page-gap">
      <PageHead kicker="Manage" title="Groups">
        Put people together across managers: a department, a project or a batch of new joiners. Then assign a course or set a due date for the whole group in one step.
      </PageHead>
      <form className="card row grp-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <input className="duefind grow" type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="New group name, for example Salesforce team" aria-label="New group name" />
        <Button variant="primary" type="submit" disabled={busy || name.trim().length < 2}><Icon name="plus" size={16} />Create group</Button>
      </form>
      {err && <p className="warnText small" role="alert">{err}</p>}
      {groups.length === 0 ? <EmptyState title="No groups yet. Create one above, then add people to it." /> : (
        <ul className="grid c3 grp-grid">
          {groups.map((g, i) => {
            const names = g.memberIds.map((m) => byId.get(m)?.name).filter(Boolean) as string[];
            return (
              <li key={g.id}>
                <a className="card click grp-card" href={href('groups', g.id)} style={{ ['--i' as string]: i }}>
                  <div className="row"><b className="grow">{g.name}</b><Badge>{g.memberIds.length} {g.memberIds.length === 1 ? 'person' : 'people'}</Badge></div>
                  {g.description && <p className="muted small">{g.description}</p>}
                  <p className="small muted grp-names">{names.length ? names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '') : 'Nobody yet'}</p>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function GroupDetail({ g, people, loading, reload }: { g: Group; people: PickPerson[]; loading: boolean; reload: () => void }) {
  const [name, setName] = useState(g.name);
  const [desc, setDesc] = useState(g.description);
  // What was last saved: shown at once after a rename, until the reloaded list says the same.
  const [local, setLocal] = useState<{ name: string; description: string } | null>(null);
  useEffect(() => setLocal(null), [g]);
  const shown = local ?? g;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const inGroup = new Set(g.memberIds);
  const members = g.memberIds.map((m) => byId.get(m)).filter(Boolean) as PickPerson[];
  members.sort((a, b) => a.name.localeCompare(b.name));
  const dirty = name.trim() !== shown.name || desc.trim() !== shown.description;
  useUnsavedGuard(dirty, { body: `You have unsaved changes to the details of ${shown.name}.` });

  const run = async (fn: () => Promise<{ error?: string }>, ok: string) => {
    setBusy(true); setNote(null);
    const r = await fn();
    setBusy(false);
    setNote(r.error ? { text: r.error, bad: true } : { text: ok, bad: false });
    if (!r.error) reload();
    return !r.error;
  };
  const save = async () => { if (await run(() => call('PATCH', `/api/admin/groups/${g.id}`, { name, description: desc }), 'Saved.')) setLocal({ name: name.trim(), description: desc.trim() }); };
  const add = async () => { const n = picked.size; if (await run(() => call('POST', `/api/admin/groups/${g.id}/members`, { userIds: [...picked] }), `Added ${n} ${n === 1 ? 'person' : 'people'}.`)) setPicked(new Set()); };
  const remove = async (p: PickPerson) => {
    if (!(await ask({ title: `Remove ${p.name} from ${g.name}?`, body: 'Courses already assigned to them stay.', confirmLabel: 'Remove', tone: 'danger' }))) return;
    await run(() => call('DELETE', `/api/admin/groups/${g.id}/members/${p.id}`), `${p.name} is out of the group. Courses already assigned to them stay.`);
  };
  const del = async () => {
    if (!(await ask({ title: `Delete the group ${g.name}?`, body: 'People keep their courses and due dates; only the group goes.', confirmLabel: 'Delete group', tone: 'danger' }))) return;
    const r = await call('DELETE', `/api/admin/groups/${g.id}`);
    if (r.error) return setNote({ text: r.error, bad: true });
    releaseGuard(); // deleted on purpose: leaving is not a loss
    window.location.hash = href('groups'); reload();
  };
  const managerName = (p: PickPerson) => (p.managerId ? byId.get(p.managerId)?.name ?? null : null);

  return (
    <div className="stack page-gap">
      <PageHead kicker="Group" title={shown.name} trail={[{ label: 'Groups', href: href('groups') }]}>
        To give this group a course, open the course in the course builder and pick "A group" under Who can take it. Due dates work the same way.
      </PageHead>

      <section className="card stack bld-sec" aria-labelledby="grp-details">
        <h2 id="grp-details">Details</h2>
        <div className="duegrid">
          <label>Name<input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
          <label>Description (optional)<input type="text" value={desc} maxLength={200} onChange={(e) => setDesc(e.target.value)} placeholder="Who is in it and why" /></label>
        </div>
        <div className="row duebar">
          <Button variant="primary" disabled={busy || !dirty || name.trim().length < 2} onClick={() => void save()}>Save</Button>
          <span className="grow" />
          <Button disabled={busy} onClick={() => void del()}><Icon name="trash" size={15} />Delete group</Button>
        </div>
      </section>

      <section className="card stack bld-sec" aria-labelledby="grp-add">
        <h2 id="grp-add">Add people</h2>
        <PeoplePicker people={people} exclude={inGroup} picked={picked} onChange={setPicked} loading={loading} label="Search people to add" />
        <div className="row duebar">
          <Button variant="primary" disabled={busy || !picked.size} onClick={() => void add()}><Icon name="users" size={16} />{picked.size ? `Add ${picked.size}` : 'Add'}</Button>
          <span className="small muted">Adding someone later does not give them the courses this group got before. Assign again to include them.</span>
        </div>
      </section>
      {note && <p className={`small ${note.bad ? 'warnText' : 'muted'}`} role="status">{note.text}</p>}

      <section className="stack" aria-labelledby="grp-members">
        <h2 id="grp-members" className="h3">People in this group <span className="count">{members.length}</span></h2>
        {members.length === 0 ? <EmptyState title="Nobody yet. Add people above." /> : (
          <div className="admtablewrap">
            <table className="admtable duetable">
              <colgroup><col className="c-person" /><col /><col className="c-day" /><col className="c-state" /><col className="c-act" /></colgroup>
              <thead><tr><th>Person</th><th>Reports to</th><th>Role</th><th className="end">Account</th><th className="end"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {members.map((p) => (
                  <tr key={p.id} {...personRow(p.id)}>
                    <td><b title={p.name}><PersonLink id={p.id}>{p.name}</PersonLink></b><div className="small muted" title={p.email}>{p.email}</div></td>
                    <td className="small muted" data-label="Reports to">{managerName(p) ?? 'No manager'}</td>
                    <td data-label="Role">{p.role === 'admin' ? 'Admin' : p.role === 'manager' ? 'Manager' : 'Learner'}</td>
                    <td className="end" data-label="Account">{p.disabled ? <Badge>Disabled</Badge> : <Badge tone="ok">Active</Badge>}</td>
                    <td className="end" data-label="Actions"><IconButton icon="trash" label={`Remove ${p.name}`} tone="danger" disabled={busy} onClick={() => void remove(p)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
