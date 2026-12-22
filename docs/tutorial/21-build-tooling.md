# 21 · Build tooling

> What turns source into something that runs: the JavaScript pipeline (Babel, Metro, TypeScript, Expo, EAS) and the Go pipeline (the compiler, a multi-stage container). Everything between `git clone` and a running binary.

| | |
|---|---|
| **You will learn** | Babel vs TypeScript vs Metro, and what each one does · what Expo CLI commands do · how native projects are generated · EAS build profiles · environment variables at build time · the Go build and the container image, line by line |
| **You should already know** | Chapters [2](02-go-for-csharp-developers.md), [8](08-react-native-and-expo.md) and [20](20-testing-the-app.md) |
| **Reading time** | about 40 minutes |
| **Code touched** | `app/package.json`, `app/tsconfig.json`, `app/app.json`, `app/eas.json`, `app/.env.example`, `api/Containerfile`, `api/compose.yaml` |

---

## 1. Two pipelines

```mermaid
flowchart TD
  subgraph app["The app"]
    ts["TypeScript / TSX<br/>app/src"] --> babel["Babel<br/>strips types, compiles JSX,<br/>React Compiler"]
    babel --> metro["Metro<br/>bundles modules into one JS file"]
    metro --> bundle["JS bundle<br/>(Hermes bytecode in release)"]
    cfg["app.json + installed packages"] --> prebuild["expo prebuild<br/>generates ios/ and android/"]
    prebuild --> native["Xcode / Gradle<br/>native app shell"]
    bundle --> native
    native --> binary[".ipa / .aab / simulator app"]
    ts -.-> tsc["tsc --noEmit<br/>type check only"]
  end
  subgraph api["The API"]
    go["Go source<br/>api/"] --> gobuild["go build<br/>CGO_ENABLED=0"]
    gobuild --> exe["one static executable"]
    exe --> img["container image<br/>FROM scratch"]
  end
```

Both end in a **single artifact** you can ship, but the Go path is three steps, and the app path involves two compilers (JavaScript and native) that meet at the end.

---

## 2. The app's JavaScript toolchain

### 2.1 Who does what

This table is worth memorising because "the build" in a JavaScript project is really four tools that each do one job.

| Tool | Job | Runs when | .NET analogy |
|---|---|---|---|
| **TypeScript (`tsc`)** | **Type-checks only.** Emits nothing (`noEmit: true`) | `tsc --noEmit`, your editor | The C# compiler's *analysis* (without producing a DLL) |
| **Babel** | **Transforms** each file: strips types, turns JSX into calls, applies the React Compiler | Metro runs it per file; Jest runs it per test file | Roslyn source generators + a *lowering* step |
| **Metro** | **Bundles**: resolves imports, concatenates modules into a single JS file, serves it to devices, powers Fast Refresh | `expo start`, `expo export` | MSBuild + the linker |
| **Hermes** | **Executes** (and, in release builds, pre-compiles JS to bytecode) | On the device | The CLR/JIT |

The key surprise: **Babel does not check types.** A type error does not stop the bundle; only `tsc` (and your editor) report it. That is why `tsc --noEmit` is a separate required step before every PR (`AGENTS.md`).

### 2.2 No configuration files, on purpose

A typical React Native project has `babel.config.js`, `metro.config.js` and an ESLint config. This one has **none of them**:

| Missing file | What applies instead |
|---|---|
| `babel.config.js` | Expo's default: `babel-preset-expo`, which enables the React Compiler because `app.json` says so |
| `metro.config.js` | Expo's default Metro config, which also reads `tsconfig.json`'s `paths` for the `@/` alias |
| ESLint / Prettier config | `npx expo lint` sets ESLint up on first use (the app README says so); formatting follows editor-on-save settings in `.vscode/settings.json` |

Fewer files, fewer places to drift, and fewer places where an Expo upgrade can break you.

### 2.3 TypeScript configuration

**`app/tsconfig.json`**

```json
{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "types": ["jest", "node"],
```

| Setting | Effect |
|---|---|
| `extends: "expo/tsconfig.base"` | Starts from Expo's base: `jsx: react-jsx`, `moduleResolution: bundler`, `target: ESNext`, `noEmit: true`, `skipLibCheck: true` |
| `strict: true` | The full strict family: `strictNullChecks`, `noImplicitAny`, and so on. The equivalent of `<Nullable>enable</Nullable>` and `TreatWarningsAsErrors` |
| `types: ["jest", "node"]` | Which ambient `@types/*` packages are global (`describe`, `it`, `jest`, `process`) |
| `paths` | The `@/` alias (chapter [10](10-app-architecture.md)) |

**`app/tsconfig.json`**

```json
  "include": [
    "**/*.ts",
    "**/*.tsx",
    ".expo/types/**/*.ts",
    "expo-env.d.ts"
  ]
```

`.expo/types/**` and `expo-env.d.ts` are **generated** by the Expo CLI (typed routes and the `@/…css` module declaration). They are git-ignored, so a fresh clone must run `npx expo start` once before `tsc` is clean (chapter [9](09-routing.md)).

### 2.3.1 Types are the *only* check

There is no `dotnet build` that fails on type errors for you: Metro will happily bundle code that `tsc` rejects. In practice you rely on (1) your editor, (2) `tsc --noEmit` before a PR, and (3) the tests.

---

## 3. Expo CLI: the commands

All commands run from `app/`. The `package.json` scripts are thin wrappers:

**`app/package.json`**

```json
    "start": "expo start",
    "reset-project": "node ./scripts/reset-project.js",
    "android": "expo run:android",
    "ios": "expo run:ios",
    "web": "expo start --web",
    "lint": "expo lint",
    "test": "jest"
```

| Command | What it does |
|---|---|
| `npx expo start` | Starts **Metro** (port 8081) and shows a QR code and shortcuts: `i` iOS simulator, `a` Android emulator, `w` web |
| `npx expo run:ios` | **Prebuilds** if needed, compiles the native app with Xcode and installs it on a simulator or device |
| `npx expo run:android` | The same with Gradle |
| `npx expo prebuild` | Generates `ios/` and `android/` from `app.json` and plugins (add `--clean` to regenerate from scratch) |
| `npx expo export --platform web` | Produces the static web build (chapter [19](19-platforms-and-desktop.md)) |
| `npx expo install <pkg>` | Installs a package at the version compatible with the project's SDK |
| `npx expo lint` | Runs ESLint |

> [!TIP]
> Use **`npx expo install`**, not `npm install`, for Expo modules. It picks the version that matches Expo SDK 57; a mismatched native module is a classic cause of "it builds but crashes on launch".

### 3.1 The version policy

**`app/AGENTS.md`**

```md
# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.
```

Expo (and React Native) move fast and APIs differ between SDK releases (this app uses `expo-file-system`'s newer `File`/`Directory` classes and the unstable `NativeTabs`). When you look something up, read the docs **for the version in `package.json`**, not the latest.

---

## 4. Native projects: generated, not committed

```mermaid
flowchart LR
  A["app.json<br/>name, bundle id, icon, splash,<br/>plugins, infoPlist"] --> P["expo prebuild"]
  B["node_modules<br/>(each native package's<br/>config plugin)"] --> P
  P --> I["ios/ (Xcode project)"]
  P --> D["android/ (Gradle project)"]
  I --> X["xcodebuild / Xcode"]
  D --> G["Gradle"]
```

This model is called **Continuous Native Generation**. `ios/` and `android/` are build outputs (listed in `app/.gitignore`), like `bin/` and `obj/`. Consequences:

| You want to… | You do it by… |
|---|---|
| Change the app icon | Edit `app.json` / `assets/` and re-run `prebuild` |
| Add an `Info.plist` entry | `ios.infoPlist` in `app.json` |
| Add a native capability from a library | Install the package; its **config plugin** edits the generated project |
| Hand-edit `AppDelegate` or `MainActivity` | You cannot: the next `prebuild --clean` erases it. Write a config plugin instead |

This repository has one config plugin of its own, because of exactly that last row. An app built with the iOS 27 SDK (Xcode 27) is killed at launch unless it uses UIKit's *scene* life cycle, and the `AppDelegate.swift` that Expo generates does not turn that on. The plugin rewrites that file as `prebuild` writes it (compare an Angular schematic, which rewrites files as they are generated, though a schematic runs once and a plugin runs on every build):

**`app/plugins/with-scene-lifecycle.js`**

```js
const WINDOW_BLOCK =
  /\n#if os\(iOS\) \|\| os\(tvOS\)\n\s*window = UIWindow\(frame: UIScreen\.main\.bounds\)\n\s*factory\.startReactNative\([^)]*\)\n#endif\n/;
// ...
function adoptFactoryProvider(swift) {
  if (swift.includes(PROVIDER_PROTOCOL)) return swift;
  if (!swift.includes(CLASS_DECLARATION) || !WINDOW_BLOCK.test(swift)) {
    throw new Error(
```

It stops the build, rather than skipping the edit, when Expo's template has changed: a build that quietly skipped it would produce an app that cannot launch. Its tests (`app/src/lib/with-scene-lifecycle.test.ts`) run the two edit functions against a copy of the real generated file, and they sit beside `app-config.test.ts` because that is where the tests for the app's root configuration live. Remove the plugin when a later Expo generates scene support itself (Expo 57.0.34 does not). It was found by a spike, a throwaway build made to answer one question.

The icon deserves a note, because it is the one place the build consumes a *directory*:

**`app/app.json`**

```json
      "icon": "./assets/app.icon",
```

`assets/app.icon/` holds an `icon.json` plus layer images in the format Apple's *Icon Composer* uses for iOS 26's layered icons. The artwork is generated by a script that is not part of this repository.

---

## 5. EAS: cloud builds

Local builds need a Mac for iOS. **EAS Build** is Expo's hosted build service; **EAS Submit** uploads the result to the stores.

**`app/eas.json`**

```json
  "cli": {
    "version": ">= 22.2.0",
    "appVersionSource": "remote"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal"
    },
    "preview": {
      "distribution": "internal",
      "env": {
        "EXPO_PUBLIC_API_BASE_URL": "https://my-quote-for-you-today.bsdc.dev"
      }
    },
    "production": {
      "autoIncrement": true,
      "env": {
        "EXPO_PUBLIC_API_BASE_URL": "https://my-quote-for-you-today.bsdc.dev"
      }
    }
  },
```

| Profile | For | Notes |
|---|---|---|
| `development` | Your own devices, with the dev tools | `developmentClient: true`, `distribution: internal` (ad hoc / internal track) |
| `preview` | Testers | Internal distribution, **points at production API** via the `env` block |
| `production` | The stores | `autoIncrement: true` bumps the build number for you; points at the production API |

| Setting | Meaning |
|---|---|
| `appVersionSource: "remote"` | The authoritative build number lives in EAS's servers, not in `app.json`, so two people cannot collide |
| `env.EXPO_PUBLIC_API_BASE_URL` | Per-profile **build-time** environment: this is how a release build learns the API's address (chapter [11](11-fetching-data.md)) |
| `submit.production.ios.ascAppId` | The profile used by `eas submit`. The id is the app's number in App Store Connect (App Information, Apple ID); EAS cannot submit without it when nobody is there to answer a prompt |

A release is therefore `eas build --profile production --platform ios` (or `android`), then `eas submit`. For iOS there is also a workflow that does both (section 5.1); Android has none yet, and its `eas submit` needs a Google service-account key saved on EAS, a one-time setup that only the owner can do (`docs/agents/releasing.md`, "Android: Google Play internal testing").

### 5.1 The TestFlight workflow

**EAS Workflows** is Expo's own pipeline service: YAML files, like GitHub Actions, but they run on Expo's servers next to EAS Build. One file in the app folder describes the iOS release.

**`app/.eas/workflows/ios-testflight.yml`**

```yaml
    tags: ['app-v*']
```

Pushing a tag such as `app-v1.0.0` starts it, and so does `eas workflow:run .eas/workflows/ios-testflight.yml` from `app/` (that command uploads your working folder, so run it from a clean `main`). A push to `main` does not start it, on purpose: an EAS build uses build minutes, and most merges do not need a TestFlight build.

**`app/.eas/workflows/ios-testflight.yml`**

```yaml
    type: submit
```

Two jobs run in order. `build_ios` is the production iOS build, and `testflight` (a `submit` job) uploads the result to App Store Connect; it reaches the internal testers through any TestFlight group that has *Enable automatic distribution* switched on. The job type is `submit`, not `testflight`, on purpose: Expo's `testflight` job with an EAS build needs a paid plan and failed on the free one on the first real run. Before the first run there is one-time setup that only the owner can do (an App Store Connect API key for EAS Submit, an internal TestFlight group, and the GitHub link for the tag trigger); the steps are in `docs/agents/releasing.md`. *Coming from C#:* the nearest idea is a release stage in Azure DevOps that builds the installer and pushes it to a test channel.

---

## 6. Environment variables, end to end

| Where it is set | Used by | Notes |
|---|---|---|
| `app/.env.example` → copy to `app/.env.local` | `expo start` and local builds | Not committed (`.env`, `.env*.local` are in `app/.gitignore`) |
| `eas.json` → `build.<profile>.env` | EAS builds | Committed, and **public**: it becomes part of the app |
| (none) | the fallback `http://localhost:8080` in `api-client.ts` | |

**`app/.env.example`**

```bash
# Changing this requires restarting the Metro bundler (EXPO_PUBLIC_* vars
# are baked into the JS bundle at build time, not read at runtime).
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080
```

> [!CAUTION]
> Anything prefixed `EXPO_PUBLIC_` ships **inside the app** and can be read by anyone who unpacks it. Never put a secret there. The API has none to give (it has no authentication), which is the one thing that makes this design safe.

---

## 7. The Go toolchain

### 7.1 Build and run locally

From `api/`, with Go installed:

```bash
go run ./cmd/server
```

That compiles to a temporary binary and runs it with the defaults: `DATABASE_PATH=./quotes.db`, `PORT=8080`, creating and migrating the database on first start. To make a binary:

```bash
CGO_ENABLED=0 go build -o server ./cmd/server
```

| Variable | Effect |
|---|---|
| `CGO_ENABLED=0` | Do not link C code. Possible *because* the SQLite driver is pure Go (chapter [4](04-api-database.md)). Produces a **fully static** executable |
| `GOOS` / `GOARCH` | Cross-compile: `GOOS=linux GOARCH=amd64 go build …` from a Mac |
| `-o server` | Name the output file |

> **Coming from C#:** that is `dotnet publish -r linux-x64 --self-contained -p:PublishSingleFile=true`, but the output is smaller, starts in milliseconds and needs no runtime installed.

### 7.2 The container image

**`api/Containerfile`**

```dockerfile
FROM golang:1.26 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /out/server ./cmd/server
# SQLite keeps temporary files while it works (a migration that rewrites many
# rows spills its undo log into one), and `scratch` has no /tmp to put them in.
# Without it migration 0002 failed in production with "disk I/O error (6410)".
# The directory is staged under /stage and copied below with --chmod=1777, the
# usual /tmp mode (anyone may write, only the owner may delete): COPY gives a
# directory it has to create the mode 0755, which user 65532 cannot write to.
RUN mkdir -p /stage/tmp

FROM scratch
COPY --from=build /out/server /server
COPY --from=build --chmod=1777 /stage/ /
EXPOSE 8080
USER 65532:65532
ENTRYPOINT ["/server"]
```

(A `Containerfile` is Podman's name for a Dockerfile; the syntax is identical.)

```mermaid
flowchart LR
  subgraph s1["Stage 1: build  (golang:1.26, ~hundreds of MB)"]
    a["COPY go.mod go.sum"] --> b["go mod download<br/>(cached layer)"]
    b --> c["COPY . ."]
    c --> d["go build → /out/server"]
    d --> d2["mkdir /stage/tmp"]
  end
  subgraph s2["Stage 2: runtime  (scratch, 0 bytes)"]
    e["COPY the binary"] --> e2["COPY an empty /tmp<br/>(mode 1777)"]
    e2 --> f["USER 65532"]
    f --> g["ENTRYPOINT /server"]
  end
  d --> e
  d2 --> e2
```

| Line | Why |
|---|---|
| `FROM golang:1.26 AS build` | A **named stage** with the full toolchain |
| `COPY go.mod go.sum ./` then `RUN go mod download` | **Layer caching.** Dependencies change rarely; copying only the module files first lets the image cache reuse the downloaded modules until `go.mod` changes |
| `COPY . .` | Now copy the source (respecting `.containerignore`) |
| `CGO_ENABLED=0 GOOS=linux go build -o /out/server ./cmd/server` | The static Linux binary, including the embedded SQL migrations |
| `RUN mkdir -p /stage/tmp` | An empty folder in the build stage, to become `/tmp` below. `scratch` has no `/tmp`, and SQLite needs one (see the note after the next table) |
| `FROM scratch` | The **empty** image. Nothing in it but what you copy |
| `COPY --from=build /out/server /server` | Take the binary from stage 1 |
| `COPY --from=build --chmod=1777 /stage/ /` | Put the empty `/tmp` in the image with the usual mode (everyone may write, only the owner may delete). The staging folder is there because `--chmod` sets the mode of what is copied, while a directory that `COPY` has to create itself gets `0755`, which user 65532 cannot write to |
| `EXPOSE 8080` | Documentation: "I listen on 8080". It does not publish a port |
| `USER 65532:65532` | Run as an unprivileged **numeric** user (there is no `/etc/passwd` to look names up in) |
| `ENTRYPOINT ["/server"]` | The process to run (exec form: no shell, so signals reach it directly) |

**What `scratch` implies**, and why it is fine here:

| Missing | Why it does not matter |
|---|---|
| A shell, `curl`, `ls` | Nothing to debug *inside*; the logs come out via the container runtime |
| CA certificates | The API makes **no outbound HTTPS** requests |
| Time zone data | The code uses UTC only |
| `/etc/passwd` | The user is numeric |

The result is an image of a few megabytes with almost no attack surface: no package manager, no shell, nothing for an attacker to run.

> [!NOTE]
> **The one thing `scratch` did lack: a `/tmp`.** SQLite keeps temporary files while it works. Migration 0002 gives every quote a `uuid` with one `UPDATE` over all 1,000 rows, and SQLite spills the undo log of a statement that large into a temporary file. The first production deploy failed on it: the container exited at once with `disk I/O error (6410)` (SQLite's `IOERR_GETTEMPPATH`, "no folder to put a temporary file in"), and the old API had never run a statement that big. The rehearsal on a Mac passed because a Mac has a `/tmp`; running the real image on a copy of the database reproduced the failure and showed the fix. The lesson is to rehearse a migration in the image that will run it, not only on your own machine. **Coming from C#:** it is `Path.GetTempPath()` throwing because the container's temp folder does not exist.

> [!NOTE]
> **The base image floats.** `golang:1.26` is a *tag*, not a pinned digest, so each rebuild picks up the newest 1.26.x (a deliberate trade-off). The official images set `GOTOOLCHAIN=local`, which means an image whose Go is *older* than the `go` line in `go.mod` **fails the build** instead of downloading a newer toolchain. Raising the `go` line (as the bump to `1.26.9` did, to clear standard-library vulnerability advisories) therefore needs an image at least that new. The floating tag supplies it, as long as the build pulls the base image again; Podman would otherwise keep reusing the one it has cached.

### 7.3 Running it locally in a container

**`api/compose.yaml`**

```yaml
services:
  api:
    build:
      context: .
      dockerfile: Containerfile
    ports:
      - "${PORT:-8080}:8080"
```

```bash
cd api
podman compose up --build
```

`${PORT:-8080}:8080` publishes host port 8080 (or `$PORT`) to the container's 8080. The data volume (`${DATA_DIR:-./data}:/data`) keeps the database on your disk between runs. (`docker compose` works the same way; the repository standardises on Podman.)

### 7.4 What to run before you push API changes

```bash
go build ./... && go vet ./... && go test ./... -race
```

The same three commands CI runs (chapter [6](06-api-tests.md)), plus `gofmt -l .` which CI does not.

---

## 8. A quick local run of everything

*(The full onboarding guide is chapter [23](23-working-in-this-repo.md).)*

| Step | Command | Where |
|---|---|---|
| 1. API | `go run ./cmd/server` | `api/` |
| 2. Add data | `sqlite3 quotes.db "INSERT INTO quotes (text, author, published_on, is_active) VALUES ('Hello', 'Me', date('now'), 1);"` | `api/` |
| 3. Check | `curl localhost:8080/api/v1/quote/today` | anywhere |
| 4. App config | `cp .env.example .env.local` | `app/` |
| 5. Install | `npm install` | `app/` |
| 6. Run | `npx expo start`, then `i` | `app/` |

---

## Recap

- Four JavaScript tools, four jobs: TypeScript checks types, Babel transforms, Metro bundles, Hermes runs. Babel never checks types.
- The app has no Babel, Metro or ESLint config files; Expo's defaults apply and `app.json` drives native generation.
- `ios/` and `android/` are generated by `expo prebuild` and are not committed.
- EAS profiles (`development`, `preview`, `production`) set the build-time `EXPO_PUBLIC_API_BASE_URL`; `appVersionSource: remote` owns build numbers.
- The Go build is `CGO_ENABLED=0 go build`, and the container is a two-stage build into `scratch`, running as a numeric non-root user.

## Check yourself

<details>
<summary>1. You introduce a type error. Does <code>expo start</code> refuse to bundle?</summary>

No. Babel removes types without checking them. Only `tsc --noEmit` (or your editor) reports the error.
</details>

<details>
<summary>2. Why does the Containerfile copy <code>go.mod</code> and <code>go.sum</code> before the rest of the source?</summary>

So the `go mod download` layer is cached and reused until the dependency files change; editing a `.go` file only invalidates the layers after `COPY . .`.
</details>

<details>
<summary>3. Why can the image be built <code>FROM scratch</code>?</summary>

The binary is statically linked (`CGO_ENABLED=0`, pure-Go SQLite driver), embeds its migrations, makes no outbound TLS calls and uses a numeric user, so it needs almost nothing from an operating system image. The one exception is an empty `/tmp`, which SQLite needs for temporary files and which the `Containerfile` adds by hand.
</details>

<details>
<summary>4. A teammate edits <code>ios/…/AppDelegate.swift</code> by hand. What happens at the next <code>expo prebuild --clean</code>?</summary>

The edit is erased: the native folders are regenerated from `app.json` and the packages' config plugins. A change that must survive needs a config plugin.
</details>

---

**Next:** [Chapter 22 · Continuous integration](22-continuous-integration.md)
