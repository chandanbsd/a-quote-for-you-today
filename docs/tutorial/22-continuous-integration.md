# 22 · Continuous integration

> What GitHub checks on every push and pull request: the API, the app and a security scan, each on a machine that is thrown away afterwards.

| | |
|---|---|
| **You will learn** | What each GitHub Actions workflow does and when it runs · why a public repository uses GitHub-hosted runners only · how actions are pinned · what Dependabot bumps |
| **You should already know** | Chapters [6](06-api-tests.md), [20](20-testing-the-app.md) and [21](21-build-tooling.md) |
| **Reading time** | about 15 minutes |
| **Code touched** | `.github/workflows/*.yml`, `.github/dependabot.yml` |

---

## 1. The picture

```mermaid
flowchart LR
  push["push to main<br/>or pull request"] --> gh["GitHub Actions"]
  gh -->|"api/** changed"| ci["ci.yml<br/>Go build, vet, test"]
  gh -->|"app/** changed"| app["app-ci.yml<br/>types, tests, expo-doctor"]
  gh -->|"api/** changed, or weekly"| ql["codeql.yml<br/>security scan"]
```

A **workflow** is a YAML file that says *when* to run (`on:`) and *what* to run (`jobs:`). A **runner** is the machine that runs a job. *Coming from Azure DevOps:* a workflow is a pipeline, and a runner is an agent.

---

## 2. The three workflows

| Workflow | File | Trigger | Purpose |
|---|---|---|---|
| **CI** | `ci.yml` | push to `main` or PR touching `api/**`; manual | `go build`, `go vet`, `go test -race`, `govulncheck` |
| **App CI** | `app-ci.yml` | push to `main` or PR touching `app/**`; manual | `npm ci`, `tsc --noEmit`, jest, `expo-doctor` |
| **CodeQL** | `codeql.yml` | push to `main` or PR touching `api/**`; weekly; manual | Static security analysis of the Go code |

The desktop shell has no workflow; its checks run on your machine (`AGENTS.md` §4).

### 2.1 The API's checks

**`.github/workflows/ci.yml`**

```yaml
on:
  push:
    branches: [main]
    paths:
      - "api/**"
      - ".github/workflows/ci.yml"
  pull_request:
    paths:
      - "api/**"
      - ".github/workflows/ci.yml"
  workflow_dispatch:

permissions:
  contents: read
```

| Piece | Meaning |
|---|---|
| `paths:` | Only runs when these files change (a path filter) |
| `workflow_dispatch` | Adds a "Run workflow" button, to start it by hand |
| `permissions: contents: read` | The workflow's token can only read the repository: the minimum |

**`.github/workflows/ci.yml`**

```yaml
    runs-on: ubuntu-latest
    timeout-minutes: 15
    defaults:
      run:
        working-directory: api
    steps:
      - name: Checkout
        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Set up Go
        uses: actions/setup-go@b7ad1dad31e06c5925ef5d2fc7ad053ef454303e # v7.0.0
        with:
          go-version-file: api/go.mod
```

| Piece | Meaning |
|---|---|
| `runs-on: ubuntu-latest` | A fresh Linux virtual machine that GitHub starts for this job |
| `working-directory: api` | Every `run:` step starts in `api/` |
| `uses: actions/checkout@<40-character SHA> # v7.0.1` | **Pinned to a commit hash**, not a tag. A tag can be moved to malicious code; a SHA cannot. The comment says which version it is |
| `go-version-file: api/go.mod` | The Go version comes from `go.mod`, so there is **one** place that says which Go |

Then the four commands from chapter [6](06-api-tests.md).

### 2.2 The app's checks

**`.github/workflows/app-ci.yml`**

```yaml
        run: npx tsc --noEmit
```

The same checks `AGENTS.md` asks for. One step creates `expo-env.d.ts`: `expo start` writes that file and git ignores it, and without it `tsc` cannot find the type of the `@/global.css` import. *Coming from Angular:* it is `ng test` and a type-checked build in a pipeline, with the lock file installed by `npm ci` so the run uses exactly the versions you committed.

### 2.3 CodeQL

CodeQL builds the Go module while *tracing* the compiler and then queries the result for unsafe patterns.

**`.github/workflows/codeql.yml`**

```yaml
jobs:
  analyze:
    if: ${{ !github.event.repository.private }}
```

Code scanning is free for public repositories. On a private copy the upload of the results fails unless a paid feature is on, and a check that is always red stops being read, so the job is skipped there.

---

## 3. Why only GitHub-hosted runners

You can register your own machine as a runner. A public repository must not: anyone can open a pull request, and a pull request can change what a workflow runs. A GitHub-hosted runner is destroyed after the job, so whatever ran there is gone with it. A runner on your own server would keep it.

| Piece | What it protects |
|---|---|
| `runs-on: ubuntu-latest` | Your own hardware: a stranger's code never reaches it |
| `permissions: contents: read` | The repository: the job cannot push |
| Actions pinned to a SHA | The job itself: a re-pointed tag changes nothing |

---

## 4. Dependabot

`.github/dependabot.yml` asks GitHub to open a pull request when a Go module or an npm package has a newer version. The Expo and React Native packages are left out on purpose, because they move together with the Expo SDK (chapter [8](08-react-native-and-expo.md)).

---

## 5. Deployment

The API is deployed from a separate, private repository, which checks out this one at a commit its owner picks. Nothing you merge here reaches production by itself.

---

## Recap

- Three workflows: the API's checks, the app's checks and a security scan, each filtered to the folder it covers.
- Every job runs on a GitHub-hosted runner, which is thrown away afterwards.
- Actions are pinned to commit hashes, and the workflow token can only read the repository (CodeQL may also write its findings).
- Deployment lives elsewhere.

## Check yourself

<details>
<summary>1. A PR changes only <code>app/src/components/history-card.tsx</code>. Which workflows run?</summary>

Only <code>app-ci.yml</code>. <code>ci.yml</code> and <code>codeql.yml</code> are path-filtered to <code>api/**</code>.
</details>

<details>
<summary>2. Why is <code>actions/checkout</code> referenced by a 40-character hash?</summary>

A tag can be re-pointed at different code; a commit SHA is immutable. Pinning prevents a hijacked tag from running attacker code on the runner.
</details>

<details>
<summary>3. Why must a public repository not use a runner on your own server?</summary>

A pull request from anyone can change what a workflow runs, so it would be a stranger's code on your machine, and the machine keeps whatever it left behind.
</details>

---

**Next:** [Chapter 23 · Working in this repository](23-working-in-this-repo.md)
