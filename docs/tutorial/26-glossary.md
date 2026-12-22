# 26 · Glossary

> Every term of art used in this repository and tutorial, in alphabetical order, with a plain definition and where to read more.

| | |
|---|---|
| **Use it for** | A quick definition when a word is unfamiliar |
| **Conventions** | *Italic* names in a definition are other glossary terms. "Angular" and ".NET" notes give the nearest equivalent you know |

---

## A to C

| Term | Meaning | Chapter |
|---|---|---|
| **Adapter** | Code that makes one specific technology satisfy a *port* (`createExpoFileOps` adapts `expo-file-system` to `FileOps`) | [13](13-notes-storage.md) |
| **Affinity** (SQLite) | SQLite's loose column typing: a column prefers `TEXT`, `INTEGER`, `REAL` or `BLOB`. There is no date or boolean type | [4](04-api-database.md) |
| **API** | Here: the Go service in `api/` that serves quotes | [3](03-api-architecture.md), [5](05-api-http.md) |
| **`AppState`** | React Native's "is the app active or in the background" API; the notepad flushes when it changes, and Today and History fetch again when the app comes back on a new UTC day | [11](11-fetching-data.md), [17](17-the-quote-screen.md) |
| **Babel** | The JavaScript compiler that strips TypeScript types, turns JSX into calls and applies the React Compiler. It does *not* check types | [21](21-build-tooling.md) |
| **Blank import** | `import _ "pkg"` in Go: run the package's `init()` for its side effect (registering the SQLite driver) | [2](02-go-for-csharp-developers.md) |
| **BM25** | The scoring formula behind most full-text search: a word that few documents have counts for more than one that many have, and a short document is held less against than a long one. `searchQuotes` uses it | [28](28-the-weeping-philosopher.md) |
| **Breakpoint** | The width (900 points) at which list and detail go side by side | [16](16-ui-building-blocks.md) |
| **Bring your own model** | Letting the person point the chatbot at a model of their own instead of Apple's: an Ollama server on this device or their own network. The app downloads no model, and only such addresses are accepted | [28](28-the-weeping-philosopher.md) |
| **Bundle** | The single JavaScript file *Metro* produces from all modules | [8](08-react-native-and-expo.md), [21](21-build-tooling.md) |
| **Caddy** | The reverse proxy in front of the API: TLS, rate limiting, headers | [22](22-continuous-integration.md) |
| **Callback prop** | A function passed as a *prop* so a child can tell its parent something (`onPress`). Replaces `@Output()` | [7](07-react-for-angular-developers.md) |
| **Capability** (Tauri) | A JSON file (`capabilities/default.json`) that lists which *permissions* a window has, and the *scope* of paths they apply to. Nothing is allowed by default, and a mistyped permission fails the build. Like an authorization policy for native calls | [27](27-the-desktop-shell.md) |
| **Cargo** | Rust's build tool and package manager (`cargo build`, `cargo clippy`, `cargo fmt`), and its project file `Cargo.toml`, whose twin `Cargo.lock` pins exact versions. `dotnet` plus a `.csproj`; `npm` plus `package.json` | [27](27-the-desktop-shell.md) |
| **CGO** | Go's C interop. `CGO_ENABLED=0` builds a fully static binary; possible because the SQLite driver is pure Go | [21](21-build-tooling.md) |
| **Classifier** (the chatbot's) | Something that reads a request and picks one of the library's themes for it. There are two, Apple's on-device model and the *keyword matcher*, behind one type; `classify()` uses the model's answer when there is one and the matcher's when there is not | [28](28-the-weeping-philosopher.md) |
| **Clippy** | Rust's linter. `cargo clippy -- -D warnings` fails on any warning. Roslyn analyzers | [27](27-the-desktop-shell.md) |
| **CNG** | *Continuous Native Generation*: `ios/` and `android/` are generated from `app.json`, not committed | [8](08-react-native-and-expo.md), [21](21-build-tooling.md) |
| **Closure** | A function that keeps access to the variables around where it was created. The repository's "private fields" are closures | [14](14-notes-repository-and-react.md) |
| **Component** | A function that takes *props* and returns JSX | [7](07-react-for-angular-developers.md) |
| **Composition root** | The one place where concrete implementations are chosen and wired: `main.go` (Go) and `lib/notes/index.ts` (app) | [3](03-api-architecture.md), [10](10-app-architecture.md) |
| **Config plugin** | An Expo script, named in `app.json`, that edits the generated native projects | [8](08-react-native-and-expo.md), [21](21-build-tooling.md) |
| **Context** (React) | A way to make a value available to a whole subtree without passing it as props; like scoped dependency injection | [7](07-react-for-angular-developers.md) |
| **`context.Context`** (Go) | Carries a request's deadline and cancellation through calls; Go's `CancellationToken`. Unrelated to React context | [2](02-go-for-csharp-developers.md) |
| **Controlled input** | A `TextInput` whose `value` comes from state and which reports changes through `onChangeText` | [7](07-react-for-angular-developers.md) |
| **CORS** | The browser rule that lets one origin read another's responses only if the server allows it. The API sends `*` for the web build | [5](05-api-http.md) |
| **Crate** | A Rust package or library; `tauri` is a crate. A NuGet or npm package | [27](27-the-desktop-shell.md) |
| **CSP** | *Content Security Policy*: rules sent with a web page that say what it may load and connect to. The desktop window's policy allows scripts only from the app, and requests only to the app and one API address | [27](27-the-desktop-shell.md) |
| **Cursor** | An opaque position handed back to resume paging (here, a `published_on` date) | [4](04-api-database.md), [11](11-fetching-data.md) |

## D to H

| Term | Meaning | Chapter |
|---|---|---|
| **Debounce** | Wait for a pause in events before acting: the 600 ms autosave delay | [14](14-notes-repository-and-react.md) |
| **Deep link** | A URL that opens the app at a screen (`myquoteforyoutoday://history`) | [9](09-routing.md) |
| **Dependency array** | The list at the end of `useEffect`/`useCallback` naming the values it depends on | [7](07-react-for-angular-developers.md) |
| **Derived state** | A value computed from other state during render rather than stored (`isWide`) | [7](07-react-for-angular-developers.md) |
| **Desktop shell** | The Tauri program in `desktop/` that shows the app's web export in a native window. About a hundred lines of Rust | [19](19-platforms-and-desktop.md), [27](27-the-desktop-shell.md) |
| **Discriminated union** | A TypeScript type of several shapes told apart by one literal field (`status`); also *tagged union* | [7](07-react-for-angular-developers.md) |
| **DTO** | Data transfer object: the shape sent over the wire, separate from the domain type (`todayResponse`) | [5](05-api-http.md) |
| **EAS** | Expo Application Services: cloud builds (`eas build`) and store submission | [21](21-build-tooling.md) |
| **Effect** | Code React runs *after* rendering (`useEffect`), for things that reach outside | [7](07-react-for-angular-developers.md) |
| **Electron** | A framework that ships Chromium and Node.js with your web UI as a desktop app. **Not used here** | [19](19-platforms-and-desktop.md) |
| **`//go:embed`** | A Go directive that compiles files into the binary (the SQL migrations) | [2](02-go-for-csharp-developers.md), [4](04-api-database.md) |
| **Error** (Go) | An ordinary value returned as the last result; checked with `if err != nil` | [2](02-go-for-csharp-developers.md) |
| **Expo** | The toolchain and native-module collection around React Native | [8](08-react-native-and-expo.md) |
| **expo-router** | File-based navigation for Expo | [9](09-routing.md) |
| **Export / import** | The notes backup mechanism: a JSON file moved by the user | [15](15-notes-backup.md) |
| **Fabric** | React Native's current renderer (part of the "New Architecture") | [8](08-react-native-and-expo.md) |
| **Fake** | A small hand-written test double that satisfies an interface (`fakeStore`) | [6](06-api-tests.md) |
| **`FileOps`** | The four-method port (`read`, `write`, `move`, `exists`) the notes store depends on | [13](13-notes-storage.md) |
| **`FlatList`** | React Native's virtualised list | [8](08-react-native-and-expo.md), [18](18-history-and-notes-screens.md) |
| **Flexbox** | The only layout system in React Native; direction defaults to column | [8](08-react-native-and-expo.md) |
| **Flush** | Write any pending change now: `repository.flush()` | [14](14-notes-repository-and-react.md) |
| **Foundation Models** (Apple's) | The framework that gives an app Apple's language model, which runs on the device. `@react-native-ai/apple` is the React Native wrapper; Apple Intelligence must be on, on an iPhone 15 Pro or later | [28](28-the-weeping-philosopher.md) |
| **Full-text search** | Finding documents by the words they contain, ranked by how well they match. It does not understand meaning: "I just lost my dad" shares no word with a quote about grief. The chatbot does it in memory, in `text-search.ts`, not in the API | [28](28-the-weeping-philosopher.md) |
| **Goose** | The SQL migration tool embedded in the API | [4](04-api-database.md) |
| **Goroutine** | A lightweight concurrent function in Go; `net/http` runs one per request | [2](02-go-for-csharp-developers.md) |
| **Handler** (Go) | A function that answers one HTTP request: `(w, r)` | [5](05-api-http.md) |
| **Hermes** | The JavaScript engine React Native uses | [8](08-react-native-and-expo.md) |
| **Hook** | A function named `useX` that adds state or effects to a component; must be called in the same order every render | [7](07-react-for-angular-developers.md) |
| **Hydration** | A web page's pre-rendered HTML becoming interactive. The static export here is an empty shell | [19](19-platforms-and-desktop.md) |

## I to M

| Term | Meaning | Chapter |
|---|---|---|
| **Idempotent** | Doing it twice has the same effect as once (importing the same backup twice) | [12](12-notes-core.md) |
| **Immutable** | Never changed in place; updates make a new value (`{ ...doc, notes }`) | [1](01-rosetta-stone.md), [12](12-notes-core.md) |
| **`internal/`** | A Go directory that only its parent tree may import | [2](02-go-for-csharp-developers.md) |
| **Interface** (Go) | A set of methods; satisfied implicitly, usually defined by the consumer | [2](02-go-for-csharp-developers.md) |
| **`invoke`** (Tauri) | Tauri's one doorway from the page to Rust: a message over a private channel, checked against the *capability* file before any plugin code runs | [27](27-the-desktop-shell.md) |
| **IPC** | *Inter-process communication*: messages between the web page and the Rust program (Tauri's `invoke`), or between the renderer and the main process in Electron | [19](19-platforms-and-desktop.md), [27](27-the-desktop-shell.md) |
| **JSI** | JavaScript Interface: direct calls between JS and native code | [8](08-react-native-and-expo.md) |
| **JSX** | The XML-like syntax in TSX; compiles to function calls | [7](07-react-for-angular-developers.md) |
| **Key** (React) | A stable identity for an element; changing it resets that element's state | [7](07-react-for-angular-developers.md), [18](18-history-and-notes-screens.md) |
| **Keyset pagination** | Paging by "after this key" instead of by offset (`LIMIT n+1` and a cursor) | [4](04-api-database.md) |
| **Keyword matcher** | The chatbot's way to read a request without a model: it compares the request's words with the library's themes and an alias list (`sad` for `grief`), and answers a theme or `null` | [28](28-the-weeping-philosopher.md) |
| **Layout** (expo-router) | `_layout.tsx`: the navigator that wraps a folder's routes | [9](09-routing.md) |
| **Library** (the chatbot's) | Every quote the API has, read page by page into memory so the chatbot can search them on the phone, and so a request never leaves it | [11](11-fetching-data.md) |
| **Macro** (Rust) | Code that writes code while compiling; its name ends in `!`, as in `tauri::generate_context!()`. Roughly a source generator | [27](27-the-desktop-shell.md) |
| **Manuscript** | The product's dark-green, ivory and gold design palette | [16](16-ui-building-blocks.md) |
| **Merge** | Combining an incoming notes document with the local one; newer wins, older text kept beneath a divider | [12](12-notes-core.md) |
| **Metro** | The JavaScript bundler and dev server for React Native (port 8081) | [8](08-react-native-and-expo.md), [21](21-build-tooling.md) |
| **Middleware** | A wrapper around a handler (`withCORS`) | [5](05-api-http.md) |
| **Migration** | A numbered, versioned schema change applied at start-up | [4](04-api-database.md) |
| **Module** | Go: a tree with a `go.mod`. TypeScript: a file. Expo: a native module | [1](01-rosetta-stone.md) |
| **Mux** | The HTTP request router (`http.ServeMux`) | [5](05-api-http.md) |

## N to R

| Term | Meaning | Chapter |
|---|---|---|
| **N+1 query** | One query for a list and then one more per item. A page of 50 quotes would cost 51 queries; `attachThemes` reads all their tags with one | [4](04-api-database.md) |
| **Native module** | Platform code exposed to JavaScript (files, share sheet) | [8](08-react-native-and-expo.md) |
| **`NativeTabs`** | The operating system's own tab bar via expo-router (`unstable-native-tabs`) | [9](09-routing.md) |
| **New Architecture** | React Native's current design: Hermes, JSI, Fabric, TurboModules | [8](08-react-native-and-expo.md) |
| **`notesAvailable`** | The capability check: not web, and a valid quote uuid | [10](10-app-architecture.md), [17](17-the-quote-screen.md) |
| **Observer** | A list of listeners called after a change (`subscribe` / `emit`) | [14](14-notes-repository-and-react.md) |
| **Ollama** | A program that runs open language models on a computer and answers over HTTP (port 11434). It listens on this computer only unless it is told otherwise. The chatbot can use one through `ollama-classifier.ts` | [28](28-the-weeping-philosopher.md) |
| **On-device model** | A language model that runs on the phone, so the request never leaves it. The chatbot uses only the one the operating system provides, and downloads none | [28](28-the-weeping-philosopher.md) |
| **`omitempty`** | A Go JSON tag option: leave the key out when the value is empty | [5](05-api-http.md) |
| **Partial index** | An index over only the rows matching a condition (`published_on` unique where not null) | [4](04-api-database.md) |
| **Permission** (Tauri) | One named thing a window may do, such as `fs:allow-rename`, listed in the *capability* file. It names a command; the *scope* names the paths | [27](27-the-desktop-shell.md) |
| **Persist** | Write the in-memory document to disk through the file store | [14](14-notes-repository-and-react.md) |
| **Plugin** (Tauri) | A Rust library that adds commands the page may call (`tauri-plugin-fs`, `tauri-plugin-dialog`), registered with `.plugin(...)` in `main.rs` | [27](27-the-desktop-shell.md) |
| **Podman** | A daemon-less, rootless container engine; the Docker alternative used here | [22](22-continuous-integration.md) |
| **Pointer** | A reference to a value (`*string`); `nil` when absent. Go's way to say "optional" | [2](02-go-for-csharp-developers.md) |
| **Port** | An interface describing what a piece of logic needs from the outside (`FileOps`, `BackupDeps`) | [13](13-notes-storage.md) |
| **Pragma** | A SQLite setting (`journal_mode`, `busy_timeout`) | [4](04-api-database.md) |
| **Prebuild** | `expo prebuild`: generate the native projects from config | [21](21-build-tooling.md) |
| **Private Cloud Compute** | Apple's model that runs on Apple's servers. The app never uses it: a test fails if `app.json` turns it on, and no source file names it | [28](28-the-weeping-philosopher.md) |
| **Props** | The read-only inputs to a component | [7](07-react-for-angular-developers.md) |
| **Race detector** | `go test -race`: finds unsynchronised concurrent access | [6](06-api-tests.md) |
| **Reanimated** | The animation library; runs animations on the UI thread | [8](08-react-native-and-expo.md), [16](16-ui-building-blocks.md) |
| **Receiver** | The `(h *handler)` before a Go method name; Go's explicit `this` | [2](02-go-for-csharp-developers.md) |
| **Recovered** (load status) | The notes came from `.tmp` or `.bak`, and the main file was healed | [13](13-notes-storage.md) |
| **Ref** | A `useRef` box that persists across renders without causing one | [7](07-react-for-angular-developers.md) |
| **Repository** | The object that holds the notes in memory and schedules their writes | [14](14-notes-repository-and-react.md) |
| **Reverse proxy** | A server that forwards requests to another (Caddy to the API) | [22](22-continuous-integration.md) |
| **Rootless** | Containers running as an unprivileged user, with no root daemon | [22](22-continuous-integration.md) |
| **Route group** | A folder in parentheses that organises routes without changing the URL | [9](09-routing.md) |
| **`rustup`** | Rust's installer and version manager. It reads `rust-toolchain.toml` and installs the pinned version the first time | [27](27-the-desktop-shell.md) |

## S to Z

| Term | Meaning | Chapter |
|---|---|---|
| **Safe area** | The part of the screen not covered by the notch, island, status bar or home indicator | [16](16-ui-building-blocks.md) |
| **Scene life cycle** | UIKit's model of an app as one or more windows (*scenes*), each with its own delegate. The iOS 27 SDK requires it, and `app/plugins/with-scene-lifecycle.js` switches it on | [21](21-build-tooling.md) |
| **Schema version** | The number in a notes document that lets a build refuse formats it does not understand | [12](12-notes-core.md) |
| **Scope** (Tauri) | The paths a file permission applies to; here `$APPDATA/quote-notes` and what is inside it | [27](27-the-desktop-shell.md) |
| **Scratch** | The empty container base image | [21](21-build-tooling.md) |
| **Sentinel error** | A package-level error value compared with `errors.Is` (`quote.ErrNotFound`) | [2](02-go-for-csharp-developers.md) |
| **Slice** | Go's growable array view, `[]T` | [2](02-go-for-csharp-developers.md) |
| **Snapshot** | The value `getSnapshot` returns to `useSyncExternalStore`; must be the same object when unchanged | [14](14-notes-repository-and-react.md) |
| **Snapshot** (quote) | The quote's text, author and date stored inside a note so lists work offline | [12](12-notes-core.md) |
| **SplitView** | The list-and-optional-detail layout component | [16](16-ui-building-blocks.md) |
| **SQLite** | The embedded, single-file database | [4](04-api-database.md) |
| **Stack** | Navigation: screens pushed on each other (`Stack`). Process: the chain of PRs. Technology: the tech stack | [1](01-rosetta-stone.md), [9](09-routing.md), [23](23-working-in-this-repo.md) |
| **Stem** | The shared beginning of a word's forms: *happy* and *happiness* both start `happ`. The keyword matcher treats two words as one when they share at least four starting letters and the shorter has at most one left over | [28](28-the-weeping-philosopher.md) |
| **Sticky header** | A scroll-view child that pins at the top (`stickyHeaderIndices`) | [17](17-the-quote-screen.md) |
| **Strict / lenient parsing** | Strict refuses a file with any bad entry (loading the app's own file); lenient skips and counts (importing) | [12](12-notes-core.md) |
| **Struct** | Go's record-like type | [2](02-go-for-csharp-developers.md) |
| **Struct tag** | Metadata on a Go field, such as `` `json:"id"` `` | [5](05-api-http.md) |
| **`StyleSheet`** | React Native's way to declare style objects | [8](08-react-native-and-expo.md) |
| **Tagged union** | See *discriminated union* | [7](07-react-for-angular-developers.md) |
| **Table-driven test** | One test body looped over a table of cases | [6](06-api-tests.md) |
| **Tauri** | A desktop shell built on the OS web view and Rust. **Built here (`desktop/`), run on macOS only** | [19](19-platforms-and-desktop.md), [27](27-the-desktop-shell.md) |
| **Test double** | A stand-in used in a test: a fake, stub or mock | [6](06-api-tests.md), [20](20-testing-the-app.md) |
| **Theme** | A lower-case word the owner tags a quote with by hand (`hope`, `philosophy`), stored in `quote_themes` and sent as `themes` | [4](04-api-database.md), [5](05-api-http.md) |
| **Tombstone** | A record that something was deleted so sync can propagate it. Notes have none | [12](12-notes-core.md), [15](15-notes-backup.md) |
| **Toolchain** (Rust) | The compiler and its tools at one version. `rust-toolchain.toml` pins 1.99.1 for `desktop/`. The SDK pinned by `global.json` | [27](27-the-desktop-shell.md) |
| **Trigger** (SQL) | A stored reaction to an insert or update (`quotes_uuid_default`) | [4](04-api-database.md) |
| **Type predicate** | A function whose return type is `x is T`, narrowing `x` for callers | [7](07-react-for-angular-developers.md) |
| **Typed routes** | Generated TypeScript types for every route path | [9](09-routing.md) |
| **`useSyncExternalStore`** | The React hook for reading an external mutable store safely | [14](14-notes-repository-and-react.md) |
| **UUID** | A 128-bit identifier written 8-4-4-4-12 in hex; here, each quote's stable identity | [4](04-api-database.md) |
| **WAL** | Write-ahead logging: readers do not block the writer | [4](04-api-database.md) |
| **WebView** | The part of an operating system that shows web pages inside an app: WKWebView on macOS, WebView2 on Windows, WebKitGTK on Linux. Tauri uses it; Electron ships Chromium instead | [19](19-platforms-and-desktop.md), [27](27-the-desktop-shell.md) |
| **Window controls** | The close/minimise/maximise buttons the OS draws on a floating iPad window | [16](16-ui-building-blocks.md) |
| **Worklet** | A JavaScript function marked `'worklet'` that Reanimated runs on the UI thread | [8](08-react-native-and-expo.md) |
| **Yoga** | The C++ Flexbox layout engine inside React Native | [8](08-react-native-and-expo.md) |
| **Zero value** | The usable default of every Go type (`0`, `""`, `nil`) | [2](02-go-for-csharp-developers.md) |

---

**Next:** [Chapter 27 · The desktop shell: Tauri, Rust and the notes folder](27-the-desktop-shell.md) · **Back to the start:** [README](README.md)
