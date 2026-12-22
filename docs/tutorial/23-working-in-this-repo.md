# 23 · Working in this repository

> Get it running on your machine, learn the loop you will repeat daily, and understand the rules about branches, pull requests and the database that make changes here reviewable.

| | |
|---|---|
| **You will learn** | What to install · how to run the API and the app · your daily loop · the stacked-PR process and PR description format · database safety rules · a troubleshooting table of real problems · a definition of done |
| **You should already know** | Chapters [0](00-big-picture.md) to [22](22-continuous-integration.md) (or at least 0, 3, 10 and 21) |
| **Reading time** | about 30 minutes, then use it as a checklist |
| **Code touched** | `AGENTS.md`, `app/AGENTS.md`, `app/.env.example`, `api/.env.example`, `.vscode/*` |

---

## 1. What to install

| Tool | For | Notes |
|---|---|---|
| **Go** 1.26.12 or newer | The API | `api/go.mod` has `go 1.26.12`. Check with `go version` |
| **Node.js** (a current LTS) and **npm** | The app | The repo does not pin a Node version |
| **Xcode** (with an iOS simulator) | Running the iOS and iPad app | macOS only |
| **Android Studio** (an emulator) | Running the Android app | Optional unless you work on Android |
| **sqlite3** command line | Adding quotes, inspecting the DB | Often preinstalled on macOS |
| **Git** and the **GitHub CLI** (`gh`) | Branches and PRs | The workflow below relies on `gh` |
| **Podman** (or Docker) | Running the API in a container | Optional; `go run` is simpler locally |
| **Watchman** | Faster Metro file watching | Optional. If Jest stalls, use `--no-watchman` |

---

## 2. First run

### 2.1 The API

```bash
cd api
go test ./...
go run ./cmd/server
```

The server starts on port 8080, creates `./quotes.db` next to you, and applies the migrations (you will see `goose: successfully migrated database to version: 2`). With an empty database it answers `404 {"error":"no quote available for today"}`, so add a quote:

```bash
sqlite3 quotes.db "INSERT INTO quotes (text, author, published_on, is_active) VALUES ('Well begun is half done.', 'Aristotle', date('now'), 1);"
curl localhost:8080/api/v1/quote/today
```

> [!WARNING]
> `api/data/quotes.db` is the repository's own development database path (git-ignored). **Never run tests or experiments against it**; use a copy. `go test` uses in-memory databases and never touches it.

### 2.2 The app

```bash
cd app
npm install
cp .env.example .env.local
npx expo start
```

Then press **`i`** for the iOS simulator, **`a`** for Android, **`w`** for web. The first iOS run compiles the native app with Xcode (a few minutes); later runs only reload JavaScript.

**Which API URL?** `app/.env.example` explains it, and it is the number-one setup problem:

| App running on | `EXPO_PUBLIC_API_BASE_URL` |
|---|---|
| iOS simulator, web | `http://localhost:8080` |
| Android emulator | `http://10.0.2.2:8080` (plain `localhost` is the emulator itself) |
| A physical phone | `http://<your computer's LAN IP>:8080` |

After changing it, **restart Metro**: the value is baked into the bundle.

### 2.3 Checks

```bash
cd app
CI=1 ./node_modules/.bin/jest --no-watchman
./node_modules/.bin/tsc --noEmit
```

If `tsc` complains about `@/global.css`, run `npx expo start` once (chapter [9](09-routing.md)).

---

## 3. The daily loop

```mermaid
flowchart LR
  a["Read the code<br/>the chapter for that area"] --> b["Write a FAILING test"]
  b --> c["Make it pass<br/>smallest change"]
  c --> d["Run the area's checks<br/>jest / go test"]
  d --> e["tsc --noEmit<br/>go vet · gofmt -l"]
  e --> f["Commit<br/>small, logical, says why"]
  f --> a
```

| Area | Before every commit |
|---|---|
| API | `go build ./... && go vet ./... && go test ./... -race` and `gofmt -l .` (CI does not run `gofmt`) |
| App | `CI=1 ./node_modules/.bin/jest --no-watchman` and `./node_modules/.bin/tsc --noEmit` |
| Desktop | From `desktop/src-tauri/`: `cargo fmt --check`, `cargo clippy --locked -- -D warnings` and `cargo build --locked` |
| Both | Re-read the diff. Is there anything you would have to explain? Add a comment on the **why** |

Editor settings (`.vscode/settings.json`) fix, organise imports and sort members on save, and recommend the Expo tools extension (`.vscode/extensions.json`).

---

## 4. The rules: `AGENTS.md`

The file at the repository root is the **primary coding instruction**. It is written for any contributor and for AI coding assistants, and it overrides assumptions. The parts you must know:

### 4.1 Ask before inventing a process

**`AGENTS.md`**

```md
- If the user says something different in the conversation, the conversation wins for that task.
- If something here is unclear, or does not cover the situation, **ask before inventing a process** (branching, release, tooling). Do not make up a strategy.
```

### 4.2 Every task is a stack of pull requests

**`AGENTS.md`**

```md
main
 └─ <topic>/1-<slug>          PR 1, base: main
     └─ <topic>/2-<slug>      PR 2, base: <topic>/1-<slug>
         └─ <topic>/3-<slug>  PR 3, base: <topic>/2-<slug>
```

```mermaid
gitGraph
  commit id: "main"
  branch topic/1-database
  commit id: "migration + tests"
  branch topic/2-api
  commit id: "endpoint + tests"
  branch topic/3-app
  commit id: "data layer + UI + tests"
```

| Rule | In practice |
|---|---|
| **One idea per PR** | If you cannot say what it is for in one sentence, split it |
| **Each PR leaves the repo working** | It builds and its tests pass; tests ship with the behaviour |
| **Split by concept, not by file type** | Order: migration, API, app data layer, app UI, docs. A **refactor** is its own PR, never mixed with behaviour |
| **Around 400 changed lines** | Excluding tests and generated files; bigger means split |
| **Each PR targets the one below** | `gh pr create --base <branch below> --head <this branch>`, so each diff shows only its own change |
| **Do not merge, do not enable auto-merge** | Unless asked |
| **API before app** | If the app change needs the API change live, say so at the top of the PR descriptions |

**Why stack?** Reviewing 3,000 lines is guesswork; reviewing seven 400-line steps, each with a clear purpose and passing tests, is a conversation. When a lower PR changes after review, you fix it *there* and **rebase the PRs above it** (`git rebase --onto main <old base> <branch>`).

> [!NOTE]
> The chain of PRs for the iPad and desktop work is also registered as a **native GitHub stack** (`gh stack`), which gives the stack a map in the GitHub UI. That is a convenience the owner added on top of the plain base-branch chaining in `AGENTS.md`.

### 4.3 Commits and branches

**`AGENTS.md`**

```md
**Branches and commits.** Branches are named `<topic>/<n>-<slug>`. Commits use the existing prefix style (`feat(api):`, `fix(app):`, `docs:`, `test:`, `refactor:`), are small and logical, and the message says why. **Never add attribution lines** ("Generated with ...", "Co-authored-by: ...") to commits or PR descriptions.
```

```text
feat(app): support iPad
fix(app): keep the History list mounted when the window crosses the breakpoint
test(app): pin that iPad multitasking is not switched off
docs(store): how the App Store listing was made and what goes where
```

(Real subjects from `git log`.) The body explains **why**; the diff already shows what.

### 4.4 The PR description

**`AGENTS.md`**

```md
1. **Stack**: which PR this is (n of N), a table of the stack with links and a one-line purpose for each. Add a mermaid diagram when there are three or more PRs.
2. **Why**: the problem or goal, in two to four sentences.
3. **What changes**: grouped by concept, not by file, at the level of "this adds X, which does Y".
```

The nine sections are Stack, Why, What changes, How it works (diagrams), **Go concepts** (only when Go is touched), How to review, **How it was verified** (including *what was not verified*), Risks and rollout, and Out of scope. Write it for a reviewer who has not seen your conversation.

### 4.5 Verification, reported honestly

**`AGENTS.md`**

```md
- **App** (`app/`), run from `app/`: `CI=1 ./node_modules/.bin/jest --no-watchman` and `./node_modules/.bin/tsc --noEmit`. CI (`.github/workflows/app-ci.yml`) runs the same two checks and `npx expo-doctor` on every pull request that touches `app/`; run them locally first and report the results in the PR.
- **Desktop** (`desktop/`), run from `desktop/src-tauri/`: `cargo fmt --check`, `cargo clippy --locked -- -D warnings` and `cargo build --locked`. There is no CI for the desktop shell either, so these local results are the only check. Say so in the PR. The first build compiles a few hundred crates and takes a while; see `desktop/README.md`.
- Bug fixes start with a failing test that reproduces the bug.
```

### 4.6 Database safety

**`AGENTS.md`**

```md
- Back up before changing a database: `sqlite3 api/data/quotes.db ".backup 'api/data/quotes-before-<change>.db'"`.
- Migrations run automatically when the API starts. Never run `goose down` without checking `goose status` first: `down` reverts the latest applied migration, which can be the one that creates the table.
- Do not run tests or experiments against `api/data/quotes.db`. Use a copy.
```

### 4.7 The style of the code

**`AGENTS.md`**

```md
- Prefer plain, explicit code over clever code: short functions, descriptive names, early returns, no abstraction before it is needed.
- Standard library first. Add a dependency, generics, reflection, or concurrency (goroutines, channels) only when the task needs it, and say why in the PR.
```

> [!NOTE]
> `AGENTS.md` describes its owner as "an Angular and C# developer, new to React Native, Go and Rust": the reader this tutorial is written for, which is why it explains React and TypeScript idioms too. The *rules* above apply to you as written.

### 4.8 The guides in `docs/agents`

`AGENTS.md` stays short. Each topic that earlier work had to learn the hard way has its own guide, and `AGENTS.md` section 6 says when to read which. They are written for the AI agents that work in this repository, and they read well for you too.

| Guide | What it holds |
|---|---|
| `working-with-the-owner.md` | Who the reader is, who decides what, how to report |
| `large-features.md` | Spike, plan, stack: how a big feature runs |
| `stacked-prs.md` | The mechanics of a stack with `gh stack`, and how to repair one |
| `pr-descriptions.md` | The craft behind the nine sections |
| `verification.md` | Gates by situation, checking the real thing, the final pass |
| `tutorial-upkeep.md` | How the checker and the numbers tool keep this tutorial honest, and the claims they cannot see |
| `dependencies-and-security.md` | A vulnerability sweep step by step, and the rules that came from its failures |

The same idea as the tutorial: guides are written **with** the feature, in the same stack, so they describe the repository as it is. A lesson goes into the matching guide in the PR that taught it, with its reason beside the rule.

---

## 5. Troubleshooting: problems with known causes

| Symptom | Cause | Fix |
|---|---|---|
| `tsc`: *Cannot find module or type declarations for side-effect import of '@/global.css'* | `expo-env.d.ts` and `.expo/types` are generated and git-ignored | Run `npx expo start` once |
| Jest hangs or never starts | The Watchman file watcher stalls on some machines | Add `--no-watchman`; run `CI=1` |
| The app shows "wisdom is taking a moment to arrive" | Cannot reach the API: wrong base URL for the platform, or the API is not running | See the table in section 2.2; `curl` the URL from the same network |
| I changed `.env.local` and nothing happened | `EXPO_PUBLIC_*` is inlined at build time | Restart Metro (`-c` to clear the cache) |
| Android emulator cannot reach `localhost:8080` | `localhost` is the emulator | `http://10.0.2.2:8080` |
| iOS build fails on a very new Xcode/iOS | A known issue: apps built with a new Xcode can fail to launch on the matching simulator (UIScene lifecycle) | Use a compatible Xcode, or an Android emulator or device |
| API says `UNIQUE constraint failed: quotes.published_on` | Two quotes for one date | Choose a different date or update the existing row |
| A quote exists but `today` returns another | `is_active = 0`, a future `published_on`, or a newer quote already published | Chapter [4](04-api-database.md), section 5.1 |
| `go test` fails after raising `go.mod` | Local Go is older than the `go` line | Upgrade Go |
| CI red with no code change | `govulncheck` found a new advisory for your Go version | Raise the `go` line (chapter [6](06-api-tests.md)) |
| `go mod tidy` wants to change `go.mod` | The `// indirect` markers are stale (chapter [2](02-go-for-csharp-developers.md)) | Harmless; tidy in its own commit |
| iPad content hides under the window controls | `useTopInset` not used for a new top-anchored element | Chapter [16](16-ui-building-blocks.md), section 5 |

---

## 6. A definition of done

Before you open a PR:

- [ ] The change is **one idea**, small enough to read in one sitting.
- [ ] There is a **test** that failed before the change (for a bug) or that pins the new behaviour.
- [ ] `go build`, `go vet`, `go test -race` (if the API changed), `gofmt -l .` are clean.
- [ ] `jest` and `tsc --noEmit` are clean (if the app changed).
- [ ] `cargo fmt --check`, `cargo clippy` and `cargo build --locked` are clean (if `desktop/` changed).
- [ ] `python3 docs/tutorial/tools/check_tutorial.py` prints `0 problem(s)` (if code, numbers or files a chapter mentions changed).
- [ ] `python3 docs/tutorial/tools/tutorial_numbers.py` ends with `0 differ`, `0 not found` and `0 problem(s)` (if the app, its tests or a count a chapter quotes changed; `--write` fixes the stale ones).
- [ ] Comments explain **why**, especially anything that looks odd.
- [ ] No secret in an `EXPO_PUBLIC_` variable; no credential in a file.
- [ ] If a database change: a migration with a `Down`, a backup first, and the deploy order stated.
- [ ] The PR description has the nine sections, the **commands you ran and their results**, and **what you did not verify**.
- [ ] No attribution lines in commits or the description.

---

## Recap

- Install Go, Node, Xcode (and optionally Android Studio, Podman, `gh`); run the API with `go run`, the app with `npx expo start`.
- The platform-dependent API URL is the first thing that goes wrong.
- `AGENTS.md` is the contract: ask before inventing a process, stack small PRs, describe them fully, verify and report honestly, protect the database. The playbooks behind it are in `docs/agents/`.
- Every troubleshooting row above has a real cause already identified in this repository.

---

**Next:** [Chapter 24 · Exercises](24-exercises.md)
