# 20 · Testing the app

> 889 tests in 74 files that run in about 22 seconds with no simulator: how Jest, React Native Testing Library and a few well-chosen helpers make UI code testable.

| | |
|---|---|
| **You will learn** | How React Native tests run without a phone · the Jest configuration and the React Compiler transformer · the Testing Library mindset · helpers for providers, file systems, timers and iPad windows · how to write each kind of test · what is *not* tested |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md), [14](14-notes-repository-and-react.md) and [17](17-the-quote-screen.md) |
| **Reading time** | about 40 minutes |
| **Code touched** | `app/package.json` (Jest config), `app/jest/*`, `app/src/test-utils/*`, and many `*.test.ts(x)` files |

---

## 1. The big idea: test on your laptop, in Node

```mermaid
flowchart LR
  subgraph node["One Node.js process (Jest)"]
    t["a *.test.tsx file"] --> rntl["React Native Testing Library<br/>render · screen · fireEvent"]
    rntl --> r["React + test renderer"]
    r --> comp["your component"]
    comp --> mock["React Native, replaced by<br/>the jest-expo preset's mocks<br/>(View → a plain host element)"]
  end
  rntl --> out["assert on the host tree:<br/>text, roles, props, styles"]
```

There is **no iOS simulator, no Android emulator and no native code**. The `jest-expo` preset replaces React Native's native-backed components and modules with lightweight stand-ins, so `<View>` becomes a plain element in an in-memory tree. Your component code runs for real; the *platform* is faked.

| Angular | This app |
|---|---|
| Karma + a headless browser, or Jest + `jest-preset-angular` | **Jest** + `jest-expo` |
| `TestBed.configureTestingModule({ providers })` | Pass a fake as a prop, or wrap in `<NotesProvider repository={fake}>` |
| `fixture.detectChanges()` | `await render(...)`, then `await act(...)` for state changes |
| `fixture.debugElement.query(By.css('.btn'))` | `screen.getByRole('button', { name: 'Back' })` |
| `HttpTestingController` | Replace `global.fetch` with `jest.fn()` |

### What this *can* and *cannot* tell you

| Can | Cannot |
|---|---|
| Logic: parsing, merging, state machines | Real scroll snapping, momentum, rubber-banding |
| What renders for a given state; which callbacks fire | Pixel-exact layout (there is no layout engine) |
| Styles *as written* (`style.top === 57`) | How the OS keyboard moves the page |
| Effects, timers, async ordering | Real file systems, share sheets, fonts |

That gap is why the repository also kept a **manual device checklist** in the notes spec, and why several fixes in `git log` mention "found on a device".

---

## 2. The configuration

**`app/package.json`**

```json
  "jest": {
    "preset": "jest-expo",
    "resolver": "react-native-worklets/jest/resolver",
    "setupFilesAfterEnv": [
      "<rootDir>/jest/setup.js"
    ],
    "transform": {
      "\\.[jt]sx?$": "<rootDir>/jest/react-compiler-transformer.js"
    },
    "moduleNameMapper": {
      "\\.css$": "<rootDir>/jest/css-stub.js",
      "\\.svg$": "<rootDir>/jest/svg-stub.js",
      "^@react-native-ai/apple$": "<rootDir>/jest/apple-stub.js"
    }
  },
```

| Key | What it does |
|---|---|
| `preset: "jest-expo"` | The base: Babel setup for Expo, mocks for React Native and Expo modules, a React Native test environment |
| `resolver` | Makes `react-native-worklets` load its **JavaScript** implementation (the native one does not exist under Node) |
| `setupFilesAfterEnv` | Code to run before each test file |
| `transform` | **How source files are compiled for tests**: a custom transformer (next section) |
| `moduleNameMapper` | Imports of `.css` and `.svg`, and of the Apple model package, are redirected to tiny stubs |

### 2.1 Why stubs

**`app/jest/css-stub.js`**

```js
// `src/constants/theme.ts` imports `@/global.css` for the web build's CSS
// variables. Jest can't parse CSS and the styles are irrelevant to unit tests.
module.exports = {};
```

**`app/jest/svg-stub.js`**

```js
// Components `require()` SVG assets for expo-image. Under Jest the asset
// transformer would hand back a bare number that expo-image cannot resolve,
// so SVGs resolve to an image source object instead.
module.exports = { uri: 'feather.svg' };
```

**`app/jest/apple-stub.js`**

```js
// `@react-native-ai/apple` is a native module for an iOS build, and its own files are
// ES modules that Jest does not compile. Under Jest, imports of it resolve to this, which
// behaves like a phone with no model: every call rejects, and the Apple classifier turns
// that into "no answer". A test of the classifier itself replaces this with its own fake.
```

The stub holds a fake that **rejects** instead of one that returns a made-up answer, so a test that reaches the model by accident gets the same "no model" a simulator gives, and the chat falls back to the keyword matcher.

Each stub documents *why it exists*, which is the right habit for test infrastructure: it is the part nobody reads until it breaks.

### 2.2 Reanimated

**`app/jest/setup.js`**

```js
// Reanimated's documented Jest setup. Paired with the `resolver` in package.json,
// which makes react-native-worklets load its JS implementation instead of the
// native one (unavailable under Node).
require('react-native-reanimated').setUpTests();
```

---

## 3. Testing the code the way it ships: the compiler transformer

This is the most unusual file in the repository and the one with the best story.

**`app/jest/react-compiler-transformer.js`**

```js
// jest-expo's transform never switches the React Compiler on, but the app ships
// with it (`experiments.reactCompiler` in app.json). Code that is only correct
// without the compiler's memoization would pass every test here and then show
// stale data on a device. So compile the app's own source here the way Metro
// does: not node_modules, not the test files themselves.
```

**`app/jest/react-compiler-transformer.js`**

```js
function transformerFor(filename) {
  const isAppSource = filename.startsWith(sourceRoot) && !/\.test\.[jt]sx?$/.test(filename);
  return isAppSource ? compiled : plain;
}
```

The story: the React Compiler (chapter [7](07-react-for-angular-developers.md)) memoises components in the **app** build, but `jest-expo` does not apply it in tests. A bug that only appears *with* memoisation (stale notes after save) therefore passed every test and failed only on a phone. The fix was to teach Jest to compile **`src/` (non-test) files with the compiler** the same way Metro does, so that class of bug now fails in CI-less local runs instead of in a user's hand.

> **Coming from Angular:** it is as if your tests always ran against the AOT/production build mode rather than JIT, because the two had different behaviour.

---

## 4. React Native Testing Library, the mindset

The library's rule: **test what the user perceives, not how the component is built.** So you query by *text, role, label*, and avoid implementation details like component names or state.

### 4.1 The vocabulary

| You write | It means |
|---|---|
| `await render(<X />)` | Mount the component |
| `screen.getByText('Save')` | The element showing that text; **throws** if absent or if more than one |
| `screen.queryByText(...)` | Same, but returns `null` instead of throwing (for "is *not* there") |
| `screen.getAllByText(...)` | All matches |
| `screen.getByRole('button', { name: 'Back' })` | By accessibility role and label |
| `screen.getByPlaceholderText(...)`, `getByTestId(...)` | Other handles |
| `await fireEvent.press(el)` | Simulate a tap |
| `await fireEvent(el, 'layout', {...})` | Fire any event by name |
| `expect(el).toBeOnTheScreen()` | Is it in the rendered tree |
| `await waitFor(() => expect(...))` | Retry an assertion until it passes or times out |
| `await act(async () => { ... })` | Run code that causes updates, and let React settle |
| `await renderHook(() => useX())` | Run a hook and read `result.current` |

> [!IMPORTANT]
> **In this version of the library (v14), `render`, `fireEvent` and `renderHook` are asynchronous.** Every one of them is `await`ed in the tests. Forgetting `await` is the most common mistake: the assertion runs before React has updated.

### 4.2 A first component test

**`app/src/components/content-column.test.tsx`**

```tsx
  it('caps its width and centers itself', async () => {
    await render(
      <ContentColumn testID="column">
        <Text>x</Text>
      </ContentColumn>
    );

    const style = StyleSheet.flatten(screen.getByTestId('column').props.style);

    expect(style).toMatchObject({
      width: '100%',
      maxWidth: CONTENT_COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
  });
```

Note `StyleSheet.flatten(…)`: a `style` prop can be an array of objects (chapter [8](08-react-native-and-expo.md)), so the test flattens it to one object before asserting. This is how *layout intent* is tested without a layout engine.

---

## 5. The test helpers

All shared helpers live in `app/src/test-utils/` and are never imported by production code.

### 5.1 `createTestRepository`: the real notes engine on a fake disk

**`app/src/test-utils/test-repository.ts`**

```ts
export function createTestRepository(
  options: { initialFiles?: Record<string, string>; now?: () => Date } = {}
) {
  const ops = createMemoryFileOps(options.initialFiles);
  const store = createNotesFileStore(ops);
  const repository = createNotesRepository({
    store,
    now: options.now ?? (() => DEFAULT_NOW),
    debounceMs: 600,
  });
  return { ops, store, repository };
}
```

The **real** repository and the **real** file store, over an in-memory `FileOps` and a fixed clock. Tests of components and hooks use this instead of mocking, so they exercise the whole notes engine.

### 5.2 `renderWithNotes`: providers in one call

**`app/src/test-utils/render-with-notes.tsx`**

```tsx
export function renderWithNotes(
  ui: ReactElement,
  repository: NotesRepository,
  { topInset }: { topInset?: number } = {}
) {
  const metrics =
    topInset === undefined ? METRICS : { ...METRICS, insets: { ...METRICS.insets, top: topInset } };

  // As the `wrapper` option, not wrapped around `ui` by hand, so that a test can
  // call the result's `rerender(<Other />)` and still be inside the providers.
  function Providers({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <NotesProvider repository={repository}>{children}</NotesProvider>
      </SafeAreaProvider>
    );
  }

  return render(ui, { wrapper: Providers });
}
```

Components read safe areas and the notes repository from context. This helper wraps the component in both, with iPhone-like metrics (390 × 844, top inset 47). It is the test-time equivalent of the root layout. The providers are Testing Library's `wrapper` option, which `rerender` keeps, so a test can swap in a different quote and watch what the component does with it (`today-view.test.tsx` does, to prove a new day's quote starts a fresh screen).

### 5.3 `ipad-window`: pretending to be an iPad

**`app/src/test-utils/ipad-window.ts`**

```ts
/** The screen of an iPad Pro 11-inch, in points. */
export const IPAD_SCREEN: Size = { width: 834, height: 1210, scale: 2, fontScale: 1 };

/** A narrow floating window on that screen: smaller than it, so the OS draws window controls. */
export const FLOATING_WINDOW: Size = { ...IPAD_SCREEN, width: 375, height: 1146 };
```

**`app/src/test-utils/ipad-window.ts`**

```ts
export function mockIPadWindow(window: Size = IPAD_SCREEN) {
  jest.spyOn(platformWithIsPad, 'isPad', 'get').mockReturnValue(true);
  Dimensions.set({ window, screen: IPAD_SCREEN });
}
```

Used with `afterEach(resetIPadWindow)`. It makes `Platform.isPad` return `true` and sets the window and screen sizes, so the iPad-only logic (chapter [16](16-ui-building-blocks.md)) can be driven from a test.

### 5.4 `createMemoryFileOps`: a disk that fails on request

Chapter [13](13-notes-storage.md) covered it: a `Map` with `failNext` and `hold`.

### 5.5 Mocking `fetch`

**`app/src/hooks/use-today-quote.test.ts`**

```ts
function mockFetchOnce(response: { ok: boolean; status?: number; json?: () => Promise<unknown> }) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: response.ok,
    status: response.status ?? (response.ok ? 200 : 500),
    json: response.json ?? (async () => ({})),
  });
}
```

`global.fetch = jest.fn()` in `beforeEach`; each test queues the responses it needs. No HTTP library to mock because the app uses plain `fetch`.

---

## 6. Four kinds of test, by example

### 6.1 A pure function (the notes core)

No React at all: arrange data, call the function, compare. Fast and exhaustive, with `it.each` tables for the many refusal reasons. (167 tests in `lib/notes`, 57 of them in `notes-core`.) `lib/merge-history.test.ts` is a smaller example: one table of cases for how a fresh History page is laid over a loaded list.

### 6.2 A hook

**`app/src/hooks/use-note.test.tsx`**

```tsx
  it('has no note until one is saved, then reflects it', async () => {
    const { repository } = createTestRepository();
    const { result } = await renderHook(() => useNote(QUOTE), {
      wrapper: providerFor(repository),
    });
    expect(result.current.note).toBeUndefined();

    await act(async () => {
      result.current.save('A thought');
    });

    expect(result.current.note?.text).toBe('A thought');
    expect(result.current.saveState).toBe('saving');
  });
```

`renderHook` runs the hook inside a throwaway component; `wrapper` supplies the provider; `result.current` is the hook's latest return value. State changes go inside `act` so React settles before the assertion. This is the test that guards the React Compiler fix: if `useNote` stopped subscribing to the values, `result.current.note` would not update.

### 6.3 Code with time in it

**`app/src/lib/notes/notes-repository.test.ts`**

```ts
    repository.saveNote(QUOTE, 'A thought');

    expect(repository.getNote(QUOTE.uuid)?.text).toBe('A thought');
    expect(repository.getSaveState()).toBe('saving');
    expect(persisted(ops)).toBeNull();

    await jest.advanceTimersByTimeAsync(600);
```

`jest.useFakeTimers()` replaces `setTimeout` so "600 ms later" costs nothing: advance the clock by hand. `advanceTimersByTimeAsync` also lets pending promises resolve between ticks.

### 6.4 Layout intent

**`app/src/components/back-button.test.tsx`**

```tsx
  it('sits below the window controls in a floating window', async () => {
    mockIPadWindow(FLOATING_WINDOW);

    await renderBackButton(10);

    expect(distanceFromTop()).toBe(WINDOW_CONTROLS_CLEARANCE + Spacing.two);
  });
```

Mock an iPad floating window, render, read the computed `top` style, compare. It cannot tell you the button *looks* right, but it pins the arithmetic that put it there.

---

## 7. Running the tests

All commands run from `app/`, with the local binaries (`AGENTS.md` §4):

```bash
CI=1 ./node_modules/.bin/jest --no-watchman
```

```bash
CI=1 ./node_modules/.bin/jest --no-watchman src/lib/notes
```

```bash
./node_modules/.bin/tsc --noEmit
```

| Command | Purpose |
|---|---|
| `jest --no-watchman` | The whole suite. **`--no-watchman`** matters on a Mac where the Watchman file watcher can stall Jest |
| `CI=1` | Non-interactive mode: no watch UI, quiet |
| `jest <path>` | One file or folder |
| `jest -t "pattern"` | Only tests whose name matches |
| `tsc --noEmit` | Type-check the whole project without producing files |

Real result at the tip of the stack:

```text
Test Suites: 74 passed, 74 total
Tests:       889 passed, 889 total
Snapshots:   0 total
Time:        ~22 s
```

| Area | Files | Tests |
|---|---:|---:|
| `components/` | 24 | 215 |
| `hooks/` | 14 | 150 |
| `lib/` (format, config, history merge, the desktop helpers, the chatbot's library and keyword matcher) | 26 | 357 |
| `lib/notes/` | 10 | 167 |
| **Total** | **74** | **889** |

> [!NOTE]
> A fresh clone's `tsc --noEmit` reports one error, *"Cannot find module or type declarations for side-effect import of '@/global.css'"*, until Expo has generated `expo-env.d.ts` and `.expo/types/`. Run `npx expo start` once. (Chapter [9](09-routing.md).)

### The rule before opening a PR

`AGENTS.md` requires both of the commands above and says to report the results. `app-ci.yml` runs the same checks (and `expo-doctor`) on every pull request that touches `app/`, so run them locally first and treat CI as the second opinion.

---

## 8. Conventions

| Convention | Example |
|---|---|
| Tests sit **next to the code** | `back-button.tsx` + `back-button.test.tsx` |
| One `describe` per unit, `it` titles read like sentences | `it('keeps the editor open when the text is cleared, so the note can be rewritten')` |
| **Name the rule, not the function** | titles state the behaviour, which doubles as documentation |
| Build state with helpers, not copy-paste | `renderMeasured`, `fakeDeps`, `documentWith` |
| Fake time and the disk, never the code under test | `createTestRepository`, fake timers |
| No snapshot tests | `Snapshots: 0 total`: assertions are explicit |
| Flush timers in `afterEach` inside `act` | so a debounced save cannot leak into the next test |
| Name a component's callback differently from the handler it wires | `RefreshButton` takes `onRefresh`, not `onPress`: `fireEvent.press` also finds an `onPress` on an ancestor, so a button named `onPress` passes the "is pressed" test even when nothing inside is wired to it |
| A bug fix starts with a **failing test** (`AGENTS.md`) | the crossing tests, the React Compiler hook tests |

---

## 9. What is not tested

| Gap | Consequence |
|---|---|
| End-to-end flows on a device | Scroll, keyboard and native tab behaviour are verified by hand (the notes spec has a manual checklist) |
| The API contract between app and server | The app's types and the Go DTOs agree *by convention*; no shared schema or contract test |
| The web export | Built manually; no test renders it |
| The desktop window | The Tauri calls are tested against fakes; the window itself (fonts, close, dialogs, History) was checked by hand with a probe, and the Rust has no tests beyond `cargo clippy` and a build (chapter [27](27-the-desktop-shell.md), section 7) |
| Accessibility beyond roles and labels | No automated audit |
| Visual appearance | No screenshot comparison |

---

## Recap

- Tests run in Node against a faked React Native; they check logic, rendered output, callbacks and styles *as written*.
- Jest compiles app source with the **React Compiler** so tests see what Metro ships.
- Testing Library queries by text, role and label; `render`, `fireEvent`, `renderHook` and `unmount` are **async** in v14: a test that does not `await unmount()` leaves a half-removed tree, and the next test's `renderHook` came back with `result.current === null`.
- Helpers give you the real notes engine on an in-memory disk, providers in one call, and an iPad window on demand.
- 889 tests run in about 22 seconds; run them before you push, and CI (`app-ci.yml`) runs them again on the pull request.

## Check yourself

<details>
<summary>1. A test passes locally but the behaviour is wrong on a device after a refactor of a hook. What in this setup might have been the cause, and what already guards against it?</summary>

The React Compiler memoises code in the shipped app but not in a vanilla Jest setup, so stale data can pass tests. The custom transformer compiles `src/` the same way Metro does, so the hook tests would catch it.
</details>

<details>
<summary>2. Why do tests call <code>StyleSheet.flatten(el.props.style)</code>?</summary>

A `style` prop can be an array (or nested arrays and falsy values). `flatten` collapses it to one plain object that can be asserted on.
</details>

<details>
<summary>3. How do you test "saves after 600 ms of quiet" without waiting 600 ms?</summary>

`jest.useFakeTimers()`, then `await jest.advanceTimersByTimeAsync(600)`; the repository's `setTimeout` runs against the fake clock.
</details>

<details>
<summary>4. Why <code>--no-watchman</code>?</summary>

On the project's development machine the Watchman file watcher can make Jest stall; the flag makes Jest walk the file system itself.
</details>

---

**Next:** [Chapter 21 · Build tooling](21-build-tooling.md)
