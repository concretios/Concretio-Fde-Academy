---
name: FDE Academy
description: Calm operate-surface learning app; navy sidebar on a cool background, one blue accent for the next action, amber only for warnings.
colors:
  bg: "#eaeff7"
  surface: "#ffffff"
  surface2: "#f4f6fb"
  surface3: "#e4e9f1"
  border: "#e1e6ef"
  text: "#0f172a"
  text-2: "#334155"
  muted: "#5a6578"
  link: "#1a5fc0"
  accent: "#2563eb"
  accent-soft: "#e8f0ff"
  accent-ink: "#1d4fd8"
  navy: "#0f172a"
typography:
  heading:
    fontFamily: "Poppins, Inter, Segoe UI, system-ui, sans-serif"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Inter, Segoe UI, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
---

# Design System: FDE Academy

This is the rulebook every revamp task cites. It describes the target, not what ships today. Task 2 and later put it into `src/styles.css` and `src/ui`; after Task 5 the Impeccable `document` step corrects this file to what shipped. The reference mockup (`docs/design/mockup-a.html`) supplies palette, spacing, component look and layout patterns only. The product stays FDE Academy: keep the "Academy" label, logo, page names, nav labels and every existing string. Never "Campus", never the mockup's people, courses, badges or text.

## Overview

**Creative North Star: "The quiet workbench."**

Surface mode is Operate: people open the app to finish a lesson, a quiz, a team review or an admin change. The tool disappears into the task, familiarity is a feature, brand lives in precise details, and motion explains state. A deep navy sidebar sits against a cool pale background; content lives on white surfaces with thin borders; blue appears only where the person should act or where they are. Blue is the only accent; amber (`--warn`) is a warning status colour, never an accent.

**Key Characteristics:**
- Navy sidebar is the second neutral layer; cards are not tinted.
- Blue (`--accent`) on primary actions, the current selection and state markers only. Text uses `--accent-ink`; never a blanket card tint. Amber is for warnings only.
- Main column plus an optional right rail, only when the page already has secondary content (progress, badge or certificate status, due dates, KPIs).
- Layout friendly at every width: no horizontal page overflow from 360 px up.
- Show only data the app already has.

## Colors

Cool neutrals, one warm accent, status colours that always carry a soft background. Contrast target: WCAG 2.2 AA on every text pair (4.5:1 body, 3:1 large text and UI parts). When a pair fails, darken the text or ink; never lighten it. `npm run test:contrast` (Task 2) enforces it.

### Light theme tokens
- **Background** `--bg #eaeff7`: page canvas, cool and a step deeper than white so cards lift off it.
- **Surface** `--surface #fff`: cards, tables, inputs, modals; always with `--shadow` (`0 1px 2px rgba(15,23,42,.06), 0 6px 16px rgba(15,23,42,.06)`).
- **Surface 2** `--surface2 #f4f6fb`: panel header band, table heads, hover rows, inset areas. **Surface 3** `--surface3 #e4e9f1`: progress track, count chips.
- **Border** `--border #e1e6ef` (lighter: the shadow does the lifting), `--border-strong #c9d1de`.
- **Text** `--text #0f172a`; **Text 2** `--text-2 #334155` (table header text, between muted and text); **Muted** `--muted #5a6578` (secondary text, labels, hints; passes on surface, surface2 and bg).
- **Link** `--link` = `--accent-ink #1d4fd8`, hover `--link-hover #1e3a8a`: every text link. No underline at rest except inside running text (paragraphs, lesson text), where blue alone is under 3:1 against body text (WCAG 1.4.1); underline on hover. Panel links ("Full log", "Course builder") are `--link` 600 text with a trailing arrow. `--accent-ink` is no longer a link colour; it stays for the pill, accent badges and eyebrows.
- **Supporting chip tones** (chip strength only, never a card fill): blue `--info`/`--info-soft`, green `--ok`/`--ok-soft`, amber `--warn`/`--warn-soft`, navy `--navy-ink`/`--navy-soft (#e3e8f2)`. Utility classes `.tone-blue|green|amber|navy` set `--tone-bg`/`--tone-fg` for any chip.
- **Hero band** `--hero-from #0f172a` to `--hero-to #1a2d55`, `--hero-text #fff`, `--hero-muted #8b98ae`.
- **Buttons**: primary blue `--accent #2563eb` with white text (`--accent-text`), hover `--accent-hover #1d4fd8`, a 1px darker bottom edge `--accent-edge #1e3a8a`; secondary white with a softened navy border `--btn-line #75829b`. On the navy hero band the primary action is white with navy text (`--hero-btn`), since blue on navy is under 3:1. Progress fill is a blue to teal gradient (`--accent` to `--accent-2 #0ea5a4`), `--ok` when complete, 8 px tall on `--surface3`.
- **Accent** `--accent #2563eb`: fill for primary buttons, selected state, focus ring, progress and state markers. Text on it is `--accent-text` (white, 5.2:1).
- **Accent soft** `--accent-soft #e8f0ff`: selected row, page pill or chip background. **Accent ink** `--accent-ink #1d4fd8`: accent text and links on white and on soft. **Teal** `--teal #0f766e` / `--teal-soft #dcf3f1`: third KPI chip tone (average progress).
- **Navy** `#0f172a`: the sidebar and mobile drawer. Sidebar tokens `--side-bg`, `--side-text`, `--side-muted`, `--side-hover`, `--side-line`, `--side-active-bg`, `--side-active-text`; the white Concretio logo shows on navy without a filter.
- **Status**: `--ok`, `--bad`, `--warn`, `--info`, each with a `-soft` background. Status text always sits on its own soft background or on white, and each pair is contrast checked.

### Dark theme
Dark values (Task 4c): `--bg #0a0f18`, `--surface #151d2a`, `--surface2 #1b2434`, `--surface3 #273245`, `--border #253144`, `--text-2 #c3ccd9`, `--accent #2563eb` (white text still passes), `--accent-soft rgba(59,130,246,.16)`, `--accent-ink` = `--link #8db4ff`, `--teal #5eead4` on `--teal-soft #12302e`, `--focus #6ea8ff`, `--navy-soft #22304a` / `--navy-ink #d5deeb`, hero `#13213d` to `#1b3360` with `--hero-muted #a9b5c8`, `--btn-line #62749a`, a light shadow (`0 1px 2px rgba(0,0,0,.4), 0 4px 12px rgba(0,0,0,.16)`): lift comes from lighter surface steps, not heavy shadow. Dark keeps its own values (deep blue-black canvas, raised surfaces, lighter accent ink, sidebar darker than the canvas). Same roles as light, same states, same AA rule. No light-only hard-coded colour may remain in any restyled component or page; use tokens. Exceptions that stay light by design: printed certificates and the code box.

### Named Rules
**The Blue Means Act Rule.** Blue is the only accent: a primary action, the current selection or a state marker. If a screen has more than one blue filled button in view, one of them is wrong.
**The Amber Is Warning Rule.** Amber/yellow (`--warn`, warn badges, "needs attention" counts) is a status colour only, never an accent. The Concretio logo image is unchanged.
**The Darker-Not-Lighter Rule.** To fix a failing pair, darken the text; keep the brand fill.

## Typography

**Heading font:** Poppins (headings only), fallback Inter, Segoe UI, system-ui.
**Body font:** Inter for body, labels, data, tables and buttons.
**Mono:** the system mono stack for code.

Both fonts are already loaded. A fixed rem scale with a ratio of 1.125 to 1.2 between steps; no fluid or `clamp()` type sizes.

### Hierarchy (target scale)
- **Caption / label** 0.8125rem, 500; used for table heads, hints, badges.
- **Body** 0.9375rem, 400, line-height 1.6. Tables and dense data may use 0.875rem.
- **Lead / h4** 1.0625rem, 600.
- **h3** 1.1875rem, 600, Poppins.
- **h2** 1.3125rem, 600, Poppins.
- **h1 / page title** 1.5rem to 1.75rem, 600, Poppins, `letter-spacing: -0.01em`.
- **Prose** (lesson text, long copy): body size, capped at 65 to 75ch.

### Named Rules
**The Heading-Only Poppins Rule.** Poppins never sets buttons, labels, data or body text.
**The Fixed Scale Rule.** Every font size is one of the scale tokens; no one-off sizes.

## Layout

Spacing runs on a 4 px base: 4, 8, 12, 16, 24, 32, 48. Cards pad 16 to 24. Section gaps 24 to 32.

- **Desktop (above ~1200 px):** sidebar (256 px, 72 px rail) + main column + optional right rail.
- **Below ~1200 px:** the right rail moves under the main column; the lesson side panel collapses under the content.
- **Below ~980 px:** the sidebar becomes the existing mobile bar plus drawer (the drawer is a `Modal`).
- **Below 640 px:** tables become stacked rows; nothing scrolls the page sideways. Modals scroll inside themselves (`max-height` in `dvh`, safe-area padding).
- Page head: see "Page top" below.
- Right rail appears only with existing content. With none, main uses the full width.
- Popovers portal to `body` so the sidebar and cards never clip them.

### Spacing scale and symmetry rules
`--space-1..8` are 4, 8, 12, 16, 24, 32, 40, 48 px; gaps and paddings use these steps only.
- Equal height only for cards of one kind: `.kpis`, `.grid.c*`, `.tcards` use `align-items: stretch`. Side-by-side list panels (`.dgrid`) use `align-items: start`: the main column and the right rail are two independent stacks, so neither has dead space; lists inside a `.dgrid` panel cap at 480 px and scroll inside (and long lists use `PagedList`). (Task 4c amends Task 4 step 4c.)
- **Section rhythm:** 32 px between page sections (`.page-gap`), 16 px between cards, 24 px page padding at desktop (16 px below 860 px), a section title 8 px above its content (`.dsec`).
- `StatCard` is the only KPI template: label row, value row, hint row (`min-height` for two lines), so a row of tiles lines up. `Kpi` in `Dashboards.tsx` shares its CSS (`.kpi`) until pages move to `StatCard`. Five tiles share one row from 700 px.
- `Panel` (`.panel`) is a flex column: the header (`.panel-head`) has one fixed height (56 px, auto below 600 px) with an ellipsised title, and the body fills the cell (`flex: 1; min-height: 0`); lists inside keep their rows at the top.
- Card titles clamp to two lines (`.clamp-2`, course and group cards). Time stamps, counts and scores use tabular numerals so columns line up; baseline alignment in feeds.
- Tabs scroll sideways instead of wrapping (`.tabs`, `.mbrtabs`); tables scroll inside `.matrixwrap` with a sticky first column; grids use `minmax(min(100%, X), 1fr)` so nothing is wider than its container.

### Page top
Every page starts with `PageHead`, left aligned on the same edge as the content, in this order: trail, pill, title, subtitle; `actions` sit right of the block from 820 px and stack under it below; 24 px to the first content row.
- **Trail (breadcrumbs only, no separate back button):** `trail={[{label, href}]}` lists the ancestors as links with chevron separators (muted, 0.8125rem), above the pill, 12 px gap. The current page is the title, so it is not repeated in the trail. Top-level pages (every item in the sidebar) have no trail. Below 640 px the trail shows only the last ancestor as one "<" link. `back` is a deprecated alias that renders a one-item trail ("Back to " removed, first letter capital); `Crumbs` and `BackLink` stay exported until pages stop using them.
- **Pill (`kicker`):** inline-flex, 4 px 10 px, full radius, `--accent-soft` background, `--accent-ink` text (contrast checked by `test:contrast`), 0.75rem Inter 600, 0.04em tracking, not all caps; 8 px under.
- **Title:** Poppins 600, 1.75rem / 1.2 (2rem from 1440 px), -0.01em, `text-wrap: balance`; 8 px under.
- **Subtitle:** Inter 400, 1rem / 1.55, `--muted`, max 65ch.

## Elevation & Depth

Figure and ground: the canvas (`--bg #eaeff7`) is a visible step below the white surface, and every resting card, panel, KPI and table wrapper carries the layered soft `--shadow` with a light border, so content lifts off the page. Panel headers sit on a `--surface2` band with a 1 px divider. Strong shadow (`--shadow-lg`) is for overlays only. Hover and selection change colour, not elevation. Dark theme lifts with lighter surface steps and a faint shadow.

### Focal point
Admin, manager and learner Home open on a navy hero band (navy gradient with a faint blue glow top right, white Poppins title, `--hero-muted` subtitle, blue pill (white on `--accent`), white primary action, the bell inside the band) as the page's single focal point. It is pure CSS: it applies when the sidebar's Home link is `aria-current="page"`. Every other page keeps the light header.

### Active navigation
The current sidebar item has a 14% blue wash, a solid 3 px `--side-accent #5b9dff` bar on the left edge, a blue icon and a white (`--side-strong`) label.

### Layering (z-index scale, CSS variables)
`--z-sticky` < `--z-sidebar` < `--z-popover` < `--z-modal` < `--z-toast`. Nothing paints above a modal; every overlay uses one of these tokens, no raw z-index numbers in component CSS.

## Type roles

Pages use a role, never an ad-hoc size. Each role is a CSS custom property (`--fs-*`) and a utility class (`.t-*`).

| Role | Font | Size / line height | Weight | Colour |
|---|---|---|---|---|
| Page title (`.t-page`) | Poppins | 1.75rem / 1.2 (2rem from 1440 px) | 600 | `--text` (white on the hero band) |
| Section title (`.t-section`, panel and section h2) | Poppins | 1rem / 1.35 | 600 | `--text` (navy) |
| Card title (`.t-card`, `.tcard-title`) | Poppins | 1rem / 1.35, 2 lines | 600 | `--text` |
| Body (`.t-body`) | Inter | 0.9375rem / 1.6 | 400 | `--text` |
| Description (`.tcard-desc`) | Inter | 0.875rem / 1.5, 2 lines | 400 | `--muted` |
| Meta (`.t-meta`) | Inter | 0.8125rem / 1.45 | 400 | `--muted` |
| Label (`.t-label`, KPI label) | Inter | 0.75rem / 1.3 | 600 | `--muted` (uppercase in `.t-label` and table heads, sentence case on KPI tiles) |
| Number (`.t-number`, KPI value) | Poppins | 2rem / 1.15, tabular | 600 | `--text` |
| Link (`.t-link`) | Inter | inherits | 600 in panels | `--link`, underline on hover |

Table header text is `--text-2` on `--surface2`.

## Card anatomy

One template for every card in the app (course, assignment, quiz, tier, module, resource, badge): `.tcard` in `.tcards`.
- 20 px padding, 16 px between cards, 12 px between rows inside.
- Row 1 (`.tcard-top`): a 36 px icon chip (`.tcard-ic`, tone via `.tone-*`) on the left, the status `Badge` on the right.
- Title (`.tcard-title`): 1rem / 1.35 Poppins 600, clamped to 2 lines.
- Description (`.tcard-desc`): 0.875rem / 1.5 `--muted`, clamped to 2 lines.
- Meta row (`.tcard-meta`): 0.8125rem, 16 px icons, 16 px between items.
- Optional progress row (`.tcard-prog`).
- Footer action row (`.tcard-foot`) pinned to the bottom (`margin-top: auto`), so actions line up across a grid.
The existing course card (`.coursecard`) already follows it (20 px padding, 12 px rows, 36 px navy chip, badges right).

### StatCard tones
`StatCard` takes `tone`: a chip colour (`blue`, `green`, `amber`, `navy`) for the icon, or a status (`ok`, `warn`, `bad`) that also colours the value. With no tone, a tile in `.kpis` takes its chip from its place in the row (1 blue, 2 green, 3 amber, 4 navy, 5 blue), which gives admin Home members blue, active this week green, average progress amber, courses navy, new members blue. Value 2rem Poppins 600 `--text`, hint `--muted`.

## Shapes

Radius: 8 px (`--radius-sm`: inputs, buttons, chips), 12 px (`--radius`: cards, tables), 16 px (`--radius-lg`: modals, drawers). Pills use full radius. Borders are 1 px `--border`; focus uses a ring, not a thicker border.

## Components

Every interactive component ships all seven states, driven by tokens: default, hover, focus-visible, active, disabled, loading and error. Tokens: `--focus-ring`, `--hover`, `--selected`, `--disabled`.

| State | Rule |
|---|---|
| Default | Token colours as above. |
| Hover | Background shifts to `--hover`; the hovered element never moves itself (a child, such as an arrow, may). |
| Focus-visible | 2 px `--focus-ring` with 2 px offset on every interactive element, both themes. Never removed without a replacement. |
| Active | Pressed: darker fill or inset; 100 to 150 ms. |
| Disabled | `--disabled` colours, `not-allowed` cursor, `aria-disabled` or `disabled`; not just opacity on text that is already muted. |
| Loading | Buttons show a spinner and stay the same width, `aria-busy`; content areas show a `Skeleton`, not a spinner. |
| Error | `--bad` border and `--bad-soft` message with text, not colour alone; linked to the field with `aria-describedby`. |

### Buttons
Primary (blue fill, white text, 1 px darker bottom edge), secondary (white, softened navy border `--btn-line`), ghost (transparent), danger (`--bad`). Size default and `sm`. Props stay `variant`, `size`; new `loading` is optional. One primary per view.

### Cards / containers
Surface, 1 px border, 12 px radius, 16 to 24 px padding. `StatCard` for KPI numbers (label, value, hint, tone). Page-local ad-hoc card markup is replaced with `Card`.

### Inputs / fields
Surface background, `--border`, 8 px radius, focus ring, error state with text, disabled state. Labels above, hints below, never placeholder-as-label.

### Navigation
Navy sidebar, groups and labels exactly as today ("Courses", "Manage" or "My team"); a group with no visible links is not rendered. Active item: `--side-active-bg` (14% blue wash), a solid 3 px blue bar, blue icon, white label. Collapse rail, hover peek and folded groups keep working. The sidebar holds only the logo with the "Academy" wordmark and the collapse toggle (one row), search, the nav groups and the user menu. Items are 36 px, group headers 24 px, 8 px between groups; the logo row, search and user block stay pinned and only the nav list scrolls (thin themed scrollbar), so the full admin nav fits at 1280x720 with groups open.

### Tabs, badges, progress
Tabs (Radix Tabs underneath, same props, arrow-key navigation): underline with the selected state in `--accent`/`--selected`, panel switch fade 150 ms, scroll sideways when narrow. Badges: status tones with soft backgrounds (ok, accent, warn, bad, info). Progress: 8 px, `--surface3` track, blue to teal gradient fill (`--ok` when complete), value change animated.

### Tables
One spec for both families, `.admtable` (in `.admtablewrap`) and `.matrix` (in `.matrixwrap`), in `src/styles.css` ("Table system"). The wrapper is the card (12 px radius, 1 px border, shadow; inside a `Panel` the panel is the card) and scrolls sideways inside itself, never the page. Header `--surface2`, sticky, 0.75rem Inter 600 `--muted`, 0.04em, sentence case. Cells 12 px 16 px, rows 52 px (`table.compact` 44 px), 1 px dividers, hover `--hover`, selected (`tr.sel`, `aria-selected`) `--selected`, focus ring on focusable rows. Column widths come from content (`table-layout: auto`, a floor per column); the first column never wraps a name and ends in an ellipsis; a `.matrix` pins its first column. Progress cells: one 6 px by 96 px bar with the percent beside it.

Hooks for pages: `th.num`/`td.num` (numbers, durations, percentages, dates: right, tabular numerals, no wrap), `th.end`/`td.end` (status pill or actions at the end: right), `td[data-label]` (label in the phone card), `.tablewrap-scroll` on the wrapper (caps height so the sticky header engages). Until pages add them, CSS heuristics in the same block right-align today's numeric columns.

Below 640 px every `.admtable` row (except the small roles grid) and every `.matrix` whose cells carry `data-label` becomes a labelled card: first cell as the title across the card, other cells in two columns with their `data-label`, status and actions across the card and always visible. An unlabelled `.matrix` keeps scrolling inside its wrapper with the first column pinned.

**Row actions: `IconButton` is the only pattern.** `IconButton({icon, label, onClick, tone?, disabled?})` is a 32 px square (44 px on coarse pointers) with `aria-label={label}` and a Radix Tooltip showing `label` on hover and keyboard focus after about 300 ms. The tooltip portals to `body` at `--z-popover`, so table wrappers with `overflow: hidden` never clip it. It reads in both themes (`--text` on `--surface`, inverted). Because it sits at `--z-popover` it is for page content; do not put one inside a `Modal` (modals paint above it). Icons: `lock`, `unlock`, `send`, `userCheck`, `userX`.

### Overlays
Modal and drawer share one primitive (`src/ui/Modal.tsx`). Enter ~300 ms (`m.div`: scrim fade, panel slide from the edge or scale), exit ~200 ms. Focus trap, Esc closes the top layer only, scroll lock and focus return release the moment closing starts; the app root is `inert` while a modal is open, so the page behind cannot be scrolled, focused or clicked. Every caller stops rendering the `Modal` to close it, so the exit is played by an inert, `aria-hidden` copy of the scrim and panel that fades out on its own. Tall content scrolls inside the panel (`max-height` in `dvh`, safe-area padding). A dialog is centred with auto margins, not `transform`, because motion owns the transform.

### Empty and loading
`EmptyState({title, hint?, action?})` says what to do next, using existing copy where it exists. `Skeleton({className?, lines?})` replaces spinners inside content. `Button` takes `loading`: spinner, same width, `aria-busy`, no clicks.

### Long lists
`PagedList` and `useTablePage` page with the shared `Pager` footer (`src/ui/Pager.tsx`): `Showing 11-20 of 52` on the left; Previous, numbered pages (first, last, current and one neighbour each side, ellipses between) and Next on the right. It is a `nav aria-label="Pagination"` of buttons, `aria-current="page"` on the current number, a polite live region for the range, and it is hidden when everything fits one page. After a page change focus moves to the first row or item. A page's height is bounded by its page size, so nothing scrolls inside itself. `PagedList` keeps an optional "View all" link beside the count.

## Motion

Thesis: motion explains state, continuity and feedback; it never decorates.

- **Feedback** 100 to 150 ms: button press, quiz answer select and result, toggle, copy.
- **Continuity** modal and drawer enter ~300 ms, exit ~200 ms, `cubic-bezier(0.16, 1, 0.3, 1)`; progress fill on value change; tab panel switch.
- **Navigation** entry-only opacity fade, 150 to 200 ms, keyed on route; no exit animation, no wait mode, so the old page is never mounted alongside the new one.
- **Focal moment** the existing `Celebration` is the one authored moment.
- **Not used** scroll reveals, page-load choreography, stagger, parallax, hover that moves the hovered element.
- `<MotionConfig reducedMotion="user">` and `LazyMotion` with `domAnimation` at the root; components use `m.*`. Reduced motion removes movement and keeps fades that confirm an action. Existing CSS animations keep their `prefers-reduced-motion` blocks and stay in CSS.

## Do's and Don'ts

### Do:
- **Do** use tokens for every colour, radius, shadow, z-index and font size.
- **Do** replace page-local markup with `src/ui` components and shared classes.
- **Do** keep certificates printing alone and in light colours in both themes.
- **Do** keep Mermaid diagrams readable on both surface colours.
- **Do** check every text pair for WCAG AA in light and dark.

### Don't:
- **Don't** add Tailwind, shadcn, MUI or Mantine.
- **Don't** use yellow or amber as an accent (it is the warning colour), or tint whole cards with the accent.
- **Don't** change routes, roles, `ROUTE_ROLES`, `linksFor` conditions, API, store, auth or content, or the module `number`.
- **Don't** introduce mockup copy, sample data or features (assignment rules, path builder, LinkedIn share, streaks, recommendations, badge catalogue).
- **Don't** animate on scroll, stagger sections, or move a hovered element.
- **Don't** use raw z-index numbers, one-off font sizes, or `outline: none` without a replacement ring.
