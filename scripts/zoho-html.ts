// Turns the HTML of a Zoho Learn text block into the lesson text the academy shows (see Rich in src/ui/index.tsx):
// paragraphs (a line ending in two spaces keeps its break), "## " and "### " headings, nested "- " and "1. " lists,
// | tables |, **bold** and [links](https://...). Styling (fonts, sizes, colours) is dropped on purpose. Pictures
// are returned separately, because they must be copied to storage first.

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '-', mdash: '-', hellip: '...', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', bull: '-', middot: '-', copy: '(c)', reg: '(R)', trade: '(TM)' };
export const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
  .replace(/[​-‍﻿]/g, '')
  .replace(/[–—]/g, '-');

const OPEN = '\u0001', CLOSE = '\u0002'; // bold markers while a line is being built

/**
 * Makes the bold of one line well formed. Zoho often opens bold on one line and closes it after a line break, which
 * would leave stray ** marks; here bold is closed at the end of the line and reopened on the next (carry).
 */
function boldLine(raw: string, carry: number): { text: string; carry: number } {
  let depth = carry, out = depth > 0 ? '\u0003' : '';
  for (const ch of raw) {
    if (ch === OPEN) { if (depth++ === 0) out += '\u0003'; }
    else if (ch === CLOSE) { if (depth > 0 && --depth === 0) out += '\u0004'; }
    else out += ch;
  }
  if (depth > 0) out += '\u0004';
  const text = out.replace(/\s+/g, ' ')
    .replace(/\u0003(\s*)/g, '$1\u0003').replace(/(\s*)\u0004/g, '\u0004$1') // spaces go outside the bold
    .replace(/\u0004\u0003/g, '')                                             // **a****b** is **ab**
    .replace(/\u0003\u0004/g, '')                                             // empty bold
    .replace(/[\u0003\u0004]/g, '**')
    .replace(/\*\*([^*]+?)\*\*/g, (m, inner: string) => (/[\w\d]/.test(inner) ? m : inner)) // bold punctuation only
    .trim();
  return { text, carry: depth };
}

type Block = { kind: 'p' | 'li' | 'h' | 'img' | 'table'; text: string };
const BLOCKS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'ul', 'ol', 'table', 'tbody', 'thead', 'tr', 'td', 'th', 'hr', 'blockquote', 'pre', 'section', 'article']);

export function htmlToLesson(html: string): { text: string; images: string[] } {
  const blocks: Block[] = [];
  const images: string[] = [];
  const lists: { ordered: boolean; n: number }[] = [];
  let buf = '';          // the line being built
  let lines: string[] = []; // finished lines of the current paragraph or list item
  let carry = 0;         // bold left open at the end of the previous line
  let heading = 0;
  let item: { depth: number; marker: string } | null = null;
  let table: string[][] | null = null, row: string[] | null = null, cell: string | null = null;
  const sawText: boolean[] = []; // per open block: did it hold any text? An empty one is a blank line in Zoho
  const links: { at: number; href: string }[] = [];

  const endLine = () => {
    const b = boldLine(buf, carry);
    buf = ''; carry = b.carry;
    if (b.text.replace(/\*/g, '').trim()) lines.push(b.text);
  };
  const endBlock = () => {
    endLine();
    carry = 0;
    if (!lines.length) return;
    if (item) { blocks.push({ kind: 'li', text: `${'  '.repeat(item.depth)}${item.marker} ${lines.join(' ')}` }); lines = []; item.marker = item.marker === '-' ? '-' : item.marker; return; }
    if (heading) { blocks.push({ kind: 'h', text: `${heading <= 2 ? '##' : '###'} ${lines.join(' ').replace(/\*\*/g, '')}` }); lines = []; return; }
    // A short paragraph that is all bold is a heading in Zoho's style ("**Learning Objective:**").
    if (lines.length === 1 && /^\*\*[^*]{2,80}\*\*$/.test(lines[0]!)) { blocks.push({ kind: 'h', text: `### ${lines[0]!.slice(2, -2).replace(/:\s*$/, '')}` }); lines = []; return; }
    blocks.push({ kind: 'p', text: lines.join('  \n') });
    lines = [];
  };
  const write = (s: string) => { if (cell !== null) cell += s; else buf += s; };
  const at = () => (cell !== null ? cell.length : buf.length);

  for (const m of html.matchAll(/<!--[\s\S]*?-->|<\/?([a-zA-Z0-9]+)([^>]*)>|([^<]+)/g)) {
    const [whole, tagName, attrs = '', text] = m;
    if (text !== undefined) {
      const t = decode(text);
      if (t.trim()) sawText.fill(true);
      write(t);
      continue;
    }
    if (!tagName) continue;
    const tag = tagName.toLowerCase();
    const closing = whole.startsWith('</');
    if (tag === 'strong' || tag === 'b') { write(closing ? CLOSE : OPEN); continue; }
    if (tag === 'a') {
      if (!closing) { links.push({ at: at(), href: decode(/href\s*=\s*"([^"]+)"/i.exec(attrs)?.[1] ?? '') }); continue; }
      const l = links.pop();
      if (!l || !/^https?:\/\//.test(l.href)) continue;
      const src = cell !== null ? cell : buf;
      const label = src.slice(l.at).replace(/[\u0001\u0002*[\]|]/g, '').replace(/\s+/g, ' ').trim();
      const href = l.href.replace(/[()\s]/g, encodeURIComponent);
      // Zoho sometimes keeps only the tail of an address as the link text ("com/landing/2step"). Such a cut-off
      // address (part of the link, or a short piece then two or more path parts) is shown as the full address.
      const cut = /^\S+$/.test(label) && !/^https?:\/\//.test(label) && (l.href.includes(label) && label.includes('/') || /^[a-z]{1,4}\/[\w.-]+\/\S+$/i.test(label));
      const shown = cut ? l.href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : label;
      const md = shown && shown !== l.href ? ` [${shown}](${href}) ` : ` [${href}](${href}) `;
      if (cell !== null) cell = cell.slice(0, l.at) + md; else buf = buf.slice(0, l.at) + md;
      continue;
    }
    if (tag === 'img' && !closing) {
      const src = /src\s*=\s*"([^"]+)"/i.exec(attrs)?.[1];
      if (src) { if (cell === null) endBlock(); images.push(decode(src)); if (cell === null) blocks.push({ kind: 'img', text: `\u0000img${images.length - 1}` }); }
      continue;
    }

    // Inside a table cell every block or line break is a break within the cell.
    if (table) {
      if (tag === 'tr') { if (!closing) row = []; else if (row) { if (row.some((c) => c)) table.push(row); row = null; } continue; }
      if (tag === 'td' || tag === 'th') {
        if (!closing) cell = '';
        else if (cell !== null && row) {
          const parts = cell.split('<br>').map((x) => boldLine(x, 0).text).filter(Boolean);
          row.push(parts.join('<br>').replace(/\|/g, '/'));
          cell = null;
        }
        continue;
      }
      if (tag === 'table' && closing) {
        const t = table; table = null;
        if (t.length) {
          const cols = Math.max(...t.map((r) => r.length));
          const fill = (r: string[]) => `| ${[...r, ...Array(cols - r.length).fill('')].join(' | ')} |`;
          blocks.push({ kind: 'table', text: [fill(t[0]!.map((c) => c.replace(/\*\*/g, ''))), `|${' --- |'.repeat(cols)}`, ...t.slice(1).map(fill)].join('\n') });
        }
        continue;
      }
      if (cell !== null && (tag === 'br' || BLOCKS.has(tag)) && cell && !cell.endsWith('<br>')) cell += '<br>';
      continue;
    }
    if (tag === 'table' && !closing) { endBlock(); table = []; continue; }

    if (tag === 'br') { endLine(); continue; }
    if (!BLOCKS.has(tag)) continue; // span, u, em, font, colgroup ...: text only

    if (tag === 'ul' || tag === 'ol') {
      endBlock();
      if (closing) lists.pop(); else lists.push({ ordered: tag === 'ol', n: 0 });
      continue;
    }
    if (tag === 'li') {
      endBlock();
      if (closing) { item = null; continue; }
      const l = lists[lists.length - 1] ?? { ordered: false, n: 0 };
      l.n++;
      item = { depth: Math.max(0, lists.length - 1), marker: l.ordered ? `${l.n}.` : '-' };
      continue;
    }
    if (/^h[1-6]$/.test(tag)) { endBlock(); heading = closing ? 0 : Number(tag[1]); continue; }

    // p, div and the like. Inside a list item they only break the line. Zoho writes one div per line, so a div
    // ends a line; a p, or a div with nothing in it (a blank line), ends the paragraph.
    if (!closing) { if (!item) endLine(); sawText.push(false); continue; }
    const hadText = sawText.pop() ?? true;
    if (item) { endLine(); continue; }
    if (tag === 'p' || tag === 'hr' || !hadText) endBlock(); else endLine();
  }
  endBlock();

  // Consecutive list items stay together; everything else is its own block.
  let out = '';
  blocks.forEach((b, i) => { out += i === 0 ? b.text : (b.kind === 'li' && blocks[i - 1]!.kind === 'li' ? '\n' : '\n\n') + b.text; });
  return { text: out, images };
}
