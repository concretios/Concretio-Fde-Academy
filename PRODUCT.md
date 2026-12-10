# Product

Drafted from the repo and the brief; the owner should correct it.

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Three signed-in roles (`src/lib/auth.ts`: `learner`, `manager`, `admin`) plus a guest who can only sign in, reset a password or check a certificate.

- **Learner.** Takes courses on their own time: reads lessons, answers quizzes and exercises, earns a certificate, follows progress and due dates. Home is their course catalog; the FDE Program has its own setup, path and dashboard.
- **Manager.** Leads a team of direct reports. Wants to see who needs a nudge, how each person is doing per course, and to set due dates for the team. Home is the team dashboard. Also takes courses, under "My learning".
- **Admin.** Runs the academy. Builds, publishes and archives courses, assigns who can take them, manages members, roles, groups and certificates, and reads the activity log. Home is the academy health dashboard.

What users say today: the UI is poorly designed and not layout friendly. That is the reason for this revamp; no other user research is on file.

## Product Purpose

Concretio Academy (FDE Academy) is Concretio's learning platform. Learners take courses, managers follow their team, admins build courses and run the academy. The built-in FDE Program (course 1) turns developers into confident AI-assisted engineers with Claude Code. Admins add their own courses in the in-app builder (text, pictures, video, audio, documents, YouTube, a quiz, a certificate). Success is people finishing what they started, managers seeing it without chasing, and admins changing the academy without help.

## Operating Context

The app is used to finish a task: a lesson, a quiz, a team review, an admin change. It is an operate surface, so the interface should disappear into the task and familiar patterns beat novelty. Used on desktop mostly, but also on tablets and phones, in light and dark themes. Hash router, so every page is a link people share. Certificates are printed or saved as PDF and checked publicly on `#/verify/<id>`.

## Capabilities and Constraints

- Features that must keep working unchanged: lessons with quizzes and exercises, certificates (print and public verify), course builder with save and publish, due dates, groups, user roles, onboarding, search palette, notifications, theme toggle, profile menu, unsaved-changes guard. The full route and role list is in `docs/design/flow-inventory.md`.
- Routes, roles and nav visibility are fixed by `ROUTE_ROLES` (`src/App.tsx`) and `linksFor` (`src/components/Sidebar.tsx`). The revamp changes presentation only.
- Product name stays "FDE Academy" and the app label "Academy" (page titles read "... | Concretio Academy"). Existing page names, nav labels and copy stay.
- Only data the app already has is shown. Not in scope: assignment rules, path builder, LinkedIn share, streaks, recommendations, partner role, badge catalogue page.
- Stack: React 18 and Vite, hand-written CSS with CSS variables, Express API, Neon Postgres. No Tailwind, shadcn, MUI or Mantine.

## Brand Commitments

Concretio brand: one blue accent for actions and highlights (amber only for warnings), navy ink and navy sidebar, Poppins for headings and Inter for text, white Concretio logo on navy. Terms: "Academy", "FDE Program", "Onboarding", "Course builder", "My team" and "Manage" nav groups.

## Evidence on Hand

- `README.md`: product description, roles and local demo accounts (`npm run seed:demo`).
- `docs/design/mockup-a.html`: visual reference for palette, spacing and layout patterns only. Its names, people and copy are not product content.
- No user quotes, analytics or research beyond the complaint above. Do not invent any.

## Product Principles

1. The tool disappears into the task: layout first, decoration last.
2. Familiar beats clever; every role finds the same things in the same places.
3. Blue (the accent) means "do this" or "you are here" and nothing else; amber means "needs attention".
4. Motion explains state, never decorates, and always respects reduced motion.
5. Every page works from a phone to a wide desktop without horizontal page scroll.

## Accessibility & Inclusion

WCAG 2.2 AA on every text pair in both themes, visible keyboard focus, keyboard-operable overlays with focus return, `prefers-reduced-motion` honoured, readable at 360 px.
