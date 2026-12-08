# Concretio Academy

Concretio's learning platform. Learners take courses, managers follow their team, admins build courses and run the academy.

- **FDE Program** (built in, course 1): the self-paced program that turns developers into confident AI-assisted engineers with Claude Code.
- **Courses made by admins** in the in-app course builder: lessons with text, pictures, video, audio, documents and YouTube videos, a quiz, and a certificate.
- **Onboarding** (sample course): seeded once by `server/seed.ts` as an ordinary course. Replace its text before launch.

Stack: React 18 and Vite (hash router), an Express API, Neon Postgres, optional Neon Object Storage, Google sign in and Resend email. One TypeScript codebase; rules shared by the browser and the server live in `shared/`.

## Contents

- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Setting up each service](#setting-up-each-service)
- [Scripts](#scripts)
- [Deploy](#deploy)
- [Running it](#running-it)
- [Features](#features)
- [Security](#security)
- [Project structure](#project-structure)

## Quick start

Needs **Node 20.12 or later** (22 is used in CI and production) and npm.

```bash
git clone https://github.com/concretios/Concretio-Fde-Academy.git
cd Concretio-Fde-Academy
npm install
cp .env.example .env        # optional locally: every value can stay empty
npm run dev:full            # web on http://localhost:5173, API on :3001 (proxied under /api)
```

With an empty `.env` the app runs fully on your machine:

| Without | What happens instead |
|---|---|
| `DATABASE_URL` | Data is kept in `.data/db.json` (git ignored) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Only email and password sign in is offered |
| `RESEND_API_KEY` | Emails (reset links, assignments, reminders) are printed in the API log |
| Storage settings (`AWS_...`, `MEDIA_BUCKET`) | Lesson uploads are off; YouTube lesson videos still work |

**Become the first admin locally**, either way:

- Start with your email in `ADMIN_EMAILS` (for example `ADMIN_EMAILS=you@concret.io npm run dev:full`), then sign up with that email.
- Or sign up first, then run `npm run admin:recover -- you@concret.io`.

**Or load demo people and progress** (local only):

```bash
npm run seed:demo           # then restart the API (stop and start npm run dev:full)
```

It adds an admin, three managers with teams, 16 learners, course progress, quiz results and activity on `example.com` emails, all with the password `demo-password-1`:

| Role | Sign in as |
|---|---|
| Admin | `dana.mehta@example.com` |
| Manager | `arjun.rao@example.com` |
| Learner | `meera.iyer@example.com` |

`npm run dev` alone starts only the web app: accounts show as unavailable and progress is kept in the browser.

## Configuration

Every setting, with a placeholder and where to get it, is in [`.env.example`](.env.example). Locally they are read from `.env`; on a server set them as secrets. A value already in the environment always wins over `.env`.

| Setting | Local | Production | What it is |
|---|---|---|---|
| `JWT_SECRET` | optional | **required** | Signs login cookies. 16+ random characters, one per environment |
| `DATABASE_URL` | optional | **required** | Neon Postgres, pooled connection string. Tables are created on start |
| `APP_URL` | optional | **required** | Public address, no trailing slash. Google redirect, email links, upload CORS |
| `ALLOWED_EMAIL_DOMAINS` | optional | **strongly advised** | Domains that may join, for example `concret.io`. Empty lets anyone in |
| `ADMIN_EMAILS` | optional | first deploy | Emails made admin the first time they are seen. Bootstrap only |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | recommended | Google sign in |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | recommended | Sending email. Without it no email leaves the server |
| `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `MEDIA_BUCKET` | optional | for uploads | Neon Object Storage for lesson media. All five, or uploads stay off |
| `MEDIA_CORS_ORIGINS` | optional | optional | Extra sites allowed to upload (APP_URL and localhost always are) |
| `NODE_ENV` | unset | `production` | Set by the Dockerfile. Turns on secure cookies and production checks |
| `PORT` | 3001 | 8080 on Fly | API port |
| `DATA_FILE` | optional | not used | Path of the local file store |
| `PGSSL` | optional | not used | `disable` only for a Postgres without TLS |
| `SRC_DATABASE_URL`, `DST_DATABASE_URL` | scripts only | scripts only | Only for `npm run db:migrate` |

`npm run dev:staging` runs locally against `.env.staging` instead of `.env` (same settings, pointed at staging).

## Setting up each service

### Neon Postgres (database)

Production uses Neon project `concretio-fde-academy`, database `academy`, region `aws-ap-southeast-1` (Singapore), with branches `main` (production) and `staging`.

```bash
neon login
neon connection-string main --project-id <project-id> --database-name academy --pooled
```

Put the result in `DATABASE_URL`, then check `/api/health` reports `"storage":"postgres"`.

### Google sign in

1. Google Cloud Console: APIs and Services, Credentials, Create credentials, OAuth client ID, type **Web application**. On the consent screen choose **Internal** so only your Workspace can sign in.
2. Add an **Authorised redirect URI** for every environment:
   - `http://localhost:5173/api/auth/google/callback`
   - `https://concretio-fde-academy.fly.dev/api/auth/google/callback`
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and `APP_URL` to the same address without the path.
4. Restart. Sign in now shows **Continue with Google**.

### Resend (email)

1. In Resend, verify the sending domain (for example `concret.io`) and create an API key with sending access.
2. Set `RESEND_API_KEY` and `EMAIL_FROM` (a sender on the verified domain).

Email carries password reset links, lockout notices, course assignments and due date reminders.

### Neon Object Storage (lesson media)

Needed only for uploading pictures, videos, audio and documents into lessons. Use one bucket per branch, so test files never land in production.

```bash
neon buckets create academy-media --project-id <project-id> --branch <main|staging> --access-level private
neon env pull --project-id <project-id> --branch <main|staging> -s object-storage --file .env
# add MEDIA_BUCKET=academy-media to .env if it is not there
npm run media:setup
```

`neon env pull` creates a credential and writes the four `AWS_` settings; its secret is shown only once. `media:setup` checks the bucket, allows uploads from `APP_URL` and localhost (CORS), then uploads, reads, seeks and deletes a test file. Restart the app afterwards. Run it again whenever `APP_URL` or `MEDIA_CORS_ORIGINS` changes.

On a server, copy the same five values into its secrets and run `npm run media:setup` once with `APP_URL` set to that server's address.

Cost: Neon's free plan includes 5 GB of storage per project. Check Neon's pricing page for current paid rates before relying on numbers.

### YouTube lesson videos

Nothing to set up. Admins paste a YouTube link into a lesson (see [Features](#features)).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev:full` | Web (5173) and API (3001) with reload |
| `npm run dev` / `npm run dev:server` | Web only / API only |
| `npm run dev:staging` | Both, with settings from `.env.staging` |
| `npm run build` | Typecheck and build the web app into `dist/` |
| `npm start` | Run the API and serve `dist/` (what production runs) |
| `npm run typecheck` | Typecheck the app and the server |
| `npm run test:api` | API checks against a throwaway file store, a fake Google and fake storage |
| `npm run test:sf-path` | Checks the fixed Salesforce learning path |
| `npm run check:links` | Checks every resource link in the content |
| `npm run seed:demo` | Demo data. Refuses production, hosted servers, and a remote database unless `-- --allow-remote` |
| `npm run media:setup` | One-time setup and test of lesson media storage |
| `npm run admin:recover -- <email> [--link]` | Emergency: make an account an active admin (see [Security](#security)) |
| `npm run db:migrate` | Copy every table between two Postgres databases (`-- --dry` counts first) |

Before a pull request run `npm run typecheck`, `npm run test:api` and `npm run build`. GitHub Actions (`.github/workflows/ci.yml`) runs these, the Salesforce path check and the starter project tests on every push to `main` and `staging` and on pull requests, and checks links every Monday.

## Deploy

### Fly.io (production)

The app and API run as one service, `concretio-fde-academy`, region `sin`. Every push to `main` (including a merged pull request) deploys through `.github/workflows/deploy-fly.yml`, using the `FLY_API_TOKEN` repository secret.

Set the secrets once (values from [Configuration](#configuration)):

```bash
flyctl secrets set -a concretio-fde-academy \
  JWT_SECRET=... DATABASE_URL=... APP_URL=https://concretio-fde-academy.fly.dev \
  ALLOWED_EMAIL_DOMAINS=concret.io ADMIN_EMAILS=... \
  GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... \
  RESEND_API_KEY=... EMAIL_FROM="Concretio Academy <academy@concret.io>" \
  AWS_ENDPOINT_URL_S3=... AWS_REGION=... AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... MEDIA_BUCKET=academy-media
```

`NODE_ENV` and `PORT` come from the Dockerfile and `fly.toml`. Then open `https://concretio-fde-academy.fly.dev/api/health`: it should answer `"storage":"postgres"`.

### Vercel (alternative)

1. Import the repo; build settings come from `vercel.json`. The API runs as one function (`api/index.ts`).
2. Add the same settings as above. `DATABASE_URL` is a must: Vercel's disk does not keep files.
3. Deploy and check `/api/health`.

Vercel has no long-running server, so due date reminders are not sent there.

## Running it

- **Health:** `GET /api/health` returns the storage in use (`postgres` or `file`) and the allowed domains.
- **Reminders:** the server sends due date reminders about 15 seconds after it starts and then every hour. Fly stops idle machines, so on a quiet day a reminder can be a few hours late, never sent twice.
- **No admin can sign in:** on the server (Fly: `flyctl ssh console -a concretio-fde-academy`, then `cd /app`) run `npm run admin:recover -- someone@concret.io`. Add `--link` for a one-time password link (needs `APP_URL` or `--base=<address>`).
- **Moving data between databases:** `SRC_DATABASE_URL=... DST_DATABASE_URL=... npm run db:migrate -- --dry`, then without `--dry`. Read only on the source, verified row by row, safe to run again.
- **Demo data on staging:** `DATABASE_URL=<staging url> npm run seed:demo -- --allow-remote`. Never on production.

## Features

### Roles

Every account has one role, read from the database on every request, so a change applies at once with no restart.

| Role | Home | Can also |
|---|---|---|
| Learner | Their courses, with one Continue card | Take courses, quizzes and exercises; see own progress and certificates |
| Manager | Team dashboard: who needs attention, progress by course, latest quiz results | Everything a learner can; FDE detail (`#/admin`); due dates for their direct reports |
| Admin | Admin dashboard: what needs action, course health, teams, recent changes | Everything; Members and roles (`#/users`), Teams, Groups, Due dates, Course builder, Certificates, Activity log |

- **Joining.** There are no invites. Anyone who signs in with an email on an `ALLOWED_EMAIL_DOMAINS` domain (Google or password) joins as a learner, and admins are notified. An admin then sets their role and manager on Members and roles.
- **First admins.** `ADMIN_EMAILS` only bootstraps: the first time such an account is seen, it is stored as admin. After that every role is changed in the app. Nobody can demote or disable themselves, so an admin always remains.

### Courses

- **Course builder** (`#/build`, admins): title, summary, lessons, quiz and pass mark. Saving keeps lesson and question ids, so editing a live course keeps learners' progress. A course is a draft, published or archived.
- **Who can take it:** everyone, or only the people it is assigned to: chosen people, a manager's team, a group or everyone, with an optional due date. People are told in their notifications and by email. A course for assigned people only answers "not found" to everyone else. The FDE Program is always open to everyone.
- **Groups** (`#/groups`, admins): named sets of people across managers, such as a department or a batch of new joiners, for assigning and due dates in one step. A group means its members at that moment.
- **Due dates** (`#/due`): admins for anyone, managers for their direct reports. Reminders go to the bell and by email 7 days before, 1 day before and once on the first overdue day, when the manager is told too. Days are counted in UTC.
- **Certificates:** issued from stored progress (every lesson done, quiz passed), each with a public verify link. The FDE Program certificate needs the final exam passed.
- **Deleting a course** (bottom of the editor, admins): type the course title to confirm. The course, its assignments, due dates and uploaded files go for good. Certificates already earned stay valid. Archive is the reversible option. The FDE Program cannot be deleted.

### Lesson content

- **Text:** headings, lists, bold, code, links and code blocks.
- **Uploads** ("Picture, video or file"): pictures (PNG, JPEG, GIF, WebP, up to 10 MB), video (MP4, WebM, MOV, up to 500 MB), audio (MP3, M4A, WAV, OGG, up to 100 MB) and documents (PDF, Word, Excel, PowerPoint, text, CSV, ZIP, up to 50 MB). The browser uploads straight to the bucket with a signed link, and reads through a signed link valid for an hour, so video never passes through the app server and can seek. Only people who may open the course can read its files. "Files in this course" shows which files a lesson uses and deletes unused ones.
- **YouTube video** (the lesson's "Video" field, optional, one per lesson): any YouTube link (`youtu.be`, `watch?v=`, `/shorts/`, `/live/`, `/embed/`, with a `t=` start time kept). Unlisted videos are the intended use; private ones do not play. Learners see a thumbnail, and YouTube's player (from `youtube-nocookie.com`) loads only when they press play. Anyone who gets an unlisted link can watch it outside the academy, so use uploads for videos that must stay private.

### FDE Program

- 9 modules, 25 lessons, 154 scenario based quiz questions (plus 24 in the final exam), ending in an end to end capstone (Module 9, starter in `starters/fde-capstone`).
- 32 playground exercises, 12 practical assignments, and a final assessment (theory exam and practical tasks).
- Start here page with three starting levels, a Journey page showing every step, a searchable glossary, and a mentor summary for each assignment.
- Starter projects `starters/shop-app` (five seeded bugs) and `starters/task-tracker`, both with no dependencies.
- Module 2's assignment needs pasted evidence of a real Claude Code session; later modules point back to it until it is done.

### Everywhere

- Global search with `Ctrl/Cmd + K` or `/`: lessons, concepts, exercises, resources and the courses the person may open.
- Notifications bell, light and dark themes, keyboard shortcuts (`?` lists them, `C` continues, `[` folds the menu).
- Guests can learn with progress kept in the browser; it merges into their account the first time they sign in.

## Security

- **Sign in.** Google (OpenID Connect with PKCE, state and nonce; the server checks the ID token's signature, audience, issuer and nonce, requires a verified email and enforces `ALLOWED_EMAIL_DOMAINS` itself) and email with password. Both open the same account, matched by email. Once used with Google, an account is tied to that Google identity.
- **Sessions.** Signed, HttpOnly, SameSite=Lax cookies, Secure in production. Requests that change data must come from the same site. Sign up and sign in are rate limited.
- **Passwords** are hashed with bcrypt. Forgot password emails a one-time link (1 hour); an admin can send one from Members and roles (24 hours). Only a SHA-256 of each token is stored, and setting a new password signs out every other session.
- **Lockout.** Five wrong passwords in a row lock a learner or manager for 4 hours. A reset or an admin (Unlock) ends it early. Admins are rate limited, not locked.
- **Known gap.** Emails typed at password sign up are not verified: someone could register a colleague's `@concret.io` address before they first sign in. The data at stake is learning progress. To close it, turn off password sign up once everyone uses Google, or add email verification.
- **Files.** The media bucket is private. Reads go through the app, which checks the person may open the course, then redirects to a signed link that expires in an hour. SVG uploads are refused.
- **Data at rest.** Progress and emails are stored in Neon as readable data; encryption at rest is not part of this.
- **Secrets.** `.env` and `.env.*` are git ignored and kept out of Docker images (`.dockerignore`). Only `.env.example`, with placeholders, is committed.

## Project structure

| Path | What is there |
|---|---|
| `src/pages/` | One file per screen (dashboards, courses, course builder, members, groups, due dates, ...) |
| `src/components/`, `src/ui/` | Shared components and the UI kit every page uses |
| `src/content/` | FDE Program content: `modules/mN.ts` per module (schema in `types.ts`), `final.ts`, `resources.ts` |
| `src/lib/` | Browser side: auth, progress store, search, uploads, router |
| `server/app.ts` | Every API route |
| `server/store.ts` | Storage: Postgres and the local file store behind one interface |
| `server/google.ts`, `server/email.ts`, `server/media.ts` | Google sign in, email, object storage |
| `server/index.ts`, `server/env.ts` | Standalone server; reads `.env` locally |
| `api/index.ts` | Vercel entry |
| `shared/` | Rules used by both sides: courses, progress, certificates, media, YouTube links |
| `scripts/` | The npm scripts above |
| `starters/` | Starter projects used by the FDE Program |
| `public/brand/` | Logo and icon; brand colours and fonts are at the top of `src/styles.css` |
| `CONTENT_GUIDE.md` | Rules for writing and checking content |

## Notes

- FDE content was checked against code.claude.com/docs on 2026-11-13. Claude Code changes quickly, so re-check commands and version callouts before each cohort.
- Focus UI (the in-house UI package) is not integrated yet; every page uses `src/ui/`, so swapping it is a one-folder change.
