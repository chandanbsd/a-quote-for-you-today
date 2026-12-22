# Desktop app

A small [Tauri 2](https://v2.tauri.app/) shell that puts the app's web export in a native window for macOS, Windows and Linux. There is no second user interface: the window shows the same Expo app that lives in [`../app`](../app), built with `expo export --platform web`. The design is in [`docs/superpowers/specs/2026-10-11-desktop-and-tablet-design.md`](../docs/superpowers/specs/2026-10-11-desktop-and-tablet-design.md), and what the first spike found (and changed) is in [`2026-10-15-desktop-spike-results.md`](../docs/superpowers/specs/2026-10-15-desktop-spike-results.md).

## What you need

| | macOS | Windows | Linux |
|---|---|---|---|
| Node | the version the app uses | same | same |
| Rust | [rustup](https://rustup.rs/); the version is pinned in `src-tauri/rust-toolchain.toml` and installed for you the first time you build | same | same |
| System | Xcode command line tools (`xcode-select --install`) | WebView2 (already on Windows 10 and 11) and the MSVC build tools | the WebKitGTK packages listed in [Tauri's prerequisites](https://v2.tauri.app/start/prerequisites/) |

Only macOS has been run so far. The first build compiles about 420 Rust crates into `src-tauri/target` (about 2.5 GB, ignored by git); later builds take seconds.

## Run it

```bash
cd desktop
npm install
npm run dev
```

`npm run dev` starts the Expo web dev server on port 8081 and opens the window on it, so edits to `../app` show up at once. Point the app at an API the same way as for the phones, with `EXPO_PUBLIC_API_BASE_URL` in `../app/.env`.

In this mode the page comes from the dev server, so **the security policy below is not applied**. Check the policy on a built app.

## Build it

```bash
EXPO_PUBLIC_API_BASE_URL=https://my-quote-for-you-today.bsdc.dev npm run build -- --debug --no-bundle
```

- The API address is baked into the files when they are exported, so the build refuses to start without it.
- `--debug --no-bundle` makes the quick build: a runnable program at `src-tauri/target/debug/my-quote-for-you-today-desktop`. Installers and store packages (`.dmg`, `.msi`, ...) are not set up yet; that is the release groundwork.
- To try a built app against the API on your own machine, build with the local overlay and the local address:

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080 npm run build -- --debug --no-bundle --config src-tauri/tauri.local-api.conf.json
```

  The security policy allows exactly one API address, and the overlay swaps the production one for `http://localhost:8080`.

## Where the notes are

In the app data folder, in a folder of its own, using the same files as the phones (`notes.json`, with `.bak` and `.tmp` beside it while a save is in progress):

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/com.chandanbsd.my-quote-for-you-today/quote-notes/` |
| Windows | `%APPDATA%\com.chandanbsd.my-quote-for-you-today\quote-notes\` |
| Linux | `~/.local/share/com.chandanbsd.my-quote-for-you-today/quote-notes/` |

The folder is named after `identifier` in `src-tauri/tauri.conf.json`. **Do not change the identifier once anyone has notes**: the notes would look lost, because the app would look in a new folder.

## Quitting on a Mac

Notes autosave 0.6 seconds after the last keystroke, and the page saves again when its window is asked to close. Command-Q does not close windows: the system's Quit item ends the process. `src-tauri/src/quit.rs` therefore replaces that one menu item with one that closes the windows first (so the page saves) and quits anyway after 5 seconds if the page does not answer. Quit from the Dock menu, and logging out, still end the app without asking the page; the most they can lose is the last 0.6 seconds of typing. A debug build asserts at start-up that the standard menu still has exactly one Quit item to replace, so a Tauri update that changes the menu is noticed.

## Refreshing from the keyboard

Command-R, Control-R and F5 refresh Today or History, whichever is in front. The page handles them itself (`app/src/hooks/use-refresh-shortcut.ts`), not a menu item, because a reload would throw away the app's state: the Windows and Linux web views reload the page on Control-R and F5, so the page takes those keys first. On macOS nothing in the window's menu is bound to Command-R. This was checked in Chrome with the `__TAURI_INTERNALS__` marker set, and has not yet been tried in the Tauri window itself or on Windows and Linux.

## What the window may do

Everything the page can ask of the shell is written down in two places, and nothing is allowed by default.

- [`src-tauri/capabilities/default.json`](src-tauri/capabilities/default.json) lists the permissions: read, write, rename, create, check and measure files **inside `quote-notes` only**, show the open, save, message and question dialogs, and close the window after saving. A path the person picks in the Save or Open dialog is allowed for that session only.
- The `csp` in [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json) is the Content Security Policy: scripts only from the app itself, network requests and pictures only from the app and the one API address, fonts only from the app. Inline *styles* are allowed, because React Native Web writes its styles inline; `dangerousDisableAssetCspModification` for `style-src` stops Tauri adding the nonce that would cancel that.

## The files

| File | What it is |
|---|---|
| `package.json` | The Tauri command line tool and the scripts: `dev`, `build`, `tauri` |
| `scripts/web.mjs` | Starts the Expo dev server, or exports the web files, for the shell |
| `src-tauri/tauri.conf.json` | The window (size, title, colour), the build commands, the security policy, the bundle |
| `src-tauri/tauri.local-api.conf.json` | An overlay that swaps the production API address in the policy for a local one |
| `src-tauri/capabilities/default.json` | What the window may do |
| `src-tauri/Cargo.toml`, `Cargo.lock` | The Rust project and its exact dependency versions |
| `src-tauri/rust-toolchain.toml` | The Rust version, and the lint and format tools |
| `src-tauri/build.rs`, `src/main.rs` | Tauri's build step, and the program (about 20 lines) |
| `src-tauri/src/quit.rs` | macOS only: the Quit menu item that lets the page save before the app ends |
| `src-tauri/icons/` | App icons, generated from `../app/assets/images/icon.png` with `npx tauri icon` |

## Rust in this folder, for readers who know C# and TypeScript

You do not need to write Rust to work on the app: the shell has almost no logic. This is how to read it.

| Here | You may know it as | What it is |
|---|---|---|
| `Cargo.toml` | `.csproj` and `package.json` | The project file: name, version, dependencies ("crates") and features |
| `Cargo.lock` | `package-lock.json` | The exact versions that were built. Commit it for a program (not for a library) |
| a crate | a NuGet or npm package | A library: `tauri`, `tauri-plugin-fs`, ... |
| `rust-toolchain.toml` | `global.json` | Pins the compiler version for this folder |
| `build.rs` | an MSBuild step that runs before compiling | Tauri's build script: it reads `tauri.conf.json` and `capabilities/` and checks them at build time, so a mistyped permission fails the build, not the app |
| `fn main()` in `src/main.rs` | `Main` in `Program.cs` | The entry point |
| `tauri::Builder::default().plugin(...).run(...)` | `WebApplication.CreateBuilder(...).Add...().Run()` | A chain of calls on a builder: the "builder pattern", the same shape as ASP.NET Core's startup or Angular's `bootstrapApplication(App, { providers })` |
| `tauri::generate_context!()` | a source generator | A *macro*: code that writes code while compiling. This one reads `tauri.conf.json` and embeds the web files into the program |
| `.expect("...")` | throwing when something goes wrong | Rust has no exceptions. A function that can fail returns a `Result` (either the value or an error); `expect` unwraps it, or stops the program with that message |
| `#![cfg_attr(...)]`, `#[cfg(...)]` | `#if` and conditional compilation symbols | Code that exists only in some builds or on some systems (`#[cfg(target_os = "macos")]` is how `quit.rs` is Mac-only) |
| `cargo build`, `cargo clippy`, `cargo fmt` | `dotnet build`, Roslyn analyzers, `dotnet format` | Build, lint, and format |
| `src-tauri/target/` | `bin/` and `obj/` | Build output |

## Not here yet

Signing and notarization, installers, store submissions, update keys, and CI for this folder are the release groundwork, a separate piece of work. Windows and Linux builds exist as configuration but have not been run.
