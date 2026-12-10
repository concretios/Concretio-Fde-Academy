// "Who can take it" in the course editor: open to everyone, or only to the people it is assigned to, and the list
// of those people. An admin assigns chosen people, a manager's team or everyone, with an optional due date. The
// server decides who can see a course (server/app.ts); this panel only shows and changes the list.
import { useMemo, useState } from 'react';
import type { CourseAccess } from '../../shared/courses';
import { dueLabel, dueProblem, longDay } from '../../shared/due';
import { utcDay } from '../../shared/insights';
import { useApi } from '../lib/api';
import { Badge, Button } from '../ui';
import { ask } from '../ui/confirm';
import { Icon } from '../ui/icons';
import { refreshMenuCourses } from './Courses';
import { PeoplePicker, type PickPerson } from '../components/PeoplePicker';
import type { Group } from './Groups';

interface Member { userId: string; name: string; email: string; role: string; disabled: boolean; manager: string | null; by: string | null; at: number; due: string | null; started: boolean; done: boolean }
type Person = PickPerson;
type Kind = 'users' | 'team' | 'group' | 'all';

async function call(method: string, url: string, body?: unknown): Promise<{ error?: string; [k: string]: unknown }> {
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error || `Could not save (${r.status})` };
  } catch { return { error: 'The server is not reachable. Check your connection and try again.' }; }
}

export function CourseMembers({ courseId, title, status, access, onAccess }: {
  courseId: string; title: string; status: 'draft' | 'published' | 'archived'; access: CourseAccess; onAccess: (a: CourseAccess) => void;
}) {
  const list = useApi(`/api/admin/courses/${courseId}/members`, (j) => (j.members ?? []) as Member[]);
  const people = useApi('/api/admin/users', (j) => ((j.users ?? []) as Person[]).filter((p) => !p.disabled));
  const groups = useApi('/api/admin/groups', (j) => (j.groups ?? []) as Group[]);
  const [groupId, setGroupId] = useState('');
  const today = utcDay(Date.now());
  const [kind, setKind] = useState<Kind>('users');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [managerId, setManagerId] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  const members = list.state === 'ok' ? list.data : [];
  const onList = useMemo(() => new Set(members.map((m) => m.userId)), [members]);
  const everyone = people.state === 'ok' ? people.data : [];
  const managers = everyone.filter((p) => p.role === 'manager');
  const groupList = groups.state === 'ok' ? groups.data : [];
  const reach = kind === 'users' ? picked.size : kind === 'team' ? everyone.filter((p) => p.managerId === managerId).length : kind === 'group' ? (groupList.find((g) => g.id === groupId)?.memberIds.filter((m) => everyone.some((p) => p.id === m)).length ?? 0) : everyone.filter((p) => p.role !== 'admin').length;
  const problem = kind === 'users' && !picked.size ? 'Pick at least one person' : kind === 'team' && !managerId ? 'Pick a manager' : kind === 'group' && !groupId ? (groupList.length ? 'Pick a group' : 'No groups yet. Create one on the Groups page.') : day ? dueProblem(day, today) : null;

  const setAccess = async (a: CourseAccess) => {
    if (a === access) return;
    setBusy(true); setNote(null);
    const r = await call('PATCH', `/api/admin/courses/${courseId}/access`, { access: a });
    setBusy(false);
    if (r.error) return setNote({ text: r.error, bad: true });
    onAccess(a); refreshMenuCourses(); list.reload();
    const kept = Number(r.kept ?? 0);
    setNote({ text: a === 'assigned'
      ? `Only the people on the list below can see ${title} now.${kept ? ` ${kept} ${kept === 1 ? 'person who' : 'people who'} had started it ${kept === 1 ? 'was' : 'were'} added to the list, so nobody loses it.` : ''}`
      : `${title} is open to everyone again. The people on the list still see it as assigned to them.`, bad: false });
  };

  const assign = async () => {
    setBusy(true); setNote(null);
    const target = kind === 'users' ? { kind, ids: [...picked] } : kind === 'team' ? { kind, managerId } : kind === 'group' ? { kind, groupId } : { kind };
    const r = await call('POST', `/api/admin/courses/${courseId}/members`, { target, due: day || null });
    setBusy(false);
    if (r.error) return setNote({ text: r.error, bad: true });
    const added = Number(r.added ?? 0), already = Number(r.already ?? 0);
    const told = status === 'published' ? ' They were told in their notifications and by email.' : ' They will be told when you publish the course.';
    setNote({ text: `${added ? `Assigned to ${added} ${added === 1 ? 'person' : 'people'}.${told}` : 'Nobody new to add.'}${already ? ` ${already} already on the list${day ? ' got the new due date' : ''}.` : ''}`, bad: false });
    setPicked(new Set()); list.reload(); refreshMenuCourses();
  };

  const remove = async (m: Member) => {
    if (!(await ask({ title: `Take ${m.name} off ${title}?`, body: access === 'assigned' ? 'The course leaves their list. Their progress is kept.' : 'It stays open to them in the catalog.', confirmLabel: 'Take off', tone: 'danger' }))) return;
    const r = await call('DELETE', `/api/admin/courses/${courseId}/members/${m.userId}`);
    setNote(r.error ? { text: r.error, bad: true } : { text: `${m.name} is no longer assigned ${title}.`, bad: false });
    if (!r.error) list.reload();
  };


  return (
    <section className="card stack bld-sec" aria-labelledby="bld-who">
      <div className="row">
        <h2 id="bld-who" className="grow">Who can take it <span className="count">{members.length}</span></h2>
      </div>
      <div className="bld-filter" role="radiogroup" aria-label="Who can see this course">
        <button role="radio" aria-checked={access === 'everyone'} className={access === 'everyone' ? 'on' : ''} disabled={busy} onClick={() => void setAccess('everyone')}>Everyone</button>
        <button role="radio" aria-checked={access === 'assigned'} className={access === 'assigned' ? 'on' : ''} disabled={busy} onClick={() => void setAccess('assigned')}>Only people assigned</button>
      </div>
      <p className="muted small">
        {access === 'everyone'
          ? 'Every learner and manager sees it in their catalog. Assigning it to someone puts it on their list as theirs to do, with an optional due date.'
          : 'Only the people below, and admins, can see or open it. Everyone else does not know it exists.'}
      </p>

      {status === 'archived' ? <p className="muted small">This course is archived. Restore it to assign it to more people.</p> : (
        <div className="stack asg-form">
          <div className="duegrid">
            <label>Assign to
              <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                <option value="users">Chosen people</option>
                <option value="team">A manager's team</option>
                <option value="group">A group</option>
                <option value="all">Every learner and manager</option>
              </select>
            </label>
            {kind === 'team' && (
              <label>Team of
                <select value={managerId} onChange={(e) => setManagerId(e.target.value)}>
                  <option value="">Pick a manager</option>
                  {managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
            )}
            {kind === 'group' && (
              <label>Group
                <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                  <option value="">Pick a group</option>
                  {groupList.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.memberIds.length})</option>)}
                </select>
              </label>
            )}
            <label>Finish by (optional)
              <input type="date" value={day} min={today} onChange={(e) => setDay(e.target.value)} />
            </label>
          </div>
          {kind === 'users' && <PeoplePicker people={everyone} exclude={onList} picked={picked} onChange={setPicked} loading={people.state === 'loading'} label="Search people to assign" />}
          <div className="row duebar">
            <Button variant="primary" disabled={busy || !!problem} onClick={() => void assign()}><Icon name="users" size={16} />{busy ? 'Saving...' : 'Assign'}</Button>
            <span className="small muted">{problem ?? `Adds ${reach} ${reach === 1 ? 'person' : 'people'}${day ? `, due ${longDay(day)}` : ''}. People who join later are not added.`}</span>
          </div>
        </div>
      )}
      {note && <p className={`small ${note.bad ? 'warnText' : 'muted'}`} role="status">{note.text}</p>}

      {list.state === 'loading' ? <p className="muted">Loading...</p>
        : list.state === 'error' ? <p className="warnText">{list.error}</p>
        : members.length === 0 ? <div className="admempty">{access === 'assigned' ? 'Nobody is assigned yet, so only admins can see this course.' : 'Not assigned to anyone yet.'}</div>
        : (
          <div className="admtablewrap">
            <table className="admtable duetable">
              <colgroup><col className="c-person" /><col /><col className="c-day" /><col className="c-state" /><col className="c-act" /></colgroup>
              <thead><tr><th>Person</th><th>Assigned</th><th>Due</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {members.map((m) => {
                  const l = m.due ? dueLabel(m.due, today) : null;
                  return (
                    <tr key={m.userId}>
                      <td><b>{m.name}</b><div className="small muted">{m.email}{m.manager ? `, reports to ${m.manager}` : ''}</div></td>
                      <td className="small muted">{new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{m.by ? ` by ${m.by}` : ''}</td>
                      <td className="dueday">{m.due ? longDay(m.due) : <span className="muted">No due date</span>}</td>
                      <td>{m.disabled ? <Badge>Disabled</Badge> : m.done ? <Badge tone="ok">Finished</Badge> : l && l.tone === 'bad' ? <Badge tone="bad">{l.text}</Badge> : m.started ? <Badge tone="info">Started</Badge> : <Badge>Not started</Badge>}</td>
                      <td><button type="button" className="admlink" onClick={() => void remove(m)}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
