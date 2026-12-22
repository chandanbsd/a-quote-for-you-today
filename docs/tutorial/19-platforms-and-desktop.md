# 19 · Platforms: iPad, web, Android and the desktop app

> What each platform gets today, how one code base serves them, and what the desktop app is and is not yet, with an Electron versus Tauri primer for someone who has never used either.

| | |
|---|---|
| **You will learn** | The platform matrix · what makes the iPad build different · what the web build is and is not · the Android details · the desktop app, its design and why it chose Tauri · what Electron is and how it differs · what made the desktop cheap |
| **You should already know** | Chapters [8](08-react-native-and-expo.md), [13](13-notes-storage.md) and [16](16-ui-building-blocks.md) |
| **Reading time** | about 35 minutes |
| **Code touched** | `app/app.json`, `app/src/lib/is-ipad.ts`, `components/app-tabs.web.tsx`, `desktop/` (read in detail in chapter [27](27-the-desktop-shell.md)) |

> [!IMPORTANT]
> **The desktop shell exists, and has been run on macOS only.** `desktop/` holds a Tauri 2 project (a short Rust program and two configuration files) that shows the web export in a native window, with notes; chapter [27](27-the-desktop-shell.md) reads it file by file. **Not there yet:** installers, signing, store listings, the self-updater, and any run on Windows or Linux. Sections 1 to 4 are about the platforms that ship today; section 5 says what the desktop design was and how much of it is built; sections 6 and 7 are general background and what made the desktop cheap.

---

## 1. The platform matrix

| Capability | iPhone | iPad | Android | Web (static export) | Desktop (run on macOS) |
|---|:---:|:---:|:---:|:---:|:---:|
| Today, History | ✅ | ✅ | ✅ | ✅ | ✅ |
| Notes (write, autosave) | ✅ | ✅ | ✅ | ❌ | ✅ |
| Export / import notes | ✅ | ✅ | ✅ | ❌ | ✅ (system Save and Open dialogs) |
| Native tab bar | ✅ (iOS) | ✅ (floating, iPadOS) | ✅ (Material) | custom pill, no Notes | custom pill, with Notes |
| Two-pane list and detail | – | ✅ (≥ 900 pt) | untested on tablets | ✅ (wide window) | ✅ (wide window) |
| Window-controls clearance | – | ✅ (floating windows) | – | – | – |
| Orientations | portrait | all | portrait | n/a | n/a |
| Distribution | App Store | App Store | Play Store (EAS) | any static host | *none yet (designed: stores + GitHub)* |

---

## 2. iPad

Turning iPad support on was **one configuration line** (after the layouts were ready):

**`app/app.json`**

```json
    "ios": {
      "supportsTablet": true,
```

With `supportsTablet` on, Expo generates a **universal** app: the Xcode project targets iPhone *and* iPad, and the iPad gets its own list of supported orientations (all four) while `orientation: "portrait"` still locks phones. Three tests pin the decisions:

**`app/src/lib/app-config.test.ts`**

```ts
  it('builds for iPad as well as iPhone', () => {
    expect(appJson.expo.ios.supportsTablet).toBe(true);
  });

  it('does not require full screen, so Split View and Slide Over stay available on iPad', () => {
    expect(appJson.expo.ios.requireFullScreen).not.toBe(true);
  });
```

The second one is subtle: `requireFullScreen: true` would opt the app **out of multitasking** (Split View, Slide Over, and on iPadOS 26 resizable windows). Keeping it off is what makes the iPad window *resizable*, which is exactly why the layouts decide by width.

### What iPad needed beyond the switch

| Need | Solved by | Chapter |
|---|---|---|
| Wide screens waste space | `ContentColumn` (cap at 720 pt) | [16](16-ui-building-blocks.md) |
| List and detail should sit side by side | `useIsWide` + `SplitView` + the two browsers | [16](16-ui-building-blocks.md), [18](18-history-and-notes-screens.md) |
| Rotation and resizing must not strand the scroll position | `parkedOnNotes` effect in `QuoteWithNotes` | [17](17-the-quote-screen.md) |
| Floating windows draw controls over the top-left corner | `useTopInset` / `WINDOW_CONTROLS_CLEARANCE` | [16](16-ui-building-blocks.md) |
| The iPad's floating tab bar sits *over* content | `HistoryBrowser`'s `listTop` logic | [18](18-history-and-notes-screens.md) |
| Lists must survive a window crossing the breakpoint | "always a `SplitView`" | [18](18-history-and-notes-screens.md) |

**`app/src/lib/is-ipad.ts`**

```ts
export function isIPad(): boolean {
  return Platform.OS === 'ios' && Platform.isPad;
}
```

`isPad` exists on iOS only, so it is read behind the OS test. The comment on it states the rule that keeps the code honest: use `isIPad()` only for things *only an iPad draws* (a floating tab bar, window controls); anything that depends on *room* goes by width.

---

## 3. Web

### What it is

`expo export --platform web` with `"output": "static"` produces **static HTML, JS and CSS** that any web server can host. I ran it against this repository:

```text
› web bundles (2):
_expo/static/css/global-….css (397B)
_expo/static/js/web/entry-….js (2.2MB)

› Static routes (10):
/ (index) (20KB)   /history (20KB)   /notes (20KB)   /quote/[id] (20KB)
/note/[uuid] (20KB)   /(tabs) …   /+not-found (20KB)   /_sitemap (20KB)
```

Every route's HTML is the **same 19.9 KB shell**: a root `<div>` and two `<script>` tags, with no visible text. The root layout renders `null` until fonts and notes have loaded (chapter [9](09-routing.md)), so there is nothing to pre-render and the whole app is drawn by the 2.2 MB script in the browser. It is a **single-page app**, not a server-rendered site.

### What differs from native

| | Native | Web |
|---|---|---|
| Notes | File in Documents | **None** in a browser: `webStore` never persists; the tab list has no Notes; `notesAvailable` is false (chapters [10](10-app-architecture.md), [13](13-notes-storage.md)). Inside the desktop shell they work (chapter [27](27-the-desktop-shell.md)) |
| Tab bar | OS tab bar (`app-tabs.tsx`) | `app-tabs.web.tsx`: a pill with Today and History (and Notes inside the desktop shell), in a strip that lets clicks through to what is under it |
| Refreshing | Pull down at the top of Today or History | A refresh button in the top corner (`refresh-button.tsx`): the web draws no pull-to-refresh |
| Splash overlay | animated | none (`animated-icon.web.tsx` returns `null`) |
| Colour scheme | device | `use-color-scheme.web.ts` waits until hydrated |
| Cross-origin API calls | n/a | Needs CORS: the API sends `Access-Control-Allow-Origin: *` (chapter [5](05-api-http.md)) |

Web is a convenience build on its own. It is also what the desktop app shows: the shell wraps this same export.

---

## 4. Android

Android shares everything above the platform line. The Android-specific details in the repository are small and deliberate:

| Where | What | Why |
|---|---|---|
| `app.json` → `android.allowBackup: true` | Explicit opt-in to Auto Backup | The notes file is in the app's documents area; a restore on a new phone brings it back |
| `app.json` → `android.adaptiveIcon` | Foreground, background and **monochrome** layers | Material You themed icons |
| `app.json` → `predictiveBackGestureEnabled: false` | Keeps the classic back behaviour | The back flow (`canGoBack` then `replace`) assumes it |
| `expo-backup-deps.ts` | A permissive MIME list for the file picker | Providers mislabel `.json` (chapter [15](15-notes-backup.md)) |
| `.env.example` | Use `10.0.2.2`, not `localhost` | The emulator's `localhost` is itself (chapter [11](11-fetching-data.md)) |
| `NativeTabs.Trigger.Icon md="…"` | Material icon names | Native tabs take an `sf` and an `md` name |

The spec notes that Android tablets and foldables get the same width-based layouts "for free", but they are **not separately verified**.

---

## 5. The desktop app: the design, and what was built

Sources: the design and a throwaway spike that tried it on a Mac (both written before the code, and kept outside this repository), and the `desktop/` folder, which chapter [27](27-the-desktop-shell.md) reads file by file. The spike changed the security policy and the permission list but none of the design's decisions.

### 5.1 The goal

Desktop apps for **macOS, Windows and Linux**, **with notes**, distributed through the Mac App Store, Microsoft Store, Flatpak/Snap and GitHub Releases, while keeping **one UI code base**: "there is no second codebase and no per-platform copy of screens." The first half of that (the apps, with notes) is built and has been run on macOS; the second half (distribution) is not.

### 5.2 The decision: wrap the web export in a Tauri shell

```mermaid
flowchart TD
  app["app/ (Expo + React Native)<br/>the only UI code"]
  app --> native["native build<br/>iPhone · iPad · Android"]
  app --> web["web export<br/>static HTML + JS"]
  web --> shell["desktop/ (Tauri shell, Rust)<br/>a short Rust program:<br/>open a window, register plugins"]
  shell --> mac["macOS: .app → .pkg / .dmg<br/>(installers planned)"]
  shell --> win["Windows: .exe / .msi<br/>(planned)"]
  shell --> lin["Linux: .deb / .rpm / AppImage / Flatpak / Snap<br/>(planned)"]
```

The decisions that matter, from the spec:

| # | Decision | Reason given |
|---|---|---|
| D1 | Desktop is a **Tauri 2** shell around the Expo **web export** | React Native for macOS and Windows trail the app's RN version; no maintained RN for Linux; Tauri has a documented path to every channel and installers stay small |
| D2 | **Capability checks, not platform forks** | Copies of screens drift. Inside Tauri, React Native reports `Platform.OS === 'web'` anyway |
| D3 | The Rust project lives in a new top-level `desktop/` folder | Rust's `target/` is large and Metro and Watchman would keep scanning it under `app/` |
| D4 | Notes use the **same JSON format and the same safe-write store**; only the file-operations adapter differs | A backup from a phone imports on desktop |
| D5 | Wide layouts decided by **width, never device** | *(Built: chapters [16](16-ui-building-blocks.md) and [18](18-history-and-notes-screens.md))* |
| D9 | The shell is **replaceable**; nothing in `app/` depends on Tauri beyond one small adapter | If a webview is poor on one OS, only that shell changes |

D3 is how `desktop/` is laid out, D4 is how notes work there (next section), and D9 is enforced by a test (chapter [27](27-the-desktop-shell.md), section 5).

### 5.3 How notes work there

```mermaid
flowchart LR
  screens["screens"] --> repo["NotesRepository<br/>(unchanged)"]
  repo --> store["NotesFileStore<br/>(unchanged: safe write)"]
  store --> ops{"FileOps adapter"}
  ops --> expo["Expo file system<br/>phones and tablets"]
  ops --> tauri["Tauri fs plugin<br/>createTauriFileOps()<br/>desktop shell"]
```

This is *why* chapter [13](13-notes-storage.md) insisted on the four-method `FileOps` port. Desktop needed one new adapter implementing `read`, `write`, `move` and `exists` with Tauri's plugin (`readTextFile`, `writeTextFile`, `rename`, `exists`, plus `mkdir` to make the notes folder), and the existing store test-suite runs against it with a fake of the plugin standing in for the disk. Export uses a native **Save** dialog and import a native **Open** dialog (the `BackupDeps` port, chapter [15](15-notes-backup.md)).

### 5.4 The proposed stack, and where it stands

| Spec PR | Idea | Status |
|---|---|---|
| 1 | Breakpoint hook and `ContentColumn` | **Done** |
| 2 | iPad support | **Done** |
| 3 | Side-by-side Notes | **Done** |
| 4 | Side-by-side History | **Done** |
| (spike) | Four go/no-go questions about the Mac webview (throwaway, by design never merged) | **Answered: go.** |
| 5 | `isDesktopShell()` and its consumers | **Built**, in small pull requests: notes storage, alerts, backup dialogs, the font gate, History, the close handler, the Notes tab |
| 6 | Tauri file-operations adapter and dialog-based backup | **Built** (with the pieces above) |
| 7 | `desktop/` shell: config, capabilities, CSP, window, scripts | **Built**, run on macOS only |
| 8 | Notes in the desktop tab bar, docs, channel switch skeleton | The Notes tab and these docs are **built**; the **channel switch and the self-updater are not** |

The spec's own risk list had three entries. One is answered: dynamic routes work inside the shell without the local-server fallback, because Tauri serves `index.html` for a path it has no file for. Two are still open: WebKitGTK's quality on Linux, and the Mac App Store sandbox (provable only with an Apple developer account).

---

## 6. Electron, Tauri and the rest: a primer

You asked about Electron specifically, so here is the landscape in the terms you already know. *(This section is general background, not code from the repo. Facts about this project's choice come from the spec above.)*

### 6.1 The four ways to get a desktop app from a web or RN code base

```mermaid
flowchart TD
  start["I have a React / React Native app<br/>and want macOS + Windows (+ Linux)"]
  start --> a["A. React Native for macOS / Windows<br/>(Microsoft's out-of-tree platforms)"]
  start --> b["B. Electron<br/>bundle Chromium + Node.js"]
  start --> c["C. Tauri<br/>Rust + the OS web view"]
  start --> d["D. Just the web / a PWA<br/>in the user's browser"]
```

| | A. RN macOS / Windows | B. Electron | C. Tauri | D. Web / PWA |
|---|---|---|---|---|
| What renders the UI | **Native views** per OS | **Chromium** (bundled) | The **OS web view** (WKWebView, WebView2, WebKitGTK) | The user's browser |
| Code reused from this app | RN components, with an RN version that must match the platform fork | The **web export** | The **web export** | The web export |
| Language outside the UI | JS/TS + native modules | JS/TS (Node.js) | **Rust** (small) | none |
| Typical installer size | small to medium | **large** (tens to over a hundred MB: the browser is inside) | **small** (a few MB: the browser is the OS's) | none |
| Browser engine consistency | n/a | **Same everywhere** (you ship it) | Differs per OS (a risk, especially Linux) | the user's |
| Security patching | RN | You must **release a new app** for each Chromium fix | The OS updates the web view | the user's browser |
| Maturity for this | Lags core RN versions | Very mature, huge ecosystem | Newer, fast-moving; 2.x is the stable line the spec targets | n/a |
| Fit for **this** repo | Would force older RN/Expo, per the spec | Works, but heavy | **Chosen** | No notes without file storage |

### 6.2 What Electron actually is

Electron is **Chromium plus Node.js in one executable**, with an API for windows and menus. Every Electron app has two kinds of process:

```mermaid
flowchart LR
  subgraph main["Main process (Node.js)"]
    m["creates windows,<br/>talks to the OS,<br/>files, menus, updater"]
  end
  subgraph r1["Renderer process (Chromium)"]
    r["your web UI<br/>(the Expo web export)"]
  end
  r <-->|"IPC (ipcMain / ipcRenderer)<br/>via a preload script + contextBridge"| m
```

| Piece | Role | .NET analogy |
|---|---|---|
| **Main process** | Owns the app's lifecycle and every capability that touches the machine | The WPF/WinForms `Application` and its services |
| **Renderer process** | A Chromium tab showing your UI; sandboxed from the machine | The `WebView2` control |
| **Preload script + `contextBridge`** | The *only* controlled doorway between them | An interface you expose to the web view |
| **IPC** | Message passing between processes | `WebView2.PostWebMessage` / JS interop |
| **electron-builder / Forge** | Packaging, signing, installers | MSIX / ClickOnce publish |

**Security posture** is the thing to get right: keep `contextIsolation` on and `nodeIntegration` off, and expose a *narrow* API from the preload script. A web page in a renderer with full Node access can read your disk.

### 6.3 What Tauri is, and how it differs

Tauri replaces Electron's two bundled runtimes with two *existing* ones: the **operating system's web view** (for the UI) and a small **Rust** program (for everything else).

| | Electron | Tauri 2 |
|---|---|---|
| UI engine | Bundled Chromium | The OS web view |
| "Backend" language | Node.js | Rust |
| Calling the backend | `ipcRenderer` / `contextBridge` | `invoke('command')` from JS |
| Permissions | You discipline your preload API | **Declared capabilities**: a JSON file lists what the window may do (fs paths, dialogs…) |
| Updater | Squirrel / `electron-updater` | `tauri-plugin-updater` |
| Size | Large | Small |

In the shell as built, the Rust surface is tiny (about twenty lines to open a window and register the **fs** and **dialog** plugins, plus a macOS-only module that makes Command-Q save first). Its capability file grants the notes folder, the system dialogs and closing the window only; there is no shell plugin, no HTTP plugin and no global `window.__TAURI__`; and the Content Security Policy is strict about scripts (chapter [27](27-the-desktop-shell.md), sections 2.7 and 4).

> **Coming from .NET:** Tauri is closest to a **WPF/WinForms/MAUI app hosting a `WebView2`**: .NET MAUI's *Blazor Hybrid* does the same with the platform web view. Electron is closest to shipping *your own browser* with the app.

### 6.4 Why not Electron for this repository?

The spec records the reasoning for the choice it made, and it rests on three things:

1. **Installer size**: Tauri's "installers stay small", an advantage for a tiny, quotes-and-notes app.
2. **Distribution channels**: Tauri has "a documented path to every channel wanted" (Mac App Store, Microsoft Store, Flatpak, Snap, GitHub Releases).
3. **The seam already exists**: because only a `FileOps` adapter differs (D4, D9), the choice of shell is **replaceable**. If a system web view proves poor on one OS, only that shell changes.

Electron is not wrong here: it is a *heavier, more predictable* option (one browser engine everywhere, plenty of prior art). The architecture deliberately keeps the choice reversible.

---

## 7. What made the desktop cheap

Whether the shell ended up Tauri or Electron, these pieces were **already in place**, which is why the desktop took one file-operations adapter and one dialog adapter instead of a second app:

| Already built | Desktop benefit |
|---|---|
| One UI codebase and a static web export | The shell had something to wrap |
| `FileOps` and `BackupDeps` ports | New file and dialog adapters, nothing else |
| A shared test-suite for `FileOps` (`notes-file-store.contract.ts`) | The new adapter was held to the same 17 tests as the phone's |
| Layout by window width, `ContentColumn`, `SplitView` | A resizable desktop window needed no new layout code |
| `useTopInset` and the window-controls logic | Pattern for chrome that the OS draws |
| API sends `Access-Control-Allow-Origin: *` | A web view origin can call it |
| A stable per-quote `uuid` | A backup made on a phone attaches to the same quotes on desktop |
| Pure notes engine | Runs unchanged in a web view |

---

## Recap

- iPad is a universal build (`supportsTablet`), resizable (`requireFullScreen` off), with layouts decided by width; the window-controls inset is its one device-specific piece.
- Web is a static single-page export with no notes; Android differs only in backup, icons, tab icons and the file picker.
- **Desktop is a Tauri 2 shell** (`desktop/`, about a hundred lines of Rust) around the web export, with one new `FileOps` adapter and one new dialog adapter. It has been run on macOS only, and has no installers, signing or updater yet. Chapter [27](27-the-desktop-shell.md) reads it.
- Electron bundles Chromium and Node; Tauri uses the OS web view and Rust. This repo's spec picked Tauri for size and channels and keeps the shell replaceable.

## Check yourself

<details>
<summary>1. Why is <code>requireFullScreen</code> left off, and what would turning it on cost?</summary>

Leaving it off keeps Split View, Slide Over and resizable windows available. Turning it on opts the app out of iPad multitasking, which would make most of the width-based layout work moot.
</details>

<details>
<summary>2. Why is the web export a "single-page app" even though it has ten HTML files?</summary>

Each file is the same 19.9 KB shell. The root layout renders nothing until fonts and notes load, so no content is pre-rendered, and the JavaScript bundle draws everything on the client.
</details>

<details>
<summary>3. What is the single piece of new code the notes feature needs on desktop?</summary>

An adapter implementing the four `FileOps` methods (plus dialog-based `BackupDeps`) with the shell's file API. The safe-write protocol, repository and screens are reused.
</details>

<details>
<summary>4. In one sentence each: what does Electron bundle, and what does Tauri use instead?</summary>

Electron bundles Chromium (UI) and Node.js (backend) with every app. Tauri uses the operating system's web view for the UI and a small Rust program for the backend.
</details>

---

**Next:** [Chapter 20 · Testing the app](20-testing-the-app.md)
