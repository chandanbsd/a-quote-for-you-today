# 01 · The Rosetta stone

> Everything you already know, mapped onto what this repository uses. Keep this page open while you read the others.

| | |
|---|---|
| **You will learn** | The five habits to change · Angular ↔ React ↔ React Native · C# ↔ Go · what is different about TypeScript when you come from C# · words that mean different things in different places |
| **You should already know** | Angular (components, services, RxJS, the router) and C# (classes, interfaces, async/await, LINQ, DI) |
| **Reading time** | about 30 minutes, then use it as a reference |
| **Code touched** | `app/src/components/history-card.tsx` as the worked example |

---

## 1. Five habits to change before reading any code

Almost every "why is it written like *that*?" question in this repository comes back to one of these five. Read them once now and again after chapter [8](08-react-native-and-expo.md).

### 1. The UI is a function of state, and the function simply runs again

In Angular, the framework watches your template bindings and patches the DOM when something changes (zone.js, or signals in newer versions). In React there is no watcher. A component is **a function that returns a description of the screen**. When its state or props change, React *calls the function again* and compares the new description with the old one.

> Angular: *"tell me which bindings changed."*
> React: *"here is the whole screen for this state; you work out the difference."*

### 2. Data flows down as props; events flow up as callbacks

There is no two-way binding (`[(ngModel)]`) and no `@Output() EventEmitter`. A parent passes values *down* and **functions** *down*; the child calls the function to talk *up*. You will see props named `onPress`, `onOpen`, `onClose` everywhere.

### 3. Never mutate; replace

State objects and arrays are treated as **immutable**. To change a note you do not set `note.text = 'x'`; you build a new object with the changed field (`{ ...note, text: 'x' }`). React (and `useSyncExternalStore`, chapter [14](14-notes-repository-and-react.md)) decides whether something changed by asking *"is this the same object as before?"*, so mutating in place makes the change invisible.

### 4. Side effects never run during rendering

A component function may be called many times, at any moment, even speculatively. So it must be **pure**: same inputs, same output, no I/O. Anything that talks to the outside world runs in an *event handler* (a tap) or in an *effect* (`useEffect`), which is React's name for "run this after the screen has been drawn".

### 5. Explicit beats implicit

Neither Go nor React has a dependency-injection container, decorators that wire things up, or exceptions that jump over stack frames. Dependencies are passed in as arguments, errors are returned as values, and effect dependencies are listed in an array. It feels verbose for a week and then it feels honest.

---

## 2. Angular → React → React Native

### 2.1 Components and templates

| Angular | React / React Native | In this repo |
|---|---|---|
| `@Component({ selector, template, styles })` on a class | A **function** that returns JSX. No decorator, no selector, no separate template file | Every file in `app/src/components/` |
| `{{ quote.text }}` | `{quote.text}` inside JSX | `history-card.tsx` |
| `[disabled]="empty"` | `disabled={empty}` | `notes-list-view.tsx` |
| `(click)="open()"` | `onPress={open}` (touch, not click) | `history-card.tsx` |
| `*ngIf="author"` | `{author && <Text>…</Text>}` or a ternary | `quote-backdrop.tsx` |
| `*ngFor="let n of notes; trackBy: id"` | `notes.map(n => <Row key={n.id} …/>)`, or for long lists a **`FlatList`** with `keyExtractor` | `notes-list-view.tsx` |
| `@Input() quote` | A **prop**: `function Card({ quote })` | everywhere |
| `@Output() opened = new EventEmitter()` | A **callback prop**: `onOpen: () => void` | `onOpen` in `history-browser.tsx` |
| `<ng-content>` | `props.children` | `ThemedText`, `ContentColumn` |
| `[ngClass]="{ active: a }"` / `[ngStyle]` | A **style array**: `style={[styles.card, a && styles.active]}` | `history-card.tsx` |
| `#ref` + `@ViewChild` | `useRef()` | `history-browser.tsx` (`listRef`) |
| Pipe (`\| date`) | An ordinary function: `formatPublishedOn(date)` | `lib/format-date.ts` |
| Structural/attribute directive | A component, or a custom **hook** if it has no UI | `hooks/` |
| `<router-outlet>` | A layout file that renders `<Stack/>` or `<Tabs/>` | `app/_layout.tsx` |

### 2.2 State, data and reactivity

| Angular | React | In this repo |
|---|---|---|
| A field on the component class | `const [value, setValue] = useState(initial)` | `notes-panel.tsx` (`draft`) |
| `signal()` / `computed()` | `useState` and **a plain expression** in the function body (it is recomputed every render) | `use-is-wide.ts` |
| `effect()` / `ngOnInit` doing a fetch | `useEffect(() => {…}, [deps])` | `use-today-quote.ts` |
| `ngOnDestroy` | The function returned *from* the effect (cleanup) | `notes-panel.tsx` |
| `ngOnChanges` | The effect's dependency array: it re-runs when a listed value changes | `notes-panel.tsx` |
| `BehaviorSubject` in a service + `async` pipe | An external store with `subscribe` + **`useSyncExternalStore`** | `use-note.ts`, `notes-repository.ts` |
| `HttpClient.get<T>()` returning an Observable | `fetch()` returning a Promise, wrapped in a hook that holds `{ status, data }` state | `lib/api-client.ts`, `use-today-quote.ts` |
| `OnPush` change detection | Automatic: the **React Compiler** (enabled in `app.json`) memoises components for you | `app.json` → `experiments.reactCompiler` |
| `ChangeDetectorRef.markForCheck()` | Not needed; calling a state setter *is* the notification | |

### 2.3 Services, DI and modules

| Angular | React / this app | In this repo |
|---|---|---|
| `@Injectable() class NotesService` | A **factory function** returning an object: `createNotesRepository(...)` | `lib/notes/notes-repository.ts` |
| Constructor injection | Arguments to the factory: `createNotesRepository({ store, now })` | same file |
| Provider tree / `providedIn: 'root'` | **React Context**: `<NotesProvider repository={…}>` and `useContext` | `lib/notes/notes-context.tsx` |
| `inject(NotesService)` | `useNotesRepository()` (a hook that reads the context) | `lib/notes/notes-context.tsx` |
| `InjectionToken` + interface | A TypeScript **type** (`FileOps`, `BackupDeps`) that you pass in | `notes-file-store.ts`, `notes-backup.ts` |
| Test double via `TestBed` providers | Pass a fake in: `createNotesFileStore(createMemoryFileOps())` | `test-utils/` |
| `NgModule` | An ES module (a file). `export` what you share | all |
| `environment.ts` | `process.env.EXPO_PUBLIC_API_BASE_URL`, replaced **at build time** | `lib/api-client.ts` |

### 2.4 Routing

| Angular Router | expo-router | In this repo |
|---|---|---|
| A `Routes` array in a module | **Files**. `src/app/quote/[id].tsx` *is* the route `/quote/:id` | `app/src/app/` |
| `routerLink`, `router.navigate([...])` | `router.push({ pathname, params })` or `<Link>` | `history/index.tsx` |
| `ActivatedRoute.snapshot.paramMap` | `useLocalSearchParams()` | `quote/[id].tsx` |
| Guards, resolvers | Logic in a layout file, redirects, or in the screen | `quote/[id].tsx` (the "not found" branch) |
| Child routes + `<router-outlet>` | Nested folders with `_layout.tsx` | `(tabs)/_layout.tsx` |
| Tabs via Angular Material | `NativeTabs` (real iOS/Android tab bars) | `components/app-tabs.tsx` |

### 2.5 Styling

| Angular | React Native | Gotcha |
|---|---|---|
| Component CSS, `ViewEncapsulation` | `StyleSheet.create({...})` objects in the same file | No cascade, no selectors, no inheritance (except text styles *within* `<Text>`) |
| `display: flex; flex-direction: row` is opt-in | **Flexbox is the only layout system, and `column` is the default** | `flexDirection: 'row'` appears constantly |
| `px`, `rem`, `%` | Unitless **density-independent points**; `'100%'` strings for percentages | `padding: 16` means 16 points |
| `:hover`, media queries | None. You read the window size with `useWindowDimensions()` and branch in code | `use-is-wide.ts` |
| `position: absolute` | `position: 'absolute'`; and `StyleSheet.absoluteFill` as shorthand | `quote-backdrop.tsx` |

### 2.6 Testing and tooling

| Angular | This app | Command |
|---|---|---|
| `ng test` (Karma/Jasmine or Jest) | **Jest** with the `jest-expo` preset | `CI=1 ./node_modules/.bin/jest --no-watchman` |
| `TestBed.createComponent` + `fixture.debugElement.query` | **React Native Testing Library**: `render`, `screen.getByText`, `fireEvent.press` | any `*.test.tsx` |
| `HttpTestingController` | Replace `global.fetch` with `jest.fn()` | `use-quote-history.test.ts` |
| `fakeAsync` / `tick` | `jest.useFakeTimers()` + `advanceTimersByTimeAsync` | `notes-repository.test.ts` |
| `ng serve` | `npx expo start` (the **Metro** bundler) | |
| `ng build` | `eas build` (cloud), `expo run:ios` (local), `expo export --platform web` | |
| `ng lint` | `expo lint` | |
| `tsc` strictness in `tsconfig.json` | `"strict": true` in `app/tsconfig.json`; check with `tsc --noEmit` | |

---

## 3. A worked example, side by side

The same small piece of UI, written the way you would write it in Angular and the way this app writes it.

*Illustration, not from the repo:*

```ts
// Angular
@Component({
  selector: 'app-quote-card',
  standalone: true,
  imports: [NgIf, DatePipe],
  template: `
    <button class="card" [class.highlighted]="highlighted" (click)="opened.emit(item.id)">
      <span class="date">{{ item.publishedOn | date: 'longDate' }}</span>
      <p class="excerpt">{{ item.text }}</p>
      <em *ngIf="item.author">— {{ item.author }}</em>
    </button>
  `,
})
export class QuoteCardComponent {
  @Input({ required: true }) item!: HistoryItem;
  @Input() highlighted = false;
  @Output() opened = new EventEmitter<number>();
}
```

And the real one from the repository:

**`app/src/components/history-card.tsx`** the signature and the tappable card

```tsx
export function HistoryCard({ item, imageUrl, highlighted, entranceDelay, onPress }: HistoryCardProps) {
  return (
// ...
      <Pressable
        testID={`history-card-${item.id}`}
        onPress={onPress}
        style={[styles.card, highlighted && styles.cardHighlighted]}>
// ...
        <View style={styles.textColumn}>
          <ThemedText style={styles.date}>{formatPublishedOn(item.published_on)}</ThemedText>
// ...
          {item.author && <ThemedText style={styles.author}>— {item.author}</ThemedText>}
        </View>
      </Pressable>
```

Line by line against the Angular version:

| React Native line | Angular equivalent |
|---|---|
| `export function HistoryCard({ item, … }: HistoryCardProps)` | The class, with each `@Input()` / `@Output()` becoming a destructured **prop**. `HistoryCardProps` is a TypeScript type listing them |
| `onPress={onPress}` | `(click)="opened.emit(item.id)"`. The parent decides what "pressed" means by passing a function |
| `style={[styles.card, highlighted && styles.cardHighlighted]}` | `class="card" [class.highlighted]="highlighted"`. `false` in a style array is ignored |
| `{formatPublishedOn(item.published_on)}` | `{{ item.publishedOn \| date }}`, but the "pipe" is just a function. Angular's `DatePipe` throws on a value it cannot read as a date, and so did this function until it learned to hand such text back unchanged: an error thrown while rendering one list row takes the whole screen down |
| `{item.author && <ThemedText…>}` | `*ngIf="item.author"` |
| `testID` | A test hook (`data-testid` in the web world) |

> [!NOTE]
> Notice what is **missing**: no module declaration, no selector, no template file, no CSS file, no lifecycle hooks, no change detection settings. A component here is a function and a `StyleSheet` at the bottom of the same file.

---

## 4. C# → Go

### 4.1 Project, code and types

| C# / .NET | Go | In this repo |
|---|---|---|
| Solution + `.csproj` | A **module**: `go.mod` at the root | `api/go.mod` |
| NuGet + `packages.lock.json` | Go modules + `go.sum` (hashes) | `api/go.sum` |
| Assembly / namespace | A **package** = one directory. Every file in it declares `package name` | `internal/httpapi` |
| `Program.cs` / `static void Main` | `package main` with `func main()` | `cmd/server/main.go` |
| `class` with fields and methods inside | `struct` for the data; **methods are declared outside**: `func (h *handler) handleToday(…)` | `httpapi/handlers.go` |
| Constructor | A normal function by convention named `NewX`, or a struct literal `&handler{store: s}` | `httpapi.NewServer` |
| `interface IQuoteStore` implemented with `: IQuoteStore` | An **interface is satisfied implicitly** by having the methods. No `implements` keyword | `QuoteStore` in `httpapi/server.go` |
| Interface defined next to the implementation | Interface usually defined **by the consumer** (where it is used) | `httpapi` defines it; `store` just happens to satisfy it |
| `public` / `private` / `internal` | **Capital first letter = exported**; lowercase = private to the package; a folder named `internal/` is private to the module | `Store` vs `scanQuote` |
| Inheritance | None. Composition and (rarely) struct embedding | |
| `enum` | There is no enum keyword: named constants (`const defaultHistoryLimit = 20`) and typed strings | `httpapi/handlers.go` |
| Properties `{ get; set; }` | Plain exported fields | `quote.Quote{ID, Text, …}` |

### 4.2 Errors, null and cleanup

| C# | Go | In this repo |
|---|---|---|
| `throw` / `try` / `catch` | Functions **return an `error`** as the last value; callers check `if err != nil` | everywhere |
| Exception types | A sentinel value compared with `errors.Is(err, quote.ErrNotFound)` | `handlers.go` |
| Wrapping an inner exception | `fmt.Errorf("open database: %w", err)` | `store/sqlite.go` |
| `using (var x = …)` / `IDisposable` | `defer x.Close()`: runs when the function returns | `defer rows.Close()` |
| `null`, `string?` | `nil` for pointers, maps, slices, interfaces; **`*string`** for "maybe a string"; `sql.NullString` at the database edge | `quote.Quote.Author *string` |
| Default value of a field | **Zero value**: `0`, `""`, `false`, `nil`. There is no uninitialised memory | |
| Value types vs reference types | Everything is a value *unless you use a pointer* (`*T`, `&x`) | `&handler{…}` |

### 4.3 Collections, async and plumbing

| C# | Go | In this repo |
|---|---|---|
| `List<T>` | slice `[]T`, grown with `append` | `items := make([]quote.Quote, 0, limit)` |
| `Dictionary<K,V>` | `map[K]V`; missing key gives the zero value; `v, ok := m[k]` | |
| `foreach`, LINQ | `for … range`; no LINQ: you write the loop | `handleHistory` |
| `async` / `await` / `Task<T>` | **No async keyword.** Calls block; the runtime runs each request in its own *goroutine* | `net/http` does this for you |
| `CancellationToken` | `context.Context`, passed as the first argument | `TodayQuote(ctx context.Context)` |
| DI container (`AddScoped…`) | **Manual wiring** in `main` | `main.go` |
| `app.Use(...)` middleware | A function `func(http.Handler) http.Handler` | `withCORS` |
| Controllers / minimal API `MapGet` | `mux.HandleFunc("GET /path", handler)` | `httpapi/server.go` |
| `[JsonPropertyName("image_url")]`, `[JsonIgnore(Condition = WhenWritingNull)]` | Struct **tags**: `` `json:"image_url,omitempty"` `` | `httpapi/dto.go` |
| EF Core / Dapper | `database/sql` and SQL strings | `store/sqlite.go` |
| EF migrations | **goose**: numbered `.sql` files | `store/migrations/` |
| `appsettings.json`, `IConfiguration` | `os.Getenv` | `cmd/server/main.go` |
| `ILogger<T>` | the standard `log` package | `log.Printf` |
| xUnit `[Fact]`, `[Theory]` | `func TestX(t *testing.T)`; a *table-driven* loop for theories | `*_test.go` |
| Moq / NSubstitute | A small hand-written fake struct that satisfies the interface | `fakeStore` in `handlers_test.go` |
| `dotnet build / test / run` | `go build ./... / go test ./... / go run` | |
| StyleCop, `.editorconfig` | `gofmt`: one format, no options | |

---

## 5. TypeScript, if your C# is stronger than your JavaScript

You know TypeScript from Angular, but if you leaned on C# habits, these are the places they mislead you.

| Habit from C# | What TypeScript does | Why it matters here |
|---|---|---|
| Types exist at runtime; a cast fails loudly | **Types are erased.** `(await res.json()) as TodayQuote` checks nothing | `parseDocument` in the notes engine validates untrusted JSON *by hand* for exactly this reason |
| Nominal typing: two classes with the same members are different types | **Structural typing**: anything with the right shape fits | `FileOps` is satisfied by the Expo adapter *and* the in-memory test double without either naming it |
| One `null` | Both `null` and `undefined` exist. `author?: string` can be *absent*, `string \| null` can be *present but null* | The Go API **omits** `author` when it is null, so the app writes `quote.author ?? null` |
| Exhaustive `switch` over an enum or pattern matching on a hierarchy | **Discriminated unions**: `{ status: 'loading' } \| { status: 'success'; quote }` | `useTodayQuote`'s state, `ParseResult`, `ImportOutcome` |
| Class instances with behaviour | Plain objects and **functions** that take them | The notes engine has no classes |
| Mutating a `List<T>` | Copy: `[...items, x]`, `items.filter(...)`, `{ ...obj, a: 1 }` | `upsertNote`, `removeNote` |
| `==` is value equality for strings | `===` compares primitives by value and objects **by reference**; `==` coerces. Use `===` | `next === document` in the repository means "nothing changed" |
| `int`, `decimal`, `long` | One `number` (a 64-bit float) | Dates are strings or `Date.parse()` milliseconds |
| `Task<T>` can run on another thread | `Promise<T>`; **one thread**, an event loop. No locks, but a long loop freezes the UI | |
| `using System;` brings names in | `import { x } from './y'` is explicit; `import type` is erased | |

### The three operators you will see on every page

```ts
// Optional chaining: stop and give undefined if the left side is null/undefined
const author = note?.quote.author;

// Nullish coalescing: use the right side only for null/undefined (not for '' or 0)
const label = quote.author ?? 'Unknown';

// Spread: copy an object or array, then override or append
const edited = { ...note, text: 'new', updatedAt: stamp };
const more = [...items, extra];
```

---

## 6. Same word, different meaning

| Word | Angular / C# | React / Go / this repo |
|---|---|---|
| **service** | An injectable class | "The API service" is a running process; there is no service class in the app |
| **provider** | A DI registration | A **React Context Provider**: a component that makes a value available to everything beneath it |
| **context** | `HttpContext`, `DbContext` | React **Context** (UI tree) and Go **`context.Context`** (request lifetime and cancellation). Unrelated |
| **module** | `NgModule`, a .NET module | An ES module (a file), a Go module (`go.mod`), an Expo "native module" |
| **package** | NuGet package | An npm package, **and** a Go package (a directory) |
| **hook** | Lifecycle hook (`ngOnInit`) | A React **hook**: a function whose name starts with `use` and that may call other hooks |
| **state** | Component fields | `useState` values; also "the state machine" of a data hook |
| **store** | NgRx store | The notes repository is an external store; the **file store** is the disk adapter. Different layers |
| **stack** | Call stack | The navigation **Stack** (screens pushed on top of each other), the **PR stack**, the **tech stack** |
| **native** | .NET "native AOT" | Real platform UI (iOS/Android); a "native module" is platform code; **NativeTabs** are the OS tab bars |
| **handler** | Event handler | A Go HTTP handler: a function `(w, r)` that answers one request |
| **repository** | A DDD/EF abstraction over a database | Here it sits over a **JSON file**, not a database |

---

## 7. Where to find what, by concept

| If you want to see… | Open | Chapter |
|---|---|---|
| How a Go program starts | `api/cmd/server/main.go` | [2](02-go-for-csharp-developers.md), [3](03-api-architecture.md) |
| How routes are declared in Go | `api/internal/httpapi/server.go` | [5](05-api-http.md) |
| How a SQL migration looks | `api/internal/store/migrations/0002_quote_uuid.sql` | [4](04-api-database.md) |
| How a screen is declared | `app/src/app/(tabs)/index.tsx` | [9](09-routing.md) |
| How data is fetched in a hook | `app/src/hooks/use-today-quote.ts` | [11](11-fetching-data.md) |
| How "DI" is done | `app/src/lib/notes/notes-context.tsx` and `app/src/lib/notes/index.ts` | [14](14-notes-repository-and-react.md) |
| How a component reads an external store | `app/src/hooks/use-note.ts` | [14](14-notes-repository-and-react.md) |
| How layout adapts to width | `app/src/hooks/use-is-wide.ts`, `components/split-view.tsx` | [16](16-ui-building-blocks.md) |

---

## Recap

- React is *functions that return UI*, re-run on change; Go is *explicit and boring on purpose*.
- Replace `@Input/@Output` with props and callbacks, DI with factories and Context, RxJS with hooks and `useSyncExternalStore`.
- Replace exceptions with returned errors, classes with structs and functions, LINQ with loops.
- TypeScript types are erased: validate data from outside by hand.

## Check yourself

<details>
<summary>1. Where would the Angular concept <code>@Output() opened = new EventEmitter&lt;number&gt;()</code> live in this app?</summary>

As a callback prop, such as `onOpen: (item: HistoryItem) => void` on `HistoryBrowser`. The child calls `onOpen(item)`; the parent supplied the function.
</details>

<details>
<summary>2. A Go function returns <code>(quote.Quote, error)</code>. What is the C# equivalent of how a caller handles the failure?</summary>

A `try/catch` around the call, except that the "catch" is the next line: `if err != nil { … }`. There are no exceptions to catch; forgetting the check silently continues with a zero-value quote, which is why every call in this API is followed by one.
</details>

<details>
<summary>3. Why does <code>upsertNote</code> return the <em>same object</em> when nothing changed?</summary>

React and `useSyncExternalStore` compare snapshots by reference. Returning the identical object tells them "nothing to do", which avoids needless re-renders and lets the repository skip saving.
</details>

<details>
<summary>4. What is the difference between a React Context and a Go <code>context.Context</code>?</summary>

A React Context carries values down the component tree (like a scoped DI container). A Go `context.Context` carries a request's deadline and cancellation signal through function calls. They share a word and nothing else.
</details>

---

**Next:** [Chapter 02 · Go for C# developers](02-go-for-csharp-developers.md)
