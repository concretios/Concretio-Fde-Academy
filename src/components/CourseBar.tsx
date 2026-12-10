// The FDE Program's own navigation, at the top of its pages. It replaces the dozen links, the Continue button,
// the tree and the progress bar that used to expand inside the sidebar: the main menu stays the same everywhere,
// and the course carries its own bar. Six main pages as tabs; everything else under More.
import { useEffect, useRef, useState } from 'react';
import { href } from '../lib/router';
import { useScrollLock } from '../lib/dialog';
import { PAGES } from '../lib/search';
import { nextAction, overall } from '../lib/stats';
import { streak, useProgress } from '../lib/store';
import { Icon } from '../ui/icons';
import { TreeButton } from './Tree';

const TABS: [string, string][] = [['fde', 'Overview'], ['path', 'Path'], ['playground', 'Practice'], ['knowledge', 'Quizzes'], ['assignments', 'Assignments'], ['final', 'Final']];
// Pages that belong to a tab: a lesson sits on the Path, a certificate with the Final.
const TAB_OF: Record<string, string> = { lesson: 'path', certificate: 'final' };
const labelOf = (k: string) => PAGES.find((p) => p[0] === k)?.[1] ?? k;

export function CourseBar({ active }: { active: string }) {
  const p = useProgress();
  const o = overall(p);
  const st = streak(p.days);
  const next = nextAction(p);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const tab = TAB_OF[active] ?? active;
  const started = !!p.track || Object.keys(p.lessonsViewed).length > 0 || o.done > 0;
  const sf = !!p.profile.sf || p.profile.all;
  const more = [
    !started && 'start', 'journey', 'resources', 'glossary', 'progress', sf && 'salesforce', sf && 'wall', 'tiers', 'setup',
  ].filter((k): k is string => !!k);
  const inMore = more.includes(tab);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  useScrollLock(open); // the page behind the open menu does not scroll
  useEffect(() => setOpen(false), [active]);
  // Keep the current tab in view on narrow screens, where the tabs scroll sideways.
  const strip = useRef<HTMLElement>(null);
  // Sideways only: scrollIntoView would also scroll the page, undoing the restored position after a reload.
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip.current || !el) return;
    const c = strip.current.getBoundingClientRect(), d = el.getBoundingClientRect();
    if (d.left < c.left) strip.current.scrollLeft -= c.left - d.left; else if (d.right > c.right) strip.current.scrollLeft += d.right - c.right;
  }, [tab]);

  return (
    <div className="coursebar">
      <div className="cb-top">
        <a className="cb-id" href="#/fde" title="FDE Program overview">
          <span className="cb-icon" aria-hidden="true"><Icon name="award" size={18} /></span>
          <span className="cb-name"><b>FDE Program</b><small>{o.pct}% complete{st.current ? `, ${st.current} day streak` : ''}</small></span>
        </a>
        <span className="cb-bar" aria-hidden="true"><i style={{ width: `${o.pct}%` }} /></span>
        <div className="cb-actions">
          <TreeButton />
          {/* The overview has its own big next step, so the bar does not repeat it there. */}
          {tab !== 'fde' && (
            <a className="btn primary sm cb-next" href={next.href} title={`${next.label}. ${next.why}`}>
              <span className="cb-next-verb">{next.verb}</span><span className="cb-next-target">{next.target}</span><Icon name="arrow" size={15} />
            </a>
          )}
        </div>
      </div>
      <div className="cb-tabs">
        <nav className="cb-scroll" aria-label="FDE Program pages" ref={strip}>
          {TABS.map(([k, label]) => (
            <a key={k} href={href(k)} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <div className="cb-more" ref={box}>
          <button type="button" className={inMore ? 'on' : ''} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
            {inMore ? labelOf(tab) : 'More'}<Icon name="chevronDown" size={15} />
          </button>
          {open && (
            <div className="cb-menu" role="menu">
              {more.map((k) => (
                <a key={k} role="menuitem" href={href(k)} className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined}>
                  <b>{labelOf(k)}</b><small>{PAGES.find((x) => x[0] === k)?.[2]}</small>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
