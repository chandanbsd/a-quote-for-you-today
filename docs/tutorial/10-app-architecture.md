# 10 · How the app is organised

> Six folders, one direction of dependency, and a handful of patterns that repeat. Learn them once and the 100 source files stop being a maze.

| | |
|---|---|
| **You will learn** | The layers of `app/src` and what each may import · the naming conventions · four recurring patterns · the four kinds of state and where each lives · what to ignore (template leftovers) |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md) to [9](09-routing.md) |
| **Reading time** | about 30 minutes |
| **Code touched** | `app/tsconfig.json`, `app/src/app/(tabs)/history/index.tsx`, `app/src/components/history-browser.tsx`, `app/src/lib/notes/index.ts` |

---

## 1. The layers

```mermaid
flowchart TD
  app["<b>app/</b> (routes)<br/>8 files<br/>URL ↔ screen. Thin."]
  comp["<b>components/</b><br/>29 files<br/>UI pieces and screen bodies"]
  hooks["<b>hooks/</b><br/>18 files<br/>reusable React logic"]
  lib["<b>lib/</b><br/>40 files<br/>plain TypeScript, no UI"]
  const["<b>constants/</b> · <b>types/</b><br/>5 files<br/>tokens and data shapes"]

  app --> comp
  app --> hooks
  app --> lib
  comp --> hooks
  comp --> lib
  hooks --> lib
  app --> const
  comp --> const
  hooks --> const
```

`lib/` is the bottom of the picture: it has **no arrows out** (it imports nothing from the rest of this app).

Dependencies point **downward only**. This is not a rule a tool enforces; it is a habit the code follows, and I checked it by counting the real `@/…` imports between layers:

| From → To | Import statements | Reading |
|---|---:|---|
| `app/` → `components/` | 11 | A route renders a component |
| `app/` → `hooks/`, `lib/`, `constants/`, `types/` | 6 + 13 + 5 + 1 | A route may call a hook, read config, or navigate |
| `components/` → `hooks/` | 23 | UI reads its data through hooks |
| `components/` → `lib/`, `constants/`, `types/` | 25 + 44 + 7 | Colours and spacing are imported, never hard-coded |
| `hooks/` → `lib/`, `constants/`, `types/` | 27 + 3 + 6 | A hook wraps a `lib` module or a platform API |
| `lib/` → anything in this app | **1** | The bottom layer imports **nothing** from the layers above |
| `constants/`, `types/` → anything | **0** | Leaf modules |

> **Coming from Angular:** think of `lib/` as the framework-free "domain and infrastructure" library you wish every Angular app had: no `@Injectable`, no `@angular/core`, no template. Only TypeScript. That is what makes it trivially testable and portable (the desktop shell reuses it unchanged).

---

## 2. What lives where

| Folder | Holds | Rule of thumb | Examples |
|---|---|---|---|
| `src/app/` | **Routes.** One file per screen, plus `_layout.tsx` navigators | Thin. Read params, call a hook, render one component | `quote/[id].tsx`, `(tabs)/index.tsx` |
| `src/components/` | **UI.** Anything that returns JSX and is not a route | Takes props, draws, calls callbacks. Heavy logic belongs in a hook or `lib/` | `HistoryCard`, `QuoteBackdrop`, `NotesPanel` |
| `src/hooks/` | **Stateful logic that is not a screen** | Functions starting with `use`; combine React state with `lib/` or a platform API | `useTodayQuote`, `useIsWide`, `useNote` |
| `src/lib/` | **Plain TypeScript.** API client, formatting, merging History pages, the notes engine | No React components; as few React imports as possible | `api-client.ts`, `notes/notes-core.ts` |
| `src/constants/` | **Design tokens and breakpoints** | Only values | `manuscript.ts`, `layout.ts`, `theme.ts` |
| `src/types/` | **Types for API data** | Only types | `quote.ts` |
| `src/test-utils/` | **Helpers for tests only** | Never imported by production code | `memory-file-ops.ts`, `ipad-window.ts` |

And alongside them, outside `src/`:

| Path | Holds |
|---|---|
| `app/assets/` | The app icon, splash image, the feather SVG and licence |
| `app/jest/` | Jest setup: Reanimated, the React Compiler transformer, CSS and SVG stubs |
| `app/app.json`, `app/eas.json` | Expo and build configuration |
| `app/tsconfig.json` | TypeScript settings and the `@/` alias |

---

## 3. Conventions you can rely on

| Convention | Example | Why |
|---|---|---|
| **kebab-case file names** | `history-browser.tsx`, `use-top-inset.ts` | One rule, no case-sensitivity bugs between macOS and Linux |
| **One exported component per file**, named like the file | `back-button.tsx` exports `BackButton` | Easy to find |
| **Hooks start with `use-`** | `use-is-wide.ts` exports `useIsWide` | React's lint rules key off the name |
| **Tests sit next to the code** | `back-button.test.tsx` | Moves with the file; no mirrored tree |
| **Platform suffix, not a platform `if`, for whole files** | `app-tabs.web.tsx` | The bundler picks the file |
| **Absolute imports with `@/`** | `import { Spacing } from '@/constants/theme'` | No `../../../` ladders |
| **Types imported with `import type`** | `import type { Note } from './notes-core'` | Erased at build; clarifies intent |
| **Props typed as a named `type`** | `export type HistoryCardProps = {…}` | The component's public interface, exported for tests |
| **Doc comments explain *why*** | the comment above `useQuoteHistory`'s `generation` ref | The code says what |

The alias is configured in one place:

**`app/tsconfig.json`**

```json
    "paths": {
      "@/*": [
        "./src/*"
      ],
      "@/assets/*": [
        "./assets/*"
      ]
    }
```

`@/` means `app/src/`, and `@/assets/` means `app/assets/` (so `require('@/assets/images/feather.svg')` works). TypeScript reads this for type checking and Expo's bundler reads it for resolving, so one declaration serves both.

---

## 4. Four patterns that repeat

### Pattern 1: a thin route and a plain-props body

A **route file** gathers data and wires navigation; a **component** takes plain props and draws. Compare:

**`app/src/app/(tabs)/history/index.tsx`**

```tsx
export default function HistoryScreen() {
  const router = useRouter();
  const { status, items, isLoadingMore, loadMoreError, refreshStatus, loadMore, retry, refresh } =
    useQuoteHistory();
// ...
  return (
    <HistoryBrowser
      status={status}
      items={items}
      isLoadingMore={isLoadingMore}
      loadMoreError={loadMoreError}
      refreshStatus={refreshStatus}
      loadMore={loadMore}
      retry={retry}
      refresh={refresh}
      onOpen={openQuote}
    />
  );
}
```

**`app/src/components/history-browser.tsx`**

```tsx
/** The History list and its loading, error and empty states. Takes plain props so it can be tested. */
export function HistoryBrowser({
```

The comment on `HistoryBrowser` gives the reason. A component that takes *plain props* can be rendered in a test with hand-made data: no network, no router, no mocking of hooks. Only the thin route file knows about `useRouter` and `useQuoteHistory`.

| Without the split | With it |
|---|---|
| The component calls `useRouter()` and `useQuoteHistory()` inside | The component receives `items`, `status`, `onOpen` |
| A test must mock the router and `fetch` | A test passes arrays and `jest.fn()` |
| Reuse in a second place needs the same hooks | `HistoryBrowser` is the same in the narrow and wide layouts |

This is Angular's "smart container, dumb presentational component" pattern, reached by a different route.

### Pattern 2: pure core, injected adapters

The notes feature is the showcase. The *rules* are pure functions (`notes-core.ts`); everything that touches the world is a small **type** describing what it needs (`FileOps`, `BackupDeps`), and the real implementation is supplied from one place:

**`app/src/lib/notes/index.ts`**

```ts
function chooseStore(): NotesFileStore {
  if (isDesktopShell()) return createNotesFileStore(createTauriFileOps());
  if (Platform.OS === 'web') return webStore;
  return createNotesFileStore(createExpoFileOps());
}

/** The single notes repository the app uses. Loaded once by the root layout. */
export const notesRepository = createNotesRepository({ store: chooseStore() });
```

This file is the app's **composition root**, the TypeScript twin of Go's `main.go` (chapter [3](03-api-architecture.md)). Tests build the same graph with `createMemoryFileOps()` instead of `createExpoFileOps()`, and the desktop shell supplies `createTauriFileOps()`: three adapters for the same four-method `FileOps` type, chosen in one place. Chapters [12](12-notes-core.md) to [15](15-notes-backup.md) are the full story.

### Pattern 3: a hook returns "view state", the component switches on it

**`app/src/app/(tabs)/index.tsx`**

```tsx
  const today = useTodayQuote();
// ...
  return <TodayView {...today} />;
```

**`app/src/components/today-view.tsx`**

```tsx
export function TodayView({ status, quote, refreshStatus, retry, refresh }: TodayViewProps) {
  if (status === 'success') {
```

The hook owns the *fetching*, the component owns the *drawing*, and a small tagged union (`'loading' | 'success' | 'error'`) is the contract between them (chapter [11](11-fetching-data.md)). The route only joins them: it calls the hook and spreads the result into the component's props (`{...today}` passes `status`, `quote`, `refreshStatus`, `retry` and `refresh` as props of the same names). The component takes **plain props** and calls no hook, so a test can hand it any state without a network; `HistoryBrowser` is built the same way.

### Pattern 4: capability checks, not platform forks

Whether to show notes is decided by what is *possible*, in one function:

**`app/src/lib/notes/availability.ts`**

```ts
export function notesAvailable(uuid: string | null | undefined): uuid is string {
  return notesSupportedHere() && isUuid(uuid);
}
```

"Notes are available when we can store files **and** the quote has a usable identity." "We can store files" is `notesSupportedHere()`: true on phones and tablets and inside the desktop shell, false in a plain browser. `QuoteDetail` asks that question once and everything beneath it follows. Likewise, the *two-pane* layout asks "is the window at least 900 points wide?" (`useIsWide`), not "is this an iPad?". One code base serves every shape.

---

## 5. The four kinds of state

A common confusion for Angular developers is *where does state go?* This app has no NgRx or global store; it uses four different mechanisms, each for a different kind of state.

```mermaid
flowchart LR
  subgraph server["Server state (remote)"]
    s1["useTodayQuote<br/>useQuoteHistory<br/>state inside the hook"]
  end
  subgraph persistent["Persistent state (on device)"]
    s2["NotesRepository<br/>external store +<br/>useSyncExternalStore"]
  end
  subgraph ui["UI state (local)"]
    s3["useState in a component<br/>draft text, focused,<br/>selected row"]
  end
  subgraph env["Environment state (derived)"]
    s4["useWindowDimensions<br/>useIsWide<br/>useTopInset"]
  end
```

| Kind | Example | Lives in | Why there |
|---|---|---|---|
| **Server state** | Today's quote, history pages | `useState` inside a **hook** that fetches | Only one screen needs it; no cache sharing required (a re-fetch is cheap) |
| **Persistent state** | The user's notes | An **external store** (`NotesRepository`), read through `useSyncExternalStore` | Many screens read the same note; it must survive restarts and be written safely |
| **UI state** | The draft text, which row is selected, whether the field is focused | `useState` in the **component** that owns it | Nobody else cares |
| **Environment state** | Window width, safe-area insets | Hooks over the platform (`useWindowDimensions`, `Dimensions`) | The OS owns it; components subscribe |

There is deliberately **no** Redux, Zustand, MobX or React Query. For an app this size, a hook per remote resource and one external store is simpler, and the two mechanisms already cover what a global store would.

> [!NOTE]
> The absence of a data-fetching cache has a consequence: nothing refetches on a timer. `useTodayQuote` fetches when the Today screen mounts, when the reader asks (retry, pull down, the refresh button or key), and when the app comes back to the front on a new UTC day; `useQuoteHistory` does the same (chapter [11](11-fetching-data.md) explains what that leaves stale).

---

## 6. Two data flows

The whole app is two flows. **Quotes** go in one direction, from the API to the screen. **Notes** go round a loop between the screen and the disk.

```mermaid
flowchart TD
  subgraph quotes["Quotes: one way"]
    api["Go API"] -->|"fetchJson<T>"| h["hook<br/>useTodayQuote / useQuoteHistory"]
    h -->|"status + data"| screen["route"]
    screen -->|"props"| comp["component"]
  end

  subgraph notes["Notes: a loop"]
    typing["user types in NotesPanel"] -->|"save(text)"| repo["NotesRepository<br/>(memory)"]
    repo -->|"subscribe / snapshot"| comp2["every component using useNote"]
    repo -->|"debounced"| fs["NotesFileStore"]
    fs -->|"safe write"| disk[("notes.json")]
    disk -->|"load() at startup"| repo
  end
```

Keep this picture in mind for chapters [11](11-fetching-data.md) to [15](15-notes-backup.md): chapter [11](11-fetching-data.md) is the top flow, chapters [12](12-notes-core.md) to [15](15-notes-backup.md) are the bottom one.

---

## 7. Where does X live?

| I want to… | Go to |
|---|---|
| Add a screen | `src/app/…` (a file), plus a component in `src/components/` |
| Change how a card looks | `src/components/history-card.tsx` |
| Change the API base URL | `EXPO_PUBLIC_API_BASE_URL` in `.env.local` (read in `lib/api-client.ts`) |
| Change a colour | `src/constants/manuscript.ts` |
| Change a breakpoint or column width | `src/constants/layout.ts` |
| Change what a note stores | `src/lib/notes/notes-core.ts` (and its `NOTES_SCHEMA_VERSION`) |
| Change where notes are saved | `src/lib/notes/expo-file-ops.ts` |
| Change the tab bar | `src/components/app-tabs.tsx` (and `.web.tsx`) |
| Add a test | next to the file, `*.test.ts(x)`; shared helpers in `src/test-utils/` |

---

## 8. Template leftovers: what you can safely ignore

The project began as an Expo template (`create-expo-app`), and some of its scaffolding remains. Knowing which parts are *not* part of the product saves hours.

| Leftover | Where | Status |
|---|---|---|
| `ThemedView` | `components/themed-view.tsx` | **Defined, never used** by any other production file |
| `Colors.light/dark`, `useTheme`, `useColorScheme` | `constants/theme.ts`, `hooks/` | Used only to give `ThemedText` its *default* colour; almost every screen overrides it with `Manuscript` colours. The product palette is `Manuscript` |
| `Fonts` | `constants/theme.ts` | Used by `ThemedText`'s `code` type only |
| `AnimatedSplashOverlay` artwork | `components/animated-icon.tsx`, `assets/images/expo-logo.png` | The Expo logo on blue (chapter [9](09-routing.md)) |
| `scripts/reset-project.js` and the `reset-project` script | `app/scripts/`, `package.json` | Starter reset tool; **do not run** |
| `app/README.md` | `app/README.md` | The template's "Welcome to your Expo app" text |
| `src/global.css` | `src/global.css` | Web font variables, imported by `theme.ts` for the web build |

> [!TIP]
> When something looks "generic" and nothing imports it, assume template. When something has a long comment explaining *why*, it is product code that was bitten by a real bug, and it is worth reading carefully.

---

## Recap

- Layers: `app/` (routes) → `components/` → `hooks/` → `lib/`, with `constants/` and `types/` as leaves. `lib/` imports nothing from the app.
- Routes are thin; components take plain props; hooks own stateful logic; `lib/` holds plain TypeScript.
- Four patterns: thin route + plain-props body, pure core + injected adapters, hook returns view state, capability checks instead of platform forks.
- Four kinds of state, each in its own place: server (hook), persistent (external store), UI (`useState`), environment (platform hooks).
- Some theme and splash code is template scaffolding.

## Check yourself

<details>
<summary>1. A new helper formats a note's date for display. Which folder?</summary>

`src/lib/` (it is plain TypeScript with no React), next to `format-date.ts`, which already holds `formatUpdatedAt`.
</details>

<details>
<summary>2. Why does <code>HistoryBrowser</code> take <code>status</code>, <code>items</code> and <code>onOpen</code> as props instead of calling <code>useQuoteHistory</code> itself?</summary>

So it can be tested with plain data and reused. The route file is the only place that knows about the hook and the router.
</details>

<details>
<summary>3. Where would you put state shared by the Today and Notes tabs?</summary>

If it must persist and be read by many screens, it behaves like the notes: an external store in `lib/` exposed through a hook using `useSyncExternalStore`. If it is just UI state for one screen, `useState` there.
</details>

<details>
<summary>4. You find <code>ThemedView</code> and wonder if it is important. How do you check?</summary>

Search for imports of it. Nothing outside its own file uses it, so it is template scaffolding.
</details>

---

**Next:** [Chapter 11 · Fetching data](11-fetching-data.md)
