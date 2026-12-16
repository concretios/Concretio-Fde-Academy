# Design: Academy UI/UX revamp (look and layout patterns borrowed from the reference mockup (visual reference only; the product stays FDE Academy))

Branch `feat/full-ui-revamp` (from `origin/production` 8a4c06b). On approval this doc moves to `docs/superpowers/specs/2026-12-10-ui-revamp-design.md` and the mockup to `docs/design/mockup-a.html`.

## Why
Users say the UI is poorly designed and not layout friendly. Goal: a layout that is easier to use, a more vibrant on-brand light theme (Concretio palette from `mockup-a.html`), purposeful motion, and proven components instead of hand-written ones, **without changing any existing feature or flow**.

Surface mode: **Operate** (people come to finish a task: a lesson, a quiz, a team review, an admin change). Design philosophy that follows from it: the tool disappears into the task; familiarity is a feature; brand lives in precise details; motion explains state, never decorates.

## Goals
1. **Layout**: Reference-inspired shell (navy sidebar, the existing nav groups and labels, "Next step" button, consistent page head), main column plus right rail where the page already has secondary content, stepper-style path cards, tables with pills and progress, lesson as outline / content / side panel. Structural responsive behaviour on every page.
2. **Color**: Concretio light palette from the mockup; contrast checked; dark theme kept and re-checked.
3. **Motion** (`motion` for React): only where it shows state, continuity or feedback (see Motion).
4. **Components**: restyle and extend the existing `src/ui` set; add Radix primitives only where they replace hand code or close an accessibility gap.
5. **Zero functional regression** (see Safety net).

## Non-goals and anti-goals
- No new features: no rule-based assignment, path builder, LinkedIn share, streaks, recommendations, partner role, badge catalogue page, or mockup sample data.
- No change to routes, roles, `ROUTE_ROLES`, `linksFor` visibility, API, DB, store, auth, router logic or content files. Module `number` stays (used by `lib/tree.ts` PART_NAMES mapping and the `m.number >= 3` gate in `lib/stats.ts:132`). No module reorder unless the user names an order.
- Failure even if it "works": a role gains or loses access; page behind a modal scrolls or is clickable; something draws above a modal; clipped popovers; double scrollbars; motion that makes people wait or ignores reduced-motion; a big-bang diff that cannot be reviewed or reverted per area.

## What already exists (reuse, do not rebuild)
- `src/ui/index.tsx`: `Button` (primary/ghost/danger, sm), `LinkButton`, `Card`, `Badge` (ok/accent/warn/bad/info), `Progress`, `Ring`, `BackLink`, `Crumbs`, `PageHead`, `Tabs`, `CopyButton`, `CodeBox`, `ConceptDrawer`, `Rich`. **Restyle these in place and keep their props backward compatible**, so every caller keeps working; add new optional props only.
- `src/ui/Modal.tsx`: single overlay primitive (portal, `useScrollLock`, `useFocusTrap`, Esc closes top layer only, `role=dialog aria-modal`). Stays the base for every overlay.
- `src/ui/confirm.tsx`, `src/ui/icons.tsx`, `Dashboards.tsx` `Kpi`/`Panel`/`Avatar`.
- CSS animations already exist across `styles.css` with `prefers-reduced-motion` blocks (onboarding, tree, admin drawers, celebration, builder, verify, insights, YouTube). Keep them in CSS; do not port to `motion`.
- Print stylesheet (`styles.css:753`) for certificates (`Certificate.tsx`, `Certificates.tsx` use `window.print()`).
- Mermaid diagrams theme off `dark ? 'dark' : 'neutral'` (`Diagram.tsx:22`).
- Router uses manual scroll restoration (`router.ts:44`); unsaved-changes guard in `lib/unsaved.ts`.

## Design system (written to DESIGN.md as step 0, the single rulebook for every page)
- **Color**: mockup tokens (`--bg #f4f6fa`, `--surface #fff`, `--surface2 #eef1f7`, `--border #dfe4ee`, `--text #0f172a`, `--muted #5a6578`, accent `#f5ba2f`, accent-soft `#fdf3d6`, accent-ink `#8a5a00`, status ok/bad/warn/info with soft backgrounds, navy `#0f172a`). "Catchy" comes from the navy sidebar against the cool background and yellow used **only** for primary actions, current selection and state markers; no blanket tinting of cards. Yellow is never text on white; check `--accent-ink` and every status pair to WCAG AA. Sidebar is the second neutral layer.
- **States** defined once as tokens: hover, focus-visible ring, active, disabled, selected, loading, error, success, info.
- **Type**: Inter for body, labels, data and buttons; Poppins for headings only (both already loaded). Fixed rem scale, ratio about 1.125 to 1.2, no fluid sizes. Lesson prose capped at 65 to 75ch.
- **Layering**: one z-index scale as CSS variables (`--z-sticky` < `--z-sidebar` < `--z-popover` < `--z-modal` < `--z-toast`).
- **Components**: every interactive component ships default, hover, focus, active, disabled, loading, error. Skeletons instead of spinners inside content. Empty states say what to do next using existing copy where it exists.

## Motion (thesis)
- **Feedback** (100 to 150 ms): button press, quiz answer select and result, toggle, copy.
- **Continuity** (300 ms in, ~200 ms out, `cubic-bezier(0.16,1,0.3,1)`): modal and drawer enter/exit via `AnimatePresence` inside `Modal.tsx`; progress bar fill when value changes; tab panel switch.
- **Navigation**: entry-only opacity fade (150 to 200 ms) keyed on route. **No exit animation and no `mode="wait"`**, so the old page never stays mounted (avoids double effects such as heartbeat, data fetch, unsaved guard) and router scroll restoration is unaffected.
- **Focal moment**: the existing `Celebration.tsx` (milestone, certificate) stays the one authored moment.
- **Not used**: scroll reveals, page-load choreography, staggered sections, parallax, hover that moves the hovered element (a child moves instead).
- `<MotionConfig reducedMotion="user">` at the root; reduced motion removes movement but keeps fades that confirm an action. `LazyMotion` + `domAnimation` to keep the bundle small.
- Modal exit must not delay cleanup: scroll lock, focus trap and focus return release when close starts; `isTopLayer` ignores a panel that is exiting.

## Layout and responsive
- Breakpoints: desktop (sidebar + main + rail), below ~1200px rail moves under main and the lesson side panel collapses, below ~980px sidebar becomes the existing mobile bar + drawer (on `Modal`).
- Tables become stacked rows on phones; no horizontal page overflow anywhere; tall modals scroll inside (`max-height` in `dvh`, safe-area padding); popovers portal to body.
- Right rail only with existing content (progress, badge/certificate status, assigned-by, due dates, KPIs); otherwise main goes full width.
- "Next step" shows for any learner whose next lesson or course the app already computes (reuse `stats.ts` / Overview logic), hidden otherwise; groups with no visible links hide their heading.

## Libraries
`motion`, and only the Radix packages a page actually needs (likely tabs, tooltip, dropdown-menu, popover). Exact-pinned like existing deps, versions checked with `npm view` at install. Not Tailwind, shadcn, MUI or Mantine (would fight the CSS-variable theme and force a rewrite). Bundle measured before/after; stop and report if gzip grows more than ~60 KB.

## Safety net (keeps functionality intact)
1. **Behaviour-preserving diff rule**: page changes touch JSX structure, class names and styles only. Any change to a handler, prop flow, condition, effect, data call or string shown to users is called out in the commit message and checked by hand. `ROUTE_ROLES` and `linksFor` conditions must be unchanged in the final diff (grep check).
2. **Flow inventory before work**: a route x role matrix (admin, manager, learner, guest/public) listing each page and its key actions (lesson complete, quiz submit and retry, certificate print, verify lookup, course builder save/publish, due date set, group edit, user role change, onboarding, search palette, notifications, theme toggle, profile menu, unsaved guard). Every step is checked against it.
3. **Baseline screenshots** of every route per role, light and dark, desktop/tablet/mobile, captured before step 1 and compared after each step.
4. **Backward-compatible CSS**: existing class names stay valid until the final cleanup step; removed classes are grepped for zero use first.
5. **Special cases checked each step**: certificate print/PDF output, Mermaid diagram colours in both themes, YouTube player, Tree animation, Celebration, verify page (public, no shell), splash/auth/onboarding gates.
6. **Gates per commit**: `npm run typecheck`, `npm run build`, `test:ui-helpers`, `check:links`, `test:sf-path`, `test:api`; browser check of the touched flows.
7. **Reversible**: one commit per step, each revertable on its own; one PR to `production` reviewed commit by commit; no push without asking.

## Order of work
0. PRODUCT.md (short interview with the user) and DESIGN.md (system above); flow inventory; baseline screenshots; copy mockup into `docs/design/`.
1. Tokens, type scale, state tokens, z-index scale, focus ring, `MotionConfig` / `LazyMotion`.
2. Restyle `src/ui` components in place, add Radix where needed, add motion to `Modal.tsx`.
3. Shell: sidebar, mobile bar/drawer, page head, route fade.
4. Learner pages: Home (`CatalogPage home`), Courses/Course, Journey/Tiers/Tree, Learn (lesson, quiz), Certificate(s), Wall, Overview.
5. Manager and admin pages: Dashboards (`TeamPage`, `AdminHome`), Insights, DueDates, Groups, Users, Admin, Activity, CourseBuilder, CourseMembers.
6. Overlay, overlap and scroll audit; dark-mode contrast; responsive pass; remove dead CSS.
7. Review: design critique, accessibility/performance audit, motion capture (normal and reduced) reviewed fresh, final polish.

## Execution: multi-agent setup (requested by user)
Rule that shapes it: shared files (`styles.css` tokens, `src/ui/*`, `Modal.tsx`, `Sidebar.tsx`, `App.tsx`, `main.tsx`, `lib/*`) are edited by one owner only, so parallel agents never collide. At most 4 agents at a time.

**Phase A, foundation (lead agent = this session, sequential).** Steps 0 to 3: PRODUCT.md interview with the user, DESIGN.md, flow inventory, baseline screenshots, tokens, `src/ui` restyle, Modal motion, shell. The lead also creates three empty area stylesheets imported from `main.tsx` (`src/styles/learner-core.css`, `src/styles/learning.css`, `src/styles/admin.css`) so page agents never touch `styles.css`. Commit and gates before Phase B.

**Phase B, page migration (3 builder agents in parallel, each in its own git worktree branched from the Phase A commit).**
| Agent | Pages (only these files) | CSS file |
|---|---|---|
| Learner core | `Courses.tsx` (catalog, course, profile), `Journey.tsx`, `Tiers.tsx`, `Tree.tsx` styling, `Overview.tsx`, `Wall.tsx`, `Start.tsx` | `learner-core.css` |
| Learning flow | `Learn.tsx`, `Quiz.tsx`, `Exercises.tsx`, `Blocks.tsx`, `GoDeeper.tsx`, `Certificate.tsx`, `Certificates.tsx` (incl. verify page), `Practice.tsx`, `Salesforce.tsx` | `learning.css` |
| Admin and manager | `Dashboards.tsx`, `Insights.tsx`, `DueDates.tsx`, `Groups.tsx`, `Users.tsx`, `Admin.tsx`, `Activity.tsx`, `CourseBuilder.tsx`, `CourseMembers.tsx` | `admin.css` |
Each brief carries: this doc, DESIGN.md, the flow inventory rows for its pages, the behaviour-preserving diff rule, the file allowlist (anything outside it is reported, not edited, including needed changes to `src/ui`), and the gates to run (`typecheck`, `build`, the four test scripts). Each returns a commit per page plus a one-line list of anything it could not do inside its allowlist. The lead merges the three branches one at a time, reruns all gates after each merge, and handles any shared-file requests itself.

**Phase C, verification (up to 4 read-only agents).**
- QA by role: learner, manager, admin, each walking its rows of the flow inventory in light and dark at three widths, diffing against the baseline screenshots, and running the overlay and overflow checks. They share one dev server (`npm run dev:full` with `seed:demo` data and one demo account per role). If only one browser tool can run at a time, these three run one after another instead of in parallel.
- Motion reviewer (fresh, no history): reviews normal and reduced-motion captures of modal, drawer, route change and progress fill.
Findings come back as a ranked list with screenshots; the lead fixes them in one batch and reruns Phase C once.

**Phase D, review.** One design critique and accessibility/performance audit pass, then the final polish by the lead. Then one PR to `production`, opened only when the user asks.

## Verification
- Static gates above; bundle delta recorded.
- Playwright walk of the flow inventory for each role in light and dark at desktop, tablet, mobile; screenshot diff against baseline; console errors none.
- Overlays: with each one open (Modal drawers/dialogs, confirm, SearchPalette, Notifications, ProfileMenu, Celebration, mobile drawer, CourseBuilder dialogs) wheel/touch/keyboard scroll does not move the page; Tab stays inside; Esc closes the top one and focus returns; nested overlays release the lock only when the last closes; nothing above a modal; popovers not clipped.
- Overflow sweep: `scrollWidth > clientWidth` on every page; keyboard-only walk; WCAG AA contrast on all token pairs.
- Motion: reduced-motion makes movement instant; route change never mounts two pages; modal close releases scroll immediately.
- Certificate print preview matches the current output; Mermaid readable in both themes.

## Left to the builder
Exact spacing/radius within the mockup's range; which Radix packages; per-page layout details within the patterns above.
