# Leaderboard and Certificate Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** (1) Admins and managers get a leaderboard of who has done how much. (2) The admin Certificates "Issued" tab shows one card per employee, listing their certificates and dates, instead of one row per certificate.

**Architecture:** Both features reuse data the app already sends. The leaderboard is a new tab on Insights built from `/api/admin/cohort` (already scoped: admin sees everyone, manager sees direct reports) and `/api/courses`, ranked by a new pure function. The certificate cards group the existing `/api/admin/certificates` list by person on the client; the server only adds `userId` to each row so grouping never merges two people who share a name.

**Tech Stack:** React 18 + Vite (hash router), hand-written CSS with variables, Express, tsx scripts with `node:assert` for tests.

**Spec:** None written. The request is the 2 enhancements in the conversation; decisions are listed under Global Constraints and Decisions.

**Branch:** `ui-fixes` (cut from `origin/production`). Copy this plan to `docs/superpowers/plans/2026-12-10-leaderboard-and-cert-cards.md` as the first commit.

## Global Constraints

- PRODUCT.md: no new routes or role changes. `ROUTE_ROLES` (`src/App.tsx`) and `linksFor` (`src/components/Sidebar.tsx`) stay untouched. Existing nav labels and copy stay.
- No new dependencies. Hand-written CSS with existing variables (`--surface`, `--border`, `--space-*`, `--fs-meta`), no hard-coded colours, works in light and dark.
- Every page works at 360 px with no horizontal page scroll. WCAG 2.2 AA, keyboard operable, visible focus.
- Never use em dashes in code, comments or copy.
- Only data the app already has: no streaks, badges or recommendations (out of scope per PRODUCT.md).
- Managers see direct reports only; the server already enforces this in `/api/admin/cohort`. Do not add a client-side scope check as a substitute.
- `tsconfig.json` includes only `src` and `shared`. Test scripts live in `scripts/` and run with `tsx`, not typechecked by `npm run typecheck`.

## Decisions (my calls, change before approving if wrong)

| Question | Decision | Why |
|---|---|---|
| Where does the leaderboard live? | New "Leaderboard" tab on `#/insights/leaderboard`, for admin and manager | Insights already has role tabs, so no new route or sidebar item |
| Ranking | Courses completed, then lessons done, then name. Ties share a rank (1, 2, 2, 4) | "Who has done how much", with a stable order |
| Who is ranked | Everyone `/api/admin/cohort` returns, minus disabled accounts. Admin: all members. Manager: direct reports (not the manager) | Same scope as the existing people tables |
| Which courses count | Published courses only | Same as `PeopleView` in `src/pages/Insights.tsx` |
| Card identity | `userId`, never name or email | Two people can share a name; email can be null for removed users |
| Card order | Most recent certificate first, name as tie-break | Admins mostly look for recent issues |
| Revoke | Stays per certificate, inside the card | A revoke applies to one credential, not a person |

## Review Focus

- Two different people with the same name must stay two cards (grouping by `userId`).
- A person with no certificates never appears on the Certificates tab; a person with zero progress still appears on the leaderboard at the bottom.
- A course with no lessons must not count as completed (`pct` is 0 there).
- A certificate whose email is null (user removed) still renders a card without crashing.
- Disabled accounts never appear on the leaderboard.
- Search on the certificates tab matching only one course still shows the person's whole card.
- Revoking one certificate in a multi-certificate card leaves the others "Valid".

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `src/lib/leaderboard.ts` | Create | Pure `rankPeople` |
| `scripts/check-leaderboard.ts` | Create | Test for `rankPeople` |
| `src/pages/Leaderboard.tsx` | Create | `LeaderboardView` component (table, search) |
| `src/pages/Insights.tsx` | Modify | Add the tab and its header copy |
| `server/app.ts:1795` | Modify | Add `userId` to each admin certificate row |
| `scripts/api-smoke.ts:577` | Modify | Assert `userId` is present |
| `src/lib/certGroups.ts` | Create | Pure `groupByPerson` |
| `scripts/check-cert-groups.ts` | Create | Test for `groupByPerson` |
| `src/pages/CertificatesAdmin.tsx` | Modify | `IssuedTab` renders one card per person |
| `src/styles/learning.css` (near `.lf-cert`, line 193) | Modify | Card styles |
| `package.json` | Modify | `test:leaderboard`, `test:cert-groups` scripts |

---

### Task 1: Leaderboard ranking function

**Files:**
- Create: `src/lib/leaderboard.ts`
- Create: `scripts/check-leaderboard.ts`
- Modify: `package.json` (scripts: `"test:leaderboard": "tsx scripts/check-leaderboard.ts"`)

**Interfaces:**
- Consumes: `Person`, `CourseCard`, `summarize` from `src/lib/people.ts` (`Person.course[courseId].pct`, `Person.p.courses[courseId]` with `lessons: Record<string, number>` and `quiz?.passed`, `Person.disabled`).
- Produces:
```ts
export interface LeaderRow {
  id: string; name: string; email: string;
  completed: number;      // published courses at 100%
  lessonsDone: number;    // sum over courses of min(ticked lessons, course.lessons ?? 0)
  quizzesPassed: number;  // courses whose final quiz is passed
  avg: number;            // Person.avg, 0 to 100
  rank: number;           // competition rank, ties share it
}
export function rankPeople(people: Person[], courses: CourseCard[]): LeaderRow[]; // sorted rank asc, then name asc
```

- [ ] **Step 1: Write `scripts/check-leaderboard.ts`.** Build rows with `summarize(rows, courses)` from fake `CohortRow`s (`data` built from `sanitize(...)`/literal `ProgressData` per `shared/progress.ts`) and two fake `CourseCard`s (`lessons: 2`, `questions: 0`, `final: false`; second with `lessons: 0`). Assertions, as `assert.equal` / `assert.deepEqual`:
  - person A finishes course 1 (2 lessons ticked), person B ticks 1 lesson, person C has `data: null`: order is `[A, B, C]` with ranks `[1, 2, 3]`, A.completed 1, A.lessonsDone 2, B.lessonsDone 1, C all zeros.
  - two people with identical stats get the same rank and the next person's rank skips (`[1, 2, 2, 4]`).
  - a disabled person is absent from the result.
  - the zero-lesson course never counts as completed even with progress recorded.
  - lessonsDone is capped at the course's `lessons` (3 ticks on a 2-lesson course gives 2).
- [ ] **Step 2: Run `npm run test:leaderboard`.** Expected: FAIL, cannot find `../src/lib/leaderboard`.
- [ ] **Step 3: Implement `rankPeople`** in `src/lib/leaderboard.ts` with the signature above. Filter `!p.disabled`; sort by `completed` desc, `lessonsDone` desc, `name` asc (`localeCompare`); rank is 1 plus the number of rows strictly ahead on `(completed, lessonsDone)`.
- [ ] **Step 4: Run `npm run test:leaderboard`.** Expected: PASS, exit 0.
- [ ] **Step 5: Commit** `feat: rank people for the leaderboard`.

---

### Task 2: Leaderboard tab on Insights

**Files:**
- Create: `src/pages/Leaderboard.tsx`
- Modify: `src/pages/Insights.tsx` (tab list at lines 24-28, page header copy at lines 30-34, view switch at line 40)

**Interfaces:**
- Consumes: `rankPeople`, `LeaderRow` (Task 1); `summarize`, `CohortRow`, `CourseCard`, `shortTitle` from `src/lib/people.ts`; `useApi` (`src/lib/api`); `useQueryText` (`src/lib/hashQuery`); `Avatar`, `Panel`, `useTablePage` from `src/pages/Dashboards.tsx`; `Progress`, `StatCard`, `EmptyState`, `Skeleton`, `Badge` from `src/ui`.
- Produces: `export function LeaderboardView(): JSX.Element`. In Insights, `type Tab` gains `'leaderboard'`.

- [ ] **Step 1: Create `LeaderboardView`.** Fetch `/api/admin/cohort` and `/api/courses` (published only) exactly as `PeopleView` does (`src/pages/Insights.tsx:220-221`); loading state and error notice copied from its pattern. Render:
  - Three `StatCard`s: people ranked, total course completions, best average.
  - A `Panel` titled "Leaderboard" containing a search input (same markup as `PeopleView`'s `ins-pad` block: "Search name or email") and a `matrix ins-table compact` table paged with `useTablePage(rows, 15)`. Columns: `#` (rank), Person (`Avatar` + name + email, `ins-who` markup), Courses completed (`N of M`), Lessons done, Quizzes passed, Average progress (`Progress` + `%`). Each `td` has `data-label` so the table stacks on phones, like `PeopleTable`.
  - Rank 1 to 3 shown as a plain number with `Badge tone="accent"` for rank 1 only; no medals or decoration (PRODUCT.md principle 1).
  - Empty states: no people ("Nobody to rank yet." for admin, "Nobody reports to you yet. An admin sets this on Members and roles." for manager, text copied from `PeopleView`), and no search match with a "Clear search" button.
- [ ] **Step 2: Wire the tab in `Insights.tsx`.** Add `['leaderboard', 'Leaderboard']` to `tabs` for both manager and admin (after "My team" / "Organisation"). Header title "Leaderboard", description "Who has completed the most, ranked by courses completed, then lessons done." Render `<LeaderboardView />` when `on === 'leaderboard'`.
- [ ] **Step 3: Verify.** Run `npm run typecheck` (Expected: no errors) and `npm run build` (Expected: success).
- [ ] **Step 4: Manual check.** `npm run seed:demo`, restart `npm run dev:full`, open `http://localhost:5173/#/insights/leaderboard`. Sign in as `dana.mehta@example.com` / `demo-password-1` (admin): everyone listed. Sign in as `arjun.rao@example.com` (manager): only direct reports. A learner opening the URL has no Leaderboard tab and the page falls back to "Me". Resize to 360 px: no horizontal page scroll. Toggle dark theme.
- [ ] **Step 5: Commit** `feat: leaderboard tab for admins and managers`.

---

### Task 3: Server returns `userId` on admin certificates

**Files:**
- Modify: `server/app.ts:1795`
- Modify: `scripts/api-smoke.ts:577`

**Interfaces:**
- Produces: each item of `GET /api/admin/certificates` `certificates[]` now also has `userId: string`.

- [ ] **Step 1: Add the failing assertion** after `scripts/api-smoke.ts:577`:
  `check('certificates: every admin row carries its owner userId', adminList.length > 0 && adminList.every((c: { userId: unknown }) => typeof c.userId === 'string' && c.userId.length > 0))`.
- [ ] **Step 2: Run `npm run test:api`.** Expected: the new check FAILS.
- [ ] **Step 3: Implement.** In the `.map` at `server/app.ts:1795` add `userId: c.userId` to the returned object.
- [ ] **Step 4: Run `npm run test:api`.** Expected: all checks pass.
- [ ] **Step 5: Commit** `feat: expose the owner on admin certificate rows`.

---

### Task 4: Group certificates by person

**Files:**
- Create: `src/lib/certGroups.ts`
- Create: `scripts/check-cert-groups.ts`
- Modify: `package.json` (`"test:cert-groups": "tsx scripts/check-cert-groups.ts"`)

**Interfaces:**
- Produces:
```ts
export interface PersonCerts<T> {
  userId: string; name: string; email: string | null;
  certs: T[];      // newest issuedAt first
  latest: number;  // max issuedAt
  revoked: number; // count with status 'revoked'
}
export function groupByPerson<T extends { userId: string; name: string; email: string | null; issuedAt: number; status: 'valid' | 'revoked' }>(certs: T[]): PersonCerts<T>[]; // latest desc, then name asc
```
  `name` and `email` come from that person's newest certificate.

- [ ] **Step 1: Write `scripts/check-cert-groups.ts`.** Assertions:
  - 3 certs for user `u1` and 1 for `u2` give 2 groups; `u1.certs.length === 3`, ordered newest first.
  - two different users both named "Sam Lee" (`u3`, `u4`) stay 2 groups.
  - group order follows `latest` desc; equal `latest` falls back to name asc.
  - `revoked` counts only revoked certs; `email: null` is preserved.
  - empty input returns `[]`.
- [ ] **Step 2: Run `npm run test:cert-groups`.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement `groupByPerson`** with a `Map` keyed by `userId`.
- [ ] **Step 4: Run `npm run test:cert-groups`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: group certificates by person`.

---

### Task 5: One card per employee in Certificates > Issued

**Files:**
- Modify: `src/pages/CertificatesAdmin.tsx` (`AdminCertificate` at line 15, `IssuedTab` at lines 53-107)
- Modify: `src/styles/learning.css` (after `.lf-cert-acts`, line 200)

**Interfaces:**
- Consumes: `groupByPerson`, `PersonCerts` (Task 4); `userId` on each row (Task 3); existing `flip`, `busy`, `err`, `longDate`, `plural`, `href`, `Badge`, `Button`, `PagedList`, `ask`.
- Produces: no new exports.

- [ ] **Step 1: Extend `AdminCertificate`** with `userId: string`.
- [ ] **Step 2: Change the list pipeline in `IssuedTab`.** Group all certificates with `groupByPerson(res.data)`, then filter groups: keep a group when `q` is empty or `${name} ${email}` or any of its certs' `${course} ${id}` contains the lowercased query. A match on one certificate keeps the whole card. Header count becomes `{N people}, {M issued}{, K revoked}` using `plural`.
- [ ] **Step 3: Render each group as one `card lf-person`** inside the existing `PagedList` (`getKey={(g) => g.userId}`, `pageSize={12}`, `label="People with certificates"`):
  - Head: person name (`t-card`), email (`t-meta`), and a count `Badge` ("3 certificates"; `tone="warn"` with " (1 revoked)" suffix text if any revoked).
  - Body: `ul.lf-person-certs`, one `li` per certificate: course title, "Issued {longDate}" and revoke date when present, `Badge` Valid/Revoked, `certcode` credential id, "Verify page" link (`target="_blank" rel="noopener noreferrer"`), and the existing Revoke/Reinstate `Button` calling `flip(c)`.
  - Keep `aria-label`s so each Revoke button names its course (for example `Revoke {course} certificate of {name}`).
- [ ] **Step 3: Add CSS** (`.lf-person`, `.lf-person-head`, `.lf-person-certs`, `.lf-person-row`) next to the `.lf-cert` rules. Rows separated by `border-top: 1px solid var(--border)`, `display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-3)`; text `overflow-wrap: anywhere`. Remove `.lf-cert*` rules only if nothing else uses them (`rg "lf-cert"` first).
- [ ] **Step 4: Verify.** `npm run typecheck`, `npm run build`, `npm run test:api`, `npm run test:cert-groups`, `npm run test:leaderboard`, `npm run test:contrast` (all pass).
- [ ] **Step 5: Manual check.** Local app, admin, `#/certificates`. Need at least one learner with 2 certificates: complete two courses as a demo learner (`seed:demo` has no certificates). Confirm: one card for that person with both certificates; two people with the same name show as two cards; search by a course name keeps the full card; revoking one certificate leaves the other Valid and updates the header count; 360 px and dark theme look right; keyboard Tab reaches every Revoke and Verify control.
- [ ] **Step 6: Commit** `feat: one certificate card per employee`.

---

## Not in this plan (add when asked)

- CSV export of the leaderboard (the Organisation tab already exports per person and course).
- Time spent or streak as a ranking factor (`/api/insights/people` has weekly time if wanted).
- Adding `test:leaderboard` and `test:cert-groups` to `.github/workflows/ci.yml` (CI currently runs only typecheck, build, `test:api`, `check:links`).
- Leaderboard visibility for learners (kept to admin and manager as requested).
- A person-level "revoke all".

## Verification summary

1. `npm run test:leaderboard`, `npm run test:cert-groups`, `npm run test:api`, `npm run typecheck`, `npm run build`.
2. Manual pass with `npm run seed:demo` and `npm run dev:full` as admin (`dana.mehta@example.com`) and manager (`arjun.rao@example.com`, password `demo-password-1`) at desktop and 360 px, light and dark.
