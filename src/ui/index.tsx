// Academy UI kit. Every page and block builds on these primitives only.
// This is the single adapter layer: replacing these with Focus UI components later is a one-folder change.
import { Fragment, forwardRef, useState, useSyncExternalStore, type ReactNode, type ButtonHTMLAttributes } from 'react';
import * as RTabs from '@radix-ui/react-tabs';
import { conceptMap } from '../content';
import { MEDIA_LINE, mediaSrc } from '../../shared/media';
import { parseYouTube } from '../../shared/youtube';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { Icon } from './icons';
import { CloseButton, Modal } from './Modal';

export { PagedList } from './PagedList';
export { Pager, usePaging } from './Pager';
export { Skeleton } from './Skeleton';
export { EmptyState } from './EmptyState';
export { LoadError } from './LoadError';
export { ResultCount } from './ResultCount';
export { StatCard } from './StatCard';
export { IconButton } from './IconButton';
export { SearchSelect } from './SearchSelect';

/** `loading` shows a spinner, keeps the width, and blocks clicks; the label stays for screen readers. It uses `aria-disabled`, not the native
 *  `disabled`, so a focused button that starts loading keeps focus (inside a Modal, focus would otherwise fall out to the page). */
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger'; size?: 'sm'; loading?: boolean }>(
  ({ variant, size, loading, className = '', disabled, onClick, ...p }, ref) => (
    <button
      ref={ref} {...p} disabled={disabled} aria-busy={loading || undefined} aria-disabled={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick} // no click, and no form submit, while loading
      className={`btn ${variant ?? ''} ${size ?? ''} ${loading ? 'loading' : ''} ${className}`}
    />
  ),
);

export function LinkButton({ href, variant, size, children }: { href: string; variant?: 'primary' | 'ghost'; size?: 'sm'; children: ReactNode }) {
  return <a href={href} className={`btn ${variant ?? ''} ${size ?? ''}`}>{children}</a>;
}

export function Card({ children, className = '', onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  if (onClick) return <button className={`card click ${className}`} onClick={onClick}>{children}</button>;
  return <div className={`card ${className}`}>{children}</div>;
}

export function Badge({ tone, children }: { tone?: 'ok' | 'accent' | 'warn' | 'bad' | 'info'; children: ReactNode }) {
  return <span className={`badge ${tone ?? ''}`}>{children}</span>;
}

export function Progress({ value, tone }: { value: number; tone?: 'ok' }) {
  return (
    <div className={`progress ${tone ?? ''}`} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      {value >= 1 && <i style={{ width: `${Math.min(100, value)}%` }} />}
    </div>
  );
}

export function Ring({ value, label }: { value: number; label?: string }) {
  return (
    <div className="ring" style={{ ['--p' as string]: value }} aria-label={`${value}% complete`}>
      <div><span>{value}%{label && <small className="muted" style={{ display: 'block', fontSize: '.75rem', fontWeight: 500 }}>{label}</small>}</span></div>
    </div>
  );
}

/** The way back, with a chevron. Use it for one parent page; use Crumbs for a trail. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className="backlink"><Icon name="chevronLeft" size={16} />{children}</a>;
}

/** A trail of pages. An item with an href is a link; the last item is the page you are on. */
export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="crumbs muted" aria-label="Breadcrumb">
      {items.map((it, i) => {
        const last = i === items.length - 1;
        return (
          <Fragment key={i}>
            {i > 0 && ' / '}
            {it.href && !last ? <a href={it.href}>{it.label}</a> : <span aria-current={last ? 'page' : undefined}>{it.label}</span>}
          </Fragment>
        );
      })}
    </nav>
  );
}

/** "Back to courses" -> "Courses": the old `back` prop becomes a one-item trail. */
const trailLabel = (label: string) => { const t = label.replace(/^back to\s+/i, ''); return t.charAt(0).toUpperCase() + t.slice(1); };

/** The top of a page. `trail` lists the ancestors (links, in order); the current page is the title, so it is not in the trail. Top-level pages have no trail.
 *  Below 640 px the trail shows only the last ancestor as a single "Parent" link. `back` is the old single link, kept as a one-item trail. */
export function PageHead({ kicker, title, back, trail, children, actions }: { kicker?: string; title: string; back?: { href: string; label: string }; trail?: { label: string; href?: string }[]; children?: ReactNode; actions?: ReactNode }) {
  // Home is the sidebar's first item, so it is never a trail item: a page that only led back to Home shows no trail.
  const items = (trail ?? (back ? [{ label: trailLabel(back.label), href: back.href }] : [])).filter((it) => it.label.toLowerCase() !== 'home');
  const up = [...items].reverse().find((it) => it.href);
  return (
    <div className="page-head">
      <div className="page-head-main">
        {items.length > 0 && (
          <nav className="trail" aria-label="Breadcrumb">
            <ol>{items.map((it, i) => <li key={i}>{it.href ? <a href={it.href}>{it.label}</a> : <span>{it.label}</span>}</li>)}</ol>
            {up && <a className="trail-up" href={up.href}><Icon name="chevronLeft" size={14} />{up.label}</a>}
          </nav>
        )}
        {kicker && <div className="kicker">{kicker}</div>}
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </div>
  );
}

export function Tabs({ tabs }: { tabs: { label: string; content: ReactNode }[] }) {
  const [i, setI] = useState(0);
  return (
    <RTabs.Root value={String(i)} onValueChange={(v) => setI(Number(v))}>
      <RTabs.List className="tabs" aria-label="Sections">
        {tabs.map((t, k) => <RTabs.Trigger key={t.label} value={String(k)} className={`tab ${k === i ? 'on' : ''}`}>{t.label}</RTabs.Trigger>)}
      </RTabs.List>
      {tabs.map((t, k) => <RTabs.Content key={t.label} value={String(k)} className="tabpanel">{t.content}</RTabs.Content>)}
    </RTabs.Root>
  );
}

export function CopyButton({ text, className = 'copy', label = 'Copy' }: { text: string; className?: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className={className}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1200); }).catch(() => undefined);
      }}
    >{ok ? 'Copied' : label}</button>
  );
}

export function CodeBox({ code, lang, title }: { code: string; lang?: string; title?: string }) {
  return (
    <div className="code">
      <div className="bar"><span>{title ?? lang ?? 'text'}</span><CopyButton text={code} /></div>
      <pre><code style={{ background: 'none', border: 0, padding: 0, fontSize: 'inherit' }}>{code}</code></pre>
    </div>
  );
}

/* ---------- click-to-learn concept drawer ---------- */
let openConcept: string | null = null;
const csubs = new Set<() => void>();
export const showConcept = (id: string | null) => { openConcept = id; csubs.forEach((f) => f()); };

export function ConceptDrawer() {
  const id = useSyncExternalStore((cb) => { csubs.add(cb); return () => { csubs.delete(cb); }; }, () => openConcept);
  if (!id) return null;
  const c = conceptMap[id];
  if (!c) return null;
  const sections: [string, string][] = [
    ['What it is', c.what], ['Why it matters', c.why], ['How it works', c.how],
    ['When to use it', c.when], ['Practical example', c.example], ['Common mistakes', c.mistakes],
  ];
  return (
    <Modal open onClose={() => showConcept(null)} label={c.name} kind="drawer" className="drawer">
      <div className="row spread">
        <span className="badge accent">{c.kind ?? 'concept'}</span>
        <CloseButton onClick={() => showConcept(null)} />
      </div>
      <h2 style={{ marginTop: 10 }}>{c.name}</h2>
      {sections.map(([l, t]) => (
        <div className="sec" key={l}><div className="lbl">{l}</div><Rich md={t} /></div>
      ))}
    </Modal>
  );
}

/* ---------- rich text renderer ---------- */
const TOKEN = /(\*\*[^*]+\*\*|\*[^\s*](?:[^*\n]*[^\s*])?\*|`[^`]+`|\[\[[^\]]+\]\]|\[[^\]\n]+\]\((?:https?:\/\/|#\/)[^)\s]+\))/g;
const LINK = /^\[([^\]\n]+)\]\(((?:https?:\/\/|#\/)[^)\s]+)\)$/;

function Inline({ s }: { s: string }) {
  const parts = s.split(TOKEN).filter((x) => x !== '');
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (p.length > 2 && p.startsWith('*') && p.endsWith('*') && !p.startsWith('**')) return <em key={i}>{p.slice(1, -1)}</em>;
        // [text](https://...) or [text](#/route). Only web and in-app links, so lesson text can never run script.
        const link = LINK.exec(p);
        if (link) return link[2]!.startsWith('#/')
          ? <a key={i} href={link[2]}>{link[1]}</a>
          : <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" title={link[1] === link[2] ? link[2] : undefined}>{link[1] === link[2] ? shortUrl(link[2]!) : link[1]}</a>;
        if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
        if (p.startsWith('[[') && p.endsWith(']]')) {
          const [id, label] = p.slice(2, -2).split('|');
          const c = conceptMap[id.trim()];
          const text = label ?? c?.name ?? id;
          if (!c) return <span key={i}>{text}</span>;
          return <button key={i} className="chip" onClick={() => showConcept(c.id)} title="Click to learn">{text}</button>;
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

/** A bare link shown as its text reads better short: site and path, cut at 48 characters. */
function shortUrl(u: string) {
  try {
    const x = new URL(u);
    const t = (x.hostname.replace(/^www\./, '') + decodeURIComponent(x.pathname + x.hash).replace(/\/$/, '')).replace(/^([^/]+)\/#!/, '$1/');
    return t.length > 48 ? `${t.slice(0, 47)}...` : t;
  } catch { return u; }
}

/** A table row in lesson text: | a | b |. A literal <br> in a cell is a line break there. */
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{0,}:?\s*\|?\s*$/;
/** Split on a pipe that is not escaped (\|) and not inside a `code span`; an escaped pipe is shown as a plain pipe. */
const cellsOf = (row: string) => row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|(?=(?:[^`]*`[^`]*`)*[^`]*$)/).map((c) => c.replace(/\\\|/g, '|').trim());
function Cell({ s }: { s: string }) {
  const parts = s.split(/<br\s*\/?>/i);
  return <>{parts.map((x, i) => <Fragment key={i}>{i > 0 && <br />}<Inline s={x.trim()} /></Fragment>)}</>;
}
function Table({ rows }: { rows: string[] }) {
  const head = rows.length > 1 && TABLE_RULE.test(rows[1]!) ? cellsOf(rows[0]!) : null;
  const body = (head ? rows.slice(2) : rows).filter((r) => !TABLE_RULE.test(r)).map(cellsOf);
  return (
    <div className="rich-table">
      <table>
        {head && <thead><tr>{head.map((c, i) => <th key={i} scope="col"><Cell s={c.replace(/\*\*/g, '')} /></th>)}</tr></thead>}
        <tbody>{body.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><Cell s={c} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** A list, nested by indent: two spaces per level. Each item is "- text" or "1. text". */
const LIST_ITEM = /^(\s*)(-|\d+\.)\s+(.*)$/;
const QUOTE = /^\s*>/;
const HRULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
type Item = { ordered: boolean; text: string; kids: Item[] };
const TASK = /^\[([ xX])\]\s+/;
function List({ lines }: { lines: string[] }) {
  const root: Item[] = [];
  const stack: { depth: number; items: Item[] }[] = [{ depth: -1, items: root }];
  for (const l of lines) {
    const m = LIST_ITEM.exec(l)!;
    const depth = Math.floor(m[1]!.replace(/	/g, '  ').length / 2);
    while (stack.length > 1 && stack[stack.length - 1]!.depth >= depth) stack.pop();
    const parentItems = stack[stack.length - 1]!.items;
    const it: Item = { ordered: m[2] !== '-', text: m[3]!, kids: [] };
    parentItems.push(it);
    stack.push({ depth, items: it.kids });
  }
  const render = (items: Item[], key: number): ReactNode => {
    // Consecutive items of one kind make one list; a change of kind starts a new one.
    const runs: Item[][] = [];
    for (const it of items) { const last = runs[runs.length - 1]; if (last && last[0]!.ordered === it.ordered) last.push(it); else runs.push([it]); }
    return runs.map((run, r) => {
      const lis = run.map((it, j) => {
        const task = TASK.exec(it.text);
        return (
          <li key={j} className={task ? 'rich-task' : undefined}>
            {task && <span className={`rich-check${task[1] !== ' ' ? ' on' : ''}`} role="img" aria-label={task[1] !== ' ' ? 'Done' : 'Not done'} />}
            <Inline s={task ? it.text.slice(task[0].length) : it.text} />{it.kids.length > 0 && render(it.kids, j)}
          </li>
        );
      });
      return run[0]!.ordered ? <ol key={`${key}-${r}`}>{lis}</ol> : <ul key={`${key}-${r}`}>{lis}</ul>;
    });
  };
  return <>{render(root, 0)}</>;
}

/** A PDF read in the lesson: an inline viewer, with Open in a new tab and Download beside it for browsers or phones that
 *  cannot show a PDF in a page. The viewer loads only when asked on small screens, so a long lesson stays light. */
function PdfView({ src, viewSrc, caption }: { src: string; viewSrc: string; caption?: string }) {
  const [show, setShow] = useState(() => typeof window === 'undefined' || window.innerWidth > 700);
  return (
    <figure className="rich-media rich-pdf">
      <div className="rich-pdf-bar">
        <span className="rich-pdf-name"><Icon name="book" size={16} />{caption || 'PDF document'}</span>
        <span className="rich-pdf-acts">
          <a className="btn sm" href={viewSrc} target="_blank" rel="noreferrer">Open in new tab</a>
          <a className="btn sm" href={src} target="_blank" rel="noreferrer" download>Download</a>
        </span>
      </div>
      {show ? <iframe className="rich-pdf-frame" src={viewSrc} title={caption || 'PDF document'} loading="lazy" /> : <button type="button" className="btn sm" onClick={() => setShow(true)}>Show the PDF here</button>}
    </figure>
  );
}

/** One media line of lesson text: a picture, a video or audio player, or a document to download. */
function Media({ line }: { line: string }) {
  const m = MEDIA_LINE.exec(line);
  if (!m) return null;
  const [, kind, label, ref] = m;
  const src = mediaSrc(ref!);
  const caption = label?.trim();
  // A YouTube link in a video line plays in the YouTube player (imported Zoho lessons keep their videos in place).
  if (kind === 'video' && ref!.startsWith('https://') && parseYouTube(ref!)) return <YouTubePlayer url={ref!} title={caption || 'Video'} />;
  if (kind === 'video') return <figure className="rich-media"><video controls preload="metadata" playsInline src={src} aria-label={caption || 'Video'} />{caption && <figcaption>{caption}</figcaption>}</figure>;
  if (kind === 'audio') return <figure className="rich-media rich-audio">{caption && <figcaption>{caption}</figcaption>}<audio controls preload="metadata" src={src} aria-label={caption || 'Audio'} /></figure>;
  if (kind === 'pdf') return <PdfView src={src} viewSrc={ref!.startsWith('media:') ? `${src}?view=1` : src} caption={caption} />;
  if (kind === 'file') return <p><a className="rich-file" href={src} target="_blank" rel="noreferrer"><Icon name="book" size={18} /><span>{caption || 'Download the file'}</span><small>Download</small></a></p>;
  return <figure className="rich-media"><img src={src} alt={caption || ''} loading="lazy" decoding="async" />{caption && <figcaption>{caption}</figcaption>}</figure>;
}

export function Rich({ md }: { md: string }) {
  const out: ReactNode[] = [];
  // Fenced code blocks (``` on its own line) are kept whole; the text around them is read as below.
  const parts = md.trim().split(/^```[^\n]*$/m);
  if (parts.length > 2) {
    return (
      <div className="rich">
        {parts.map((seg, i) => (i % 2 === 1 && i < parts.length - 1
          ? <pre key={i} className="rich-code"><code>{seg.replace(/^\n|\n$/g, '')}</code></pre>
          : seg.trim() && <Rich key={i} md={i % 2 === 1 ? '```' + seg : seg} />))}
      </div>
    );
  }
  for (const para of md.trim().split(/\n\s*\n/)) {
    const lines = para.split('\n');
    let k = 0;
    const heading = /^#{1,4}\s+/;
    const kindOf = (l: string) => (MEDIA_LINE.test(l.trim()) ? 'm' : HRULE.test(l) ? 'hr' : QUOTE.test(l) ? 'q' : heading.test(l) ? 'h' : TABLE_ROW.test(l) ? 't' : LIST_ITEM.test(l) ? 'list' : 'p');
    while (k < lines.length) {
      const kind = kindOf(lines[k]);
      if (kind === 'm') {
        out.push(<Media key={out.length} line={lines[k++].trim()} />);
        continue;
      }
      if (kind === 'hr') { out.push(<hr key={out.length} className="rich-hr" />); k++; continue; }
      if (kind === 'h') {
        // Markdown style heading inside lesson text, for example "## What an LLM really is"
        const level = (/^#+/.exec(lines[k]) as RegExpExecArray)[0].length;
        const text = lines[k++].replace(heading, '');
        out.push(level >= 3 ? <h4 key={out.length} className="rich-h"><Inline s={text} /></h4> : <h3 key={out.length} className={`rich-h l${level}`}><Inline s={text} /></h3>);
        continue;
      }
      const grp: string[] = [];
      while (k < lines.length && kindOf(lines[k]) === kind) grp.push(lines[k++]);
      const key = out.length;
      // In a paragraph, a line ending in two spaces, or a line that is only a bold label, keeps its line break; other lines run on.
      if (kind === 'p') out.push(<p key={key}>{grp.map((l, j) => <Fragment key={j}>{j > 0 && (/\s{2}$/.test(grp[j - 1]!) || /^\*\*[^*]+\*\*:?\s*$/.test(grp[j - 1]!) ? <br /> : ' ')}<Inline s={l.trim()} /></Fragment>)}</p>);
      else if (kind === 't') out.push(<Table key={key} rows={grp} />);
      // A quote: the lines without their ">" are read again as text, so a heading, a list or a table can sit inside the box.
      else if (kind === 'q') out.push(<blockquote key={key} className="rich-quote"><Rich md={grp.map((l) => l.replace(/^\s*>\s?/, '')).join('\n')} /></blockquote>);
      else out.push(<List key={key} lines={grp} />);
    }
  }
  return <div className="rich">{out}</div>;
}
