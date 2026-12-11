// WCAG contrast of the colour tokens in src/styles.css, for both themes.
// Reads the two token blocks (`:root` and `:root[data-theme='dark']`), resolves var(--x) references, composites
// translucent colours over the surface they sit on, and checks each text pair against 4.5:1 (3:1 for UI parts).
// Exits 1 if any pair fails or a token is missing. Run: npm run test:contrast
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// A block's declarations as a name -> value map. `[^}]*` is safe: token blocks contain no nested braces.
function block(selector: RegExp): Record<string, string> {
  const m = css.match(selector);
  if (!m) throw new Error(`token block not found: ${selector}`);
  const out: Record<string, string> = {};
  for (const d of m[1].split(';')) {
    const i = d.indexOf(':');
    if (i > 0 && d.trim().startsWith('--')) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return out;
}

const light = block(/(?:^|\n):root\s*\{([^}]*)\}/);
const dark = { ...light, ...block(/:root\[data-theme='dark'\]\s*\{([^}]*)\}/) }; // dark inherits what it does not override

type RGBA = [number, number, number, number];

function parse(value: string | undefined, tokens: Record<string, string>, depth = 0): RGBA | null {
  const v = (value ?? '').trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return depth > 8 || !(ref[1] in tokens) ? null : parse(tokens[ref[1]], tokens, depth + 1);
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1) as RGBA;
  }
  m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  return null;
}

const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
const lum = ([r, g, b]: RGBA) => {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a: RGBA, b: RGBA) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, minimum ratio, what it is]. 4.5 for text, 3 for large text and UI parts.
const T = 4.5, UI = 3;
const pairs: [string, string, number, string][] = [
  ['--text', '--bg', T, 'body text on the page'],
  ['--text', '--surface', T, 'body text on cards'],
  ['--muted', '--surface', T, 'secondary text on cards'],
  ['--muted', '--bg', T, 'secondary text on the page'],
  ['--accent-ink', '--surface', T, 'accent-ink text on white'],
  ['--accent-ink', '--accent-soft', T, 'accent-ink text on a selected chip / page pill'],
  ['--accent-text', '--accent', T, 'white text on a blue primary button'],
  ['--on-bad', '--bad', T, 'text on a danger button'],
  ['--side-text', '--side-bg', T, 'sidebar links'],
  ['--side-muted', '--side-bg', T, 'sidebar group labels'],
  ['--side-strong', '--side-bg', T, 'sidebar hover/emphasis text'],
  ['--side-accent', '--side-bg', T, 'sidebar product label'],
  ['--side-ok', '--side-bg', UI, 'sidebar done tick'],
  ['--side-active-text', '--side-active-bg', T, 'sidebar active link'],
  ['--ok', '--ok-soft', T, 'status ok'],
  ['--bad', '--bad-soft', T, 'status bad'],
  ['--warn', '--warn-soft', T, 'status warn'],
  ['--info', '--info-soft', T, 'status info'],
  ['--focus-ring', '--surface', UI, 'focus ring on cards'],
  ['--focus-ring', '--bg', UI, 'focus ring on the page'],
  ['--side-accent', '--side-bg', UI, 'focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)'],
  // Colour and depth pass (Task 4c)
  ['--link', '--surface', T, 'links on cards'],
  ['--link', '--bg', T, 'links on the page'],
  ['--link', '--surface2', T, 'panel header links ("Full log")'],
  ['--link-hover', '--surface', T, 'hovered link on cards'],
  ['--text-2', '--surface2', T, 'table header text'],
  ['--muted', '--surface2', T, 'muted text on panel headers and hover rows'],
  ['--muted', '--surface3', T, 'count chip / muted text on the track tone'],
  ['--info', '--info-soft', T, 'blue chip (info)'],
  ['--ok', '--ok-soft', T, 'green chip (ok)'],
  ['--warn', '--warn-soft', T, 'amber chip (warn)'],
  ['--navy-ink', '--navy-soft', T, 'navy chip'],
  ['--hero-text', '--hero-from', T, 'white title on the hero band (start)'],
  ['--hero-text', '--hero-to', T, 'white title on the hero band (end)'],
  ['--hero-muted', '--hero-from', T, 'hero subtitle (start)'],
  ['--hero-muted', '--hero-to', T, 'hero subtitle (end)'],
  ['--accent-text', '--accent', T, 'hero pill (white on blue)'],
  ['--muted', '--disabled-bg', T, 'disabled button label'],
  ['--btn-line', '--surface', UI, 'secondary button border on cards'],
  ['--btn-line', '--bg', UI, 'secondary button border on the page'],
  ['--side-active-text', '--side-active-bg', T, 'active sidebar label on the 14% blue wash'],
  ['--side-strong', '--side-active-bg', T, 'sidebar group heading when it holds the active page'],
  // Blue accent (Task 5 step 0)
  ['--accent-text', '--accent-hover', T, 'white text on a hovered primary button'],
  ['--accent-ink', '--bg', T, 'accent-ink text on the page'],
  ['--accent', '--surface', UI, 'accent marks (selected border, tab underline) on cards'],
  ['--hero-btn', '--hero-to', UI, 'white primary button on the hero band'],
  ['--hero-btn-text', '--hero-btn', T, 'label of the hero band primary button'],
  ['--side-accent', '--hero-to', UI, 'focus ring inside the hero band'],
  ['--teal', '--teal-soft', T, 'teal chip (third KPI tile)'],
  ['--side-accent', '--side-active-bg', UI, 'active item icon on the blue wash'],
  // Dark theme pass: elevation ladder, selected wash, popovers, chart marks
  ['--text', '--hover', T, 'text on a hovered row, card or tab'],
  ['--muted', '--hover', T, 'muted text on a hovered row or card'],
  ['--accent-ink', '--hover', T, 'link on a hovered row or card'],
  ['--text', '--popover', T, 'text in a menu or bell panel'],
  ['--muted', '--popover', T, 'muted text in a menu or bell panel'],
  ['--accent-ink', '--popover', T, 'link in a menu or bell panel'],
  ['--text', '--selected', T, 'text on a selected row'],
  ['--muted', '--selected', T, 'muted text on a selected row'],
  ['--accent-ink', '--selected', T, 'accent text on a selected row'],
  ['--accent-ink', '--surface2', T, 'accent text on a panel header band'],
  ['--accent-ink', '--info-soft', T, 'accent text on the info tint'],
  ['--text', '--ok-soft', T, 'body text on the ok tint'],
  ['--text', '--bad-soft', T, 'body text on the danger tint'],
  ['--text', '--warn-soft', T, 'body text on the warning tint'],
  ['--text', '--info-soft', T, 'body text on the info tint'],
  ['--accent-bar', '--surface3', UI, 'progress fill start on the track'],
  ['--accent-2', '--surface', UI, 'today bar and chart marks on cards'],
  ['--btn-line', '--surface', UI, 'input border on cards'],
  // Certificate paper (src/styles/certificate.css): fixed light colours, the same in both themes. A '#...' name is the colour itself.
  ['#0f172a', '#fffdf8', T, 'certificate name and frame ink on paper'],
  ['#334155', '#fffdf8', T, 'certificate body text on paper'],
  ['#475569', '#fffdf8', T, 'certificate muted text on paper'],
  ['#1d4ed8', '#fffdf8', T, 'certificate heading, accent blue on paper'],
  ['#0b2a5b', '#fffdf8', T, 'certificate heading, accent navy on paper'],
  ['#0f766e', '#fffdf8', T, 'certificate heading, accent teal on paper'],
  ['#15803d', '#fffdf8', T, 'certificate heading, accent green on paper'],
  ['#86198f', '#fffdf8', T, 'certificate heading, accent plum on paper'],
  ['#475569', '#fffdf8', T, 'certificate heading, accent slate on paper'],
  ['#b42318', '#fffdf8', T, 'certificate REVOKED stamp on paper'],
  // Template layouts (Modern, Minimal, Formal, Seal, Shield). Modern and Shield and Minimal sit on pure white, the rest on paper.
  ['#ffffff', '#0f172a', T, 'Modern band heading and Seal/Shield text on navy'],
  ['#cbd5e1', '#0f172a', T, 'Modern band "Concretio Academy" on navy'],
  ['#0f172a', '#ffffff', T, 'ink on pure white (Modern, Minimal, Shield names)'],
  ['#334155', '#ffffff', T, 'body text on pure white'],
  ['#475569', '#ffffff', T, 'muted text on pure white (Minimal heading and details, Shield date)'],
  ['#ffffff', '#1d4ed8', T, 'white on accent blue (Seal ring text, Shield gradient end)'],
  ['#ffffff', '#0b2a5b', T, 'white on accent navy (Seal ring text, Shield gradient end)'],
  ['#ffffff', '#0f766e', T, 'white on accent teal (Seal ring text, Shield gradient end)'],
  ['#ffffff', '#15803d', T, 'white on accent green (Seal ring text, Shield gradient end)'],
  ['#ffffff', '#86198f', T, 'white on accent plum (Seal ring text, Shield gradient end)'],
  ['#ffffff', '#475569', T, 'white on accent slate (Seal ring text, Shield gradient end)'],
  ['#1d4ed8', '#ffffff', T, 'accent blue on pure white (Modern course, Shield course)'],
  ['#0b2a5b', '#ffffff', T, 'accent navy on pure white'],
  ['#0f766e', '#ffffff', T, 'accent teal on pure white'],
  ['#15803d', '#ffffff', T, 'accent green on pure white'],
  ['#86198f', '#ffffff', T, 'accent plum on pure white'],
  ['#475569', '#ffffff', T, 'accent slate on pure white'],
  // Initials avatar palette (Avatar in src/pages/Dashboards.tsx), 8 hues per theme
  ...Array.from({ length: 8 }, (_, i): [string, string, number, string] => [`--av${i}-fg`, `--av${i}-bg`, T, `initials avatar colour ${i}`]),
];

let failed = 0;
for (const [name, tokens] of [['light', light], ['dark', dark]] as const) {
  console.log(`\n${name} theme`);
  for (const [fg, bg, min, what] of pairs) {
    const label = `${fg} on ${bg}`.padEnd(46);
    const f = parse(fg.startsWith('#') ? fg : tokens[fg] ?? '', tokens);
    const b = parse(bg.startsWith('#') ? bg : tokens[bg] ?? '', tokens);
    if (!f || !b) {
      const why = (!fg.startsWith('#') && !(fg in tokens)) || (!bg.startsWith('#') && !(bg in tokens)) ? 'token missing' : 'not a colour I can resolve';
      console.log(`  FAIL  ${label} ${why}`);
      failed++;
      continue;
    }
    // A translucent background sits on the sidebar (side-*) or on the card surface; translucent text sits on its background.
    const base = parse(tokens[fg.startsWith('--side') ? '--side-bg' : '--surface'], tokens) as RGBA;
    const bgSolid = b[3] < 1 ? over(b, base) : b;
    const fgSolid = f[3] < 1 ? over(f, bgSolid) : f;
    const r = ratio(fgSolid, bgSolid);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label} ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${what}${b[3] < 1 || f[3] < 1 ? '  [translucent, composited]' : ''}`);
  }
}

console.log(failed ? `\ncontrast: ${failed} pair(s) failed` : '\ncontrast: all pairs pass');
process.exit(failed ? 1 : 0);
