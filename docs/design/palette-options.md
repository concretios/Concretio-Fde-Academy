# Colour palette options for the Academy UI

Colour only. Nothing here is applied to `src/`. Pick an option (or "none") and applying it is a separate task: token values only, then all gates, then before and after screenshots.

Preview: `docs/design/palette-options.html` (every option in light and dark, side by side) and `docs/design/palette-options.png` (1440 wide).

## Where the candidates came from

- Coolors (`https://coolors.co/palettes/trending`) **blocked automation**: a standalone Playwright (Chromium) request returned HTTP 403 with the Cloudflare "Just a moment... Performing security verification" page. No login attempted, no workaround tried.
- So all three palettes use the Color Curator fallback moods, marked "curated": **Cool & Professional**, **Clean & Minimal**, **Warm & Inviting**. Each was tuned by hand against the app's anchors and checked for contrast (below). None is a Coolors palette.

## Constraints applied to every option

- Brand anchors stay: navy `#0f172a` (sidebar, hero start, text) and brand blue `#1b8be0` (logo; `--blue` untouched). White on `#1b8be0` is only 3.6:1, so it cannot fill a button; each option uses the closest AA-safe blue for `--accent` and keeps `#1b8be0` as a reference or gradient end.
- Amber and yellow stay the warning status only. Status tokens (`--ok`, `--bad`, `--warn` and their soft pairs), the code box, shadows and sizes are unchanged. Only `--info`/`--info-soft` follow the accent family.
- Both themes are designed together: each option gives explicit light and dark values for every colour role, and dark uses lighter, less saturated ink and tint variants (same approach as today's `:root[data-theme='dark']`).
- Contrast: the pair list is read directly from `scripts/check-contrast.ts` (49 entries, 44 distinct pairs), computed with the same WCAG formula and the same translucent-colour compositing. The baseline reproduces the script's result (all pass). 60-30-10: about 60% page and surface neutrals, 30% navy (sidebar, hero) and tints, 10% accent.

## Summary

| | A. Concretio Blue | B. Quiet Cobalt | C. Warm Harbour |
|---|---|---|---|
| Mood | Cool & Professional | Clean & Minimal | Warm & Inviting |
| Primary (light and dark) | `#1a6dc8` | `#1565c0` | `#1a72cc` |
| Page light / dark | `#e8eff7` / `#0a111c` | `#eceef1` / `#0c0e12` | `#f1ede6` / `#11100f` |
| Lowest contrast, light | 3.42 | 3.48 | 3.23 |
| Lowest contrast, dark | 3.25 | 3.06 | 3.57 |
| Pairs failing (light / dark) | 0 / 0 | 0 / 0 | 0 / 0 |
| Tokens changed (light / dark) | 22 / 24 | 24 / 25 | 24 / 22 |
| Visible change vs today | subtle | quiet, less colour | most visible (light) |
| Holds in dark | strong | strong | weakest |

(Lowest contrast is the minimum over all checked pairs, so it is usually a 3:1 UI pair or a tight status chip, not body text.)

---

## Option A: Concretio Blue (Cool & Professional (curated))

### Colors

| Role | Token | Light | Dark | Usage |
|------|-------|-------|------|-------|
| Primary | `--accent` | `#1a6dc8` | `#1a6dc8` | Primary buttons, selection, progress, focus (white text on it, 4.5:1) |
| Primary hover / edge | `--accent-hover` | `#1559a8` | `#1559a8` | Hovered primary button (bottom edge is --accent-edge) |
| Secondary (ink / link) | `--accent-ink` | `#14589f` | `#7cbcf5` | Links, accent text, pill label; AA on white, on --bg and on --accent-soft |
| Accent pop | `--accent-2` | `#0ea5a4` | `#14b8a6` | Progress gradient end only, used sparingly (10%) |
| Primary tint | `--accent-soft` | `#e5f1fc` | `rgba(42, 150, 235, .16)` | Selected row, pill and chip background |
| Background | `--bg` | `#e8eff7` | `#0a111c` | Page canvas (60%) |
| Surface | `--surface` | `#ffffff` | `#141e2c` | Cards, panels, inputs (60%) |
| Surface raised | `--surface2` | `#f3f7fb` | `#1a2536` | Panel header band, hover row, table header |
| Track | `--surface3` | `#e1e8f0` | `#263449` | Progress track, count chip |
| Border | `--border` | `#dde5ee` | `#24344a` | Dividers and card outlines |
| Border strong | `--border-strong` | `#c5d0de` | `#3a4d68` | Input borders, emphasised dividers |
| Text primary | `--text` | `#0f172a` | `#e6ecf3` | Headings and body (navy) |
| Text secondary | `--text-2` | `#2f3d52` | `#c3cfdc` | Table headers, secondary body |
| Text muted | `--muted` | `#566478` | `#9aa9bb` | Captions and placeholders (4.5:1 on every surface) |
| Hero band start | `--hero-from` | `#0f172a` | `#12263f` | Navy gradient start, home hero |
| Hero band end | `--hero-to` | `#152c52` | `#194170` | Navy gradient end (blue glow side) |
| Sidebar | `--side-bg` | `#0f172a` | `#0a0f17` | Navy in both themes (brand anchor, unchanged) |
| Sidebar accent | `--side-accent` | `#4aa8f0` | `#4aa8f0` | Active bar, product label, focus ring on navy |
| Brand blue (logo) | `--blue` | `#1b8be0` | `#1b8be0` | Logo balloon; unchanged, used as the brand reference |

Swatches for every role are in `palette-options.html`. Status colours (ok, bad, warn) and the code box are unchanged from today.

### CSS Variables

Only tokens whose value changes are listed (22 in the light block, 24 in the dark block). Every other token keeps today's value. Dark tokens not listed inherit exactly as they do now.

```css
:root {
  --bg: #e8eff7;
  --surface2: #f3f7fb;
  --surface3: #e1e8f0;
  --border: #dde5ee;
  --border-strong: #c5d0de;
  --text-2: #2f3d52;
  --muted: #566478;
  --faint: #8793a4;
  --accent: #1a6dc8;
  --accent-hover: #1559a8;
  --accent-soft: #e5f1fc;
  --accent-ink: #14589f;
  --accent-edge: #0f3f78;
  --link-hover: #0f3f78;
  --navy-soft: #e2e9f3;
  --hero-to: #152c52;
  --hero-btn-hover: #e5f1fc;
  --btn-line: #70819b;
  --focus: #1a6dc8;
  --side-accent: #4aa8f0;
  --info: #14589f;
  --info-soft: #e5f1fc;
}
:root[data-theme='dark'] {
  --bg: #0a111c;
  --surface: #141e2c;
  --surface2: #1a2536;
  --surface3: #263449;
  --border: #24344a;
  --border-strong: #3a4d68;
  --text: #e6ecf3;
  --text-2: #c3cfdc;
  --muted: #9aa9bb;
  --faint: #6f7f93;
  --accent: #1a6dc8;
  --accent-hover: #1559a8;
  --accent-soft: rgba(42, 150, 235, .16);
  --accent-ink: #7cbcf5;
  --accent-edge: #0f3f78;
  --link-hover: #b3d9fa;
  --navy-soft: #22314a;
  --hero-from: #12263f;
  --hero-to: #194170;
  --btn-line: #62789d;
  --focus: #6cb4f5;
  --side-accent: #4aa8f0;
  --info: #7fbdf2;
  --info-soft: #13263d;
}
```

### Contrast, light theme

| Pair | Min | Ratio | Result |
|------|-----|-------|--------|
| `--text` on `--bg` (body text on the page) | 4.5 | 15.40 | pass |
| `--text` on `--surface` (body text on cards) | 4.5 | 17.85 | pass |
| `--muted` on `--surface` (secondary text on cards) | 4.5 | 6.02 | pass |
| `--muted` on `--bg` (secondary text on the page) | 4.5 | 5.19 | pass |
| `--accent-ink` on `--surface` (accent-ink text on white) | 4.5 | 7.18 | pass |
| `--accent-ink` on `--accent-soft` (accent-ink text on a selected chip / page pill) | 4.5 | 6.26 | pass |
| `--accent-text` on `--accent` (white text on a blue primary button) | 4.5 | 5.17 | pass |
| `--on-bad` on `--bad` (text on a danger button) | 4.5 | 6.54 | pass |
| `--side-text` on `--side-bg` (sidebar links) | 4.5 | 12.02 | pass |
| `--side-muted` on `--side-bg` (sidebar group labels) | 4.5 | 6.12 | pass |
| `--side-strong` on `--side-bg` (sidebar hover/emphasis text) | 4.5 | 17.85 | pass |
| `--side-accent` on `--side-bg` (sidebar product label) | 4.5 | 6.93 | pass |
| `--side-ok` on `--side-bg` (sidebar done tick) | 3 | 7.76 | pass |
| `--side-active-text` on `--side-active-bg` (sidebar active link) | 4.5 | 14.35 | pass |
| `--ok` on `--ok-soft` (status ok) | 4.5 | 4.87 | pass |
| `--bad` on `--bad-soft` (status bad) | 4.5 | 5.38 | pass |
| `--warn` on `--warn-soft` (status warn) | 4.5 | 4.96 | pass |
| `--info` on `--info-soft` (status info) | 4.5 | 6.26 | pass |
| `--focus-ring` on `--surface` (focus ring on cards) | 3 | 5.17 | pass |
| `--focus-ring` on `--bg` (focus ring on the page) | 3 | 4.46 | pass |
| `--side-accent` on `--side-bg` (focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)) | 3 | 6.93 | pass |
| `--link` on `--surface` (links on cards) | 4.5 | 7.18 | pass |
| `--link` on `--bg` (links on the page) | 4.5 | 6.19 | pass |
| `--link` on `--surface2` (panel header links ("Full log")) | 4.5 | 6.67 | pass |
| `--link-hover` on `--surface` (hovered link on cards) | 4.5 | 10.49 | pass |
| `--text-2` on `--surface2` (table header text) | 4.5 | 10.21 | pass |
| `--muted` on `--surface2` (muted text on panel headers and hover rows) | 4.5 | 5.59 | pass |
| `--muted` on `--surface3` (count chip / muted text on the track tone) | 4.5 | 4.87 | pass |
| `--navy-ink` on `--navy-soft` (navy chip) | 4.5 | 14.61 | pass |
| `--hero-text` on `--hero-from` (white title on the hero band (start)) | 4.5 | 17.85 | pass |
| `--hero-text` on `--hero-to` (white title on the hero band (end)) | 4.5 | 13.87 | pass |
| `--hero-muted` on `--hero-from` (hero subtitle (start)) | 4.5 | 6.12 | pass |
| `--hero-muted` on `--hero-to` (hero subtitle (end)) | 4.5 | 4.76 | pass |
| `--muted` on `--disabled-bg` (disabled button label) | 4.5 | 5.59 | pass |
| `--btn-line` on `--surface` (secondary button border on cards) | 3 | 3.96 | pass |
| `--btn-line` on `--bg` (secondary button border on the page) | 3 | 3.42 | pass |
| `--accent-text` on `--accent-hover` (white text on a hovered primary button) | 4.5 | 6.94 | pass |
| `--accent-ink` on `--bg` (accent-ink text on the page) | 4.5 | 6.19 | pass |
| `--accent` on `--surface` (accent marks (selected border, tab underline) on cards) | 3 | 5.17 | pass |
| `--hero-btn` on `--hero-to` (white primary button on the hero band) | 3 | 13.87 | pass |
| `--hero-btn-text` on `--hero-btn` (label of the hero band primary button) | 4.5 | 17.85 | pass |
| `--side-accent` on `--hero-to` (focus ring inside the hero band) | 3 | 5.38 | pass |
| `--teal` on `--teal-soft` (teal chip (third KPI tile)) | 4.5 | 4.73 | pass |
| `--side-accent` on `--side-active-bg` (active item icon on the blue wash) | 3 | 5.57 | pass |

### Contrast, dark theme

| Pair | Min | Ratio | Result |
|------|-----|-------|--------|
| `--text` on `--bg` (body text on the page) | 4.5 | 15.91 | pass |
| `--text` on `--surface` (body text on cards) | 4.5 | 14.11 | pass |
| `--muted` on `--surface` (secondary text on cards) | 4.5 | 7.00 | pass |
| `--muted` on `--bg` (secondary text on the page) | 4.5 | 7.90 | pass |
| `--accent-ink` on `--surface` (accent-ink text on white) | 4.5 | 8.28 | pass |
| `--accent-ink` on `--accent-soft` (accent-ink text on a selected chip / page pill) | 4.5 | 6.56 | pass |
| `--accent-text` on `--accent` (white text on a blue primary button) | 4.5 | 5.17 | pass |
| `--on-bad` on `--bad` (text on a danger button) | 4.5 | 6.95 | pass |
| `--side-text` on `--side-bg` (sidebar links) | 4.5 | 12.22 | pass |
| `--side-muted` on `--side-bg` (sidebar group labels) | 4.5 | 6.09 | pass |
| `--side-strong` on `--side-bg` (sidebar hover/emphasis text) | 4.5 | 15.88 | pass |
| `--side-accent` on `--side-bg` (sidebar product label) | 4.5 | 7.45 | pass |
| `--side-ok` on `--side-bg` (sidebar done tick) | 3 | 8.35 | pass |
| `--side-active-text` on `--side-active-bg` (sidebar active link) | 4.5 | 15.12 | pass |
| `--ok` on `--ok-soft` (status ok) | 4.5 | 6.47 | pass |
| `--bad` on `--bad-soft` (status bad) | 4.5 | 6.26 | pass |
| `--warn` on `--warn-soft` (status warn) | 4.5 | 7.74 | pass |
| `--info` on `--info-soft` (status info) | 4.5 | 7.62 | pass |
| `--focus-ring` on `--surface` (focus ring on cards) | 3 | 7.58 | pass |
| `--focus-ring` on `--bg` (focus ring on the page) | 3 | 8.55 | pass |
| `--side-accent` on `--side-bg` (focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)) | 3 | 7.45 | pass |
| `--link` on `--surface` (links on cards) | 4.5 | 8.28 | pass |
| `--link` on `--bg` (links on the page) | 4.5 | 9.34 | pass |
| `--link` on `--surface2` (panel header links ("Full log")) | 4.5 | 7.61 | pass |
| `--link-hover` on `--surface` (hovered link on cards) | 4.5 | 11.36 | pass |
| `--text-2` on `--surface2` (table header text) | 4.5 | 9.75 | pass |
| `--muted` on `--surface2` (muted text on panel headers and hover rows) | 4.5 | 6.44 | pass |
| `--muted` on `--surface3` (count chip / muted text on the track tone) | 4.5 | 5.25 | pass |
| `--navy-ink` on `--navy-soft` (navy chip) | 4.5 | 9.64 | pass |
| `--hero-text` on `--hero-from` (white title on the hero band (start)) | 4.5 | 15.28 | pass |
| `--hero-text` on `--hero-to` (white title on the hero band (end)) | 4.5 | 10.34 | pass |
| `--hero-muted` on `--hero-from` (hero subtitle (start)) | 4.5 | 7.37 | pass |
| `--hero-muted` on `--hero-to` (hero subtitle (end)) | 4.5 | 4.99 | pass |
| `--muted` on `--disabled-bg` (disabled button label) | 4.5 | 6.44 | pass |
| `--btn-line` on `--surface` (secondary button border on cards) | 3 | 3.75 | pass |
| `--btn-line` on `--bg` (secondary button border on the page) | 3 | 4.23 | pass |
| `--accent-text` on `--accent-hover` (white text on a hovered primary button) | 4.5 | 6.94 | pass |
| `--accent-ink` on `--bg` (accent-ink text on the page) | 4.5 | 9.34 | pass |
| `--accent` on `--surface` (accent marks (selected border, tab underline) on cards) | 3 | 3.25 | pass |
| `--hero-btn` on `--hero-to` (white primary button on the hero band) | 3 | 10.34 | pass |
| `--hero-btn-text` on `--hero-btn` (label of the hero band primary button) | 4.5 | 17.85 | pass |
| `--side-accent` on `--hero-to` (focus ring inside the hero band) | 3 | 4.01 | pass |
| `--teal` on `--teal-soft` (teal chip (third KPI tile)) | 4.5 | 9.54 | pass |
| `--side-accent` on `--side-active-bg` (active item icon on the blue wash) | 3 | 6.14 | pass |

Result: 0 failures in either theme. Lowest ratio: light 3.42, dark 3.25.

### Rationale

Keeps the existing cool slate neutrals and moves the accent from #2563eb (hue 221, a generic "tailwind blue") to #1a6dc8 (hue 211), which sits next to the logo balloon #1b8be0. #1b8be0 itself cannot be the button fill: white on it is 3.6:1, so the primary is the darkest step that still reads as the brand blue and gives white text 5.17:1. The hero band gets a bluer glow end and the sidebar active bar uses a brand-blue #4aa8f0. Dark mode keeps the same fill (white text still 5.17:1) and swaps to a light sky ink #7cbcf5 for links; the page stays blue-black so the navy sidebar and the surfaces share one family.

How it performs in each theme: Light: accent family is a saturated mid-blue on cool pale slate. Dark: surfaces are blue-black steps; the ink shifts to a lighter, less saturated sky for text, so nothing glows. Weakness: the change is subtle on light (page and neutrals barely move), so it will not by itself cure "dull".

---

## Option B: Quiet Cobalt (Clean & Minimal (curated))

### Colors

| Role | Token | Light | Dark | Usage |
|------|-------|-------|------|-------|
| Primary | `--accent` | `#1565c0` | `#1565c0` | Primary buttons, selection, progress, focus (white text on it, 4.5:1) |
| Primary hover / edge | `--accent-hover` | `#0f52a0` | `#0f52a0` | Hovered primary button (bottom edge is --accent-edge) |
| Secondary (ink / link) | `--accent-ink` | `#0f52a0` | `#86b9f2` | Links, accent text, pill label; AA on white, on --bg and on --accent-soft |
| Accent pop | `--accent-2` | `#1b8be0` | `#3da0ee` | Progress gradient end only, used sparingly (10%) |
| Primary tint | `--accent-soft` | `#e8f1fb` | `rgba(66, 140, 230, .16)` | Selected row, pill and chip background |
| Background | `--bg` | `#eceef1` | `#0c0e12` | Page canvas (60%) |
| Surface | `--surface` | `#ffffff` | `#16191f` | Cards, panels, inputs (60%) |
| Surface raised | `--surface2` | `#f6f7f9` | `#1d2128` | Panel header band, hover row, table header |
| Track | `--surface3` | `#e3e6ea` | `#2a2f38` | Progress track, count chip |
| Border | `--border` | `#e0e3e8` | `#272c35` | Dividers and card outlines |
| Border strong | `--border-strong` | `#c8ced6` | `#3d4451` | Input borders, emphasised dividers |
| Text primary | `--text` | `#0f172a` | `#e8eaee` | Headings and body (navy) |
| Text secondary | `--text-2` | `#3a4452` | `#c5cad2` | Table headers, secondary body |
| Text muted | `--muted` | `#5c6573` | `#9ea5b0` | Captions and placeholders (4.5:1 on every surface) |
| Hero band start | `--hero-from` | `#0f172a` | `#111827` | Navy gradient start, home hero |
| Hero band end | `--hero-to` | `#172a4a` | `#172a4a` | Navy gradient end (blue glow side) |
| Sidebar | `--side-bg` | `#0f172a` | `#0a0f17` | Navy in both themes (brand anchor, unchanged) |
| Sidebar accent | `--side-accent` | `#5b9dff` | `#5b9dff` | Active bar, product label, focus ring on navy |
| Brand blue (logo) | `--blue` | `#1b8be0` | `#1b8be0` | Logo balloon; unchanged, used as the brand reference |

Swatches for every role are in `palette-options.html`. Status colours (ok, bad, warn) and the code box are unchanged from today.

### CSS Variables

Only tokens whose value changes are listed (24 in the light block, 25 in the dark block). Every other token keeps today's value. Dark tokens not listed inherit exactly as they do now.

```css
:root {
  --bg: #eceef1;
  --surface2: #f6f7f9;
  --surface3: #e3e6ea;
  --border: #e0e3e8;
  --border-strong: #c8ced6;
  --text-2: #3a4452;
  --muted: #5c6573;
  --faint: #8b929c;
  --accent: #1565c0;
  --accent-hover: #0f52a0;
  --accent-soft: #e8f1fb;
  --accent-ink: #0f52a0;
  --accent-edge: #0b3d78;
  --accent-2: #1b8be0;
  --link-hover: #0b3d78;
  --teal: #35566f;
  --teal-soft: #e1e9ef;
  --navy-soft: #e4e7ec;
  --hero-to: #172a4a;
  --hero-btn-hover: #e8f1fb;
  --btn-line: #757f8f;
  --focus: #1565c0;
  --info: #0f52a0;
  --info-soft: #e8f1fb;
}
:root[data-theme='dark'] {
  --bg: #0c0e12;
  --surface: #16191f;
  --surface2: #1d2128;
  --surface3: #2a2f38;
  --border: #272c35;
  --border-strong: #3d4451;
  --text: #e8eaee;
  --text-2: #c5cad2;
  --muted: #9ea5b0;
  --faint: #727a86;
  --accent: #1565c0;
  --accent-hover: #0f52a0;
  --accent-soft: rgba(66, 140, 230, .16);
  --accent-ink: #86b9f2;
  --accent-edge: #0b3d78;
  --accent-2: #3da0ee;
  --link-hover: #b6d6f8;
  --teal: #9ec5de;
  --teal-soft: #1a2a36;
  --navy-soft: #232a38;
  --hero-from: #111827;
  --hero-to: #172a4a;
  --btn-line: #6a7686;
  --info: #86b9f2;
  --info-soft: #14202f;
}
```

### Contrast, light theme

| Pair | Min | Ratio | Result |
|------|-----|-------|--------|
| `--text` on `--bg` (body text on the page) | 4.5 | 15.36 | pass |
| `--text` on `--surface` (body text on cards) | 4.5 | 17.85 | pass |
| `--muted` on `--surface` (secondary text on cards) | 4.5 | 5.89 | pass |
| `--muted` on `--bg` (secondary text on the page) | 4.5 | 5.07 | pass |
| `--accent-ink` on `--surface` (accent-ink text on white) | 4.5 | 7.68 | pass |
| `--accent-ink` on `--accent-soft` (accent-ink text on a selected chip / page pill) | 4.5 | 6.73 | pass |
| `--accent-text` on `--accent` (white text on a blue primary button) | 4.5 | 5.75 | pass |
| `--on-bad` on `--bad` (text on a danger button) | 4.5 | 6.54 | pass |
| `--side-text` on `--side-bg` (sidebar links) | 4.5 | 12.02 | pass |
| `--side-muted` on `--side-bg` (sidebar group labels) | 4.5 | 6.12 | pass |
| `--side-strong` on `--side-bg` (sidebar hover/emphasis text) | 4.5 | 17.85 | pass |
| `--side-accent` on `--side-bg` (sidebar product label) | 4.5 | 6.56 | pass |
| `--side-ok` on `--side-bg` (sidebar done tick) | 3 | 7.76 | pass |
| `--side-active-text` on `--side-active-bg` (sidebar active link) | 4.5 | 14.35 | pass |
| `--ok` on `--ok-soft` (status ok) | 4.5 | 4.87 | pass |
| `--bad` on `--bad-soft` (status bad) | 4.5 | 5.38 | pass |
| `--warn` on `--warn-soft` (status warn) | 4.5 | 4.96 | pass |
| `--info` on `--info-soft` (status info) | 4.5 | 6.73 | pass |
| `--focus-ring` on `--surface` (focus ring on cards) | 3 | 5.75 | pass |
| `--focus-ring` on `--bg` (focus ring on the page) | 3 | 4.94 | pass |
| `--side-accent` on `--side-bg` (focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)) | 3 | 6.56 | pass |
| `--link` on `--surface` (links on cards) | 4.5 | 7.68 | pass |
| `--link` on `--bg` (links on the page) | 4.5 | 6.61 | pass |
| `--link` on `--surface2` (panel header links ("Full log")) | 4.5 | 7.16 | pass |
| `--link-hover` on `--surface` (hovered link on cards) | 4.5 | 10.75 | pass |
| `--text-2` on `--surface2` (table header text) | 4.5 | 9.20 | pass |
| `--muted` on `--surface2` (muted text on panel headers and hover rows) | 4.5 | 5.50 | pass |
| `--muted` on `--surface3` (count chip / muted text on the track tone) | 4.5 | 4.71 | pass |
| `--navy-ink` on `--navy-soft` (navy chip) | 4.5 | 14.40 | pass |
| `--hero-text` on `--hero-from` (white title on the hero band (start)) | 4.5 | 17.85 | pass |
| `--hero-text` on `--hero-to` (white title on the hero band (end)) | 4.5 | 14.32 | pass |
| `--hero-muted` on `--hero-from` (hero subtitle (start)) | 4.5 | 6.12 | pass |
| `--hero-muted` on `--hero-to` (hero subtitle (end)) | 4.5 | 4.91 | pass |
| `--muted` on `--disabled-bg` (disabled button label) | 4.5 | 5.50 | pass |
| `--btn-line` on `--surface` (secondary button border on cards) | 3 | 4.05 | pass |
| `--btn-line` on `--bg` (secondary button border on the page) | 3 | 3.48 | pass |
| `--accent-text` on `--accent-hover` (white text on a hovered primary button) | 4.5 | 7.68 | pass |
| `--accent-ink` on `--bg` (accent-ink text on the page) | 4.5 | 6.61 | pass |
| `--accent` on `--surface` (accent marks (selected border, tab underline) on cards) | 3 | 5.75 | pass |
| `--hero-btn` on `--hero-to` (white primary button on the hero band) | 3 | 14.32 | pass |
| `--hero-btn-text` on `--hero-btn` (label of the hero band primary button) | 4.5 | 17.85 | pass |
| `--side-accent` on `--hero-to` (focus ring inside the hero band) | 3 | 5.26 | pass |
| `--teal` on `--teal-soft` (teal chip (third KPI tile)) | 4.5 | 6.31 | pass |
| `--side-accent` on `--side-active-bg` (active item icon on the blue wash) | 3 | 5.27 | pass |

### Contrast, dark theme

| Pair | Min | Ratio | Result |
|------|-----|-------|--------|
| `--text` on `--bg` (body text on the page) | 4.5 | 16.04 | pass |
| `--text` on `--surface` (body text on cards) | 4.5 | 14.61 | pass |
| `--muted` on `--surface` (secondary text on cards) | 4.5 | 7.09 | pass |
| `--muted` on `--bg` (secondary text on the page) | 4.5 | 7.78 | pass |
| `--accent-ink` on `--surface` (accent-ink text on white) | 4.5 | 8.58 | pass |
| `--accent-ink` on `--accent-soft` (accent-ink text on a selected chip / page pill) | 4.5 | 6.94 | pass |
| `--accent-text` on `--accent` (white text on a blue primary button) | 4.5 | 5.75 | pass |
| `--on-bad` on `--bad` (text on a danger button) | 4.5 | 6.95 | pass |
| `--side-text` on `--side-bg` (sidebar links) | 4.5 | 12.22 | pass |
| `--side-muted` on `--side-bg` (sidebar group labels) | 4.5 | 6.09 | pass |
| `--side-strong` on `--side-bg` (sidebar hover/emphasis text) | 4.5 | 15.88 | pass |
| `--side-accent` on `--side-bg` (sidebar product label) | 4.5 | 7.05 | pass |
| `--side-ok` on `--side-bg` (sidebar done tick) | 3 | 8.35 | pass |
| `--side-active-text` on `--side-active-bg` (sidebar active link) | 4.5 | 15.12 | pass |
| `--ok` on `--ok-soft` (status ok) | 4.5 | 6.47 | pass |
| `--bad` on `--bad-soft` (status bad) | 4.5 | 6.26 | pass |
| `--warn` on `--warn-soft` (status warn) | 4.5 | 7.74 | pass |
| `--info` on `--info-soft` (status info) | 4.5 | 8.01 | pass |
| `--focus-ring` on `--surface` (focus ring on cards) | 3 | 7.30 | pass |
| `--focus-ring` on `--bg` (focus ring on the page) | 3 | 8.01 | pass |
| `--side-accent` on `--side-bg` (focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)) | 3 | 7.05 | pass |
| `--link` on `--surface` (links on cards) | 4.5 | 8.58 | pass |
| `--link` on `--bg` (links on the page) | 4.5 | 9.41 | pass |
| `--link` on `--surface2` (panel header links ("Full log")) | 4.5 | 7.87 | pass |
| `--link-hover` on `--surface` (hovered link on cards) | 4.5 | 11.70 | pass |
| `--text-2` on `--surface2` (table header text) | 4.5 | 9.81 | pass |
| `--muted` on `--surface2` (muted text on panel headers and hover rows) | 4.5 | 6.51 | pass |
| `--muted` on `--surface3` (count chip / muted text on the track tone) | 4.5 | 5.42 | pass |
| `--navy-ink` on `--navy-soft` (navy chip) | 4.5 | 10.60 | pass |
| `--hero-text` on `--hero-from` (white title on the hero band (start)) | 4.5 | 17.74 | pass |
| `--hero-text` on `--hero-to` (white title on the hero band (end)) | 4.5 | 14.32 | pass |
| `--hero-muted` on `--hero-from` (hero subtitle (start)) | 4.5 | 8.56 | pass |
| `--hero-muted` on `--hero-to` (hero subtitle (end)) | 4.5 | 6.91 | pass |
| `--muted` on `--disabled-bg` (disabled button label) | 4.5 | 6.51 | pass |
| `--btn-line` on `--surface` (secondary button border on cards) | 3 | 3.81 | pass |
| `--btn-line` on `--bg` (secondary button border on the page) | 3 | 4.18 | pass |
| `--accent-text` on `--accent-hover` (white text on a hovered primary button) | 4.5 | 7.68 | pass |
| `--accent-ink` on `--bg` (accent-ink text on the page) | 4.5 | 9.41 | pass |
| `--accent` on `--surface` (accent marks (selected border, tab underline) on cards) | 3 | 3.06 | pass |
| `--hero-btn` on `--hero-to` (white primary button on the hero band) | 3 | 14.32 | pass |
| `--hero-btn-text` on `--hero-btn` (label of the hero band primary button) | 4.5 | 17.85 | pass |
| `--side-accent` on `--hero-to` (focus ring inside the hero band) | 3 | 5.26 | pass |
| `--teal` on `--teal-soft` (teal chip (third KPI tile)) | 4.5 | 8.05 | pass |
| `--side-accent` on `--side-active-bg` (active item icon on the blue wash) | 3 | 5.81 | pass |

Result: 0 failures in either theme. Lowest ratio: light 3.48, dark 3.06.

### Rationale

One accent and near-neutral greys so colour only appears where the person should act. Accent #1565c0 is a deeper cobalt (white text 5.75:1), the progress gradient runs cobalt to brand blue #1b8be0 (one hue instead of blue to teal), and the teal KPI chip becomes a muted slate-blue so no second hue appears. Page #eceef1 drops the blue tint, so the navy sidebar and hero become the only strong colour on the screen.

How it performs in each theme: Light: highest accent contrast of the three (5.75 on white, 4.94 on the page), calm and the most "tool-like". Dark: neutral near-black surfaces; accent mark on cards is only 3.06:1 (passes the 3:1 UI rule with no margin). Weakness: this is the quietest option, the opposite direction to "catchy"; it risks reading as more dull than today.

---

## Option C: Warm Harbour (Warm & Inviting (curated))

### Colors

| Role | Token | Light | Dark | Usage |
|------|-------|-------|------|-------|
| Primary | `--accent` | `#1a72cc` | `#1a72cc` | Primary buttons, selection, progress, focus (white text on it, 4.5:1) |
| Primary hover / edge | `--accent-hover` | `#145daa` | `#145daa` | Hovered primary button (bottom edge is --accent-edge) |
| Secondary (ink / link) | `--accent-ink` | `#135a9f` | `#86bff4` | Links, accent text, pill label; AA on white, on --bg and on --accent-soft |
| Accent pop | `--accent-2` | `#0d9488` | `#14b8a6` | Progress gradient end only, used sparingly (10%) |
| Primary tint | `--accent-soft` | `#e4f0fb` | `rgba(64, 150, 232, .17)` | Selected row, pill and chip background |
| Background | `--bg` | `#f1ede6` | `#11100f` | Page canvas (60%) |
| Surface | `--surface` | `#fffdfa` | `#1c1a17` | Cards, panels, inputs (60%) |
| Surface raised | `--surface2` | `#f8f4ee` | `#242119` | Panel header band, hover row, table header |
| Track | `--surface3` | `#e9e3d9` | `#332f27` | Progress track, count chip |
| Border | `--border` | `#e6dfd3` | `#2f2b24` | Dividers and card outlines |
| Border strong | `--border-strong` | `#d0c7b8` | `#4a443a` | Input borders, emphasised dividers |
| Text primary | `--text` | `#0f172a` | `#efe9e0` | Headings and body (navy) |
| Text secondary | `--text-2` | `#3b4556` | `#d0c9be` | Table headers, secondary body |
| Text muted | `--muted` | `#5d6472` | `#a69f93` | Captions and placeholders (4.5:1 on every surface) |
| Hero band start | `--hero-from` | `#0f172a` | `#13213d` | Navy gradient start, home hero |
| Hero band end | `--hero-to` | `#1a2d55` | `#1b3360` | Navy gradient end (blue glow side) |
| Sidebar | `--side-bg` | `#0f172a` | `#0a0f17` | Navy in both themes (brand anchor, unchanged) |
| Sidebar accent | `--side-accent` | `#4aa8f0` | `#4aa8f0` | Active bar, product label, focus ring on navy |
| Brand blue (logo) | `--blue` | `#1b8be0` | `#1b8be0` | Logo balloon; unchanged, used as the brand reference |

Swatches for every role are in `palette-options.html`. Status colours (ok, bad, warn) and the code box are unchanged from today.

### CSS Variables

Only tokens whose value changes are listed (24 in the light block, 22 in the dark block). Every other token keeps today's value. Dark tokens not listed inherit exactly as they do now.

```css
:root {
  --bg: #f1ede6;
  --surface: #fffdfa;
  --surface2: #f8f4ee;
  --surface3: #e9e3d9;
  --border: #e6dfd3;
  --border-strong: #d0c7b8;
  --text-2: #3b4556;
  --muted: #5d6472;
  --faint: #8f8a82;
  --accent: #1a72cc;
  --accent-hover: #145daa;
  --accent-soft: #e4f0fb;
  --accent-ink: #135a9f;
  --accent-edge: #0f3f78;
  --accent-2: #0d9488;
  --link-hover: #0f3f78;
  --teal-soft: #dcf1ec;
  --navy-soft: #e6e6ea;
  --hero-btn-hover: #f1ede6;
  --btn-line: #7c8493;
  --focus: #1a72cc;
  --side-accent: #4aa8f0;
  --info: #135a9f;
  --info-soft: #e4f0fb;
}
:root[data-theme='dark'] {
  --bg: #11100f;
  --surface: #1c1a17;
  --surface2: #242119;
  --surface3: #332f27;
  --border: #2f2b24;
  --border-strong: #4a443a;
  --text: #efe9e0;
  --text-2: #d0c9be;
  --muted: #a69f93;
  --faint: #7b756b;
  --accent: #1a72cc;
  --accent-hover: #145daa;
  --accent-soft: rgba(64, 150, 232, .17);
  --accent-ink: #86bff4;
  --accent-edge: #0f3f78;
  --link-hover: #b8d9f8;
  --teal-soft: #17302b;
  --navy-soft: #26283a;
  --btn-line: #6f7a8e;
  --side-accent: #4aa8f0;
  --info: #86bff4;
  --info-soft: #16243a;
}
```

### Contrast, light theme

| Pair | Min | Ratio | Result |
|------|-----|-------|--------|
| `--text` on `--bg` (body text on the page) | 4.5 | 15.30 | pass |
| `--text` on `--surface` (body text on cards) | 4.5 | 17.58 | pass |
| `--muted` on `--surface` (secondary text on cards) | 4.5 | 5.86 | pass |
| `--muted` on `--bg` (secondary text on the page) | 4.5 | 5.10 | pass |
| `--accent-ink` on `--surface` (accent-ink text on white) | 4.5 | 6.92 | pass |
| `--accent-ink` on `--accent-soft` (accent-ink text on a selected chip / page pill) | 4.5 | 6.07 | pass |
| `--accent-text` on `--accent` (white text on a blue primary button) | 4.5 | 4.86 | pass |
| `--on-bad` on `--bad` (text on a danger button) | 4.5 | 6.54 | pass |
| `--side-text` on `--side-bg` (sidebar links) | 4.5 | 12.02 | pass |
| `--side-muted` on `--side-bg` (sidebar group labels) | 4.5 | 6.12 | pass |
| `--side-strong` on `--side-bg` (sidebar hover/emphasis text) | 4.5 | 17.85 | pass |
| `--side-accent` on `--side-bg` (sidebar product label) | 4.5 | 6.93 | pass |
| `--side-ok` on `--side-bg` (sidebar done tick) | 3 | 7.76 | pass |
| `--side-active-text` on `--side-active-bg` (sidebar active link) | 4.5 | 14.35 | pass |
| `--ok` on `--ok-soft` (status ok) | 4.5 | 4.87 | pass |
| `--bad` on `--bad-soft` (status bad) | 4.5 | 5.38 | pass |
| `--warn` on `--warn-soft` (status warn) | 4.5 | 4.96 | pass |
| `--info` on `--info-soft` (status info) | 4.5 | 6.07 | pass |
| `--focus-ring` on `--surface` (focus ring on cards) | 3 | 4.78 | pass |
| `--focus-ring` on `--bg` (focus ring on the page) | 3 | 4.16 | pass |
| `--side-accent` on `--side-bg` (focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)) | 3 | 6.93 | pass |
| `--link` on `--surface` (links on cards) | 4.5 | 6.92 | pass |
| `--link` on `--bg` (links on the page) | 4.5 | 6.02 | pass |
| `--link` on `--surface2` (panel header links ("Full log")) | 4.5 | 6.41 | pass |
| `--link-hover` on `--surface` (hovered link on cards) | 4.5 | 10.33 | pass |
| `--text-2` on `--surface2` (table header text) | 4.5 | 8.83 | pass |
| `--muted` on `--surface2` (muted text on panel headers and hover rows) | 4.5 | 5.43 | pass |
| `--muted` on `--surface3` (count chip / muted text on the track tone) | 4.5 | 4.66 | pass |
| `--navy-ink` on `--navy-soft` (navy chip) | 4.5 | 14.34 | pass |
| `--hero-text` on `--hero-from` (white title on the hero band (start)) | 4.5 | 17.85 | pass |
| `--hero-text` on `--hero-to` (white title on the hero band (end)) | 4.5 | 13.54 | pass |
| `--hero-muted` on `--hero-from` (hero subtitle (start)) | 4.5 | 6.12 | pass |
| `--hero-muted` on `--hero-to` (hero subtitle (end)) | 4.5 | 4.64 | pass |
| `--muted` on `--disabled-bg` (disabled button label) | 4.5 | 5.43 | pass |
| `--btn-line` on `--surface` (secondary button border on cards) | 3 | 3.71 | pass |
| `--btn-line` on `--bg` (secondary button border on the page) | 3 | 3.23 | pass |
| `--accent-text` on `--accent-hover` (white text on a hovered primary button) | 4.5 | 6.61 | pass |
| `--accent-ink` on `--bg` (accent-ink text on the page) | 4.5 | 6.02 | pass |
| `--accent` on `--surface` (accent marks (selected border, tab underline) on cards) | 3 | 4.78 | pass |
| `--hero-btn` on `--hero-to` (white primary button on the hero band) | 3 | 13.54 | pass |
| `--hero-btn-text` on `--hero-btn` (label of the hero band primary button) | 4.5 | 17.85 | pass |
| `--side-accent` on `--hero-to` (focus ring inside the hero band) | 3 | 5.26 | pass |
| `--teal` on `--teal-soft` (teal chip (third KPI tile)) | 4.5 | 4.65 | pass |
| `--side-accent` on `--side-active-bg` (active item icon on the blue wash) | 3 | 5.57 | pass |

### Contrast, dark theme

| Pair | Min | Ratio | Result |
|------|-----|-------|--------|
| `--text` on `--bg` (body text on the page) | 4.5 | 15.75 | pass |
| `--text` on `--surface` (body text on cards) | 4.5 | 14.39 | pass |
| `--muted` on `--surface` (secondary text on cards) | 4.5 | 6.62 | pass |
| `--muted` on `--bg` (secondary text on the page) | 4.5 | 7.24 | pass |
| `--accent-ink` on `--surface` (accent-ink text on white) | 4.5 | 8.91 | pass |
| `--accent-ink` on `--accent-soft` (accent-ink text on a selected chip / page pill) | 4.5 | 7.00 | pass |
| `--accent-text` on `--accent` (white text on a blue primary button) | 4.5 | 4.86 | pass |
| `--on-bad` on `--bad` (text on a danger button) | 4.5 | 6.95 | pass |
| `--side-text` on `--side-bg` (sidebar links) | 4.5 | 12.22 | pass |
| `--side-muted` on `--side-bg` (sidebar group labels) | 4.5 | 6.09 | pass |
| `--side-strong` on `--side-bg` (sidebar hover/emphasis text) | 4.5 | 15.88 | pass |
| `--side-accent` on `--side-bg` (sidebar product label) | 4.5 | 7.45 | pass |
| `--side-ok` on `--side-bg` (sidebar done tick) | 3 | 8.35 | pass |
| `--side-active-text` on `--side-active-bg` (sidebar active link) | 4.5 | 15.12 | pass |
| `--ok` on `--ok-soft` (status ok) | 4.5 | 6.47 | pass |
| `--bad` on `--bad-soft` (status bad) | 4.5 | 6.26 | pass |
| `--warn` on `--warn-soft` (status warn) | 4.5 | 7.74 | pass |
| `--info` on `--info-soft` (status info) | 4.5 | 7.99 | pass |
| `--focus-ring` on `--surface` (focus ring on cards) | 3 | 7.20 | pass |
| `--focus-ring` on `--bg` (focus ring on the page) | 3 | 7.88 | pass |
| `--side-accent` on `--side-bg` (focus ring and active bar in the sidebar (blue, see .sidebar :focus-visible)) | 3 | 7.45 | pass |
| `--link` on `--surface` (links on cards) | 4.5 | 8.91 | pass |
| `--link` on `--bg` (links on the page) | 4.5 | 9.75 | pass |
| `--link` on `--surface2` (panel header links ("Full log")) | 4.5 | 8.24 | pass |
| `--link-hover` on `--surface` (hovered link on cards) | 4.5 | 11.84 | pass |
| `--text-2` on `--surface2` (table header text) | 4.5 | 9.78 | pass |
| `--muted` on `--surface2` (muted text on panel headers and hover rows) | 4.5 | 6.12 | pass |
| `--muted` on `--surface3` (count chip / muted text on the track tone) | 4.5 | 5.08 | pass |
| `--navy-ink` on `--navy-soft` (navy chip) | 4.5 | 10.70 | pass |
| `--hero-text` on `--hero-from` (white title on the hero band (start)) | 4.5 | 16.00 | pass |
| `--hero-text` on `--hero-to` (white title on the hero band (end)) | 4.5 | 12.43 | pass |
| `--hero-muted` on `--hero-from` (hero subtitle (start)) | 4.5 | 7.72 | pass |
| `--hero-muted` on `--hero-to` (hero subtitle (end)) | 4.5 | 6.00 | pass |
| `--muted` on `--disabled-bg` (disabled button label) | 4.5 | 6.12 | pass |
| `--btn-line` on `--surface` (secondary button border on cards) | 3 | 4.01 | pass |
| `--btn-line` on `--bg` (secondary button border on the page) | 3 | 4.39 | pass |
| `--accent-text` on `--accent-hover` (white text on a hovered primary button) | 4.5 | 6.61 | pass |
| `--accent-ink` on `--bg` (accent-ink text on the page) | 4.5 | 9.75 | pass |
| `--accent` on `--surface` (accent marks (selected border, tab underline) on cards) | 3 | 3.57 | pass |
| `--hero-btn` on `--hero-to` (white primary button on the hero band) | 3 | 12.43 | pass |
| `--hero-btn-text` on `--hero-btn` (label of the hero band primary button) | 4.5 | 17.85 | pass |
| `--side-accent` on `--hero-to` (focus ring inside the hero band) | 3 | 4.83 | pass |
| `--teal` on `--teal-soft` (teal chip (third KPI tile)) | 4.5 | 9.50 | pass |
| `--side-accent` on `--side-active-bg` (active item icon on the blue wash) | 3 | 6.14 | pass |

Result: 0 failures in either theme. Lowest ratio: light 3.23, dark 3.57.

### Rationale

Brand-hue blue #1a72cc on a warm stone page (#f1ede6) with a cream-white surface (#fffdfa). The warm neutral is the only thing that changes the feel, so cards look friendlier and the navy sidebar and blue accent pop against it. Warm greys stay desaturated and brown-leaning (not yellow), so amber stays unmistakably the warning status. White on the accent is 4.86:1, the tightest of the three.

How it performs in each theme: Light: the most visible change of the three and the most "inviting". Dark: the warm stone surfaces (#11100f to #332f27) sit next to a blue-navy sidebar and hero; the two families fight slightly, and the warm tint is barely perceptible on dark so most of the benefit is lost. Accent mark on cards is 3.57:1. Contrast passes, but this is the option that holds up least well across both modes.

---

## Recommendation: Option A (Concretio Blue)

**Why A:**
- It is the only option that moves the accent toward the logo (#1b8be0) without disturbing the rest of the system; B removes colour, C adds a warm family that fights the navy sidebar in dark.
- It passes in both themes with the widest margin on the pairs users read most: white on primary 5.17:1 (both themes), links on cards 7.18:1 light / 8.28:1 dark, muted text on the page 5.19:1 light / 7.90:1 dark.
- Light: 3.42 lowest ratio, 0 of 44 pairs failing. Dark: 3.25 lowest ratio, 0 of 44 failing.

**Honest caveat:** A is the safest and the closest to today, which means it is also the least visible. If the user's complaint ("dull") is about the page feeling flat, option C's warm light theme is the bigger visual change, but its dark theme is the weakest of the three. Palette alone is a modest lever; hierarchy and the hero band do more.

## Cost of change (applying the recommended option)

| Item | A | B | C |
|---|---|---|---|
| Token values changed in `:root` | 22 | 24 | 24 |
| Token values changed in `:root[data-theme='dark']` | 24 | 25 | 22 |
| New tokens | 0 | 0 | 0 |
| Component CSS or markup edits | 0 | 0 | 0 |
| `DESIGN.md` colour values to update | about 57 hex mentions | about 57 | about 57 |

All of it is in the two token blocks at the top of `src/styles.css` (lines 7-68). Components read tokens, so nothing else moves.

### Hard-coded colours outside tokens in `src/`

Counted by grep (hex literals `#rgb`/`#rrggbb`, outside the two token blocks):

| File | Hex literals | What they are |
|---|---|---|
| `src/styles.css` (after line 68) | 68 | certificate (print, light by design), code box and terminal sim, YouTube poster, course cover tiles, tree illustration, auth side panel, plus `#fff` and `#000` |
| `src/components/Tree.tsx` | 25 | tree and star illustration |
| `src/components/Celebration.tsx` | 6 | confetti |
| `src/content/modules/m4.ts` | 0 | the one `#412` match is a PR number in lesson text, not a colour |
| **Total** | **99** | |

Plus 33 `rgba()` literals in `styles.css` (mostly black or white overlays) and 4 hex values in `index.html` (boot screen, `theme-color` navy).

Only a handful are tied to today's blue and would need a manual look if the accent changes (none are broken by A, B or C, they just stop matching exactly):
- `styles.css:88` `::selection` is `rgba(37, 99, 235, .25)` (the old accent).
- `styles.css:1473` hero glow `rgba(91, 157, 255, .22)`.
- `styles.css:539` auth side gradient `#0f172a, #14284d, #1b4f8f` (navy to blue; already close to option A's hero).
- `index.html` boot spinner `#5b9dff`.
The rest (about 90) are intentional exceptions listed in DESIGN.md (certificate, code box, illustrations) and do not change with any option.

Verification after applying: `npm run test:contrast`, the other gates, and before and after screenshots in both themes.
