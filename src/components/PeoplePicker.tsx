// A searchable list of people to tick, used to assign a course and to fill a group.
import { useState } from 'react';
import { Badge } from '../ui';

export interface PickPerson { id: string; name: string; email: string; role: 'admin' | 'manager' | 'learner'; managerId: string | null; disabled: boolean }

export function PeoplePicker({ people, exclude, picked, onChange, loading, label = 'Search people' }: {
  people: PickPerson[]; exclude: Set<string>; picked: Set<string>; onChange: (next: Set<string>) => void; loading?: boolean; label?: string;
}) {
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const matches = people.filter((p) => !p.disabled && !exclude.has(p.id) && (!q || `${p.name} ${p.email}`.toLowerCase().includes(q)));
  const choices = matches.slice(0, 50);
  const capped = matches.length > choices.length;
  const toggle = (id: string) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); onChange(n); };
  const allShown = choices.length > 0 && choices.every((p) => picked.has(p.id));
  const tickAll = () => { const n = new Set(picked); for (const p of choices) { if (allShown) n.delete(p.id); else n.add(p.id); } onChange(n); };
  return (
    <div className="asg-pick">
      <div className="row asg-findrow">
        <input className="duefind" type="search" placeholder="Search people by name or email" value={find} onChange={(e) => setFind(e.target.value)} aria-label={label} />
        {choices.length > 1 && <button type="button" className="admlink" onClick={tickAll}>{allShown ? 'Untick these' : capped ? `Tick these ${choices.length}` : `Tick all ${choices.length}`}</button>}
        {picked.size > 0 && <span className="small muted">{picked.size} picked</span>}
      </div>
      {loading ? <p className="muted small">Loading people...</p>
        : choices.length === 0 ? <p className="muted small">{q ? 'Nobody matches this search, or they are already added.' : 'Everyone is already added.'}</p>
        : (
          <>
          {capped && <p className="muted small">Showing the first {choices.length} of {matches.length}. Search to narrow the list.</p>}
          <ul className="asg-list" aria-label="People">
            {choices.map((p) => (
              <li key={p.id}>
                <label className={picked.has(p.id) ? 'on' : ''}>
                  <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                  <span className="asg-who"><b>{p.name}</b><span className="small muted">{p.email}</span></span>
                  {p.role !== 'learner' && <Badge>{p.role === 'admin' ? 'Admin' : 'Manager'}</Badge>}
                </label>
              </li>
            ))}
          </ul>
          </>
        )}
    </div>
  );
}
