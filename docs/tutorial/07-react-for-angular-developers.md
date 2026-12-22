# 07 · React for Angular developers

> The React model, taught with this app's own components, and aimed squarely at the habits Angular gave you.

| | |
|---|---|
| **You will learn** | JSX · components and props · state · effects and cleanup · custom hooks · context · refs · the rules of hooks · how re-rendering works · keys · controlled inputs · the React Compiler · TypeScript idioms the app leans on |
| **You should already know** | Angular components, services, RxJS basics. Chapter [1](01-rosetta-stone.md)'s mental-model shifts |
| **Reading time** | about 50 minutes |
| **Code touched** | `app/src/components/content-column.tsx`, `hooks/use-today-quote.ts`, `components/notes-panel.tsx`, `components/history-browser.tsx`, `lib/notes/notes-context.tsx`, and a handful of others |

---

## 1. A component is a function

**`app/src/components/content-column.tsx`**

```tsx
export function ContentColumn({ style, ...rest }: ViewProps) {
  return <View {...rest} style={[styles.column, style]} />;
}
```

That is a complete component. Parse it with Angular eyes:

| Piece | Meaning |
|---|---|
| `export function ContentColumn(…)` | The component's **name** and its **class** at once |
| `{ style, ...rest }` | The **props** object, destructured. `...rest` collects every other prop |
| `: ViewProps` | The TypeScript type of the props (everything a `<View>` accepts) |
| `return <View … />` | The **template**: what to draw |
| `style={[styles.column, style]}` | Merge our style with whatever the caller passed |

There is no decorator, no `selector`, no module that must declare it, and no template file. To *use* it, write its name as a tag: `<ContentColumn style={{ flex: 1 }}>…</ContentColumn>`.

### What JSX really is

JSX looks like HTML but it is **JavaScript**: each tag becomes a function call that produces a plain object describing a node.

*Illustration, not from the repo:*

```tsx
<Text style={styles.date}>{formatPublishedOn(item.published_on)}</Text>

// is compiled to, roughly:
jsx(Text, { style: styles.date, children: formatPublishedOn(item.published_on) })
```

That is why you can put **any JavaScript expression** inside `{ }`: it is already JavaScript. And it is why there is no template compiler, no `*ngIf` and no pipes: `if`, `&&`, `?:` and `.map()` *are* the template language.

### Rules of JSX worth memorising

| Rule | Example |
|---|---|
| One root element per `return` (use `<>…</>` to avoid an extra node) | `quote-with-notes.tsx` uses a fragment around the scroll view and the button |
| Attributes take `"strings"` or `{expressions}` | `numberOfLines={3}`, `contentFit="cover"` |
| `{cond && <X/>}` renders `X` only when `cond` is truthy | `{author && <ThemedText>…</ThemedText>}` |
| Lists need a **`key`** on each item | `keyExtractor={(note) => note.quoteUuid}` |
| Comments in JSX are `{/* … */}` | |
| Event props are camelCase functions | `onPress`, `onChangeText`, `onLayout` |

---

## 2. Props down, callbacks up

**`app/src/components/empty-detail.tsx`**

```tsx
/** What the detail pane says before anything is chosen in the list. */
export function EmptyDetail({ message }: { message: string }) {
  return (
    <View style={styles.container}>
      <ThemedText style={styles.text}>{message}</ThemedText>
    </View>
  );
}
```

The parent (`HistoryBrowser`) writes `<EmptyDetail message="Choose a quote to read it and add a note." />`. The child cannot change its own props: they are **read-only inputs**.

To send information *up*, the parent passes a function. Here is a child that exposes three of them:

**`app/src/components/history-card.tsx`**

```tsx
export type HistoryCardProps = {
  item: HistoryItem;
  imageUrl: string | null;
  highlighted: boolean;
  entranceDelay: number;
  onPress: () => void;
};
```

| Angular | This type |
|---|---|
| `@Input() item` | `item: HistoryItem` |
| `@Input() highlighted` | `highlighted: boolean` |
| `@Output() pressed = new EventEmitter<void>()` | `onPress: () => void` |

The child simply *calls* `onPress()`. It has no idea whether that navigates, selects a row, or does nothing: the parent decides. `HistoryBrowser` passes **different functions in different situations**:

**`app/src/components/history-browser.tsx`**

```tsx
            onPress={() => (isWide ? setSelectedId(item.id) : onOpen(item))}
```

On a wide window a tap *selects* the quote beside the list; on a narrow window it *navigates*. The card is identical in both. That is the payoff of callbacks over events.

> **Coming from Angular:** there is no `EventEmitter` and no subscription to clean up. A "output" is just a function, and calling it is synchronous.

### `children`

**`app/src/components/themed-text.tsx`**

```tsx
export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
```

`type = 'default'` is a **default value** in the destructuring. And because `ThemedTextProps` includes everything in `TextProps`, `...rest` contains `children`, which the component forwards to `<Text>` untouched: this is `<ng-content>`.

---

## 3. State

A component that needs memory uses the **`useState` hook**.

**`app/src/components/notes-panel.tsx`**

```tsx
  const { note, saveState, save, remove, flush } = useNote(quote);
  const [draft, setDraft] = useState(note?.text ?? '');
  const [focused, setFocused] = useState(false);
  const hasNote = note !== undefined;
```

`useState(initial)` returns a pair: the **current value** and a **setter**. Three rules that differ from a class field:

1. **The initial value is used once**, on the first render only.
2. **The setter schedules a re-render**; it does not change the variable you are holding. After `setDraft('x')`, `draft` in the *current* run of the function is still the old value. The new value appears the next time the function runs.
3. **Never mutate.** `draft.push(...)` or `note.text = 'x'` changes nothing React can see. Always pass a **new** value: `setItems([...items, x])`.

The updater form is for "new value depends on the old one":

**`app/src/hooks/use-quote-history.ts`**

```ts
          setState((latest) => ({
            ...latest,
            items: [...latest.items, ...page.items],
            nextCursor: page.next_cursor,
            isLoadingMore: false,
            loadMoreError: false,
          }));
```

Because a state update may be applied later than the code that scheduled it, `(latest) => …` receives the *actual latest* state instead of a possibly stale captured one.

### Derived values are not state

**`app/src/hooks/use-is-wide.ts`**

```ts
export function useIsWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}
```

There is no `isWide` field to keep in sync. The boolean is **computed on every render** from the width. In Angular you would write a `computed()` or a getter; here a plain expression suffices because the function re-runs anyway. If you find yourself writing `useEffect(() => setX(f(y)), [y])`, you almost certainly wanted `const x = f(y)`.

---

## 4. Effects: running code after the screen is drawn

Rendering must be pure. Anything that *reaches out* (a network call, a timer, a subscription) belongs in an **effect**.

**`app/src/hooks/use-today-quote.ts`**

```ts
export function useTodayQuote() {
  const [state, setState] = useState<TodayQuoteState>({ status: 'loading', quote: null });
  // ...
  const load = useCallback(() => {
    // ...
    setState({ status: 'loading', quote: null });
    fetchJson<TodayQuote>('/api/v1/quote/today')
      .then((quote) => {
        setState({ status: 'success', quote });
        // ...
      })
      .catch(() => setState({ status: 'error', quote: null }));
  }, []);
  // ...
  useEffect(() => {
    load();
  }, [load]);
  // ...
  return { ...state, refreshStatus, retry: load, refresh };
}
```

The `// ...` lines stand for code left out of this first look: the extra state and function that refresh the quote on request, the day the quote is from, and the call that fetches again when that day has passed. Chapter [11](11-fetching-data.md), sections 3.1 and 3.2, shows them.

This one file contains most of what you need to know. Take it line by line:

```mermaid
sequenceDiagram
  participant R as React
  participant C as useTodayQuote
  participant N as network

  R->>C: render 1 (first time)
  C-->>R: { status: "loading", quote: null, … }
  Note over R: draws the spinner, commits to the screen
  R->>C: run the effect: load()
  C->>N: fetch /api/v1/quote/today
  N-->>C: JSON
  C->>R: setState({ status: "success", quote })
  R->>C: render 2
  C-->>R: { status: "success", quote, … }
  Note over R: draws the quote
```

| Line | What it does |
|---|---|
| `useState<TodayQuoteState>({ status: 'loading', … })` | The state is a **tagged union** (section 9); it starts as `loading` |
| `useCallback(() => {…}, [])` | Returns **the same function identity on every render**. The empty array means "no dependencies, never recreate" |
| `useEffect(() => { load(); }, [load])` | After the first render, run `load`. The array lists what the effect **depends on**; it re-runs only when one of them changes. `load` never changes, so this runs **once** |
| `return { ...state, refreshStatus, retry: load, refresh }` | The hook's public face: `status` and `quote` (spread from `state`), a `retry` function, and the refresh pair from chapter 11 |

> [!IMPORTANT]
> **`useCallback` is here to keep `load` stable**, so that `useEffect(…, [load])` does not fire again on every render and refetch forever. Without it, `load` would be a new function each render, the effect's dependency would "change" each time, and the screen would loop.

### Cleanup and subscriptions

An effect may **return a function**; React calls it when the component unmounts *or* before the effect runs again. That is `ngOnDestroy` and `unsubscribe()` folded together.

**`app/src/components/notes-panel.tsx`**

```tsx
  // Never lose the last keystrokes: flush on unmount and when the app leaves
  // the foreground. (Blur and Save flush below.)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flush();
    });
    return () => {
      subscription.remove();
      void flush();
    };
  }, [flush]);
```

Read it as: "when this panel appears, start listening to app-state changes; when it disappears, stop listening and save one last time."

### The dependency array is a contract

| Array | Meaning | Angular analogue |
|---|---|---|
| `[]` | Run once, after the first render | `ngOnInit` |
| `[a, b]` | Run after the first render and whenever `a` or `b` changes | `ngOnChanges` for those inputs |
| *(omitted)* | Run after **every** render | almost never what you want |

The array must list **every value from the component the effect uses**. That is not a style rule: leaving one out produces a **stale closure** (the effect keeps seeing an old value). The lint rule `react-hooks/exhaustive-deps` checks it, and the React Compiler (section 11) assumes it.

---

## 5. Custom hooks: where "services" went

Any function whose name begins with `use` and which calls other hooks is a **custom hook**. It is the unit of reuse for stateful logic.

**`app/src/hooks/use-scroll-to-notes.ts`**

```ts
export function useScrollToNotes<T extends Scrollable>(notesOffset: number) {
  const scrollRef = useRef<T | null>(null);

  const scrollToNotes = useCallback(() => {
    scrollRef.current?.scrollTo({ y: notesOffset, animated: true });
  }, [notesOffset]);

  return { scrollRef, scrollToNotes };
}
```

| Angular | React hook |
|---|---|
| A service providing a method and some state | A custom hook returning values and functions |
| A service is a **singleton** shared by many components | A hook is called **per component**. Each caller gets its **own** state |
| `@ViewChild` + `ElementRef` | `useRef`, then `scrollRef.current` |
| Injected via the constructor | Called inside the component body |

This distinction is the most common source of confusion. **A hook is not shared state.** Two components that call `useTodayQuote()` each fetch independently. Shared, app-wide state needs a different mechanism: an external store plus Context (section 7 and chapter [14](14-notes-repository-and-react.md)).

`useRef` returns a box `{ current: … }` that **survives re-renders without causing one** when you change it. It is used for DOM-like handles (the scroll view) and for values you need to remember but not draw (a counter, a flag, a timer id).

---

## 6. The rules of hooks

Hooks are tracked **by the order in which they are called**. React remembers "first `useState`, second `useState`, first `useEffect`…" for each component. So:

1. **Call hooks only at the top level** of a component or another hook. Not in `if`, loops, or after an early `return`.
2. **Call hooks only from components or custom hooks**, never from ordinary functions.

You can see the first rule being obeyed in `HistoryBrowser`, which has three early `return`s for the loading, error and empty states:

**`app/src/components/history-browser.tsx`**

```tsx
  const listRef = useRef<FlatList<HistoryItem>>(null);
  const hasScrolledToEnd = useRef(false);
// ...
  const displayItems = useMemo(() => [...items].reverse(), [items]);
// ...
  const isWide = useIsWide();
// ...
  const topInset = useTopInset();
  const onIPad = isIPad();
// ...
  const [selectedId, setSelectedId] = useState<number | undefined>(undefined);
  const selected = items.find((item) => item.id === selectedId);
// ...
  if (status === 'loading') {
```

**Every hook is called before the first `return`.** Had `useState` for `selectedId` been placed after the `if (status === 'loading') return …`, the number of hooks would differ between renders and React would throw.

> **Coming from Angular:** `ngOnInit` always runs exactly once, whatever the state. A hook that appears or disappears between renders would corrupt React's bookkeeping, which is why the rule exists.

---

## 7. Context: dependency injection for the component tree

**`app/src/lib/notes/notes-context.tsx`**

```tsx
const NotesContext = createContext<NotesRepository | null>(null);

export function NotesProvider({
  repository,
  children,
}: {
  repository: NotesRepository;
  children: ReactNode;
}) {
  return <NotesContext.Provider value={repository}>{children}</NotesContext.Provider>;
}

export function useNotesRepository(): NotesRepository {
  const repository = useContext(NotesContext);
  if (repository === null) {
    throw new Error('useNotesRepository must be used inside <NotesProvider>');
  }
  return repository;
}
```

This is the whole pattern, in three pieces:

| Piece | Angular equivalent |
|---|---|
| `createContext<…>(null)` | An `InjectionToken` |
| `<NotesContext.Provider value={repository}>` | A `providers: [...]` entry scoped to a subtree |
| `useContext(NotesContext)` | `inject(Token)` |

The provider is mounted **once** at the top of the app (`app/src/app/_layout.tsx`); any component below it calls `useNotesRepository()`. In tests, you mount a provider with a fake repository: that is how the same components run without a disk.

The `throw` is a development-time guard: forgetting the provider fails loudly at the first use instead of crashing later with `undefined`.

---

## 8. Rendering: the mental model

```mermaid
flowchart LR
  ev["Event or effect<br/>calls a state setter"] --> sched["React schedules<br/>a re-render"]
  sched --> run["Your component function<br/>runs again, top to bottom"]
  run --> tree["It returns a new<br/>tree of elements"]
  tree --> diff["React compares it<br/>with the previous tree"]
  diff --> commit["Only the differences<br/>are applied to the screen"]
  commit --> eff["Effects whose dependencies<br/>changed run now"]
  eff -. may set state .-> ev
```

Key consequences:

- **A re-render is just calling your function again.** Locals are recreated every time. Only hook-managed state and refs survive.
- **A child re-renders when its parent does** (unless memoised). That is cheap: the "diff" is what keeps the screen update small.
- **Identity decides "did it change?"** For props, effect dependencies and `useSyncExternalStore`, React compares with `Object.is`: the same object means no change.

### Keys: identity across renders

**`app/src/components/history-browser.tsx`**

```tsx
        // `key` resets the detail's scroll position and note state when another quote is chosen.
        <QuoteDetail
          key={selected.id}
```

A `key` tells React "this *is* the same thing". Change the key and React **throws away the old component and its state and builds a new one**. Here that is used deliberately: choosing a different quote should not inherit the previous quote's scroll position or half-typed note. In lists, `key` also lets React match rows between renders (`keyExtractor` on `FlatList`).

---

## 9. TypeScript the way this app uses it

### Tagged (discriminated) unions

**`app/src/hooks/use-today-quote.ts`**

```ts
export type TodayQuoteState =
  | { status: 'loading'; quote: null }
  | { status: 'success'; quote: TodayQuote }
  | { status: 'error'; quote: null };
```

A value is **exactly one** of three shapes, told apart by the literal `status`. Check `status` and TypeScript *narrows* the rest:

**`app/src/components/today-view.tsx`**

```tsx
  if (status === 'success') {
    return (
      <View style={styles.fill}>
        <QuoteDetail
          // ...
          text={quote.text}
```

Inside that `if`, `quote` is a `TodayQuote`, not `TodayQuote | null`. This replaces the C# habit of `bool IsLoading`, `bool HasError`, `Quote? Quote`, which allows impossible combinations (loading *and* error). Here an impossible state cannot even be written down.

### Type predicates

**`app/src/lib/notes/notes-core.ts`**

```ts
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}
```

`value is string` is a **type guard**: when the function returns `true`, TypeScript treats `value` as `string` at the call site. It takes `unknown`, the safe "anything" type, because the data comes from outside.

### `as const` and literal types

**`app/src/constants/manuscript.ts`**

```ts
export const Manuscript = {
  backgroundSolid: '#0a1f18',
  backgroundGradient: ['#1c4636', '#0a1f18', '#040a07'],
  overlayGradient: ['rgba(4,10,7,0)', 'rgba(4,10,7,0.55)', 'rgba(4,10,7,0.94)'],
  gold: '#d4af5a',
```

`as const` (at the end of that object) freezes the *types* too: `gold` becomes the literal type `'#d4af5a'`, and arrays become read-only tuples. It is the closest thing to a C# `static readonly` record of constants.

### Import types explicitly

**`app/src/lib/notes/notes-repository.ts`**

```ts
import type { LoadReport, NotesFileStore } from './notes-file-store';
```

`import type` is erased at build time; it documents "I only need the shape" and avoids accidental runtime cycles.

---

## 10. Controlled inputs

An input's value lives in state, and the input *reports* changes:

**`app/src/components/notes-panel.tsx`**

```tsx
        <TextInput
          accessibilityLabel="Your note"
          multiline
          scrollEnabled={false}
          textAlignVertical="top"
          value={draft}
          onChangeText={onChangeText}
```

| Angular | React |
|---|---|
| `<input [(ngModel)]="draft">` | `<TextInput value={draft} onChangeText={setDraft} />` |
| Two-way binding hides the round trip | You see both halves: the value goes **down**, the change comes **up** |

`onChangeText` here does two things, which is why it is a named function rather than `setDraft` directly:

**`app/src/components/notes-panel.tsx`**

```tsx
  const onChangeText = (text: string) => {
    setDraft(text);
    save(text);
  };
```

`setDraft` updates what is drawn immediately; `save` hands the text to the repository for the debounced autosave (chapter [14](14-notes-repository-and-react.md)). Keeping a local `draft` means typing never waits on storage.

---

## 11. The React Compiler

This app turns on the **React Compiler** (`"reactCompiler": true` in `app.json`). It is a build step that **memoises components automatically**.

Without it, a parent re-rendering re-runs every child; people reach for `React.memo`, `useMemo` and `useCallback` by hand to avoid waste. The compiler analyses each component and inserts that caching for you. In Angular terms, it is `OnPush` applied everywhere, correctly, for free.

It comes with one condition: **components must be pure**, and must not read mutable outside data during render. That has a visible consequence in this codebase:

**`app/src/hooks/use-note.ts`**

```ts
// These hooks subscribe to the values themselves rather than to a change
// counter. The React Compiler caches whatever a component reads from the
// repository while rendering, so only a value returned by useSyncExternalStore
// is known to change over time.
```

If a component simply called `repository.getNote(id)` during render, the compiler could cache the answer and never see later changes. Reading through `useSyncExternalStore` tells React "this value can change; re-read it". Chapter [14](14-notes-repository-and-react.md) shows the full picture, and chapter [20](20-testing-the-app.md) shows how the test setup compiles the code the same way the app does, so a mistake like that fails a test instead of showing stale data on a device.

---

## 12. Common mistakes, and how this code avoids them

| Mistake | Symptom | How the app avoids it |
|---|---|---|
| Mutating state | Screen does not update | Spread/`filter`/`map` everywhere (`upsertNote`, `removeNote`) |
| Fetching during render | Infinite loop or duplicate requests | Fetch in `useEffect`, behind `useCallback` |
| Missing effect dependency | Stale value used | Dependencies are listed; the compiler assumes it |
| Unstable object/function in a dependency array | Effect re-runs every render | `useCallback` for `load`, a stable `subscribe` on the repository |
| Setting state after unmount / out-of-order responses | Wrong data shown, warnings | `generation` counter in `useQuoteHistory`; an `active` flag in `_layout.tsx` |
| Hook after an early `return` | "Rendered more hooks…" error | All hooks first (`HistoryBrowser`) |
| Putting derived data in state | Two values drift apart | Compute in the body (`useIsWide`) |
| Keeping server state in one global | Hard-to-follow updates | Each screen's hook owns its request |

---

## Recap

- A component is a function from props to JSX. JSX is JavaScript, so `&&`, `?:` and `.map()` replace directives.
- Data goes down as props; events go up as callback props. There is no two-way binding.
- `useState` for memory, `useEffect` for reaching outside (with a dependency array and cleanup), `useRef` for handles and "remember but do not redraw".
- A custom hook is a function starting with `use`; it is **per component**, not a singleton. Shared state needs Context or an external store.
- Hooks must be called in the same order every render.
- Tagged unions model states; type predicates narrow untrusted data.
- The React Compiler memoises automatically and requires pure components.

## Check yourself

<details>
<summary>1. What is the Angular equivalent of <code>useEffect(() => {…; return () => {…}}, [x])</code>?</summary>

`ngOnChanges` for `x` (the effect body running when `x` changes) combined with `ngOnDestroy`/`unsubscribe` (the returned cleanup, which also runs *before* the next execution).
</details>

<details>
<summary>2. Two different screens both call <code>useNote(quote)</code>. Do they share one <code>useState</code>?</summary>

No: hooks are per component instance. They *do* see the same note, because `useNote` reads from the shared notes repository through `useSyncExternalStore`, and both re-render when it changes.
</details>

<details>
<summary>3. What would happen if <code>useTodayQuote</code> declared <code>load</code> as a plain arrow function without <code>useCallback</code>?</summary>

`load` would be a new function every render, so `useEffect(…, [load])` would re-run every render. Each run calls `setState`, which re-renders, which creates another `load`: an endless fetch loop.
</details>

<details>
<summary>4. Why is the <code>key</code> on <code>QuoteDetail</code> set to <code>selected.id</code>?</summary>

So that choosing another quote **replaces** the component (state, scroll position, draft) instead of reusing it.
</details>

---

**Next:** [Chapter 08 · React Native and Expo](08-react-native-and-expo.md)
