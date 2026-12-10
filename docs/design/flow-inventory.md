# Flow inventory (UI revamp)

Source of truth: the route chain and `ROUTE_ROLES` in `src/App.tsx`, roles in `src/lib/auth.ts` (`admin`, `manager`, `learner`; a guest is not signed in), and nav visibility in `linksFor` in `src/components/Sidebar.tsx`. This file lists behaviour that must survive the revamp; it does not change any of it.

Routes are hash routes: `#/<a>/<b>/<c>`. "Verified in task" names the plan task whose Playwright walk must check the row (T4 overlays, T5 shell, T6 learner core, T7 learning flow, T8 admin and manager, T10 role QA, T12 final).

## Access rules (do not change)

| Rule | Where |
|---|---|
| Guest (not signed in): every route shows the sign-in screen (`AuthScreen`) except `#/verify/<id>` and `#/reset/<token>`, which stand alone without the shell | `App.tsx` before the page chain |
| Admin only: `users`, `activity`, `groups`, `certificates`, `build` | `ROUTE_ROLES` |
| Admin and manager: `due`, `team`, `admin` | `ROUTE_ROLES` |
| Everything else: any signed-in role | default |
| A wrong role sees "Not available" with Back to Home and Go back | `NotForYourRole` |
| FDE Program routes (`fde start journey salesforce wall tiers setup path lesson resources glossary playground knowledge assignments final progress certificate`) ask the FDE setup questions first until `profile.done` | `isFdeRoute`, `Onboarding` |
| Home `#/` is role specific: admin `AdminHome`, manager `TeamPage home`, learner and guest `CatalogPage home` | `App.tsx` |
| Nav: everyone has Home, Insights, Courses group; manager and admin add My learning and a manage group ("My team" for manager, "Manage" for admin); learner has no manage group | `linksFor` |

## Routes

Roles column: A admin, M manager, L learner, G guest. "Any signed in" means A, M and L.

| Route | Roles | Key actions | Verified in task |
|---|---|---|---|
| `#/` (Home) | A: admin dashboard (`AdminHome`); M: team dashboard (`TeamPage home`); L: course catalog (`CatalogPage home`); G: sign-in screen | L: open a course card, continue the next step. M and A: open a team, open an attention item, KPI cards. Notifications bell, search palette, profile menu | T5, T6 (L), T8 (A, M) |
| `#/login` | any (G sees sign-in) | Sign in with email and password, Google button when configured, forgot password, create account; signed in: account page with switch account and sign out | T6 |
| `#/reset/<token>` | G and any | Set a new password from the emailed link; renders without the shell | T6 |
| `#/verify` and `#/verify/<id>` | G and any | Verify lookup: type a credential id and Check; valid, revoked and unknown results; renders without the shell | T7 |
| `#/courses` | any signed in | Catalog with search; open a course; progress and due labels | T6 |
| `#/courses/<slug>` (and `/<slug>/<part>/<sub>`) | any signed in | Course home, open a lesson, lesson complete, course quiz submit and retry, course certificate link; unsaved-changes guard not used | T6 (course home), T7 (lesson, quiz) |
| `#/courses/<slug>/certificate` | any signed in | View the course certificate, Print or save as PDF (print stylesheet shows the certificate alone in light colours), share verify link | T7 |
| `#/profile` | any signed in | Profile card with Account and sign in, My plan and answers, Browse all courses, Sign out | T6 |
| `#/insights`, `#/insights/me`, `#/insights/team` (M), `#/insights/org` (A) | any signed in (tabs by role: Me for all, My team for M, Organisation for A) | Switch tab, read charts, CSV export (A) | T8 |
| `#/fde` | any signed in | FDE Program dashboard: overall progress, next step, modules | T6 |
| `#/start` | any signed in | FDE start page: how to begin, concept list | T6 |
| `#/glossary` | any signed in | Search and open concepts (concept drawer) | T6, T4 (drawer) |
| `#/path` | any signed in | Learning path: lesson list by module, open lesson, scope toggle | T7 |
| `#/journey` | any signed in | Journey map of modules and lessons, day plan, requirements, next action | T6 |
| `#/tiers/<n>` | any signed in | Tier pages and module overview | T6 |
| `#/salesforce` | any signed in | Salesforce path: items, mark items done, level progress | T7 |
| `#/wall` | any signed in | Wall of milestones and badges, share toggle | T6 |
| `#/certificate/<level>` (levels incl. `final`) | any signed in | Level or final-assessment certificate; locked state when not earned; Print or save as PDF | T7 |
| `#/setup` | any signed in | FDE setup questions (level, goal, time), build plan | T6 |
| `#/lesson/<id>` | any signed in | Read a lesson, outline, mark complete, exercises, blocks (text, image, video, YouTube, diagrams), go deeper, prev and next lesson | T7 |
| `#/lesson/<id>/quiz` | any signed in | Scrolls to the lesson quiz: submit answers, see result, retry | T7 |
| `#/playground`, `#/playground/<id>` | any signed in | Hands-on exercises, run and check | T7 |
| `#/knowledge`, `#/knowledge/<lessonId>` | any signed in | Knowledge checks and quizzes, submit and retry | T7 |
| `#/assignments`, `#/assignments/<id>` | any signed in | Assignments: submit work, status | T7 |
| `#/resources` | any signed in | Resource list with filters and links | T7 |
| `#/final` | any signed in | Final assessment: start, submit, pass or retry, unlock certificate | T7 |
| `#/progress` | any signed in | FDE progress overview, skill levels, hours | T6 |
| `#/due` | A, M (L and G see Not available) | Set a due date for a person, a team or everyone (A also groups), reminders, list of dates with who has finished | T8 |
| `#/team`, `#/team/<id>` | A, M | Team dashboard: attention list, progress by course, latest quiz results, team picker, open a person | T8 |
| `#/admin` | A, M | FDE detail: FDE Program progress per learner, expandable rows | T8 |
| `#/users` | A | Members list with search and filters (role, status), change a member role and who they report to, lock and unlock, send reset link, Refresh | T8 |
| `#/activity` | A | Activity log of who changed what, filter and expand rows | T8 |
| `#/groups`, `#/groups/<id>` | A | Create and edit a group, add and remove members (people picker), delete; unsaved-changes guard | T8 |
| `#/certificates` | A | Every certificate issued, revoke | T8, T7 (print) |
| `#/build` | A | Course list: create, publish, archive, open editor | T8 |
| `#/build/new`, `#/build/<slug>` | A | Course builder: edit lessons and quiz, save, publish, who can take it (`CourseMembers`: open to everyone or assigned people, team, due date), unsaved-changes guard on leave | T8 |
| `#/nope` (any unknown route) | any signed in | "Page not found" with Back to Home and Go back | T5 |

## Cross-cutting flows (check on every role at every width)

| Flow | Roles | What to check | Verified in task |
|---|---|---|---|
| Onboarding gate (`Onboarding`) | L, and M or A who open an FDE route before answering the setup questions | Wizard steps render without the shell chrome breaking; finish lands on the FDE dashboard | T6 |
| Splash and auth gates | all | Loading splash, sign-in screen and verify page render without the sidebar | T5, T6 |
| Search palette (`Ctrl/Cmd K`, `/`, sidebar Search button, mobile search icon) | any signed in | Opens as a modal, filters, Enter opens a result, Esc closes and returns focus, page behind does not scroll | T4 |
| Notifications bell | any signed in | Popover opens, unread count, mark read, item links to its route, not clipped | T4, T5 |
| Theme toggle (profile menu "Dark theme" switch) | any signed in | Light and dark apply to the whole app including certificates print (always light) and Mermaid diagrams | T4, T10 |
| Profile menu | any signed in | Switch account, theme switch, Sign out; fixed popover not clipped by the sidebar | T4, T5 |
| Sidebar: collapse rail (`[`), hover peek, folded groups (`nav-groups-closed` in localStorage), "Help" shortcuts | any signed in | Rail and peek still work, no empty group heading for L | T5 |
| Mobile bar and drawer (below 980 px) | all | Menu opens the drawer on `Modal`, locks page scroll, Esc and scrim close it | T5, T4 |
| Concept drawer (`ConceptDrawer`) | any signed in | Opens from a concept link, scroll lock, focus return | T4 |
| Confirm dialogs (`ask()`) | A, M | Open, confirm and cancel, Esc, focus return | T4, T8 |
| Unsaved-changes guard (`lib/unsaved.ts`) | A (groups, course builder, due dates forms) | Leaving with edits asks first; stay and leave both work | T8 |
| Celebration (milestone, certificate) | L | Plays once when a milestone is reached | T6, T7 |
| Tree overlay (`TreeOverlay`) | any signed in | Opens, animates, closes | T6 |
| Keyboard shortcuts (`g h`, `g d`, `g p`, `g l`, `c`, `?`) | any signed in | Still navigate; `?` opens shortcut help | T5 |
| Skip link and focus on route change | all | Skip link focuses main; route change moves focus to main | T5 |

## Capture list for baselines

`.impeccable/baseline/<role>/<theme>/<width>/<route-slug>.png` is git-excluded. Slugs use `--` for `/` (`lesson--vibe-coding--quiz`) and `home` for `#/`. Roles: admin, manager, learner, guest (guest folder holds the sign-in screen, the public verify page and the reset page). Widths 1440, 820 and 390; themes light and dark.
