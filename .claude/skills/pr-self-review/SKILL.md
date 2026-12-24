---
name: pr-self-review
description: Reviews your own changes before a pull request, runs the team checks and drafts the PR description. Use when someone says "review my diff", "check my changes", "what changed", "am I ready to push" or "write my PR description".
argument-hint: "[focus, for example: auth]"
allowed-tools:
  - Read
  - Grep
  - Bash(git status --short)
  - Bash(git diff --merge-base origin/main)
  - Bash(npm run typecheck)
  - Bash(npm run test:api)
---

## Changed files

!`git status --short`

## Everything that differs from main, committed or not

!`git diff --merge-base origin/main`

## Focus

$ARGUMENTS

## Instructions

Do not edit, commit or push. If there are no changes, say so and stop. If a focus is given, start there but still cover the rest.

1. Read every new file marked `??` above: it is not in the diff. Do not open `.env` files.
2. Look for these problems, and open the code around a change before you report it:
   - A route in `server/app.ts` without `requireUser`, or an admin route without `requireRole`.
   - One person able to read or change another person's data.
   - A response that includes more than the page needs, such as a whole user record.
   - Unchecked input, or an error that reveals internal details.
   - A change in `shared/` that breaks the browser or the server, since both use it.
   - Secrets, real people's data, new dependencies, or edits unrelated to the change.
3. Run `npm run typecheck` and `npm run test:api` with the Bash tool, one command per call, exactly as written. If one cannot run, say so. Never report a check you did not see pass.

## Answer format

1. **Verdict:** ready, or not ready and why, in one sentence.
2. **Findings:** a table with severity, `file:line`, problem and fix. Worst first. Say "none found" if empty.
3. **Not checked:** what you did not verify.
4. **PR description:** fill in `.github/pull_request_template.md`. Tick a box only if you saw it pass. Leave manual testing unticked for the author.
