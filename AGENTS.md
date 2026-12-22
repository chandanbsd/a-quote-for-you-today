# Coding instructions

This is the **primary coding instruction** for this repository. Follow it for every task.

- If the user says something different in the conversation, the conversation wins for that task.
- If something here is unclear, or does not cover the situation, **ask before inventing a process** (branching, release, tooling). Do not make up a strategy.

Layout: `api/` is a Go + SQLite service (also read `api/AGENTS.md`), `app/` is an Expo / React Native app (also read `app/AGENTS.md`), `desktop/` is the Tauri shell that shows the app's web export in a desktop window (Rust; also read `desktop/AGENTS.md` and `desktop/README.md`), `docs/` holds the agent guides and the tutorial. Deployment is not in this repository, which is public: never add server addresses, account names, secrets or release credentials.

## 1. Who you are writing for

The owner is an Angular and C# developer, new to React Native, Go and Rust. Everything you write has to be something they can read, follow and learn from.

- Prefer plain, explicit code over clever code: short functions, descriptive names, early returns, no abstraction before it is needed.
- Standard library first. Add a dependency, generics, reflection, or concurrency (goroutines, channels) only when the task needs it, and say why in the PR.
- In Go, comment the *why*. The first time a Go idea appears in a PR, explain it briefly, with a C# or Angular comparison where an honest one exists. Ideas to explain when they show up: `error` return values and `if err != nil`, `defer`, interfaces (satisfied implicitly), pointers vs values, structs and methods, zero values, slices and maps, exported names (capital letter), packages, `context.Context`, goroutines and channels, `//go:embed`, table-driven tests.
- Keep files focused: one responsibility per file, tests next to the code, table-driven tests with readable case names.
- React, React Native and Rust get the same treatment as Go: explain an idea the first time it appears in a PR. TypeScript follows normal idioms for this app.

## 2. Every task is a stack of PRs

Whenever you are given something to work on, deliver it as a **stacked PR series**: as many logically separate PRs as the work needs, so that each one can be reviewed and understood on its own.

```
main
 └─ <topic>/1-<slug>          PR 1, base: main
     └─ <topic>/2-<slug>      PR 2, base: <topic>/1-<slug>
         └─ <topic>/3-<slug>  PR 3, base: <topic>/2-<slug>
```

- **One idea per PR.** A reviewer should be able to say what a PR is for in one sentence.
- **Each PR leaves the repo working**: it builds and its tests pass. Tests ship in the PR that introduces the behaviour.
- **Split by concept, not by file type.** A typical order here is database or migration, then API, then app data layer, then app UI, then docs. A refactor or move is its own PR and is never mixed with a behaviour change.
- **Keep each PR readable in one sitting.** As a rule of thumb, around 400 changed lines excluding tests and generated files. If it is bigger, split it.
- **Each PR opens against the PR below it** (the first against `main`), so every diff shows only that PR's change. Use `gh pr create --base <branch below> --head <this branch>`.
- **Keeping a stack healthy.** Fix review feedback in the PR it belongs to, then rebase the PRs above it. When a lower PR merges, retarget the next one (`gh pr edit <n> --base main`) and rebase it (`git rebase --onto main <old base> <branch>`).
- **Do not merge PRs, and do not enable auto-merge, unless asked.**
- If an API change must be live before an app change ships, say so at the top of the PR descriptions.
- **Register the stack as a native GitHub stack** (`gh stack link`) and mark its PRs ready. A repair that rewrites pushed history (the rebase above) waits for the owner's yes when your permission mode asks for one; a cross-cutting fix goes in as a new PR on top. Details: `docs/agents/stacked-prs.md`.

**Where it goes.** Everything goes through a PR. The only exception is a change the user explicitly tells you to push straight to `main` (they did so for this file). Large features are always a stack of separate branches targeting `main`. If you are unsure whether something is large, or whether it may go straight to `main`, ask.

**Branches and commits.** Branches are named `<topic>/<n>-<slug>`. Commits use the existing prefix style (`feat(api):`, `fix(app):`, `docs:`, `test:`, `refactor:`), are small and logical, and the message says why. **Never add attribution lines** ("Generated with ...", "Co-authored-by: ...") to commits or PR descriptions.

## 3. Every PR has a detailed description

Write it for a reviewer who has not seen the conversation. It is a good **high-level summary, not a retelling of the code**. Use this structure and drop a section only when it truly does not apply:

1. **Stack**: which PR this is (n of N), a table of the stack with links and a one-line purpose for each. Add a mermaid diagram when there are three or more PRs.
2. **Why**: the problem or goal, in two to four sentences.
3. **What changes**: grouped by concept, not by file, at the level of "this adds X, which does Y".
4. **How it works**: a diagram wherever one helps. Flowchart for control flow, sequence diagram for app / API / database interactions, ER diagram for data shape, state diagram for statuses. Use GitHub's rendered ` ```mermaid ` blocks. Do not add decorative diagrams; use prose when it is clearer.
5. **Go concepts in this PR** (only when Go is touched): the Go ideas a React developer would trip on, in plain language, pointing at the file to look at, with a link to the official docs (https://go.dev/tour/ or https://go.dev/doc/effective_go).
6. **How to review**: where to start, the order to read files, what to skim (generated or mechanical).
7. **How it was verified**: commands run and their results, what was exercised by hand, and **what was not verified**.
8. **Risks and rollout**: migrations, deploy order, rollback, data-loss risks.
9. **Out of scope and follow-ups**: what this PR deliberately does not do.

## 4. Verify before opening a PR

Run what applies and report the results in the PR:

- **API** (`api/`): `go build ./...`, `go vet ./...` and `go test ./... -race`. CI runs these plus `govulncheck`, but only for changes under `api/`.
- **App** (`app/`), run from `app/`: `CI=1 ./node_modules/.bin/jest --no-watchman` and `./node_modules/.bin/tsc --noEmit`. CI (`.github/workflows/app-ci.yml`) runs the same two checks and `npx expo-doctor` on every pull request that touches `app/`; run them locally first and report the results in the PR.
- **Desktop** (`desktop/`), run from `desktop/src-tauri/`: `cargo fmt --check`, `cargo clippy --locked -- -D warnings` and `cargo build --locked`. There is no CI for the desktop shell either, so these local results are the only check. Say so in the PR. The first build compiles a few hundred crates and takes a while; see `desktop/README.md`.
- Bug fixes start with a failing test that reproduces the bug.
- **Tutorial** (`docs/tutorial/`): the guides are built with the feature. A PR that changes what a chapter says, counts or lists updates the chapter in the same PR, and `git add -A && python3 docs/tutorial/tools/check_tutorial.py` prints `0 problem(s)`.
- **The real thing**: anything that depends on the host (a window, a device, a deploy, a store build) is checked in the host, or listed under *not verified* in the PR.

## 5. Database safety

- Back up before changing a database: `sqlite3 api/data/quotes.db ".backup 'api/data/quotes-before-<change>.db'"`.
- Migrations run automatically when the API starts. Never run `goose down` without checking `goose status` first: `down` reverts the latest applied migration, which can be the one that creates the table.
- Do not run tests or experiments against `api/data/quotes.db`. Use a copy.

## 6. Guides

The guides in `docs/agents/` hold what earlier sessions had to learn, with the reason beside each rule. Read the one that matches before you start; **Owner** is for every session.

- **Owner**, first in every session: who you write for, who decides what, how to report. `docs/agents/working-with-the-owner.md`
- **Large feature**, or a question of feasibility: spike, plan, stack. `docs/agents/large-features.md`
- **Stack**: opening, extending or repairing PRs. `docs/agents/stacked-prs.md`
- **Description**: writing or updating a PR description. `docs/agents/pr-descriptions.md`
- **Verify**: before you say anything works, and again at the end of a task. `docs/agents/verification.md`
- **Tutorial**: changing code, numbers or files that `docs/tutorial` quotes, counts or lists. `docs/agents/tutorial-upkeep.md`
- **Dependencies**: a lock file, Dependabot, a base image, or a Go, Node, Rust or Expo version. `docs/agents/dependencies-and-security.md`

`api/`, `app/` and `desktop/` each have an `AGENTS.md` for work in that folder. A lesson a session had to learn goes into the matching guide, in the PR that taught it, with its reason; a rule whose reason is gone leaves.
