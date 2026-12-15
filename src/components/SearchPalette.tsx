import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { loadCourseIndex, pagesFor, search, type Entry } from '../lib/search';
import { roleOf, useAuth } from '../lib/auth';
import { Icon } from '../ui/icons';
import { href } from '../lib/router';
import { showConcept } from '../ui';
import { CloseButton, Modal } from '../ui/Modal';
import { patchHash } from '../lib/hashQuery';

let open = false;
const subs = new Set<() => void>();
export const setSearchOpen = (v: boolean) => { open = v; subs.forEach((f) => f()); };
export const useSearchOpen = () => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => open);

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const modKey = isMac ? '⌘' : 'Ctrl';

const KIND_ICON: Record<string, string> = { Page: 'arrow', Course: 'award', Module: 'layers', Lesson: 'book', Concept: 'help', Exercise: 'play', Assignment: 'pencil', Resource: 'list', Person: 'users' };

export function SearchPalette() {
  const isOpen = useSearchOpen();
  const role = roleOf(useAuth().user);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Admins and managers also find people (everyone, or their direct reports) and jump to their profile.
  const [people, setPeople] = useState<{ id: string; name: string; email: string }[]>([]);
  useEffect(() => {
    if (!isOpen || (role !== 'admin' && role !== 'manager')) return;
    let live = true;
    fetch('/api/admin/cohort', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j) setPeople(j.learners ?? []); }).catch(() => undefined);
    return () => { live = false; };
  }, [isOpen, role]);
  const results: Entry[] = useMemo(() => {
    if (!isOpen) return [];
    if (!q.trim()) return pagesFor(role).map(([k, title, sub]) => ({ id: 'p' + k, kind: 'Page' as const, title, sub, text: '', go: k ? href(k) : '#/' }));
    const n = q.trim().toLowerCase();
    const found: Entry[] = people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(n)).slice(0, 5)
      .map((p) => ({ id: 'u' + p.id, kind: 'Person' as const, title: p.name, sub: `${p.email}, open the profile and journey`, text: '', go: patchHash(window.location.hash || '#/', { person: p.id }) }));
    return [...found, ...search(q, role)];
  }, [q, isOpen, role, loaded, people]);
  // Admin-made courses and their lessons, as far as this person may open them.
  useEffect(() => { if (isOpen) void loadCourseIndex().then(() => setLoaded((n) => n + 1)); }, [isOpen]);

  useEffect(() => { if (isOpen) { setQ(''); setI(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [isOpen]);
  useEffect(() => { setI(0); }, [q]);
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [i]);

  if (!isOpen) return null;
  const choose = (e: Entry | undefined) => {
    if (!e) return;
    setSearchOpen(false);
    if (e.concept) showConcept(e.concept);
    else if (e.go) window.location.hash = e.go;
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setI((x) => Math.min(x + 1, results.length - 1)); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
    else if (ev.key === 'Enter' && ev.target === inputRef.current) { ev.preventDefault(); choose(results[i]); } // Enter on Close or a result keeps its own click
  };

  return (
    <Modal open onClose={() => setSearchOpen(false)} label="Search the academy" kind="dialog" className="palette" onKeyDown={onKey}>
      <div className="phead">
        <input
          ref={inputRef} type="text" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Search courses, lessons, pages..." aria-label="Search"
          role="combobox" aria-expanded aria-controls="search-results" aria-activedescendant={results[i] ? 'sr-' + results[i].id : undefined}
        />
        <CloseButton onClick={() => setSearchOpen(false)} />
      </div>
      <div className="results" id="search-results" role="listbox" ref={listRef}>
        {results.length === 0 && <div className="empty">No matches for "{q}". Try a course name, a lesson topic or a page like "Insights".</div>}
        {!q.trim() && <div className="grp">Jump to</div>}
        {results.map((e, k) => (
          <button key={e.id} id={'sr-' + e.id} role="option" aria-selected={k === i} className={`res ${k === i ? 'on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => choose(e)}>
            <span className="ic" aria-hidden="true"><Icon name={KIND_ICON[e.kind] ?? 'arrow'} size={16} /></span>
            <span className="tx"><b>{e.title}</b><small>{e.sub}</small></span>
            <span className="badge">{e.kind}</span>
          </button>
        ))}
      </div>
      <div className="foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
  </Modal>
  );
}

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    [`${modKey} K  or  /`, 'Search everything'],
    ['G then H / C / R', 'Go to Home, Courses or Reviews'],
    ['C', 'Open your courses'],
    ['[', 'Collapse or expand the sidebar'],
    ['?', 'Show this help'],
    ['Esc', 'Close dialogs'],
  ];
  return (
    <Modal open onClose={onClose} label="Keyboard shortcuts" kind="dialog" className="palette help">
      <div className="row spread"><h3 style={{ margin: 0 }}>Keyboard shortcuts</h3><CloseButton onClick={onClose} /></div>
      <table style={{ marginTop: 10 }}><tbody>{rows.map(([k, d]) => <tr key={k}><td><kbd>{k}</kbd></td><td style={{ whiteSpace: 'normal', fontWeight: 400 }}>{d}</td></tr>)}</tbody></table>
    </Modal>
  );
}
