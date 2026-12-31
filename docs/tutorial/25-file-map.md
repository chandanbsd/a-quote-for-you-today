# 25 · File map

> Every source and configuration file in the repository, with one line on what it does and the chapter that explains it. Tests sit next to their subject and are summarised, not listed one by one.

| | |
|---|---|
| **Use it for** | "Where is X?" and "what is this file?" |
| **Kept honest by** | `tools/check_tutorial.py`, which fails if a source or config file is missing from this page, and `tools/tutorial_numbers.py`, which keeps the test counts below right |
| **Covers** | `api/`, `app/`, `desktop/`, `.github/` and the root files. Not the generated or media folders (`app/assets/`) or the documents under `docs/`, which have their own sections at the end |

---

## Root

| File | What it is | Chapter |
|---|---|---|
| `AGENTS.md` | The primary coding instructions: stacked PRs, PR descriptions, verification, database safety, and the pointers to the guides in `docs/agents/` | [23](23-working-in-this-repo.md) |
| `CLAUDE.md` | Two pointers, `@AGENTS.md` and the owner guide, so Claude Code loads the same rules and reads the owner guide at the start | [23](23-working-in-this-repo.md) |
| `.gitignore` | Ignores `.superpowers/` (planning scratch) and `.DS_Store` | – |
| `README.md` | What the project is, how to run it, and what the license covers | – |
| `LICENSE` | The MIT License | – |

## `.github/`: automation

| File | What it is | Chapter |
|---|---|---|
| `.github/workflows/ci.yml` | Build, vet, test (`-race`) and `govulncheck` for `api/**`; GitHub-hosted | [22](22-continuous-integration.md) |
| `.github/workflows/codeql.yml` | CodeQL security scan of the Go code, on pushes, pull requests and weekly; skipped while the repository is private | [22](22-continuous-integration.md) |
| `.github/workflows/app-ci.yml` | The app's checks on every PR touching `app/`: `npm ci`, `tsc`, jest, `expo-doctor`; GitHub-hosted | [22](22-continuous-integration.md) |
| `.github/dependabot.yml` | Dependabot version updates for the API's Go modules and the app's npm packages; the Expo and React Native packages, and the TypeScript and Jest packages the SDK pins, are ignored, because they move together with the SDK | [8](08-react-native-and-expo.md), [22](22-continuous-integration.md) |

---

## `api/`: the Go service

### Entry point and module

| File | What it is | Chapter |
|---|---|---|
| `api/cmd/server/main.go` | `main`: read env config, open the store, build the handler, listen with timeouts | [2](02-go-for-csharp-developers.md), [3](03-api-architecture.md) |
| `api/cmd/seed/main.go` | The developer-only `seed` command: reads `-db` and `-clear`, opens the database, adds or removes the sample quotes. Not a migration, and not in the production image | [4](04-api-database.md) |
| `api/cmd/seed/seed.go` | The `seedQuote` shape and the add and clear logic, keyed on fixed uuids so a second run changes nothing | [4](04-api-database.md) |
| `api/cmd/seed/quotes.go` | The sample quotes themselves: fixed `5eed…` uuids, a spread of publish dates and picture shapes | [4](04-api-database.md) |
| `api/cmd/seed/image.go` | Draws the sample pictures (a gradient with a lighter disc) with the standard library, so no binary assets are checked in | [4](04-api-database.md) |
| `api/AGENTS.md` | Rules for working in the API: read-only by design, log errors not requests, the `uuid` contract, the Go version | [23](23-working-in-this-repo.md) |
| `api/CLAUDE.md` | One-line pointer to `AGENTS.md` | – |
| `api/README.md` | How to run the API locally, its endpoints, and how to fill a development database with the seed command | [3](03-api-architecture.md) |
| `api/go.mod` | Module name, Go version (1.26.12) and dependencies | [2](02-go-for-csharp-developers.md) |
| `api/internal/quote/quote.go` | The `Quote` struct and the `ErrNotFound` sentinel; imports nothing | [2](02-go-for-csharp-developers.md), [3](03-api-architecture.md) |

### HTTP layer

| File | What it is | Chapter |
|---|---|---|
| `api/internal/httpapi/server.go` | `QuoteStore` interface, route table, CORS middleware, `writeJSON` / `writeError` | [5](05-api-http.md) |
| `api/internal/httpapi/handlers.go` | The four handlers, `parseLimit`, error to status mapping | [5](05-api-http.md) |
| `api/internal/httpapi/dto.go` | JSON response shapes and `imageURL` | [5](05-api-http.md) |

### Data layer

| File | What it is | Chapter |
|---|---|---|
| `api/internal/store/sqlite.go` | `Open` (pool, pragmas, goose), `TodayQuote`, `History`, `Image`, row scanning | [4](04-api-database.md) |
| `api/internal/store/migrations/0001_init.sql` | Creates `quotes` and the one-per-day partial unique index | [4](04-api-database.md) |
| `api/internal/store/migrations/0002_quote_uuid.sql` | Adds `uuid`, backfills, unique index, default and immutability triggers | [4](04-api-database.md) |
| `api/internal/store/migrations/0003_iso_published_on.sql` | Rewrites readable dates (`19th September 2028`) to `YYYY-MM-DD`; skips what it cannot read, and a date another row holds | [4](04-api-database.md) |
| `api/internal/store/migrations/0004_quote_themes.sql` | The `quote_themes` table: hand-entered theme tags keyed on the quote uuid, with a `CHECK` on the spelling and a `Down` that refuses | [4](04-api-database.md) |
| `api/internal/community/community.go` | The community store: `Open` (migrates `community.db`), `OpenNoMigrate` (for the admin dashboard), settings in the connection string, a goose `Provider` instead of goose's globals | [3](03-api-architecture.md) |
| `api/internal/community/migrations/0001_contributions.sql` | `contributions` (with a delete-key hash and uuid triggers), `contribution_themes`, `reports` | [3](03-api-architecture.md) |

### Packaging

| File | What it is | Chapter |
|---|---|---|
| `api/Containerfile` | Two-stage build into `scratch` (plus an empty `/tmp` for SQLite), running as numeric user 65532 | [21](21-build-tooling.md) |
| `api/compose.yaml` | Run the API in a container locally (port and data volume) | [21](21-build-tooling.md) |
| `api/.containerignore` | Keeps `data/`, `.git`, markdown and env files out of the build context | [21](21-build-tooling.md) |
| `api/.env.example` | Documents the host `PORT` for compose | [21](21-build-tooling.md) |
| `api/.gitignore` | Ignores `data/` and the built `server` binary | – |

**Tests** (`api/**/*_test.go`): `cmd/server/main_test.go` (config), `internal/httpapi/handlers_test.go` (handlers with `fakeStore`), `internal/store/sqlite_test.go` (queries and migrations), `internal/community/community_test.go` (schema, connection settings, two writers on one file). Chapter [6](06-api-tests.md).

---

## `app/`: the Expo / React Native app

### Configuration and tooling

| File | What it is | Chapter |
|---|---|---|
| `app/package.json` | Dependencies, scripts and the Jest configuration | [8](08-react-native-and-expo.md), [20](20-testing-the-app.md) |
| `app/app.json` | Expo config: name, icons, scheme, iOS/Android/web, plugins, experiments | [8](08-react-native-and-expo.md) |
| `app/plugins/with-scene-lifecycle.js` | The app's own config plugin: makes the generated iOS project use the scene life cycle that the iOS 27 SDK requires | [21](21-build-tooling.md) |
| `app/eas.json` | EAS Build profiles (`development`, `preview`, `production`) and build-time env | [21](21-build-tooling.md) |
| `app/.eas/workflows/ios-testflight.yml` | EAS workflow: the production iOS build, then TestFlight; started by an `app-v*` tag or `eas workflow:run` | [21](21-build-tooling.md) |
| `app/tsconfig.json` | TypeScript options and the `@/` path alias | [10](10-app-architecture.md), [21](21-build-tooling.md) |
| `app/.env.example` | Documents `EXPO_PUBLIC_API_BASE_URL` for each platform | [11](11-fetching-data.md), [21](21-build-tooling.md) |
| `app/.gitignore` | Ignores `node_modules`, `.expo`, generated `ios/` and `android/`, env files | [21](21-build-tooling.md) |
| `app/AGENTS.md` | "Expo has changed": read the versioned docs for SDK 57; plus the rules for Expo packages and the desktop window | [21](21-build-tooling.md), [23](23-working-in-this-repo.md) |
| `app/CLAUDE.md` | One-line pointer to `AGENTS.md` | – |
| `app/README.md` | The Expo template's welcome text (template leftover) | [10](10-app-architecture.md) |
| `app/LICENSE` | Licence file | – |
| `app/scripts/reset-project.js` | The Expo template's "reset to a blank app" script (do not run) | [10](10-app-architecture.md) |

### Test setup

| File | What it is | Chapter |
|---|---|---|
| `app/jest/setup.js` | Reanimated's Jest setup | [20](20-testing-the-app.md) |
| `app/jest/react-compiler-transformer.js` | Compiles app source with the React Compiler in tests, as Metro does | [20](20-testing-the-app.md) |
| `app/jest/css-stub.js` | Replaces `.css` imports under Jest | [20](20-testing-the-app.md) |
| `app/jest/svg-stub.js` | Replaces `.svg` assets with an image-source object under Jest | [20](20-testing-the-app.md) |
| `app/jest/apple-stub.js` | Replaces the Apple model package under Jest with a fake that has no model: every call rejects | [20](20-testing-the-app.md) |

### Routes (`app/src/app/`)

| File | URL | What it is | Chapter |
|---|---|---|---|
| `app/src/app/_layout.tsx` | (root) | Loads fonts and notes, then providers, splash overlay and the root `Stack` | [9](09-routing.md) |
| `app/src/app/(tabs)/_layout.tsx` | (tabs) | Renders `AppTabs` | [9](09-routing.md) |
| `app/src/app/(tabs)/index.tsx` | `/` | Today: `useTodayQuote` → `TodayView` | [9](09-routing.md), [11](11-fetching-data.md) |
| `app/src/app/(tabs)/history/index.tsx` | `/history` | History route: `useQuoteHistory` → `HistoryBrowser` | [9](09-routing.md), [18](18-history-and-notes-screens.md) |
| `app/src/app/(tabs)/philosopher.tsx` | `/philosopher` | The chatbot route: one line that renders `PhilosopherScreen`, or redirects to Today where the tab does not exist | [9](09-routing.md), [28](28-the-weeping-philosopher.md) |
| `app/src/app/(tabs)/notes/index.tsx` | `/notes` | Notes route: list, export and import wiring, web notice | [15](15-notes-backup.md), [18](18-history-and-notes-screens.md) |
| `app/src/app/quote/[id].tsx` | `/quote/:id` | One quote in full, from route params, with a back button | [9](09-routing.md), [17](17-the-quote-screen.md) |
| `app/src/app/note/[uuid].tsx` | `/note/:uuid` | One note on its own | [18](18-history-and-notes-screens.md) |

### Components (`app/src/components/`)

| File | What it is | Chapter |
|---|---|---|
| `app/src/components/today-view.tsx` | Today's quote with its loading and error states, pull to refresh and a failure notice, on plain props | [11](11-fetching-data.md) |
| `app/src/components/quote-detail.tsx` | Chooses quote-with-notes or quote-only by `notesAvailable` | [17](17-the-quote-screen.md) |
| `app/src/components/quote-backdrop.tsx` | The quote over gradient and optional picture; text-only layout | [17](17-the-quote-screen.md) |
| `app/src/components/quote-with-notes.tsx` | One scroll view: hero, sticky quote, notes panel, feather, and pull to refresh | [17](17-the-quote-screen.md) |
| `app/src/components/sticky-quote.tsx` | Compact pinned quote above the notepad | [17](17-the-quote-screen.md) |
| `app/src/components/notes-panel.tsx` | Status row, Save, Delete and the autosaving `TextInput` | [17](17-the-quote-screen.md) |
| `app/src/components/note-button.tsx` | The translucent feather button with a "has a note" dot | [16](16-ui-building-blocks.md) |
| `app/src/components/app-refresh-control.tsx` | The pull-to-refresh spinner in the app's colours, started below the status bar | [16](16-ui-building-blocks.md), [17](17-the-quote-screen.md) |
| `app/src/components/refresh-failed-notice.tsx` | A self-hiding "Couldn't refresh. Try again." button | [16](16-ui-building-blocks.md) |
| `app/src/components/refresh-button.tsx` | The refresh button for the web, with spinner and failure looks | [16](16-ui-building-blocks.md) |
| `app/src/components/back-button.tsx` | The floating back chevron, clear of the safe area and window controls | [16](16-ui-building-blocks.md) |
| `app/src/components/history-browser.tsx` | History list with paging, selection and an optional detail pane | [18](18-history-and-notes-screens.md) |
| `app/src/components/history-card.tsx` | One history card with a staggered entrance | [16](16-ui-building-blocks.md), [18](18-history-and-notes-screens.md) |
| `app/src/components/philosopher-chat.tsx` | The conversation as plain props: messages, the quotes of an answer as cards, the input, the model in use | [28](28-the-weeping-philosopher.md) |
| `app/src/components/philosopher-settings.tsx` | The sheet where the model is chosen: Apple's, a model of one's own (address and name, checked), or keywords only | [28](28-the-weeping-philosopher.md) |
| `app/src/components/philosopher-screen.tsx` | The chat tab put together: library, saved model choice, conversation, settings; what the route renders | [28](28-the-weeping-philosopher.md) |
| `app/src/components/notes-browser.tsx` | Notes list with an optional editor pane | [18](18-history-and-notes-screens.md) |
| `app/src/components/notes-list-view.tsx` | Notes header (Export, Import), list or empty state | [18](18-history-and-notes-screens.md) |
| `app/src/components/notes-list-row.tsx` | One note row built from its quote snapshot | [18](18-history-and-notes-screens.md) |
| `app/src/components/note-detail.tsx` | A note's editor, as a screen or an embedded pane | [18](18-history-and-notes-screens.md) |
| `app/src/components/split-view.tsx` | List and optional detail, list kept mounted | [16](16-ui-building-blocks.md) |
| `app/src/components/content-column.tsx` | Centred column capped at 720 points | [16](16-ui-building-blocks.md) |
| `app/src/components/empty-detail.tsx` | The "choose something" message for an empty detail pane | [16](16-ui-building-blocks.md) |
| `app/src/components/app-tabs.tsx` | The native tab bar (Today, History, Philosopher on iPhone and iPad, Notes) | [9](09-routing.md) |
| `app/src/components/app-tabs.web.tsx` | The web tab pill (Today, History, and Notes inside the desktop shell), in a strip that lets clicks through | [8](08-react-native-and-expo.md), [19](19-platforms-and-desktop.md) |
| `app/src/components/animated-icon.tsx` | The animated splash overlay (still Expo template artwork) | [9](09-routing.md) |
| `app/src/components/animated-icon.web.tsx` | No overlay on the web | [8](08-react-native-and-expo.md) |
| `app/src/components/themed-text.tsx` | `<Text>` with template theme styles; used everywhere | [16](16-ui-building-blocks.md) |
| `app/src/components/themed-view.tsx` | Template `<View>` helper; not used by the app | [10](10-app-architecture.md) |

### Hooks (`app/src/hooks/`)

| File | What it is | Chapter |
|---|---|---|
| `app/src/hooks/use-today-quote.ts` | Fetch today's quote: loading, success, error, retry, a refresh that keeps the quote on screen, and a fetch when the app comes back on a new UTC day | [11](11-fetching-data.md) |
| `app/src/hooks/use-refresh-on-new-day.ts` | Calls a refresh when the app comes back to the front, or the window gets its focus back, on a different UTC day than its data is from; Today's and History's hooks both use it | [11](11-fetching-data.md), [27](27-the-desktop-shell.md) |
| `app/src/hooks/use-refresh-shortcut.ts` | Command-R, Control-R and F5 refresh the screen in front, in the desktop window only | [27](27-the-desktop-shell.md) |
| `app/src/hooks/use-quote-history.ts` | Cursor-paged history with a generation guard, a refresh that lays the newest page over the list, and a fetch when the app comes back on a new UTC day | [11](11-fetching-data.md) |
| `app/src/hooks/use-quote-library.ts` | The whole library of quotes for the chatbot: History read to the end at 50 a page, ready only after the last page, a new-day refresh | [11](11-fetching-data.md) |
| `app/src/hooks/use-philosopher-chat.ts` | The conversation: messages in memory, one request at a time, `thinking`, `send` | [28](28-the-weeping-philosopher.md) |
| `app/src/hooks/use-model-choice.ts` | The model the person chose, kept across launches, and whether it could be saved | [28](28-the-weeping-philosopher.md) |
| `app/src/hooks/use-note.ts` | `useNote` and `useStoredNote`: a note, save state and actions | [14](14-notes-repository-and-react.md) |
| `app/src/hooks/use-notes-list.ts` | All notes, newest edit first | [14](14-notes-repository-and-react.md) |
| `app/src/hooks/use-is-desktop-shell.ts` | `isDesktopShell()` for use while rendering: false on the server and the first client render, so hydration agrees, then the real answer | [19](19-platforms-and-desktop.md) |
| `app/src/hooks/use-flush-notes-on-close.ts` | Desktop shell only: save pending note edits before the window closes | [9](09-routing.md) |
| `app/src/hooks/use-is-wide.ts` | Is the window at least 900 points wide? | [16](16-ui-building-blocks.md) |
| `app/src/hooks/use-keyboard-visible.ts` | Whether the on-screen keyboard is up, so the chat's input sits above the tab bar or above the keyboard | [28](28-the-weeping-philosopher.md) |
| `app/src/hooks/use-top-inset.ts` | Safe-area top inset, plus iPad window-controls clearance | [16](16-ui-building-blocks.md) |
| `app/src/hooks/use-scroll-to-notes.ts` | A scroll-view ref and a "scroll to the notes" function | [17](17-the-quote-screen.md) |
| `app/src/hooks/use-theme.ts` | Template light/dark colours for `ThemedText` | [10](10-app-architecture.md) |
| `app/src/hooks/use-color-scheme.ts` | Re-export of React Native's `useColorScheme` | [10](10-app-architecture.md) |
| `app/src/hooks/use-color-scheme.web.ts` | Web version that waits for hydration | [8](08-react-native-and-expo.md) |

### Library (`app/src/lib/`)

| File | What it is | Chapter |
|---|---|---|
| `app/src/lib/api-client.ts` | `fetchJson<T>`, `ApiError`, base URL, `resolveImageUrl` | [11](11-fetching-data.md) |
| `app/src/lib/pull-to-refresh.ts` | `pullToRefreshAvailable()`: phones can pull down to refresh, the web cannot | [16](16-ui-building-blocks.md) |
| `app/src/lib/merge-history.ts` | `mergeNewestPage` and `reachesLoadedItems`: lay a fresh History page over the loaded list, keeping the older pages | [11](11-fetching-data.md) |
| `app/src/lib/philosopher/library.ts` | `themesInLibrary`, `quotesForTheme` and `addQuotes`: the themes the owner tagged, the quotes carrying one, and a page added without repeats | [11](11-fetching-data.md), [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/keyword-matcher.ts` | `matchTheme(request, themes)`: turns "Show me happy quotes" into a theme the library has, or `null`; the chatbot's answer when the on-device model cannot give one | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/text-search.ts` | `searchQuotes` (the quotes that contain a request's words, ranked) and `quotesByAuthor`: search over the library in memory, no model and no network | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/classifier.ts` | `classify()`: asks the on-device model for a theme and uses the keyword matcher when the model cannot answer, fails or takes too long; `ThemeClassifier` is the type both implement | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/model-text.ts` | `buildSystemPrompt(themes)` and `readModelAnswer(reply, themes)`: the instructions given to the on-device model, and the reading of its one-word answer | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/apple-classifier.ios.ts` | Apple's on-device model as a `ThemeClassifier`, through the `@react-native-ai/apple` native module; answers `null` for every failure | [8](08-react-native-and-expo.md), [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/apple-classifier.ts` | What every platform but iOS gets in its place: no model (`null`) | [8](08-react-native-and-expo.md), [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/model-choice.ts` | `ModelChoice` (Apple's model, a model of one's own, or none), `parseOllamaAddress` (only this device and one's own network are allowed) and `parseModelChoice` (what was saved is not trusted) | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/model-choice-store.ts` | The saved choice: loads the default when anything is wrong with the file, and says when it cannot save | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/model-choice-file.ts` | The choice's file in the documents folder, through `expo-file-system`; thin, checked in the running app | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/ollama-classifier.ts` | A `ThemeClassifier` that asks an Ollama server over its own API, and `listOllamaModels`; every failure is `null` | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/availability.ts` | `philosopherSupportedHere()`: the tab exists on iPhone and iPad only | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/persona.ts` | Every line the Weeping Philosopher says; written by us, varied by turn, naming no theme | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/classify-request.ts` | `classifyRequest`: `classify()` joined to the app's two real classifiers, the one place they meet | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/philosopher/compose-reply.ts` | `composeReply`: all the chat's decisions as one function (library not ready, no themes, a theme found, nothing found) | [28](28-the-weeping-philosopher.md) |
| `app/src/lib/format-date.ts` | `formatPublishedOn` and `formatUpdatedAt` via `Intl` | [16](16-ui-building-blocks.md), [18](18-history-and-notes-screens.md) |
| `app/src/lib/utc-day.ts` | `utcDay()`: the UTC calendar day of an instant as `YYYY-MM-DD`, the day the API calls today | [11](11-fetching-data.md) |
| `app/src/lib/is-ipad.ts` | `isIPad()` | [16](16-ui-building-blocks.md), [19](19-platforms-and-desktop.md) |
| `app/src/lib/fonts-allow-render.ts` | `fontsAllowRender(...)`: whether the first screen may draw as far as fonts go; the desktop shell does not wait, because `expo-font` can stall there for 12 seconds | [9](09-routing.md) |
| `app/src/lib/show-alert.ts` | `showAlert(title, message, buttons)`: `Alert.alert`, except inside the desktop shell where `Alert` does nothing and the system dialogs are used | [15](15-notes-backup.md) |
| `app/src/lib/tauri-alert.ts` | `showTauriAlert`: a message for one button, a question for two, over Tauri's dialog plugin | [15](15-notes-backup.md) |
| `app/src/lib/scroll-list-to-end.ts` | `scrollListToEnd(list)`: scroll a `FlatList` to its end without animation (phones) | [18](18-history-and-notes-screens.md) |
| `app/src/lib/scroll-list-to-end.web.ts` | The web version: scroll the element to its real `scrollHeight`, because `FlatList.scrollToEnd` stops short on web | [18](18-history-and-notes-screens.md) |
| `app/src/lib/is-desktop-shell.ts` | `isDesktopShell()`: true inside the Tauri window, from the flag Tauri puts on `window` | [19](19-platforms-and-desktop.md) |
| `app/src/lib/notes/notes-core.ts` | Types, validation, merge, upsert, remove, sort: pure | [12](12-notes-core.md) |
| `app/src/lib/notes/notes-file-store.ts` | `FileOps` port, safe write, recovery loader | [13](13-notes-storage.md) |
| `app/src/lib/notes/notes-file-store.contract.ts` | The safe-write and recovery tests as a function, so every `FileOps` adapter runs the same suite | [13](13-notes-storage.md) |
| `app/src/lib/notes/expo-file-ops.ts` | `FileOps` over `expo-file-system` | [13](13-notes-storage.md) |
| `app/src/lib/notes/tauri-file-ops.ts` | `FileOps` over Tauri's file-system plugin, in `<app data>/quote-notes`: the desktop twin of `expo-file-ops.ts` | [13](13-notes-storage.md), [19](19-platforms-and-desktop.md) |
| `app/src/lib/notes/notes-repository.ts` | In-memory truth, debounce, save state, import, subscribe | [14](14-notes-repository-and-react.md) |
| `app/src/lib/notes/notes-context.tsx` | `NotesProvider` and `useNotesRepository` | [7](07-react-for-angular-developers.md), [14](14-notes-repository-and-react.md) |
| `app/src/lib/notes/notes-backup.ts` | `BackupDeps` port, export and import flows, messages | [15](15-notes-backup.md) |
| `app/src/lib/notes/expo-backup-deps.ts` | `BackupDeps` over the share sheet and file picker | [15](15-notes-backup.md) |
| `app/src/lib/notes/tauri-flush-on-close.ts` | Registers the window's close handler with Tauri; the save is bounded to 3 seconds and never blocks the close | [9](09-routing.md) |
| `app/src/lib/notes/tauri-backup-deps.ts` | `BackupDeps` over the system Save and Open dialogs: the desktop twin of `expo-backup-deps.ts` | [15](15-notes-backup.md) |
| `app/src/lib/notes/availability.ts` | `notesSupportedHere()` (phones, tablets and the desktop shell) and `notesAvailable(uuid)`: supported, and a valid uuid | [10](10-app-architecture.md), [17](17-the-quote-screen.md) |
| `app/src/lib/notes/index.ts` | The composition root: builds the single `notesRepository` | [10](10-app-architecture.md), [14](14-notes-repository-and-react.md) |

### Constants, types, styles

| File | What it is | Chapter |
|---|---|---|
| `app/src/constants/manuscript.ts` | The palette and the EB Garamond font names | [16](16-ui-building-blocks.md) |
| `app/src/constants/theme.ts` | `Spacing`, `BottomTabInset`, `MaxContentWidth`, template `Colors`/`Fonts` | [16](16-ui-building-blocks.md) |
| `app/src/constants/layout.ts` | Breakpoint, column width, pane width, window-controls clearance | [16](16-ui-building-blocks.md) |
| `app/src/types/quote.ts` | `TodayQuote`, `HistoryItem`, `HistoryPage` | [11](11-fetching-data.md) |
| `app/src/types/refresh.ts` | `RefreshStatus`: idle, refreshing or failed | [11](11-fetching-data.md) |
| `app/src/global.css` | Web font CSS variables, imported by `theme.ts` | [10](10-app-architecture.md) |

### Test helpers (`app/src/test-utils/`)

| File | What it is | Chapter |
|---|---|---|
| `app/src/test-utils/test-repository.ts` | The real repository and store over an in-memory disk | [20](20-testing-the-app.md) |
| `app/src/test-utils/memory-file-ops.ts` | A `Map`-backed `FileOps` with `failNext` and `hold` | [13](13-notes-storage.md), [20](20-testing-the-app.md) |
| `app/src/test-utils/fake-tauri-fs.ts` | A stand-in for Tauri's file-system plugin over the in-memory files, so the desktop adapter is tested without a window | [13](13-notes-storage.md) |
| `app/src/test-utils/render-with-notes.tsx` | Render inside safe-area metrics and a notes provider | [20](20-testing-the-app.md) |
| `app/src/test-utils/ipad-window.ts` | Pretend to be an iPad, full-screen or floating | [20](20-testing-the-app.md) |
| `app/src/test-utils/displayed-image-uris.ts` | Read the image URIs a render is displaying | [20](20-testing-the-app.md) |

**Tests** (`app/src/**/*.test.ts(x)`): 74 files, 889 tests, next to the files they test. Chapter [20](20-testing-the-app.md).

---

## `desktop/`: the Tauri shell

| File | What it is | Chapter |
|---|---|---|
| `desktop/package.json` | The Tauri command line tool and three scripts: `dev`, `build`, `tauri` | [27](27-the-desktop-shell.md) |
| `desktop/.gitignore` | Ignores `node_modules/` | – |
| `desktop/AGENTS.md` | Rules for working in the shell: the capability file, the quit paths, the fixed identifier | [27](27-the-desktop-shell.md) |
| `desktop/CLAUDE.md` | One-line pointer to `AGENTS.md` | – |
| `desktop/README.md` | How to run, build and read the shell, with a Rust-for-C# table | [27](27-the-desktop-shell.md) |
| `desktop/scripts/web.mjs` | Starts the Expo dev server, or exports the web files, for the window; refuses to export without an API address | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/Cargo.toml` | The Rust project: dependencies (`tauri` and the file and dialog plugins) and the `custom-protocol` feature | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/.gitignore` | Ignores `target/` (the build output) and the generated `gen/schemas` | – |
| `desktop/src-tauri/rust-toolchain.toml` | Pins the Rust version (1.99.1) with the lint and format tools | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/build.rs` | Tauri's build step: reads and checks the configuration and the capability file | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/src/main.rs` | The program: registers the two plugins (and, on a Mac, the menu from `quit.rs`) and runs the window | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/src/quit.rs` | macOS only: replaces the menu's Quit with one that lets the page save first, so Command-Q does not lose the last edits | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/tauri.conf.json` | The window, the build commands, the security policy and the bundle settings | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/tauri.local-api.conf.json` | An overlay that swaps the production API address in the policy for `http://localhost:8080` | [27](27-the-desktop-shell.md) |
| `desktop/src-tauri/capabilities/default.json` | What the window may do: the notes folder, the system dialogs, closing itself | [27](27-the-desktop-shell.md) |

`desktop/package-lock.json`, `desktop/src-tauri/Cargo.lock` and the generated icons in `desktop/src-tauri/icons/` are not listed.

---

## Documents and other folders

| Path | What it holds |
|---|---|
| `docs/agents/` | The playbooks agents follow: the owner, large features, stacks, descriptions, verification, tutorial upkeep, dependencies |
| `docs/tutorial/` | This tutorial, and its tools: `check_tutorial.py` (excerpts, links, this file map), `tutorial_numbers.py` (the numbers the chapters quote) and `check-mermaid.mjs` (diagrams), with the tests of the two Python ones |
| `app/assets/` | The app icon (layered `app.icon/` and PNGs), splash image, adaptive icons, the feather SVG and its licence |
| `.vscode/`, `.claude/` | Editor recommendations and assistant settings |

---

**Next:** [Chapter 26 · Glossary](26-glossary.md)
