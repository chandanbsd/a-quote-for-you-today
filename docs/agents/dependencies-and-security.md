# Dependencies and security

Updates here fail in ways that look like success until a build runs: a lock file that no longer installs, a Go version the container cannot satisfy, an override that breaks its caller. This guide holds the order of work and the rules that came from those failures.

## A sweep, step by step

1. **Make the base installable.** On a clean worktree of `origin/main`, run `npm ci` in `app/` and in `desktop/`. Done when both succeed. If one does not, repairing the base is PR 1 (stacked-prs.md).
2. **Scan every ecosystem** and record each result before you fix anything. Done when every row has a result.

   | Ecosystem | Scan | Read it as |
   |---|---|---|
   | `app/`, `desktop/` npm | `npm audit --json` | Count **advisories** (the `via` entries that are objects), not flagged packages. A "fix" that names an old major of `expo` is an artifact of nesting. |
   | `api/` Go | `govulncheck ./...` with `GOTOOLCHAIN=go<the version in go.mod>` | The Go that CI installs from `go.mod`, not the Go on your machine. It reports only vulnerabilities your code can reach. |
   | `desktop/src-tauri` Rust | `cargo audit` on `Cargo.lock` | Vulnerabilities are findings. *Unmaintained* and *unsound* notices are warnings that wait for upstream. |
   | `.github/workflows` | `actionlint`; compare each pinned tag with the latest release | |
   | GitHub | `gh api "repos/<owner>/<repo>/dependabot/alerts?state=open"` | Expect stale or withdrawn advisories. |

   `govulncheck`, `cargo-audit` and the diagram checker are not installed globally. Install them into the scratchpad (`env -u GOTOOLCHAIN GOBIN=<scratch>/gobin go install golang.org/x/vuln/cmd/govulncheck@latest`, so that it is built with the Go on `PATH`; set `GOTOOLCHAIN=go<the version in go.mod>` only when you run it. A copy built with the pinned, older Go scans nothing and prints `package requires newer Go version go1.27 (application built with go1.26)`, as one did on 2026-11-27 after `GOTOOLCHAIN` had been exported earlier in the shell; `cargo install cargo-audit --locked --root <scratch>` with `--db <scratch>/advisory-db` when you run it) and delete the build output afterwards.

3. **Classify each finding**: *lock-only* (an in-range fix exists), *direct bump*, *override*, *blocked upstream* (no fixed release, or the fix needs the next SDK), or *false alarm*. Read the advisory and find the code path before you call something a false alarm: the Zod finding concerns Zod 4's array parser, which Expo's CLI never imports. Done when each finding has a class and one line of evidence.
4. **Fix one ecosystem per PR, with the smallest diff.** `npm update <package>...` changes only those entries; `npm audit fix` also re-lays out the tree (a 223-line lock diff against 18). For Expo, `npx expo install --fix`.
5. **Scan again.** The PR shows counts before and after, and a table of what remains and why. Done when every remaining finding is in that table with its class.

## Rules

- **Expo and React Native packages are one set per SDK.** Move them with `npx expo install --fix`, then `npx expo-doctor` (21 of 21) and `npx expo install --check`. One package jumping to the next SDK (Dependabot did it to `@expo/ui`, `expo-system-ui` and Reanimated) leaves a lock file that cannot install. `.github/dependabot.yml` ignores these packages for that reason, and `typescript`, `jest` and `@types/jest` too, because `expo-doctor` pins them to the SDK as well (a trial of the Jest 30 bump failed it with `jest ~29.7.0` and `@types/jest 29.5.14` expected, and TypeScript 7 with `~6.0.3`). An SDK upgrade is its own deliberate PR. **Nothing bumps the patch releases Expo publishes inside an SDK**, because that ignore list covers them, so `expo-doctor`'s check "packages match versions required by installed Expo SDK" goes red on `main` by itself: the last two `main` runs of `app-ci.yml` (2026-11-06 and 2026-11-10) failed on it with six packages behind, it was seven by 2026-11-27, and every PR that touched `app/` showed a red check. Run `npx expo install --fix` when it does. It also adds `"expo-sharing"` to the `plugins` in `app.json`, a native-config change that is not part of aligning versions: revert that line (the app only sends files with it) and confirm `expo-doctor` still reads 21 of 21. `npx expo install @react-native-ai/apple` adds that package's plugin the same way (2026-11-28): revert the line too. The plugin does nothing unless its `privateCloudCompute` option is set, and a listed plugin invites someone to set it; a test fails if `app.json` ever turns Private Cloud Compute on.
- **`npm ci` decides whether a lock file is valid**, and EAS runs the same install. Run it from an empty `node_modules` on every PR that touches `app/package.json`, Dependabot's included: the app has no CI.
- **A fix must keep its caller working.** Override a package only after its caller ran with the new version (verification.md). Report an unfixable finding with its reason and let the owner decide whether to dismiss the alert.
- **The Go version has three jobs.** The `go` line of `api/go.mod` is the Go that CI installs, the minimum the container build accepts (the official `golang` image sets `GOTOOLCHAIN=local`), and what `govulncheck` is judged against. The floating `golang:1.26` tag reaches a patched Go only when a build pulls the base image again.
- **Rust is pinned** in `desktop/src-tauri/rust-toolchain.toml`. Tauri crates and plugins move together.
- **Privacy follows logging.** The store listing says "Data Not Collected" because nothing keeps an access log and the API logs errors only. Adding analytics, access logs or error reporting changes the App Privacy answer and the privacy policy; change all three in one PR.

## Dependabot

Version updates cover Go modules in `/api/` and npm in `/app/`, minus the Expo and React Native packages and the TypeScript and Jest ones the SDK pins. Security updates are separate and still arrive, and the ignore list does not apply to them: #90, a security update for `decode-uri-component`, moved `expo-router` to the SDK 58 line and `npm ci` failed. A Dependabot PR opened before `app-ci.yml` existed carries no checks, so comment `@dependabot rebase` and wait for App CI before the owner merges it (required status checks are not available on this plan). `desktop/` (npm and cargo) has no coverage: propose adding it instead of adding it unannounced. `app-ci.yml` runs `npm ci`, `tsc`, jest and `expo-doctor` on every Dependabot PR to `app/`; read its result before the owner merges, and trial the PR yourself when CI is red or the change touches the Expo set.
