# Concretio Academy

Concretio's learning platform. Home (`#/`) lists every course open to you:

- **FDE Program** (built in, course 1): the self-paced program that turns developers into confident AI-assisted engineers with Claude Code. Its dashboard is at `#/fde`; its pages show in the menu while you are inside it, and its setup questions are asked the first time you open it.
- **Onboarding** (sample content): seeded once by `server/seed.ts` as an ordinary course, so admins can edit, replace or archive it. Replace the sample text before launch.
- Any course an admin creates and publishes.

## What is inside

- 9 modules, 25 lessons, 154 scenario based quiz questions (plus 24 in the final exam), ending in an end to end capstone
- 32 playground exercises (pick the command, order the workflow, fix the prompt, find the vulnerability)
- 12 practical assignments and a final assessment (theory exam plus practical tasks)
- Click-to-explore Mermaid diagrams, click-to-learn concepts, prompt builder, simulated Claude Code interface
- **Capstone (Module 9):** one client case, Northwind Parcel, delivered end to end in seven steps by developers, ops, QA and engineering leads. The starter is `starters/fde-capstone` (messy data, a legacy report with hidden defects, a mentor answer key). The lesson also compares it with public FDE programmes (Product School, Maven, Xebia); their figures were taken from their own pages on 2026-11-24 and are linked, not copied.
- **Journey tree:** the Journey page shows every step in order, what is done, and where you are now.
- **Start here page:** three starting levels (new, uses AI assistants, already uses Claude Code) so nobody has to guess where to begin. Each lesson opens with a one sentence "In short" summary, and the path shows honest time estimates.
- **Glossary:** every term used in the lessons, searchable, in plain language.
- **Starter projects:** `starters/shop-app` (five seeded bugs, used by Modules 2, 4 and 6, with `BUG_REPORTS.md` for learners and `ANSWERS.md` as the answer key) and `starters/task-tracker` (a small layered API to explore and plan a feature on, used by Module 3). Both have no dependencies, and each assignment links to its folder on GitHub.
- **Mentor summary:** every assignment can copy a short progress summary to paste to a mentor.
- **Accounts:** sign in with Google, or with email and password, to save progress to your account and continue on any device. Both lead to the same account (matched by email). Guests keep working with browser-only saving, and guest progress is merged into the account on first sign-in.
- **Global search:** `Ctrl/Cmd + K` or `/` searches lessons, concepts, exercises, assignments and resources.
- **Easy journey:** the sidebar always shows the single best next step. Press `C` to continue from anywhere.
- **Collapsible navigation** (`[` key) and keyboard shortcuts (`?` for the list).

## Roles

Every account has one role. The server checks it on every admin request, reading it from the database each time, so a change applies on the next request.

| Role | Can do |
|---|---|
| Learner | Take courses, see own progress. Every new account starts here. Home (`#/`) is their courses with one Continue card |
| Manager | Everything a learner can. Home is the **team dashboard**: who needs attention, progress by course and the latest quiz results of their direct reports. **FDE detail** (`#/admin`) goes module by module |
| Admin | Everything. Home is the **admin dashboard**: what needs action, course health, teams and recent changes. Also **Teams** (`#/team`), **Members and roles** (`#/users`) and the **Activity log** |

**Joining:** there are no invites. Anyone who signs in with a work email on an `ALLOWED_EMAIL_DOMAINS` domain (Google or email and password) gets an account as a learner, and admins are told in their notifications. An admin then sets their role and manager on Members and roles. Emails on other domains cannot sign up.

`ADMIN_EMAILS` only bootstraps the first admins: the first time such an account is seen, the admin role is stored on it and logged. From then on every role, theirs included, is changed on Members and roles and applies at once, with no config change and no restart. Nobody can demote or disable themselves, so an admin always remains.

**Assigning courses** (course builder, "Who can take it"): a course is open to everyone, or only to the people it is assigned to. An admin assigns it to chosen people, a manager's team or every learner and manager, with an optional due date; they are told in their notifications and by email (a draft tells them when it is published). A course for assigned people only is hidden from everyone else: catalog, lesson text, quiz and certificate all answer "not found". Switching a live course to assigned only keeps everyone who already started it on the list. A manager sees the assigned courses of their direct reports in the team views and can set due dates on them, but cannot open them. The FDE Program is always open to everyone.

**Groups** (`#/groups`, admins): named sets of people across managers, such as a department, a project or a batch of new joiners. A course can be assigned, or a due date set, for a whole group in one step. Like a team, a group means its members at that moment: someone added later does not get the courses the group got before.

**Lesson media** (course builder, open a lesson, "Picture, video or file"): pictures (PNG, JPEG, GIF, WebP, up to 10 MB), videos (MP4, WebM, MOV, up to 500 MB), audio (MP3, M4A, WAV, OGG, up to 100 MB) and documents (PDF, Word, Excel, PowerPoint, text, CSV, ZIP, up to 50 MB). Files live in Neon Object Storage (S3 compatible). The browser uploads straight to the bucket with a signed link and reads through one that lasts an hour, so videos never pass through the app server and can be seeked. Only people who may open the course can read its files. The file appears in the lesson text as a line such as `![caption](media:<id>)`, `!video[title](media:<id>)` or `!file[name](media:<id>)`; the caption is editable. "Files in this course" lists every upload, shows which ones a saved lesson uses, and deletes unused ones from storage. Setup: see "Lesson media" in `.env.example`, then `npm run media:setup`. Without the settings, uploads are off and the editor says so.

**Deleting a course** (course builder, bottom of the editor, admins): the admin types the course title to confirm. The course, its lessons and quiz, its assignments, due dates and uploaded files (from storage too) are removed for everyone and cannot be restored. Certificates already earned stay valid and verifiable, since they keep their own copy of the title; people who had started a published course are told. Archive is the reversible option. The FDE Program cannot be deleted.

**Lesson videos from YouTube** (course builder, open a lesson, "Video"): optional, one per lesson. Paste any YouTube link (`youtu.be/...`, `youtube.com/watch?v=...`, `/shorts/`, `/live/`, `/embed/`; a `t=` start time is kept). Unlisted videos are the intended use: only people with the link can find them, and the link is only in lessons of courses the person may open. Private videos do not play. The lesson shows the video above its text as a thumbnail with a play button; YouTube's player loads only when the learner presses play, from `youtube-nocookie.com`. Note that anyone who gets an unlisted link can watch it outside the academy; use Lesson media for videos that must stay private.

**Due dates** (`#/due`): an admin sets the day a course should be finished for one person, a manager's team or every learner and manager; a manager does it for one direct report or their whole team. Each person is told in their notifications and sees the date on the course card. Reminders go to the bell and by email 7 days before, 1 day before and once on the first day it is overdue, when the manager is told too. A finished course gets no reminders. A team or everyone means the people in it at that moment; someone who joins later gets no date until one is set. Days are counted in UTC.

## Run it locally

```
npm install
npm run dev:full      # web on :5173, API on :3001 (proxied)
```

Without `DATABASE_URL` the API stores accounts in `.data/db.json`. That is for local development only.
`npm run dev` alone starts just the web app; accounts then show as unavailable and progress saves in the browser.

### Demo data (local and staging only)

```
npm run seed:demo                                    # file store: stop or restart the API afterwards
docker run -d --name academy-pg -e POSTGRES_PASSWORD=demo -e POSTGRES_DB=academy -p 5433:5432 postgres:16-alpine
DATABASE_URL=postgres://postgres:demo@localhost:5433/academy npm run seed:demo
```

Adds a demo admin, three managers with teams, 16 learners, course progress, quiz results and activity, all on `example.com` emails with the password `demo-password-1` (admin `dana.mehta@example.com`, manager `arjun.rao@example.com`, learner `meera.iyer@example.com`). Safe to run again. It refuses to run when `NODE_ENV=production`, on Vercel, Render or Fly, or when `DATABASE_URL` is not on this machine; for a staging database add `-- --allow-remote`.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `JWT_SECRET` | production | 16+ random characters, signs login cookies. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `DATABASE_URL` | production | Neon Postgres connection string (use the pooled one). Tables are created automatically. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for sign in | From a Google Cloud OAuth client of type Web application. See "Google sign in" below. |
| `APP_URL` | for sign in and email | Public address, for example `https://concretio-fde-academy.fly.dev`. Locally `http://localhost:5173`. In production, reset emails are only sent when it is set (links are never built from request headers). |
| `RESEND_API_KEY` | for email | Resend API key. Without it, emails (reset links, lock notices) are written to the server log instead of being sent, which is how local work runs. |
| `EMAIL_FROM` | for email | Sender, on a domain verified in Resend, for example `Concretio Academy <academy@concret.io>`. |
| `ALLOWED_EMAIL_DOMAINS` | recommended | Comma separated, for example `concret.io`. Empty allows any Google account. |
| `ADMIN_EMAILS` | no | Comma separated emails made **admin** the first time they are seen (bootstrap for a new install). After that their role is managed on **Members and roles** (`#/users`) like everyone else's; changing this list is not needed to promote or demote anyone. |
| `PGSSL` | no | `disable` if your Postgres has no TLS |

See `.env.example`.

## Google sign in

1. Google Cloud Console, then APIs and Services, then Credentials, then Create credentials, then OAuth client ID, type **Web application**. If asked, set up the consent screen as **Internal** so only your Workspace can sign in.
2. Add these **Authorised redirect URIs** (one per environment you use):
   - `http://localhost:5173/api/auth/google/callback` for local development
   - `https://concretio-fde-academy.fly.dev/api/auth/google/callback` for production
3. Put the Client ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (`flyctl secrets set`, or `.env` locally), and set `APP_URL` to the same address as the redirect URI without the path.
4. Open the app, go to Sign in, and choose **Continue with Google**.

**People who already had a password account:** nothing changes for them. They keep signing in with their password, and can also use Google with the same email, which opens the same account with all their progress. Once an account has been used with Google, a different Google account with the same email is refused.

## Checks

```
npm run typecheck     # app and server
npm run test:api      # Google sign in flow (against a fake Google), progress merge, admin access, origin check
npm run check:links   # every resource link, YouTube authors included; CI also runs it every Monday
```

GitHub Actions (`.github/workflows/ci.yml`) runs these plus the starter project tests on every push.

**Day 1 proof:** the Module 2 assignment (`m2-a1`) requires pasted evidence of a real Claude Code session. Modules 3 and later show a banner and the "Continue" button points to it until it is done.

## Database: Neon

Neon (https://neon.com) is the primary database for accounts and progress: project `concretio-fde-academy`, database `academy`, region `aws-ap-southeast-1` (Singapore). It does not expire with the web service.

Get the connection string with the Neon CLI:

```
neonctl login
neonctl connection-string --project-id <project-id> --database-name academy --role-name academy_owner --pooled
```

To copy data from another Postgres (read only on the source, verified row by row, safe to re-run):

```
SRC_DATABASE_URL=... DST_DATABASE_URL=... node scripts/migrate-db.mjs --dry   # count first
SRC_DATABASE_URL=... DST_DATABASE_URL=... node scripts/migrate-db.mjs
```

## Deploy on Fly.io (app and API in one service)

Production runs on Fly (`concretio-fde-academy`). Every push to `main`, including a merged pull request, deploys automatically through `.github/workflows/deploy-fly.yml` using the `FLY_API_TOKEN` repository secret.

1. Set the runtime config once: `flyctl secrets set -a concretio-fde-academy DATABASE_URL=... JWT_SECRET=... GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... ADMIN_EMAILS=... ALLOWED_EMAIL_DOMAINS=concret.io APP_URL=https://concretio-fde-academy.fly.dev NODE_ENV=production`. The database is Neon.
2. Check `https://concretio-fde-academy.fly.dev/api/health`: it should report `"storage":"postgres"`.

Due date reminders are sent by the running server: about 15 seconds after it starts and then every hour while it is up. Fly stops an idle machine, so a reminder can go out a few hours late on a quiet day, never twice. The Vercel deploy has no timer, so it sends no reminders; the notes about a new or removed date still work there.

Render is no longer used.

## Deploy on Vercel

1. Use the same Neon database and copy its pooled connection string.
2. Import the repo in Vercel. Build settings come from `vercel.json`.
3. Add environment variables `JWT_SECRET`, `DATABASE_URL`, `ALLOWED_EMAIL_DOMAINS`.
4. Deploy, then open `/api/health` to confirm `"storage":"postgres"`.

The API runs as one serverless function (`api/index.ts`); `/api/*` is rewritten to it in `vercel.json`. Do not deploy to Vercel without `DATABASE_URL`: its filesystem is ephemeral.

## Security notes

- **Two ways in, one account.** Google (OpenID Connect, authorization code flow with PKCE, state and nonce) and email with password. Both reach the same account, matched by email, so existing password users keep working and can also use Google. For Google the server checks the ID token signature, audience, issuer and nonce, requires a verified email, and enforces `ALLOWED_EMAIL_DOMAINS` itself, so the domain hint sent to Google is not what protects you. After an account has been used with Google it is tied to that one Google identity.
- Passwords are hashed with bcrypt. Sessions are signed, HttpOnly, SameSite=Lax cookies (Secure in production); state changing requests are same-origin checked; sign in and sign up are rate limited per server instance.
- **Email addresses typed at password sign up are not verified.** Someone could register another person's `@concret.io` address with a password before that person ever signs in. The person can still use Google with that email and will reach the same account, but whoever set the password can also get in. The data at stake is learning progress only. To close this gap, turn password sign up off once everyone has used Google, or add email verification.
- **Password reset.** Forgot password on the sign in page emails a one-time link (valid 1 hour); an admin can send a learner or manager a link from Members and roles (valid 24 hours). Only a SHA-256 of each token is stored. The answer to Forgot password is the same for every address. Setting a new password signs out every other session.
- **Lockout.** After 5 wrong passwords in a row a learner or manager account is locked for 4 hours, even for the right password. A password reset or an admin (Unlock on Members and roles) ends it early, and the person and every admin are told. Admins are not locked; they keep the rate limit. Google sign in is not affected by the lock.
- **Emergency admin recovery.** If no admin can sign in, someone with server access runs `npm run admin:recover -- someone@concret.io` (on Fly: `flyctl ssh console -a concretio-fde-academy`, then `cd /app`). It makes that account an active admin, ends any lockout, writes the activity log and tells the other admins. Add `--link` to print a one-time link to set a new password (needs `APP_URL` or `--base=<address>`). Nothing about it is reachable from the web.
- Progress and emails are stored in Neon as readable data. Encryption at rest and roles are parked on the `feat/sso-rbac` branch and are not part of this.

## Structure

- `src/content/modules/mN.ts` : one file per module (schema in `src/content/types.ts`)
- `src/content/final.ts`, `src/content/resources.ts` : final assessment and resources
- `src/ui/index.tsx` : the UI kit. All pages use only this layer, so replacing it with the in-house Focus UI package is a one-folder change.
- `server/` : Express API (`app.ts`), storage (`store.ts`), standalone server (`index.ts`); `api/index.ts` is the Vercel entry
- `shared/progress.ts` : progress shape and merge logic used by both browser and server
- `CONTENT_GUIDE.md` : rules for writing and verifying content
- `public/brand/` : Concretio logo and balloon icon (taken from concret.io). Brand colors and the Poppins font are set at the top of `src/styles.css`. Swap the files here if marketing supplies official assets.

## Notes

- Content was checked against code.claude.com/docs on 2026-11-13. Claude Code changes quickly, so re-verify commands and version callouts before each cohort.
- Focus UI is not integrated yet (package location pending).
