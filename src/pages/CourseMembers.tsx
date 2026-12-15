// "Who can take it" in the course editor: open to everyone, or only to the people it is assigned to, and the list
// of those people. An admin assigns chosen people, a manager's team or everyone, with an optional due date. The
// server decides who can see a course (server/app.ts); this panel only shows and changes the list.
import { useMemo, useState } from 'react';
import type { CourseAccess } from '../../shared/courses';
import { dueLabel, dueProblem, longDay } from '../../shared/due';
import { utcDay } from '../../shared/insights';
import { useApi } from '../lib/api';
import { Badge, Button, EmptyState, IconButton, SearchSelect, Skeleton } from '../ui';
import { ask } from '../ui/confirm';
import { Icon } from '../ui/icons';
import { refreshMenuCourses } from './Courses';
import { PeoplePicker, type PickPerson } from '../components/PeoplePicker';
import { Fold } from '../components/Fold';
import type { Group } from './Groups';
import { useTablePage } from './Dashboards';
import { PersonLink, personRow } from '../components/PersonProfile';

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
    if (a === 'everyone' && !(await ask({ title: `Open ${title} to everyone?`, body: status === 'published' ? 'Every learner and manager will see it in their catalog and can start it right away.' : 'Once you publish it, every learner and manager will see it in their catalog and can start it.', confirmLabel: 'Open to everyone', tone: 'primary', cancelFirst: true }))) return;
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
    <Fold id="bld-who" title="Who can take it" count={members.length} summary={access === 'everyone' ? (members.length ? `Open to everyone, ${members.length} assigned` : 'Open to everyone') : `Limited to ${members.length} ${members.length === 1 ? 'person' : 'people'}`}>
      <p className="small"><b>Step 1.</b> Choose who is allowed to see and open this course.</p>
      <div className="bld-filter" role="radiogroup" aria-label="Who can see this course">
        <button role="radio" aria-checked={access === 'everyone'} className={access === 'everyone' ? 'on' : ''} disabled={busy} onClick={() => void setAccess('everyone')}>Everyone can open it</button>
        <button role="radio" aria-checked={access === 'assigned'} className={access === 'assigned' ? 'on' : ''} disabled={busy} onClick={() => void setAccess('assigned')}>Only the people I assign</button>
      </div>
      <p className="muted small">
        {access === 'everyone'
          ? 'Every learner and manager sees it in their catalog. Assigning it to someone only marks it as theirs to do, with an optional due date. It does not hide it from anyone else.'
          : 'Only the people on the list below, and admins, can see or open it. Everyone else does not know it exists.'}
      </p>
      {access === 'everyone' && status !== 'archived' && (
        <p className="small muted">There is nothing to assign while this course is open to everyone. To give it to chosen people only, pick "Only the people I assign". To ask chosen people to finish it by a date, use <a href="#/due">Due dates</a>.</p>
      )}
      {access === 'everyone' && members.length > 0 && status !== 'archived' && (
        <div className="callout version" role="status">
          <div className="ct">{members.length} {members.length === 1 ? 'person is' : 'people are'} assigned, but everyone else can still open this course</div>
          <p className="small" style={{ margin: '2px 0 8px' }}>If this course is only for the people on the list, limit it to them. Anyone who has already started it stays on the list, so nobody loses their progress.</p>
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void setAccess('assigned')}>Limit to these {members.length} {members.length === 1 ? 'person' : 'people'}</Button>
        </div>
      )}
      {access === 'assigned' && members.length === 0 && status !== 'archived' && (
        <div className="callout info" role="status"><div className="ct">Nobody can open this course yet</div><p className="small" style={{ margin: '2px 0 0' }}>It is limited to assigned people and the list is empty, so only admins see it. Assign people below.</p></div>
      )}
      {access === 'assigned' && <p className="small" style={{ marginTop: 14 }}><b>Step 2.</b> Assign people. They get a notification and an email, and the course goes on their list.</p>}

      {access !== 'assigned' ? null : status === 'archived' ? <p className="muted small">This course is archived. Restore it to assign it to more people.</p> : (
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
                <SearchSelect
                  value={managerId} onChange={setManagerId} aria-label="Team of"
                  options={[{ value: '', label: 'Pick a manager' }, ...managers.map((m) => ({ value: m.id, label: m.name, hint: m.email }))]}
                />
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

      {access !== 'assigned' ? null : list.state === 'loading' ? <Skeleton lines={4} />
        : list.state === 'error' ? <p className="warnText">{list.error}</p>
        : members.length === 0 ? <EmptyState title="Nobody is assigned yet, so only admins can see this course." />
        : <MemberTable members={members} today={today} remove={remove} />}
    </Fold>
  );
}

/** The assigned people: 10 rows per page with a Pager footer; Due and Status sit on the right, Remove is an icon button. */
function MemberTable({ members, today, remove }: { members: Member[]; today: string; remove: (m: Member) => Promise<void> }) {
  const pg = useTablePage(members, 10);
  return (
    <>
      <div className={`admtablewrap${pg.wrap}`}>
        <table className="admtable duetable">
          <colgroup><col className="c-person" /><col /><col className="c-day" /><col className="c-state" /><col className="c-act" /></colgroup>
          <thead><tr><th>Person</th><th>Assigned</th><th className="num">Due</th><th className="end">Status</th><th className="end"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody ref={pg.body}>
            {pg.rows.map((m) => {
              const l = m.due ? dueLabel(m.due, today) : null;
              const who = `${m.email}${m.manager ? `, reports to ${m.manager}` : ''}`;
              return (
                <tr key={m.userId} {...personRow(m.userId)}>
                  <td><b title={m.name}><PersonLink id={m.userId}>{m.name}</PersonLink></b><div className="small muted" title={who}>{who}</div></td>
                  <td className="small muted" data-label="Assigned">{new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}{m.by ? ` by ${m.by}` : ''}</td>
                  <td className="dueday num" data-label="Due">{m.due ? longDay(m.due) : <span className="muted">No due date</span>}</td>
                  <td className="end" data-label="Status">{m.disabled ? <Badge>Disabled</Badge> : m.done ? <Badge tone="ok">Finished</Badge> : l && l.tone === 'bad' ? <Badge tone="bad">{l.text}</Badge> : m.started ? <Badge tone="info">Started</Badge> : <Badge>Not started</Badge>}</td>
                  <td className="end" data-label="Actions"><IconButton icon="trash" label={`Take ${m.name} off the course`} tone="danger" onClick={() => void remove(m)} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pg.foot}
    </>
  );
}
