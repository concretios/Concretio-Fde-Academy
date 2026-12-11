# Round 3 plan: pagination, Members, FDE detail, Course page, Insights "Time by course"

Source: the user's latest feedback (two screenshots plus text). Branch `feat/full-ui-revamp`. All earlier rules still bind: no new features or invented data, existing copy and flows stay, blue accent, 32/16/12 spacing, one page-top anatomy (`PageHead` with kicker, title, `trail`, `actions`), shared table system, overlay rules, widths 1440, 1024 and 820 (no phone work, no horizontal overflow).

## Work items

| # | Item | What the user said | Owner files |
|---|---|---|---|
| P | Real pagination on every table | "we haven't added pagination except Show more in all tables" | `src/ui/Pager.tsx` (new, exported from `src/ui/index.tsx`), `useTablePage` internals in `src/pages/Dashboards.tsx`, `src/ui/PagedList.tsx`, pager CSS in `src/styles.css` |
| M | Members and roles table | "not in sync, too much spacing, needs revamping" | `src/pages/Users.tsx`, `src/styles/admin-members.css` |
| F | FDE detail page (first screenshot) | "this page also needs revamping" | `src/pages/Admin.tsx`, `src/styles/admin-fde.css` |
| C | Course page (second screenshot, `#/courses/<slug>`) | "this page also needs revamping" | course page code in `src/pages/Courses.tsx`, `src/styles/learner-core.css` |
| I | Insights, "Time by course" box | "redesign the time by course box / plan" | `src/pages/Insights.tsx` (that panel only), `src/styles/admin-insights.css` |

## Pagination design (P)
- Page-based, not "Show more": a footer with `Showing 11-20 of 52`, Previous and Next buttons, and numbered pages (first, last, current and its neighbours with ellipses). Page size stays what each caller passes today.
- Keep the return shape of `useTablePage` exactly (`rows`, `body`, `foot`, `wrap`) and the `PagedList` props, so no caller changes. Page resets to 1 when the item count shrinks below the current page.
- A table's height is then bounded by its page size, so the page cannot grow. `wrap` no longer needs the scroll cap.
- Accessible: a `nav` with `aria-label`, `aria-current="page"`, buttons not links, focus moves to the table or list start after a page change without scrolling the page away, live region announces the range.
- Radix is not needed; this is plain buttons. Use existing `IconButton`/`Button` and tokens. Both themes.
- Every consumer is covered by the two helpers (Dashboards, Admin, Users, Insights people, CourseMembers, DueDates, Groups, Activity, Home panels). The agent greps for any other "Show more" or ad-hoc paging and reports it instead of editing files it does not own.

## Members and roles (M)
Today: Role dropdown, Status, Last active and Joined are spread across wide gaps, Last active and Joined are right-aligned while Role and Status are left-aligned, so the columns look unrelated. Goal: one alignment rule (text left, numbers and dates with a consistent rule), tighter column widths, one row height, no big gaps at 1440, same on the Teams tab, and the Actions column stays the last, sticky, icon-only column. All behaviour stays (role change, enable/disable, reset link, unlock, tabs, search, filter).

## FDE detail (F)
Today: seven filter controls wrap over two uneven rows with a separate chip row, six KPI tiles, then a seven-column table whose rows are tall because name, email and a program chip stack. Goal: one tidy toolbar (search first, filters grouped, Refresh and Download CSV at the end), chips and KPI tiles aligned to one grid, compact rows with a consistent column rhythm, the same table anatomy as Members. Keep every filter, the sort, the CSV export, row click and the detail drawer.

## Course page (C)
Today: stacked full-width rows, a thin progress card, and the page top differs from the rest. Goal: the standard page top, a progress summary card with the certificate action, and the lesson list as the shared card or row anatomy used elsewhere, using the width sensibly at 1440 (main column plus a right rail only for content that already exists). Keep all lessons, statuses, the quiz row, certificate and Edit course actions.

## Insights "Time by course" (I)
Today: a narrow list of ranked rows beside the 14-day chart, with a lot of empty space under it, numbers 1 to 4, truncated names and a bar per course. Goal: plan first (a short design note in the agent's report), then redesign so it is insightful using only data already on the page: share of total time per course, the time, and clear names (no mid-word truncation where space allows). Panel height should follow the chart beside it without stretching empty space. Both Me and Organisation tabs if they have the same box.

## Execution
- Five Sonnet agents in parallel on disjoint files (table above). They do not commit; the lead reviews and commits.
- New CSS goes only in the owner's file (the three admin files were created empty and are imported in `src/main.tsx`). `src/styles.css` belongs to P alone. No agent edits another owner's file; needs are reported.
- Gates after merge: `typecheck`, `build`, `test:ui-helpers`, `test:contrast`, `check:links`, `test:sf-path`, `test:api`, screenshots at 1440, 1024, 820 in light and dark.
- Then relaunch the Task 10 QA agents against the final UI.
