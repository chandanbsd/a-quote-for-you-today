# 27 · The desktop shell: Tauri, Rust and the notes folder

> A short Rust program, two configuration files and a handful of small adapters turn the app's web export into a desktop window. This chapter reads all of them, explains what each line is for, and tells the stories of four problems that only the real window showed.

| | |
|---|---|
| **You will learn** | What Tauri is made of · how to read a Rust project when you know C# · what the window may do, and why that is written down (capabilities) · the security policy · how a call from JavaScript reaches the disk · the app's one boundary with Tauri · four bugs that only the real window showed · how to run, build and check it |
| **You should already know** | Chapters [8](08-react-native-and-expo.md), [13](13-notes-storage.md), [15](15-notes-backup.md) and [19](19-platforms-and-desktop.md) (its sections 5 and 6 compare Tauri with Electron) |
| **Reading time** | about 50 minutes |
| **Code touched** | `desktop/` (all of it), and in `app/src`: `hooks/use-refresh-shortcut.ts`, `hooks/use-refresh-on-new-day.ts`, `lib/is-desktop-shell.ts`, `lib/show-alert.ts`, `lib/tauri-alert.ts`, `lib/fonts-allow-render.ts`, `lib/scroll-list-to-end.web.ts`, `lib/notes/tauri-file-ops.ts`, `lib/notes/tauri-backup-deps.ts`, `lib/notes/tauri-flush-on-close.ts`, `hooks/use-is-desktop-shell.ts` |

> [!IMPORTANT]
> **Where it stands.** The shell has been built and run on **macOS** only. Windows and Linux are configured (the bundle section lists every installer type) but have **not been run**. There are no installers, no signing, no store listings and no self-updater yet: that is the *release groundwork*, a separate piece of work. The build this chapter uses (`npm run build -- --debug --no-bundle`) makes a runnable debug program, not something to hand to a friend. The Save and Open dialogs were clicked through by a person on the throwaway spike shell, the message and question dialogs were exercised only by a probe, and the wiring of all of them is covered by unit tests with the dialog module replaced; but nobody has yet clicked **Delete note**, **Export** and **Import** on this build. Command-Q was verified by performing the Quit menu item's action, not by pressing the keys. The refresh shortcut was run in Chrome with the shell's marker set, not in the Tauri window.

---

## 1. What it is, in one picture

The desktop app is **the same Expo app**, exported for the web (chapter [19](19-platforms-and-desktop.md), section 3) and shown inside a native window. There is no second user interface and no copy of any screen.

```mermaid
flowchart LR
  subgraph window["Native window (the system's web view: WKWebView on macOS)"]
    app["The Expo web export<br/>the same JavaScript as in a browser"]
  end
  app -- "invoke: files and dialogs" --> core["Rust program<br/>main.rs + two plugins"]
  core -- "every call is checked against" --> cap["capabilities/default.json<br/>what the window may do"]
  core --> disk[("app data folder<br/>quote-notes/")]
  core --> dlg["system dialogs<br/>Save, Open, message, question"]
  app -- "fetch (one origin allowed)" --> api["the quotes API"]
```

Three things live in `desktop/`:

- **A tiny Rust program** that opens the window and registers two *plugins*: one for files, one for dialogs. On a Mac it also makes Command-Q save first (section 2.5). It has almost no logic of its own.
- **Two configuration files** that say what the window looks like and, more importantly, **what its JavaScript may and may not do**.
- **A script** that starts the Expo dev server or exports the web files, so that `npm run dev` and `npm run build` do the right thing.

The Rust program is about **twenty lines**, plus one file of 75 lines that only a Mac uses. Everything the app does with notes is the TypeScript you already know from chapters 12 to 15, with one new file-operations adapter and a few small helpers on the app's side of a line this chapter draws.

> **Coming from Angular and C#:** think of a **WPF, WinForms or MAUI app whose whole window is a `WebView2` control**, with your Angular app inside it. Tauri is that host. The Rust program is the host's code-behind: very small, because the Angular app does the real work. Chapter [19](19-platforms-and-desktop.md) compares this with Electron, which ships a whole browser inside the app instead of using the one the operating system already has.

---

## 2. The folder, file by file

```text
desktop/
├── package.json                  the Tauri command line tool and three scripts
├── scripts/web.mjs               starts the Expo dev server, or exports the web files
├── README.md                     how to run and build it
└── src-tauri/
    ├── Cargo.toml, Cargo.lock    the Rust project and its exact dependency versions
    ├── rust-toolchain.toml       the Rust version
    ├── build.rs                  Tauri's build step
    ├── src/main.rs               the program
    ├── src/quit.rs               macOS only: Command-Q saves the page's last edits
    ├── tauri.conf.json           window, security policy, build commands, bundle
    ├── tauri.local-api.conf.json an overlay that swaps the policy's API address
    ├── capabilities/default.json what the window may do
    └── icons/                    generated from app/assets/images/icon.png
```

### 2.1 `package.json`: the command line tool

**`desktop/package.json`**

```json
{
  "name": "my-quote-for-you-today-desktop",
  "private": true,
  "description": "A Tauri shell that wraps the app's web export in a native window.",
  "scripts": {
    "dev": "tauri dev",
    "build": "tauri build",
    "tauri": "tauri"
  },
  "devDependencies": {
    "@tauri-apps/cli": "~2.12.3"
  }
}
```

There is no framework here and no dependency on the app. `@tauri-apps/cli` is the `tauri` command: `npm run dev` runs `tauri dev`, and `npm run build` runs `tauri build`. Both read `src-tauri/tauri.conf.json` and run the commands named in it (section 2.6) before they compile the Rust.

### 2.2 `Cargo.toml`: the project file

**`desktop/src-tauri/Cargo.toml`**

```toml
[package]
name = "my-quote-for-you-today-desktop"
version = "0.0.1"
description = "A Tauri shell that wraps the app's web export in a native window."
edition = "2021"
rust-version = "1.90"

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
tauri-plugin-dialog = "2"
tauri-plugin-fs = "2"

[features]
# `tauri build` switches this on. Building with plain `cargo build` needs it too,
# or the window loads the dev server address instead of the embedded files.
custom-protocol = ["tauri/custom-protocol"]
```

If you know `.csproj`, this reads at once:

| Section | Meaning | C# or npm equivalent |
|---|---|---|
| `[package]` | Name, version, `edition` (the *language* edition, like a C# language version) and `rust-version` (the oldest compiler allowed) | the `PropertyGroup` of a `.csproj` |
| `[build-dependencies]` | Libraries that the **build step** (`build.rs`) needs | build tooling packages |
| `[dependencies]` | Libraries the program needs: `tauri` itself and the two plugins. Each is a **crate**, Rust's word for a package | `PackageReference` / `dependencies` |
| `[features]` | Named switches that include or exclude code at compile time | `#if` symbols |

The one feature, `custom-protocol`, decides where the window gets its pages. Switched on (which `tauri build` does for you), the program **embeds the web files** and serves them to itself; switched off, it expects a dev server. That is why a bare `cargo build` needs the feature too, as the comment says.

`Cargo.lock` pins the exact version of every crate the program can use (422 of them, for all platforms: Tauri pulls in a window library, a web-view binding and a lot of small ones). Like `package-lock.json`, it is committed for a *program*, and `cargo build --locked` fails if it would have to change.

### 2.3 `rust-toolchain.toml`: the compiler version

**`desktop/src-tauri/rust-toolchain.toml`**

```toml
# The Rust version this shell is built and tested with. rustup reads this file and
# uses (and, the first time, installs) exactly this version inside desktop/.
# Tauri's current crates need Rust 1.90 or newer.
[toolchain]
channel = "1.99.1"
profile = "minimal"
components = ["clippy", "rustfmt"]
```

`rustup`, Rust's installer, reads this file in any folder at or below it and uses (installing on first use) exactly this compiler. That makes the machine's default Rust irrelevant: it is `global.json` for Rust. The file also asks for `clippy` (the linter, like Roslyn analyzers) and `rustfmt` (the formatter, like `dotnet format`).

### 2.4 `build.rs`: a step that runs before compiling

**`desktop/src-tauri/build.rs`**

```rust
fn main() {
    tauri_build::build();
}
```

A file named `build.rs` is compiled and **run before the program is**. Tauri's version reads `tauri.conf.json` and the `capabilities/` folder and **checks them**. The consequence matters: *a mistake in the permission file is a build error, not a runtime surprise*. You will cause one on purpose in exercise 2.

### 2.5 `main.rs` and `quit.rs`: the program

**`desktop/src-tauri/src/main.rs`**

```rust
// A release build on Windows should not open a console window behind the app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// macOS only: Command-Q has to give the page a chance to save its last edits.
#[cfg(target_os = "macos")]
mod quit;

fn main() {
    let builder = tauri::Builder::default()
        // The two plugins the app calls from JavaScript: files (the notes folder)
        // and dialogs (save or open a backup, confirmations). What each is allowed
        // to do is written in capabilities/default.json, not here.
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(target_os = "macos")]
    let builder = builder.menu(quit::menu).on_menu_event(quit::on_menu_event);

    builder
        .run(tauri::generate_context!())
        .expect("the desktop shell could not start");
}
```

`//` starts a comment, as in C#. Line by line:

| Line | What it does | Closest C# |
|---|---|---|
| `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]` | An *attribute* on the whole program: in a **release** build on Windows, do not open a console window behind the app. `#![...]` (with the `!`) applies to the whole crate | `[assembly: ...]`, or `OutputType` `WinExe` |
| `#[cfg(target_os = "macos")]` before `mod quit;` | `#[cfg(...)]` compiles the next item **only when the condition holds**, here on macOS. `mod quit;` pulls in the file `src/quit.rs` as a module (a namespace) | `#if MACOS` around a `using` |
| `fn main() { ... }` | The entry point | `static void Main` |
| `let builder = tauri::Builder::default()` | Start a *builder* with default settings. `let` declares a variable; `::` is how Rust writes a path through namespaces (C# writes `.`) | `var builder = WebApplication.CreateBuilder(args);` |
| `.plugin(tauri_plugin_fs::init())` | Register the **file plugin**. This adds commands that the page may call, *subject to the capability file*. Without it the page has no file access at all | `builder.Services.AddSomething()` |
| `.plugin(tauri_plugin_dialog::init())` | The same for **dialogs** | the same |
| `let builder = builder.menu(...).on_menu_event(...);` | On macOS only, give the app our menu and listen for menu clicks. The second `let builder` **shadows** the first: a new variable with the same name that replaces it from here on | assigning `builder` again |
| `builder.run(tauri::generate_context!())` | Start the program. `generate_context!` ends in `!`, which marks a **macro**: code that writes code while compiling. This one reads `tauri.conf.json` and embeds the web files into the program | `app.Run()`, plus a source generator |
| `.expect("...")` | `run` returns a `Result`: either "worked" or an error. **Rust has no exceptions.** `expect` unwraps the result, or stops the program with that message | `Run()` throwing |

The method chain is the **builder pattern**, the same shape as ASP.NET Core's startup and Angular's `bootstrapApplication(App, { providers })`. Read it as: "make a Tauri app, add the file and dialog plugins, (on a Mac) put in our menu, run it with the window described by the config."

> **Why no window code?** Because the window is declared in `tauri.conf.json`, not built in Rust. That is the next section, and it is the reason the program can be this short.

`quit.rs` exists for one reason, told in section 6.2: on a Mac, Command-Q ended the app without letting the page save. Its two functions are the menu that replaces the system's Quit, and what our Quit does when it is clicked:

**`desktop/src-tauri/src/quit.rs`**

```rust
/// Tauri's standard macOS menu, except that its Quit item is ours.
pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;

    // Find the system's Quit by its label rather than its position, and give ours the same
    // label, so the menu looks exactly as before.
    let label = PredefinedMenuItem::quit(app, None)?.text()?;

    let mut replaced = 0;
    for entry in menu.items()? {
        let MenuItemKind::Submenu(submenu) = entry else {
            continue;
        };
        for item in submenu.items()? {
            if let MenuItemKind::Predefined(predefined) = &item {
                if predefined.text()? == label {
                    submenu.remove(&item)?;
                    submenu.append(&MenuItem::with_id(
                        app,
                        QUIT_ID,
                        &label,
                        true,
                        Some("Cmd+Q"),
                    )?)?;
                    replaced += 1;
                }
            }
        }
    }
    // If a Tauri update changes the standard menu so that this finds nothing, Command-Q
    // quietly goes back to skipping the page's save. A debug build says so at start-up.
    debug_assert_eq!(
        replaced, 1,
        "the standard menu has no single Quit item to replace"
    );

    Ok(menu)
}
```

**`desktop/src-tauri/src/quit.rs`**

```rust
/// Runs for every menu click; only ours does anything.
pub fn on_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id().as_ref() != QUIT_ID {
        return;
    }

    for window in app.webview_windows().values() {
        let _ = window.close();
    }

    // If the page never answers the close request, quit anyway after a grace period.
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(GRACE);
        app.exit(0);
    });
}
```

This is the first Rust in the folder that does more than call a builder, so here are its ideas:

| In `quit.rs` | What it is | Closest C# |
|---|---|---|
| `pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>>` | `pub` makes it visible to `main.rs`. `<R: Runtime>` is a generic parameter with a constraint (any Tauri runtime). `&AppHandle<R>` borrows the handle: read access without taking ownership. `tauri::Result<T>` means "a `T`, or an error" | `public Menu<R> Menu<R>(AppHandle<R> app) where R : IRuntime` |
| `?` after a call | If the call returned an error, return that error from this function now; otherwise unwrap the value. Rust's way of letting errors bubble up, written in one character | an exception propagating, without the `try` |
| `let MenuItemKind::Submenu(submenu) = entry else { continue; };` | Pattern matching: take `entry` apart if it is a submenu, otherwise go to the next one | `if (entry is Submenu submenu) ... else continue;` |
| `if let MenuItemKind::Predefined(predefined) = &item` | The same for one case; `&item` borrows `item` instead of moving it | an `is` pattern |
| `debug_assert_eq!(...)` | A check that runs only in debug builds | `Debug.Assert` |
| `std::thread::spawn(move \|\| { ... })` | Run a closure on a new thread. `move` hands the closure the variables it uses (here `app`) | `Task.Run(() => ...)` |

### 2.6 `tauri.conf.json`: the window, the build and the policy

The file starts with three values about the product: `productName` (`A Quote For You Today`, the name of the app bundle and the title shown to people), `version` and the `identifier`, `com.chandanbsd.my-quote-for-you-today`. The name can change at will; the identifier cannot, and the two now differ on purpose. Tauri names the app's **data folder** after the identifier (`~/Library/Application Support/<identifier>/` on macOS), and the notes live inside. **Changing the identifier after anyone has notes makes them look lost**, because the app would look in a new folder.

Four parts follow. The first says **how the web files are found** in the two modes:

**`desktop/src-tauri/tauri.conf.json`**

```json
"build": {
  "beforeDevCommand": "node scripts/web.mjs dev",
  "devUrl": "http://localhost:8081",
  "beforeBuildCommand": "node scripts/web.mjs export",
  "frontendDist": "../../app/dist"
},
```

- `npm run dev` runs `beforeDevCommand` (the Expo dev server, `scripts/web.mjs`) and points the window at `devUrl`.
- `npm run build` runs `beforeBuildCommand` (export the web files) and embeds the folder named by `frontendDist`, which is `app/dist`, where `expo export` writes.

The second declares **the window**:

**`desktop/src-tauri/tauri.conf.json`**

```json
"windows": [
  {
    "label": "main",
    "title": "A Quote For You Today",
    "width": 1100,
    "height": 760,
    "minWidth": 480,
    "minHeight": 640,
    "backgroundColor": "#0a1f18"
  }
],
```

The size is 1100 × 760, never smaller than 480 × 640. `backgroundColor` is the app's dark green, so there is no white flash while the page loads. The `label` (`"main"`) is how the capability file refers to this window.

The third is **the security policy**, which section 4 explains:

**`desktop/src-tauri/tauri.conf.json`**

```json
"security": {
  "csp": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ipc: http://ipc.localhost https://my-quote-for-you-today.bsdc.dev; img-src 'self' data: blob: https://my-quote-for-you-today.bsdc.dev; font-src 'self' data:",
  "dangerousDisableAssetCspModification": ["style-src"]
}
```

The fourth, `bundle`, says what `tauri build` packages when it is not told `--no-bundle`:

**`desktop/src-tauri/tauri.conf.json`**

```json
"bundle": {
  "active": true,
  "targets": "all",
  // ...
```

`"targets": "all"` means every installer type the machine can make (`.app` and `.dmg` on macOS, `.msi` and `.exe` on Windows, `.deb`, `.rpm` and AppImage on Linux). None of that has been set up or run: signing, notarization and store packages are the release groundwork, which is why this chapter always builds with `--no-bundle`.

### 2.7 `capabilities/default.json`: what the window may do

**`desktop/src-tauri/capabilities/default.json`**

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "What the app window may do: keep its notes in one folder, show the system dialogs, and close itself after saving.",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "core:window:allow-destroy",
    "dialog:allow-open",
    "dialog:allow-save",
    "dialog:allow-message",
    "fs:allow-exists",
    "fs:allow-mkdir",
    "fs:allow-read-text-file",
    "fs:allow-write-text-file",
    "fs:allow-rename",
    "fs:allow-stat",
    {
      "identifier": "fs:scope",
      "allow": [{ "path": "$APPDATA/quote-notes" }, { "path": "$APPDATA/quote-notes/**" }]
    }
  ]
}
```

This is the most important file in the folder. By default **the page can do nothing** with the machine. Every command it may call is listed here, as a **permission**:

| Entry | What it allows |
|---|---|
| `windows: ["main"]` | These permissions are for the window labelled `main` |
| `core:default` | Tauri's default set of low-risk basics: the app's name and version, window information, listening for events |
| `core:window:allow-destroy` | Closing the window after the notes are saved (section 6.2) |
| `dialog:allow-open`, `dialog:allow-save` | The system Open and Save dialogs (backup import and export) |
| `dialog:allow-message` | The system message dialog, **and the question dialog**: the plugin builds `ask()` on its `message` command, so one permission covers both |
| `fs:allow-exists`, `-mkdir`, `-read-text-file`, `-write-text-file`, `-rename`, `-stat` | Exactly the six file operations the notes adapter and the backup import use |
| `fs:scope` with `$APPDATA/quote-notes` and `$APPDATA/quote-notes/**` | **Where** those operations may act: the notes folder and what is inside it, and nowhere else on the disk |

`$APPDATA` stands for the app's data folder: `~/Library/Application Support/<identifier>/` on macOS, `%APPDATA%\<identifier>\` on Windows, `~/.local/share/<identifier>/` on Linux.

Notice the pair. A *permission* says **which** command; a *scope* says **which paths**. Allowing `write-text-file` with that scope means the page can write notes and nothing else: not `~/Documents`, not even another folder in the app's own data directory. The dialogs are the one exception, deliberately: a path the person picks in the Save or Open dialog is allowed for that session only.

> **Coming from ASP.NET Core or Angular:** this is an **authorization policy**, for native calls instead of HTTP routes: the page is an untrusted client and the capability file is the policy that decides which "controller actions" it may invoke. The build checks the policy's spelling, as a compiler would.

### 2.8 `scripts/web.mjs`: dev server and export

The script exists because starting the Expo server for the window needs an environment variable (`BROWSER=none`, so that it does not also open a browser tab), and environment variables are spelled differently in every shell. Its most important part is a guard, in the export branch:

**`desktop/scripts/web.mjs`**

```js
} else if (mode === 'export') {
  // The address is baked into the files at export time. Falling back to the
  // developer's localhost default would ship an app that cannot reach the API.
  if (!process.env.EXPO_PUBLIC_API_BASE_URL) {
    console.error(
      'Set EXPO_PUBLIC_API_BASE_URL to the API origin before building, for example:\n' +
        '  EXPO_PUBLIC_API_BASE_URL=https://my-quote-for-you-today.bsdc.dev npm run build'
    );
    process.exit(1);
  }
  const result = spawnSync('npx', ['expo', 'export', '--platform', 'web'], {
    cwd: appDirectory,
    stdio: 'inherit',
    shell: useShell,
  });
  process.exit(result.status ?? 1);
```

The API's address is **baked into the exported files** (chapter [11](11-fetching-data.md), section 1.1): `EXPO_PUBLIC_API_BASE_URL` is read when the JavaScript is built, not when it runs. If the script fell back to the developer's `localhost` default, a build would ship an app that cannot reach the API, and nobody would notice until it was installed. So it refuses to run without the variable.

---

## 3. How a call from JavaScript reaches the disk

When the notes adapter saves a file, this happens:

```mermaid
sequenceDiagram
  participant A as tauri-file-ops.ts
  participant J as plugin-fs (JavaScript)
  participant T as Tauri IPC
  participant C as Capability check
  participant R as fs plugin (Rust)
  participant D as Disk
  A->>J: writeTextFile("quote-notes/notes.json.tmp", text, { baseDir: AppData })
  J->>T: invoke("plugin:fs|write_text_file", ...)
  T->>C: may window "main" call this? is the path in scope?
  alt allowed
    C->>R: run it
    R->>D: write the file
    R-->>A: done
  else refused
    C-->>A: rejected with an error that names the missing permission or the scope
  end
```

`invoke` is Tauri's one doorway from the page to Rust, a message over a private channel between the web view and the program. (That channel is why the security policy has to allow `ipc:` and `http://ipc.localhost`; section 4.) Tauri defines `invoke` as non-writable, so no script can swap it for a wrapper, and the app never tries: it calls the plugin's functions and the plugin calls `invoke`. The check is made **by Tauri, before any plugin code runs**, so a plugin cannot forget to ask. Two refusals, as the real window words them:

```text
dialog.message not allowed. Permissions associated with this command: dialog:allow-ask, dialog:allow-confirm, dialog:allow-message, dialog:default

forbidden path: /tmp/spike-should-not-be-written.txt, maybe it is not allowed on the scope for `allow-write-text-file` permission in your capability file
```

The first is a command that no granted permission covers; the second is a path outside the scope. Both are ordinary rejected promises, which the app handles like any other failed save: the status row says "Couldn't save · Retry".

The adapter that makes these calls is the **only** file-system code the desktop needs, and it is small enough to read whole:

**`app/src/lib/notes/tauri-file-ops.ts`**

```ts
import { BaseDirectory, exists, mkdir, readTextFile, rename, writeTextFile } from '@tauri-apps/plugin-fs';

import type { FileOps } from './notes-file-store';

// Under the app data folder, in a folder of its own, so the capability file can
// allow exactly this folder and nothing else of the user's disk.
const DIRECTORY = 'quote-notes';
const inAppData = { baseDir: BaseDirectory.AppData };

/**
 * `FileOps` over Tauri's file-system plugin, rooted at `<app data>/quote-notes`.
 * The store's safe-write order and recovery rules are unchanged; only the
 * calls that touch the disk are different from the phone's adapter.
 */
export function createTauriFileOps(): FileOps {
  const at = (name: string) => `${DIRECTORY}/${name}`;

  return {
    // The plugin rejects for a missing file, and the store needs `null`, so ask first.
    async read(name) {
      return (await exists(at(name), inAppData)) ? readTextFile(at(name), inAppData) : null;
    },

    // The first save of a fresh install has no folder yet. `recursive` also makes
    // a missing app data folder and does nothing when the folder exists.
    async write(name, content) {
      await mkdir(DIRECTORY, { ...inAppData, recursive: true });
      await writeTextFile(at(name), content, inAppData);
    },

    // `rename` replaces the destination and rejects when the source is missing,
    // which is the contract `FileOps.move` documents.
    async move(from, to) {
      await rename(at(from), at(to), {
        oldPathBaseDir: BaseDirectory.AppData,
        newPathBaseDir: BaseDirectory.AppData,
      });
    },

    async exists(name) {
      return exists(at(name), inAppData);
    },
  };
}
```

Each method answers one question about the plugin: `read` asks `exists` first because the plugin *rejects* for a missing file while the store needs `null`; `write` creates the folder first (`recursive` also makes a missing app data folder, on the very first save, and does nothing when it exists); `move` is `rename`, which replaces its destination, exactly the contract `FileOps.move` documents (chapter [13](13-notes-storage.md)). The safe-write protocol, the recovery loader and the repository above it are not touched: that is the payoff of the four-method port. The same 17 store tests that check the phone adapter's in-memory twin run against this adapter too, with a fake of the plugin standing in for the disk (`app/src/test-utils/fake-tauri-fs.ts`).

---

## 4. The security policy

A web view runs web pages, and web pages can load things from anywhere. A **Content Security Policy** (CSP) is a list of rules, sent with the page, that tell the web view what it may load. Ours (the `csp` value you saw in section 2.6):

| Directive | Allows | In plain language |
|---|---|---|
| `default-src 'self'` | the app's own files | anything not listed below may only come from the app itself |
| `script-src 'self'` | scripts from the app | **no inline scripts, nothing from the network**: injected script cannot run |
| `style-src 'self' 'unsafe-inline'` | styles from the app, and inline styles | React Native Web writes its styles inline, so this must be allowed |
| `connect-src 'self' ipc: http://ipc.localhost https://my-quote-for-you-today.bsdc.dev` | requests to the app, to Tauri's own channel, and to **one API address** | the page can talk to our API and nothing else |
| `img-src 'self' data: blob: https://my-quote-for-you-today.bsdc.dev` | pictures from the app, inline data, and the API (quote pictures) | |
| `font-src 'self' data:` | fonts from the app | EB Garamond is bundled |

The inline-style line has a story. Tauri rewrites the policy when it builds, adding a *nonce* (a one-time token) for the scripts and styles it finds in the exported HTML. But a policy that contains a nonce **ignores `'unsafe-inline'`**, and React Native Web's styles are inline, so with the policy as first written **every page was blank**. The line `"dangerousDisableAssetCspModification": ["style-src"]` tells Tauri not to add the nonce to `style-src`. Scripts stay strict: they are the part of a policy that protects you. (`withGlobalTauri` is `false` too, so Tauri does not add a global `window.__TAURI__` object that any script could reach; the app imports the functions it needs.)

Two practical consequences:

- **Test the policy on a built app.** Tauri applies it to the files it serves itself. With `npm run dev` the page comes from the Expo dev server, and the policy does not apply.
- **A built app talks to one API address.** `tauri.local-api.conf.json` is an overlay (merged over the main file with `--config`) that swaps the production address for `http://localhost:8080`, so a built app can be tried against an API on your own machine (section 7).

---

## 5. The app's side of the boundary

Design decision D9 says nothing in `app/` may depend on Tauri beyond one small adapter, so the shell can be replaced. The "adapter" is a handful of files, and there is a test that keeps it that way:

**`app/src/lib/tauri-boundary.test.ts`**

```ts
// Design decision D9: nothing in the app depends on Tauri beyond one small
// adapter, so the shell can be replaced without touching a screen.
it('keeps every import of @tauri-apps inside files named tauri-*', () => {
  const offenders = sourceFiles(SRC)
    .filter((file) => !/\.test\.tsx?$/.test(file))
    .filter((file) => !file.includes(`${sep}test-utils${sep}`))
    .filter((file) => !basename(file).startsWith('tauri-'))
    .filter((file) => IMPORTS_TAURI.test(readFileSync(file, 'utf8')))
    .map((file) => file.slice(SRC.length + 1));

  expect(offenders).toEqual([]);
});
```

It reads every source file and fails if one that is **not** named `tauri-*` imports a Tauri package. The four files that are allowed to:

| File | What it adapts |
|---|---|
| `lib/notes/tauri-file-ops.ts` | the file plugin, as the `FileOps` port (chapter [13](13-notes-storage.md)) |
| `lib/notes/tauri-backup-deps.ts` | the Save and Open dialogs, as the `BackupDeps` port (chapter [15](15-notes-backup.md)) |
| `lib/tauri-alert.ts` | the message and question dialogs, as `Alert.alert` |
| `lib/notes/tauri-flush-on-close.ts` | the window's close request |

Everything else asks a **question** instead of naming a device (decision D2, "capability checks, not platform forks"). Inside the desktop window React Native still reports `Platform.OS === 'web'`, so the app needs its own flag:

**`app/src/lib/is-desktop-shell.ts`**

```ts
export function isDesktopShell(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
```

Tauri puts `__TAURI_INTERNALS__` on `window` before the page's own scripts run. The `typeof window` test matters because the static export runs in Node, where there is no `window` at all.

When the answer has to be used **while rendering** (the tab bar shows a Notes tab only in the desktop window), a second form avoids a hydration mismatch:

**`app/src/hooks/use-is-desktop-shell.ts`**

```ts
export function useIsDesktopShell(): boolean {
  return useSyncExternalStore(subscribe, isDesktopShell, () => false);
}
```

`useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)` answers `getServerSnapshot` (here `false`) on the server and while the page hydrates, and `getSnapshot` afterwards. The static HTML and the first client render therefore agree, and the real answer arrives a moment later.

The rest of the flag's users are small: `notesSupportedHere()` and the composition root choose the desktop notes store (chapters [10](10-app-architecture.md) and [13](13-notes-storage.md)), the Notes screens use the Tauri backup adapter (chapter [15](15-notes-backup.md)), and the helpers in the next section fix things that went wrong.

### Refreshing from the keyboard

One more small user of the flag lets a desktop reader refresh Today and History with the keyboard. A browser has Command-R already (it reloads the page, and the app loads its data again), so the shortcut belongs to the desktop window only:

**`app/src/hooks/use-refresh-shortcut.ts`**

```ts
function isRefreshShortcut(press: KeyPress): boolean {
  if (press.shiftKey || press.altKey) return false;
  if (press.key === 'F5') return !press.metaKey && !press.ctrlKey;
  return (press.metaKey || press.ctrlKey) && press.key.toLowerCase() === 'r';
}
```

**`app/src/hooks/use-refresh-shortcut.ts`**

```ts
  useEffect(() => {
    if (!enabled || !isDesktopShell()) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isRefreshShortcut(event)) return;
      // Windows and Linux web views reload the whole page on these keys, which would
      // throw away the app's state, so the page takes them first. A held key repeats.
      event.preventDefault();
      if (!event.repeat) latest.current();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
```

```mermaid
sequenceDiagram
  participant K as Keyboard
  participant W as window
  participant H as useRefreshShortcut
  participant S as the screen's refresh()

  K->>W: Command-R (keydown)
  W->>H: onKeyDown(event)
  H->>H: isRefreshShortcut? yes
  H->>W: event.preventDefault() (no page reload)
  H->>S: latest.current() (once, not on a held key)
```

| Detail | Why |
|---|---|
| `isDesktopShell()` inside the effect | A plain browser does not listen at all, so its own reload keeps working. The static export, which has no `window`, never runs effects |
| `event.preventDefault()` | The Windows and Linux web views reload the whole page on Control-R and F5, which would throw away the app's state. The page takes the keys first. macOS has nothing bound to Command-R (the window's menu is the standard one with only Quit replaced), so the page gets it |
| `if (!event.repeat)` | A held key fires again and again. It is still swallowed (the page is not reloaded), but it refreshes once |
| `latest` ref | The effect reads the newest `onRefresh` when a key is pressed instead of listening again each time it changes (History's `refresh` changes whenever its list does) |
| `enabled` | Every tab stays mounted behind the one shown. The routes pass `useIsFocused()`, so the shortcut goes to the screen in front and not to Today and History together |

> **Coming from Angular:** `@HostListener('window:keydown', ['$event'])`, with the `enabled` flag playing the part of unsubscribing in `ngOnDestroy`.

The unit tests need a stand-in for `window`: the test environment has a `window` object but no event system on it, so the test installs `addEventListener` and `removeEventListener` that keep the listeners and lets it "press" a key by calling them with a plain object. The tests pin each rule, and removing any one of them (the modifiers, the case of the key, F5, the held key, the browser, the focus flag, the newest callback, the clean-up) makes one fail. **Not verified in the real window:** the shortcut was run in Chrome against the web build with the `__TAURI_INTERNALS__` marker set, which proves the page's side (which request follows which key, that the default is prevented, that Today is not refreshed from History); a Command-R in the Tauri window itself, and Control-R and F5 on Windows and Linux, have not been tried.

### Refreshing when the window comes back

A desktop window can stay open for days, and Today's quote changes at 00:00 UTC. A reader who comes back to the window the next morning should see the new quote without pressing anything. Chapter [11](11-fetching-data.md), section 3.2, builds that: `useRefreshOnNewDay` fetches again when the app comes back to the front on a different UTC day. On a phone, "comes back" is React Native's `AppState`. In the window the open question was which browser event means it, and a probe answered it.

**What a real window reports.** A bare `WKWebView` in an `NSWindow` (the two classes a Tauri window on macOS is made of), run on macOS 27, logged the events the page received while the window went through each state:

| What the reader does | Events the page got |
|---|---|
| Switches to another app and back (Command-Tab) | `blur`, then `focus`, on the window. `visibilityState` stays `visible`: **no `visibilitychange`** |
| Minimises the window, then restores it | `visibilitychange` to `hidden`, then to `visible` |
| Hides the app (Command-H), then shows it | `visibilitychange` to `hidden`, then to `visible` |
| Covers the window completely with another window, then uncovers it | `visibilitychange` to `hidden`, then to `visible` |

React Native Web builds `AppState` on `visibilitychange`, so on its own it hears the last three rows and misses the first, which is the usual way back to a window. That is why the hook also listens to the window's `focus`:

**`app/src/hooks/use-refresh-on-new-day.ts`**

```ts
    const hasWindowEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWindowEvents) window.addEventListener('focus', refreshIfNewDay);
```

The guard asks whether the `window` has an event system, not whether this is the desktop. A plain browser gains from it as well (a visible tab whose window lost focus), and a phone, whose `window` has no events, skips it. Both signals can arrive for one gesture: switching browser tabs fires `visibilitychange` and `focus`. The day check and the in-flight guard of chapter 11 make the second one nothing, and a test pins one request for the two.

**Not verified in the real window:** the table comes from the bare probe, not from a Tauri window; the classes and the window states are the same, but a Command-Tab in the Tauri window itself has not been tried.

---

## 6. Four things only the real window showed

None of these shows up in a unit test of the logic. Each was found by running the real window with a probe: a script that Tauri runs in every page (`initialization_script`), which measured text on screen, fonts, scroll positions and timings and wrote them to a file. The stories are worth knowing because the lesson is the same each time: **a test of the logic is not a test of the window.**

### 6.1 The window that was blank for 12 seconds

**Symptom.** On every cold launch the window stayed empty for 12.2 seconds, then the app appeared. A reload in the same process took under 0.3 seconds.

**Cause.** The root layout renders nothing until the fonts have loaded (chapter [9](09-routing.md), section 3). To know that, `expo-font` watches each font with a *FontFaceObserver*, unless the browser's user-agent says it is Safari. A bare WKWebView inside an app does not say so. On a cold start the observer asked `document.fonts.load()` about the three fonts at 195 ms; WebKit **never settled two of those promises**, although the fonts had loaded by 216 ms. `expo-font` gives up after 12000 ms, and only then did the layout render. The notes file was not involved: reading it took 1 to 4 milliseconds.

**Fix.**

**`app/src/lib/fonts-allow-render.ts`**

```ts
export function fontsAllowRender({
  fontsLoaded,
  fontError,
}: {
  fontsLoaded: boolean;
  fontError: Error | null;
}): boolean {
  return isDesktopShell() || fontsLoaded || fontError !== null;
}
```

In the desktop window the layout does not wait for the fonts. They ship inside the app, load in milliseconds, and the browser swaps them in. With that change the first screen was on screen within 300 milliseconds of a cold start.

### 6.2 The last words that were never saved

**Symptom.** Type a note and close the window within about half a second: the last few words are gone.

**Cause.** Notes autosave 600 milliseconds after the last keystroke (chapter [14](14-notes-repository-and-react.md)), and also when the app goes to the background. **Closing a desktop window does neither**: the page is destroyed without a "hidden" event. In the test, an edit followed 50 milliseconds later by a close request was lost 3 times out of 3. (The test asked the window to close from the page; the red close button raises the same request, but nobody has clicked it.)

**Fix.** Tauri lets the page handle the close request, and waits for it:

**`app/src/lib/notes/tauri-flush-on-close.ts`**

```ts
export async function flushNotesOnClose(
  repository: Pick<NotesRepository, 'flush'>
): Promise<() => void> {
  return getCurrentWindow().onCloseRequested(async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, CLOSE_FLUSH_TIMEOUT_MS);
    });
    try {
      await Promise.race([repository.flush().catch(() => undefined), gaveUp]);
    } finally {
      clearTimeout(timer);
    }
  });
}
```

Read the handler for what it refuses to do: it never throws and never waits forever. Tauri closes the window **only after the handler returns**, so a handler that threw, or hung on a stuck disk, would leave a window that cannot be closed. A failed save is ignored (the notes are no worse off than before) and a save that has not finished after 3 seconds is abandoned. This needs one permission, `core:window:allow-destroy`, in the capability file. With the handler, the edit reached the disk 3 times out of 3.

**Then Command-Q went around it.** A close handler runs when a *window* is asked to close. On macOS, Command-Q does not do that: the menu's Quit item asks the system to end the process, the system does so without closing any window, and the page never hears of it. The review at the end of the work thought of this. The probe, told to quit the way Command-Q does (the system call behind the Quit item), lost the edit **3 times out of 3**, and its log shows the app exiting with no window ever destroyed.

The fix is `quit.rs` (section 2.5). It replaces that one menu item with our own, which closes the windows the way the red button does, so the page's handler runs. Because a page that has frozen would otherwise make Command-Q do nothing at all, it also quits after 5 seconds whatever happens. With it, the same trial saved the edit **3 times out of 3** (the log now shows the window being destroyed and then the app exiting), and with the page frozen on purpose the app still quit, after 5.6 seconds, 3 times out of 3. The probe performed the menu item's action rather than pressing the keys; the key equivalent was read from the real menu and is Command-Q on both the system's item and ours.

**Not covered:** Quit from the Dock menu, and logging out or shutting down. They ask the system to end the app and do not pass through the menu, so they probably still skip the page's save (nobody has tried them). What can be lost is at most the last 0.6 seconds of typing.

### 6.3 The dialogs that did nothing

**Symptom.** In the desktop window, **Delete note** would ask nothing and delete nothing; importing and exporting would show no result message.

**Cause.** React Native Web's `Alert.alert` is, literally, `static alert() {}`, and the desktop window reports itself as web.

**Fix.** One wrapper that uses `Alert.alert` everywhere except the desktop window, where it uses the system dialogs:

**`app/src/lib/show-alert.ts`**

```ts
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (!isDesktopShell()) {
    Alert.alert(title, message, buttons);
    return;
  }

  showTauriAlert(title, message, buttons).catch(() => {
    // The dialog could not be shown. Nothing was confirmed, so nothing runs.
  });
}
```

Notice the last lines: if the dialog cannot be shown, **nothing runs**. For a confirmation the safe answer to "I could not ask" is "no". Exercise 3 breaks the permission on purpose and shows that. The wrapper sits over `lib/tauri-alert.ts`, which turns a one-button alert into a message and a two-button alert into a question whose "no" is the button styled `cancel`.

### 6.4 History that opened in the middle

**Symptom.** History opened 61 % of the way down instead of at the newest quote, and stayed there.

**Cause.** The list scrolled to its end **once**, when its content first had a size; the cards grow afterwards, as pictures load, so the jump stopped short. Chromium does the same, so this was the app's bug, not the web view's.

**Fix, in three attempts**, because the first two passed their unit tests and **failed in the real window**:

| Version | Where History ended up (scroll position of the end) |
|---|---|
| before | 2259 of 3716 (61 %) |
| follow the end while the reader is at the end, judging "at the end?" by distance | 2294 of 3844 (60 %): the scroll event reporting the grown list arrived *before* the size-change callback, so the list let go of a reader who had not moved |
| the same, but only *moving up* counts as leaving | 3787 of 3844: 57 points short, the newest card cut off, because `FlatList.scrollToEnd` works from estimated card sizes on the web |
| the same, with a web version of the jump that scrolls the element to its real height | **3844 of 3844**, the newest card fully in view |

The last piece is a platform file, picked by Metro on the web the same way as `app-tabs.web.tsx` (chapter [8](08-react-native-and-expo.md)):

**`app/src/lib/scroll-list-to-end.web.ts`**

```ts
import type { FlatList } from 'react-native';

/**
 * On web `FlatList.scrollToEnd` works from estimated card sizes and stops short of
 * the real end: by about 57 points in the desktop window, which left the newest
 * card cut off. The element that scrolls knows where its content really ends.
 */
export function scrollListToEnd<T>(list: FlatList<T> | null): void {
  const element = list?.getScrollableNode() as HTMLElement | null | undefined;
  if (element) element.scrollTop = element.scrollHeight;
}
```

Chapter [18](18-history-and-notes-screens.md) has the rest of the story (the follow rule and its tests).

---

## 7. Running it, building it, checking it

```bash
cd desktop
npm install
npm run dev
```

starts the Expo web server on port 8081 and opens the window on it. Edits to `app/` show up at once. (The app's own dependencies must be installed too, `cd app && npm install`, as in chapter [23](23-working-in-this-repo.md). You need Rust: `rustup` reads `rust-toolchain.toml` and installs the right version the first time. On macOS you also need Xcode's command line tools.)

```bash
EXPO_PUBLIC_API_BASE_URL=https://my-quote-for-you-today.bsdc.dev npm run build -- --debug --no-bundle
```

exports the web files, compiles the program and leaves it at `src-tauri/target/debug/my-quote-for-you-today-desktop`. The first build compiles a few hundred crates, which takes a while and about 2.5 GB in `src-tauri/target` (git ignores it); later builds take seconds. `--no-bundle` skips the installer step, which is not set up yet. To try a built app against an API on your own machine, add the overlay and the local address:

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080 npm run build -- --debug --no-bundle --config src-tauri/tauri.local-api.conf.json
```

From `desktop/src-tauri/`, the Rust checks are `cargo fmt --check` (formatting), `cargo clippy --locked -- -D warnings` (lint, with warnings as errors) and `cargo build --locked` (builds with the committed `Cargo.lock` and fails if it would have to change). The Rust has almost no logic, so these are its tests. The app's own tests are the ones from chapter [20](20-testing-the-app.md).

**How it was checked in the real window.** The behaviours in this chapter were measured by building a *probe shell* out of the real configuration, the real capability file and the real plugins, with the window made in Rust so that a script could run in every page. It walked the routes with full page loads and measured: how soon text was on screen, where History ended, whether the sticky quote moved, whether any policy violation was reported, what the Notes tab listed after a relaunch, and whether an edit survived a close, or a Command-Q (the Quit menu item's action), 50 milliseconds later. Native dialogs cannot be driven that way: they need a person to click them, so those checks are done by hand, not automated.

---

## 8. Exercises

Each one has a solution that was actually run. Revert your change afterwards (`git restore desktop`, from the repository root).

**Exercise 1: resize the window.** Make the window open 900 points wide instead of 1100. How do you know it worked?

<details>
<summary>Solution</summary>

In `src-tauri/tauri.conf.json`, change `"width": 1100` to `"width": 900`, then run `npm run dev`. The terminal shows `Compiling my-quote-for-you-today-desktop`: the window description is baked into the program by the `generate_context!` macro, so a change to it rebuilds the Rust. Then the window opens 900 points wide (measured with macOS's window list, which reported `Width: 900`). The height can come out below the 760 you asked for: macOS shrinks a window that does not fit the screen (690 on the Mac this was run on).
</details>

**Exercise 2: mistype a permission.** In `capabilities/default.json`, change `"fs:allow-rename"` to `"fs:allow-renam"` and run `cargo build` from `src-tauri/`. What happens, and when?

<details>
<summary>Solution</summary>

The **build** fails, before the program exists, in the output of `build.rs`:

```text
Permission fs:allow-renam not found (did you mean "fs:allow-rename"?), expected one of core:default, core:app:default, ...
```

(followed by the full list of permissions that exist). A typo in the policy is a compile-time error, not something a user meets. Put the `e` back and it builds again.
</details>

**Exercise 3: take a permission away.** Remove `"dialog:allow-message"` from the capability file and rebuild. What does the person pressing **Delete note** see, and what happens to the note? Then ask the opposite question: the spike's notes and the plan also listed `dialog:allow-ask`. Is it needed?

<details>
<summary>Solution</summary>

With `dialog:allow-message` gone, the call to show the question dialog is **refused at once**, with the first message from section 3: `dialog.message not allowed. Permissions associated with this command: dialog:allow-ask, dialog:allow-confirm, dialog:allow-message, dialog:default`. The person sees **no dialog and the note is not deleted**: `showAlert` treats a dialog that cannot be shown as "no", so the button's action never runs. (This was checked in the real window with a throwaway test page that called `showAlert` with a Delete button the way the Notes screen does, and the button's `onPress` did not run.)

The same message answers the second question. `ask()` goes through the plugin's `message` command, which accepts any of four permissions: `dialog:allow-ask`, `dialog:allow-confirm`, `dialog:allow-message` or `dialog:default`. With `dialog:allow-message` present, `ask()` still reached the native dialog when `dialog:allow-ask` was left out, so the file lists one permission, not two: the least that works.
</details>

---

## Recap

- The desktop app is the **web export in a native window**. `desktop/` is a Tauri project: a **short Rust program**, a configuration file and a **capability file**.
- The window can **do nothing** until `capabilities/default.json` says so: the notes folder (`$APPDATA/quote-notes`) for files, plus the system dialogs and closing the window. A *permission* names a command; a *scope* names paths. Mistyping one is a **build error**.
- The **security policy** allows scripts only from the app and requests only to the app and one API address; inline styles are allowed because React Native Web needs them. It applies to a built app, not to `npm run dev`.
- The app depends on Tauri through **four files named `tauri-*`**, enforced by a test; everything else asks `isDesktopShell()`.
- Four bugs only the real window showed: a **12-second blank start** (fonts), the **lost last edit** (close, and again with Command-Q), **dead dialogs** (`Alert`), and **History in the middle** (scroll). All but Command-Q were fixed in the app; Command-Q needed a macOS-only Rust module.
- Command-R, Control-R and F5 refresh Today and History in the desktop window (`useRefreshShortcut`), only for the screen in front, and a browser keeps its own reload.
- Coming back to the window on a new UTC day refreshes both screens (`useRefreshOnNewDay`). Command-Tab sends the page `blur` and `focus` but no `visibilitychange`, so the hook listens to `focus` as well as to `AppState`.
- Only macOS has been run. Installers, signing, store listings and the self-updater are still to come.

## Check yourself

<details>
<summary>1. The app asks a yes-or-no question, but <code>dialog:allow-ask</code> is not in the capability file. Why does it work?</summary>

The dialog plugin builds `ask()` on its `message` command, and `dialog:allow-message` covers that command. A separate `allow-ask` would grant nothing more.
</details>

<details>
<summary>2. What stops the page from writing a file in <code>~/Documents</code>?</summary>

The scope. `fs:allow-write-text-file` is granted only for paths matching `$APPDATA/quote-notes` and `$APPDATA/quote-notes/**`; any other path is refused with an error saying it is not allowed on the scope. The one exception is a path the person chooses in a Save or Open dialog, which is allowed for that session.
</details>

<details>
<summary>3. After a change, the app's window is blank on launch for about 12 seconds. What do you look at first, and why?</summary>

The font gate (`fontsAllowRender` and the root layout): `expo-font`'s observer can wait for its 12-second timeout inside a bare web view, and the layout renders nothing until the fonts settle. Check that `isDesktopShell()` is still true in the window and that the layout still calls `fontsAllowRender`.
</details>

<details>
<summary>4. Why does the app have exactly four files whose names start with <code>tauri-</code>, and what happens if a fifth file imports a Tauri package without being named that way?</summary>

Design decision D9: the shell must be replaceable, so only a small adapter may know about Tauri. A test reads every source file and fails if one that is not named `tauri-*` imports a Tauri package, so the line cannot be crossed by accident.
</details>

<details>
<summary>5. The close handler saves the last edits when the window is closed. Why did Command-Q still lose them on a Mac, and what fixed that?</summary>

A close handler runs when a window is asked to close, and Command-Q does not ask: the system's Quit item ends the process without closing any window. `quit.rs` replaces that menu item with one that closes the windows (so the handler runs) and quits anyway after 5 seconds if the page does not answer.
</details>

---

**Next:** [Chapter 28 · The Weeping Philosopher: a chatbot that never writes a quote](28-the-weeping-philosopher.md) · **Back to the start:** [README](README.md)
