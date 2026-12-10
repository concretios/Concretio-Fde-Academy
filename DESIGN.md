---
name: FDE Academy
description: Calm operate-surface learning app; navy sidebar on a cool background, yellow only for the next action.
colors:
  bg: "#f4f6fa"
  surface: "#ffffff"
  surface2: "#eef1f7"
  border: "#dfe4ee"
  text: "#0f172a"
  muted: "#5a6578"
  accent: "#f5ba2f"
  accent-soft: "#fdf3d6"
  accent-ink: "#8a5a00"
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

Surface mode is Operate: people open the app to finish a lesson, a quiz, a team review or an admin change. The tool disappears into the task, familiarity is a feature, brand lives in precise details, and motion explains state. A deep navy sidebar sits against a cool pale background; content lives on white surfaces with thin borders; yellow appears only where the person should act or where they are.

**Key Characteristics:**
- Navy sidebar is the second neutral layer; cards are not tinted.
- Yellow (`--accent`) on primary actions, the current selection and state markers only. Never as text on white, never as a blanket card tint.
- Main column plus an optional right rail, only when the page already has secondary content (progress, badge or certificate status, due dates, KPIs).
- Layout friendly at every width: no horizontal page overflow from 360 px up.
- Show only data the app already has.

## Colors

Cool neutrals, one warm accent, status colours that always carry a soft background. Contrast target: WCAG 2.2 AA on every text pair (4.5:1 body, 3:1 large text and UI parts). When a pair fails, darken the text or ink; never lighten it. `npm run test:contrast` (Task 2) enforces it.

### Light theme tokens
- **Background** `--bg #f4f6fa`: page canvas.
- **Surface** `--surface #fff`: cards, tables, inputs, modals.
- **Surface 2** `--surface2 #eef1f7`: hover rows, table heads, code chips, inset areas.
- **Border** `--border #dfe4ee`: hairlines on cards, inputs, dividers.
- **Text** `--text #0f172a`; **Muted** `--muted #5a6578` (secondary text, labels, hints; must pass on surface).
- **Accent** `--accent #f5ba2f`: fill for primary buttons, current nav item marker, selected state, progress and state markers. Text on it is `--accent-text` (dark ink).
- **Accent soft** `--accent-soft #fdf3d6`: selected row or chip background. **Accent ink** `--accent-ink #8a5a00`: the only way yellow family appears as text or link colour on white.
- **Navy** `#0f172a`: the sidebar and mobile drawer. Sidebar tokens `--side-bg`, `--side-text`, `--side-muted`, `--side-hover`, `--side-line`, `--side-active-bg`, `--side-active-text`; the white Concretio logo shows on navy without a filter.
- **Status**: `--ok`, `--bad`, `--warn`, `--info`, each with a `-soft` background. Status text always sits on its own soft background or on white, and each pair is contrast checked.

### Dark theme
Dark keeps its own values (deep blue-black canvas, raised surfaces, lighter accent ink, sidebar darker than the canvas). Same roles as light, same states, same AA rule. No light-only hard-coded colour may remain in any restyled component or page; use tokens. Exceptions that stay light by design: printed certificates and the code box.

### Named Rules
**The Yellow Means Act Rule.** Yellow is for a primary action, the current selection or a state marker. If a screen has more than one yellow button in view, one of them is wrong.
**The Never-On-White Rule.** Yellow as text colour on a white surface is forbidden; use `--accent-ink`.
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
- Page head: kicker, title, optional back link, optional lead text, actions on the right (wrap below on narrow widths).
- Right rail appears only with existing content. With none, main uses the full width.
- Popovers portal to `body` so the sidebar and cards never clip them.

## Elevation & Depth

Tonal layering first, shadow second. Canvas (`--bg`) then surface (white, 1 px border) then raised (popover, menu, shadow). Resting cards use the border and at most a faint shadow; strong shadow is for overlays only. Hover and selection change colour, not elevation.

### Layering (z-index scale, CSS variables)
`--z-sticky` < `--z-sidebar` < `--z-popover` < `--z-modal` < `--z-toast`. Nothing paints above a modal; every overlay uses one of these tokens, no raw z-index numbers in component CSS.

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
Primary (yellow fill, dark text), ghost (transparent with border), danger (`--bad`). Size default and `sm`. Props stay `variant`, `size`; new `loading` is optional. One primary per view.

### Cards / containers
Surface, 1 px border, 12 px radius, 16 to 24 px padding. `StatCard` for KPI numbers (label, value, hint, tone). Page-local ad-hoc card markup is replaced with `Card`.

### Inputs / fields
Surface background, `--border`, 8 px radius, focus ring, error state with text, disabled state. Labels above, hints below, never placeholder-as-label.

### Navigation
Navy sidebar, groups and labels exactly as today ("Courses", "Manage" or "My team"); a group with no visible links is not rendered. Active item: `--side-active-bg` with a yellow marker. Collapse rail, hover peek and folded groups keep working. A "Next step" button above the nav for signed-in learners, yellow, hidden when collapsed or for guests.

### Tabs, badges, progress
Tabs: underline or segmented with the selected state in `--accent`/`--selected`, panel switch fade 150 ms. Badges: status tones with soft backgrounds (ok, accent, warn, bad, info). Progress: neutral track, accent fill, value change animated.

### Tables
Header row on `--surface2`, 1 px row dividers, status pills and progress bars in cells, row hover `--hover`. Below 640 px rows stack with label and value pairs.

### Overlays
Modal and drawer share one primitive. Enter ~300 ms, exit ~200 ms. Focus trap, Esc closes the top layer only, scroll lock and focus return release the moment closing starts, the exiting panel is `inert` and `aria-hidden`. Tall content scrolls inside the panel.

### Empty and loading
`EmptyState` says what to do next, using existing copy where it exists. `Skeleton` replaces spinners inside content.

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
- **Don't** put yellow text on white, or tint whole cards yellow.
- **Don't** change routes, roles, `ROUTE_ROLES`, `linksFor` conditions, API, store, auth or content, or the module `number`.
- **Don't** introduce mockup copy, sample data or features (assignment rules, path builder, LinkedIn share, streaks, recommendations, badge catalogue).
- **Don't** animate on scroll, stagger sections, or move a hovered element.
- **Don't** use raw z-index numbers, one-off font sizes, or `outline: none` without a replacement ring.
