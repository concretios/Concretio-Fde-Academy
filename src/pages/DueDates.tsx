// Due dates (#/due). Admins set a date on a course for one person, a manager's team or everyone; managers for one
// direct report or their whole team. Below the form: every date this person may see, with who has finished.
import { useMemo, useState } from 'react';
import { daysLeft, dueLabel, dueProblem, longDay } from '../../shared/due';
import { utcDay } from '../../shared/insights';
import { useApi } from '../lib/api';
import { roleOf, useAuth } from '../lib/auth';
import type { CohortRow, CourseCard } from '../lib/people';
import { useHashQuery, useQueryText } from '../lib/hashQuery';
import { Badge, Button, EmptyState, IconButton, LoadError, PageHead, SearchSelect, Skeleton } from '../ui';
import { Icon } from '../ui/icons';
import { ask } from '../ui/confirm';
import { useTablePage } from './Dashboards';
import { PersonLink, personRow } from '../components/PersonProfile';

interface DueRow { userId: string; name: string; email: string; courseId: string; courseTitle: string; due: string; done: boolean; setBy: string | null }
type Kind = 'user' | 'team' | 'group' | 'all';
interface GroupRow { id: string; name: string; memberIds: string[] }

async function post(body: unknown): Promise<{ error?: string; count?: number }> {
  try {
    const r = await fetch('/api/due', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error || `Could not save (${r.status})` };
  } catch { return { error: 'The server is not reachable. Check your connection and try again.' }; }
}

export function DueDatesPage() {
  const auth = useAuth();
  const admin = roleOf(auth.user) === 'admin';
  const me = auth.user?.id ?? '';
  const people = useApi('/api/admin/cohort', (j) => (j.learners ?? []) as CohortRow[]);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status === 'published'));
  const groups = useApi(admin ? '/api/admin/groups' : null, (j) => (j.groups ?? []) as GroupRow[]);
  const [groupId, setGroupId] = useState('');
  const list = useApi('/api/due', (j) => ({ due: (j.due ?? []) as DueRow[], today: (j.today as string) ?? utcDay(Date.now()) }));
  const today = list.state === 'ok' ? list.data.today : utcDay(Date.now());

  const [courseId, setCourseId] = useState('');
  const [kind, setKind] = useState<Kind>('team');
  const [userId, setUserId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [filter, setFilter] = useQueryText('filter');
  // #/due?show=overdue (linked from the admin Home) lists only dates that passed with the course not finished.
  const [qs, setQs] = useHashQuery();
  const overdueOnly = qs.get('show') === 'overdue';

  // Assigned-only courses: the server touches only enrolled people. Admins can read that list; a manager cannot, so the count there stays an upper bound.
  const assignedOnly = courses.state === 'ok' && courses.data.find((c) => c.id === courseId)?.access === 'assigned';
  const enrolled = useApi(admin && assignedOnly ? `/api/admin/courses/${courseId}/members` : null, (j) => new Set(((j.members ?? []) as { userId: string }[]).map((m) => m.userId)));
  const all = people.state === 'ok' ? people.data.filter((p) => !p.disabled) : [];
  // A manager sees only their reports here; an admin picks among learners and managers.
  const learners = all.filter((p) => (admin ? p.role !== 'admin' : p.managerId === me));
  const managers = all.filter((p) => p.role === 'manager');
  const teamOf = admin ? managerId : me;
  const groupList = groups.state === 'ok' ? groups.data : [];
  const reach = kind === 'all' ? learners.length : kind === 'team' ? all.filter((p) => p.managerId === teamOf).length : kind === 'group' ? (groupList.find((g) => g.id === groupId)?.memberIds.filter((m) => all.some((p) => p.id === m)).length ?? 0) : userId ? 1 : 0;

  // Of the people the target reaches, how many have a date on this course: only they can have one removed.
  const reached = new Set(kind === 'all' ? learners.map((p) => p.id) : kind === 'team' ? all.filter((p) => p.managerId === teamOf).map((p) => p.id) : kind === 'group' ? (groupList.find((g) => g.id === groupId)?.memberIds ?? []).filter((m) => all.some((p) => p.id === m)) : userId ? [userId] : []);
  const withDue = list.state === 'ok' ? list.data.due.filter((r) => r.courseId === courseId && reached.has(r.userId) && (!assignedOnly || enrolled.state !== 'ok' || enrolled.data.has(r.userId))).length : 0;

  const rows = useMemo(() => {
    const d = list.state === 'ok' ? list.data.due : [];
    const n = filter.trim().toLowerCase();
    return d.filter((r) => (!overdueOnly || (!r.done && daysLeft(r.due, today) < 0)) && (!n || `${r.name} ${r.email} ${r.courseTitle}`.toLowerCase().includes(n)));
  }, [list, filter, overdueOnly, today]);

  if (people.state === 'loading' || courses.state === 'loading') return <div className="stack page-gap"><PageHead kicker="Manage" title="Due dates" /><Skeleton className="adm-skel" lines={5} /><Skeleton className="adm-skel" lines={4} /></div>;
  const failed = [people, courses].filter((x) => x.state === 'error');
  if (failed.length) return <div className="stack page-gap"><PageHead kicker="Manage" title="Due dates" /><LoadError error={(failed[0] as { error: string }).error} onRetry={() => failed.forEach((x) => x.reload())} /></div>;
  const courseList = courses.state === 'ok' ? courses.data : [];
  const target = kind === 'user' ? { kind, id: userId } : kind === 'team' ? { kind, managerId: teamOf } : kind === 'group' ? { kind, groupId } : { kind };
  const problem = !courseId ? 'Pick a course' : kind === 'user' && !userId ? 'Pick a person' : kind === 'team' && !teamOf ? 'Pick a manager' : kind === 'group' && !groupId ? 'Pick a group' : dueProblem(day, today);

  const save = async (due: string | null) => {
    setBusy(true); setNote(null);
    const r = await post({ courseId, due, target });
    setBusy(false);
    const title = courseList.find((c) => c.id === courseId)?.title ?? 'the course';
    if (r.error) setNote({ text: r.error, bad: true });
    else {
      setNote({ text: due ? `Due date set for ${r.count} ${r.count === 1 ? 'person' : 'people'}. They were told in their notifications, and reminders go out 7 days and 1 day before.` : `Due date removed for ${r.count} ${r.count === 1 ? 'person' : 'people'} on ${title}.`, bad: false });
      list.reload();
    }
  };
  const removeAll = async () => {
    const title = courseList.find((c) => c.id === courseId)?.title ?? 'the course';
    if (await ask({ title: `Remove the due date of ${title}?`, body: `Applies to ${withDue} ${withDue === 1 ? 'person' : 'people'} who ${withDue === 1 ? 'has' : 'have'} a due date now.`, confirmLabel: 'Remove due date', tone: 'danger' })) void save(null);
  };
  const removeOne = async (r: DueRow) => {
    if (!(await ask({ title: `Remove the due date of ${r.courseTitle} for ${r.name}?`, confirmLabel: 'Remove due date', tone: 'danger' }))) return;
    const res = await post({ courseId: r.courseId, due: null, target: { kind: 'user', id: r.userId } });
    setNote(res.error ? { text: res.error, bad: true } : { text: `Removed the due date of ${r.courseTitle} for ${r.name}.`, bad: false });
    if (!res.error) list.reload();
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="stack page-gap">
      <PageHead kicker="Manage" title="Due dates">
        {admin ? 'Set the date a course should be finished by, for one person, a team or everyone.' : 'Set the date a course should be finished by, for one of your direct reports or your whole team.'} Each person is told, and gets a reminder 7 days and 1 day before, and once if it is missed.
      </PageHead>

      <section className="card stack duebox" aria-labelledby="due-set">
        <h2 id="due-set" className="h3">Set a due date</h2>
        <div className="duegrid">
          <label>Course
            <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Pick a course</option>
              {courseList.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label>For
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              <option value="team">{admin ? 'A team' : 'My whole team'}</option>
              <option value="user">One person</option>
              {admin && <option value="group">A group</option>}
              {admin && <option value="all">Every learner and manager</option>}
            </select>
          </label>
          {kind === 'user' && (
            <label>Person
              <SearchSelect
                value={userId} onChange={setUserId} aria-label="Person"
                options={[{ value: '', label: 'Pick a person' }, ...learners.map((p) => ({ value: p.id, label: p.name, hint: p.email }))]}
              />
            </label>
          )}
          {kind === 'team' && admin && (
            <label>Team of
              <SearchSelect
                value={managerId} onChange={setManagerId} aria-label="Team of"
                options={[{ value: '', label: 'Pick a manager' }, ...managers.map((m) => ({ value: m.id, label: m.name, hint: m.email }))]}
              />
            </label>
          )}
          {kind === 'group' && admin && (
            <label>Group
              <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">Pick a group</option>
                {groupList.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.memberIds.length})</option>)}
              </select>
            </label>
          )}
          <label>Finish by
            <input type="date" value={day} min={today} onChange={(e) => setDay(e.target.value)} />
          </label>
        </div>
        <div className="row duebar">
          <Button variant="primary" disabled={busy || !!problem} onClick={() => void save(day)}>{busy ? 'Saving...' : 'Set due date'}</Button>
          <Button disabled={busy || !courseId || !withDue || (kind === 'user' && !userId) || (kind === 'team' && !teamOf) || (kind === 'group' && !groupId)} onClick={() => void removeAll()}>Remove due date</Button>
          <span className="small muted">{problem && problem !== 'Pick a date' ? problem : reach ? `Applies to ${reach} ${reach === 1 ? 'person' : 'people'} now. People who join later get no date until you set one.` : kind === 'team' ? 'This team has no members yet.' : ''}</span>
        </div>
        {note && <p className={`small ${note.bad ? 'warnText' : 'muted'}`} role="status">{note.text}</p>}
      </section>

      <section className="stack" aria-labelledby="due-list">
        <div className="row spread">
          <h2 id="due-list" className="h3">{admin ? 'Every due date' : 'Due dates of your team'} {list.state === 'ok' && <span className="count">{list.data.due.length}</span>}</h2>
          <input className="duefind" type="search" placeholder="Search person or course" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search due dates" />
        </div>
        {overdueOnly && (
          <div className="admchips">
            <button type="button" className="admchip on" onClick={() => setQs({ show: null })} aria-label="Showing only overdue dates. Clear this filter">Overdue only: {rows.length} <Icon name="x" size={12} /></button>
          </div>
        )}
        {list.state === 'loading' ? <Skeleton className="adm-skel" lines={4} />
          : list.state === 'error' ? <LoadError error={list.error} onRetry={list.reload} />
          : rows.length === 0 ? <EmptyState title={list.data.due.length ? (overdueOnly ? 'Nothing is overdue.' : 'No due date matches this search.') : 'No due dates yet. Set one above.'} />
          : <DueTable rows={rows} today={today} removeOne={removeOne} />}
      </section>
    </div>
  );
}

/** Every due date, 15 rows per page with a Pager footer; Due and Status sit on the right, Remove is an icon button with a tooltip. */
function DueTable({ rows, today, removeOne }: { rows: DueRow[]; today: string; removeOne: (r: DueRow) => Promise<void> }) {
  const pg = useTablePage(rows, 15);
  return (
    <>
      <div className={`admtablewrap${pg.wrap}`}>
        <table className="admtable duetable">
          <colgroup><col className="c-person" /><col /><col className="c-day" /><col className="c-state" /><col className="c-act" /></colgroup>
          <thead><tr><th>Person</th><th>Course</th><th className="num">Due</th><th className="end">Status</th><th className="end"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody ref={pg.body}>
            {pg.rows.map((r) => {
              const l = dueLabel(r.due, today);
              const course = r.courseTitle;
              return (
                <tr key={r.userId + r.courseId} {...personRow(r.userId)}>
                  <td><b title={r.name}><PersonLink id={r.userId}>{r.name}</PersonLink></b><div className="small muted" title={r.email}>{r.email}</div></td>
                  <td data-label="Course"><span className="due-course" title={course}>{course}</span>{r.setBy && <div className="small muted">Set by {r.setBy}</div>}</td>
                  <td className="dueday num" data-label="Due">{longDay(r.due)}</td>
                  <td className="end" data-label="Status">{r.done ? <Badge tone="ok">Finished</Badge> : <Badge tone={l.tone}>{l.text}</Badge>}</td>
                  <td className="end" data-label="Actions"><IconButton icon="trash" label={`Remove the due date of ${course} for ${r.name}`} tone="danger" onClick={() => void removeOne(r)} /></td>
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
