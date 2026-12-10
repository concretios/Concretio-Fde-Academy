// A single-select dropdown with a search box, for lists of people. Drop-in for a native <select>: same values, same onChange(value).
// The popover portals to body with fixed positioning, so table wrappers and modal scroll areas never clip it, and it sits above a Modal.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import '../styles/search-select.css';

export interface SearchOption { value: string; label: string; /** Second line, also searched: an email address. */ hint?: string }

interface Props {
  value: string;
  onChange: (value: string) => void;
  options: SearchOption[];
  /** Shown when `value` matches no option. */
  placeholder?: string;
  'aria-label': string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

const MAX_H = 320;
const MIN_W = 240;
const GAP = 4;
const EDGE = 8;
// DESIGN.md: --z-popover (70) is below --z-modal (250), and a Modal dialog panel reaches --z-modal + 20. These sit above both and below --z-toast.
const Z_POP = 'calc(var(--z-modal) + 40)';
const Z_BACK = 'calc(var(--z-modal) + 39)';

/** Every typed word must appear in the label or hint, in any order. */
const matches = (o: SearchOption, terms: string[]) => { const hay = `${o.label} ${o.hint ?? ''}`.toLowerCase(); return terms.every((t) => hay.includes(t)); };

export function SearchSelect({ value, onChange, options, placeholder = '', 'aria-label': ariaLabel, disabled, className = '', id }: Props) {
  const uid = useId();
  const listId = `${uid}-list`;
  const trigger = useRef<HTMLButtonElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<CSSProperties>({});

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  // The empty option ("No manager", "Pick a person") stays first and selectable while the search is blank, and is dropped once someone types.
  const shown = useMemo(() => (terms.length ? options.filter((o) => o.value !== '' && matches(o, terms)) : options), [options, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = options.find((o) => o.value === value);

  const place = () => {
    const t = trigger.current;
    if (!t) return;
    const r = t.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    if (r.bottom < 0 || r.top > vh) { setOpen(false); return; } // the trigger scrolled out of sight
    const width = Math.min(Math.max(r.width, MIN_W), vw - EDGE * 2);
    const left = Math.min(Math.max(r.left, EDGE), vw - width - EDGE);
    const below = vh - r.bottom - GAP - EDGE, above = r.top - GAP - EDGE;
    const up = below < 220 && above > below; // flip when the room below is tight and above is roomier
    setBox(up ? { left, width, bottom: vh - r.top + GAP, maxHeight: Math.min(MAX_H, above) } : { left, width, top: r.bottom + GAP, maxHeight: Math.min(MAX_H, below) });
  };

  const show = (first = '') => {
    if (disabled) return;
    setQ(first);
    setOpen(true);
  };
  const close = (refocus = true) => { setOpen(false); if (refocus) trigger.current?.focus({ preventScroll: true }); };
  const pick = (o: SearchOption) => { onChange(o.value); close(); };

  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // Start on the chosen option when there is one and the search is blank, else on the first match.
  useEffect(() => {
    if (!open) return;
    const at = terms.length ? -1 : shown.findIndex((o) => o.value === value);
    setActive(at >= 0 ? at : 0);
  }, [open, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { find.current?.focus({ preventScroll: true }); const n = find.current?.value.length ?? 0; find.current?.setSelectionRange(n, n); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const onScroll = (e: Event) => { if (!list.current?.parentElement?.contains(e.target as Node)) setOpen(false); }; // scrolling the list itself is fine
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', place); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active, open]);

  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(); }
    else if (e.key.length === 1 && e.key !== ' ') { e.preventDefault(); e.stopPropagation(); show(e.key); } // typing on the closed button opens it and starts the search
  };

  const onFindKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') { close(); return; } // focus is on the trigger now, so Tab carries on from there (and a Modal's trap sees a control inside it)
    e.stopPropagation(); // Esc must close only this popover, and page shortcuts stay quiet while typing
    const n = shown.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, n - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(Math.max(n - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) pick(shown[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  };

  return (
    <>
      <button
        ref={trigger} id={id} type="button" role="combobox" disabled={disabled}
        className={`ss-trigger ${className}`}
        aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : show())} onKeyDown={onTriggerKey}
      >
        <span className="ss-val">{selected ? selected.label : placeholder}</span>
        <Icon name="chevronDown" size={16} />
      </button>
      {open && createPortal(
        <>
          <div className="ss-back" style={{ zIndex: Z_BACK }} onClick={() => close()} />
          <div className="ss-pop" style={{ ...box, zIndex: Z_POP }} onKeyDown={onFindKey}>
            <div className="ss-findrow">
              <Icon name="search" size={16} />
              <input
                ref={find} type="text" className="ss-find" placeholder="Type a name or email" value={q} onChange={(e) => setQ(e.target.value)}
                role="combobox" aria-label={`Search: ${ariaLabel}`} aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
                aria-activedescendant={shown[active] ? `${uid}-o${active}` : undefined} autoComplete="off" spellCheck={false}
              />
            </div>
            <ul ref={list} id={listId} role="listbox" aria-label={ariaLabel} className="ss-list">
              {shown.map((o, i) => (
                <li
                  key={o.value} id={`${uid}-o${i}`} role="option" aria-selected={o.value === value} className={`ss-opt${i === active ? ' on' : ''}`}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)} onMouseMove={() => i !== active && setActive(i)}
                >
                  <span className="ss-who"><b>{o.label}</b>{o.hint && <span>{o.hint}</span>}</span>
                  {o.value === value && <Icon name="check" size={16} />}
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p className="ss-none" role="status">No matches</p>}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
