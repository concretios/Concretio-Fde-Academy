// Turns the HTML of a Zoho Learn text block into the lesson text the academy shows (see Rich in src/ui/index.tsx):
// paragraphs, "## " headings, "- " and "1. " lists, **bold** and [links](https://...). Styling (fonts, sizes,
// colours) is dropped on purpose. Pictures are returned separately, because they must be copied to storage first.

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '-', mdash: '-', hellip: '...', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', bull: '-', middot: '-', copy: '(c)', reg: '(R)', trade: '(TM)' };
export const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
  .replace(/[​-‍﻿]/g, '')
  .replace(/[–—]/g, '-');

type Block = { kind: 'p' | 'li' | 'h' | 'img'; text: string };
const BLOCK_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'table', 'tbody', 'thead', 'tr', 'hr', 'blockquote', 'pre']);

export function htmlToLesson(html: string): { text: string; images: string[] } {
  const blocks: Block[] = [];
  const images: string[] = [];
  const lists: ('ul' | 'ol')[] = [];
  const counters: number[] = [];
  let buf = '';
  let heading = 0;
  let liOpen = false, liEmitted = false;
  let cells = 0;
  const links: { at: number; href: string }[] = [];

  const flush = () => {
    const t = buf.replace(/\s+/g, ' ').trim()
      .replace(/\*\*\s*\*\*/g, '')             // empty bold
      .replace(/\*\*\s+([^*]+?)\s*\*\*/g, ' **$1** ').replace(/\s+/g, ' ').trim();
    buf = '';
    if (t.replace(/\*|\|/g, '').trim() === '') return;
    if (heading) { blocks.push({ kind: 'h', text: `${heading <= 2 ? '##' : '###'} ${t.replace(/\*\*/g, '')}` }); return; }
    if (liOpen) {
      if (liEmitted) { const last = blocks[blocks.length - 1]!; last.text += ` ${t}`; return; }
      liEmitted = true;
      const ordered = lists[lists.length - 1] === 'ol';
      const n = ordered ? ++counters[counters.length - 1]! : 0;
      blocks.push({ kind: 'li', text: `${ordered ? `${n}.` : '-'} ${t}` });
      return;
    }
    blocks.push({ kind: 'p', text: t });
  };

  for (const m of html.matchAll(/<!--[\s\S]*?-->|<\/?([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g)) {
    const [whole, tagName, attrs = '', text] = m;
    if (text !== undefined) { buf += decode(text); continue; }
    if (!tagName) continue;
    const tag = tagName.toLowerCase();
    const closing = whole.startsWith('</');
    if (tag === 'br') { flush(); continue; }
    if (tag === 'img' && !closing) {
      const src = /src\s*=\s*"([^"]+)"/i.exec(attrs)?.[1];
      if (src) { flush(); images.push(decode(src)); blocks.push({ kind: 'img', text: `\u0000img${images.length - 1}` }); }
      continue;
    }
    if (tag === 'strong' || tag === 'b') { buf += '**'; continue; }
    if (tag === 'a') {
      if (!closing) { const href = decode(/href\s*=\s*"([^"]+)"/i.exec(attrs)?.[1] ?? ''); links.push({ at: buf.length, href }); }
      else {
        const l = links.pop();
        if (l && /^https?:\/\//.test(l.href)) {
          const label = buf.slice(l.at).replace(/\*\*/g, '').replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
          buf = buf.slice(0, l.at) + (label ? ` [${label}](${l.href.replace(/[()\s]/g, encodeURIComponent)}) ` : ` ${l.href} `);
        }
      }
      continue;
    }
    if (tag === 'td' || tag === 'th') { if (!closing && cells++ > 0) buf += ' | '; continue; }
    if (!BLOCK_TAGS.has(tag)) continue; // span, u, em, font, colgroup ...: text only
    flush();
    if (tag === 'ul' || tag === 'ol') { if (closing) { lists.pop(); counters.pop(); } else { lists.push(tag); counters.push(0); } continue; }
    if (tag === 'li') { liOpen = !closing; liEmitted = false; continue; }
    if (/^h[1-6]$/.test(tag)) { heading = closing ? 0 : Number(tag[1]); continue; }
    if (tag === 'tr') { cells = 0; continue; }
  }
  flush();

  // Consecutive list items stay together; everything else is its own paragraph.
  let out = '';
  blocks.forEach((b, i) => { out += i === 0 ? b.text : (b.kind === 'li' && blocks[i - 1]!.kind === 'li' ? '\n' : '\n\n') + b.text; });
  return { text: out, images };
}
