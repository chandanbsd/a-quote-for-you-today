# 11 · Fetching data

> One `fetch` wrapper, two hooks, and the small state machines that turn "a request in flight" into screens you can draw.

| | |
|---|---|
| **You will learn** | How the app finds the API · the typed fetch helper · why types are not validation · the loading/success/error state machine · refreshing without losing what is on screen · fetching again by itself when the UTC day changes · cursor pagination from the client side · laying a fresh page over a loaded list · the stale-response race and its guard · what the data layer does *not* do |
| **You should already know** | Chapters [5](05-api-http.md), [7](07-react-for-angular-developers.md) and [10](10-app-architecture.md) |
| **Reading time** | about 35 minutes |
| **Code touched** | `app/src/lib/api-client.ts`, `app/src/types/quote.ts`, `app/src/types/refresh.ts`, `app/src/lib/merge-history.ts`, `app/src/lib/utc-day.ts`, `app/src/hooks/use-today-quote.ts`, `app/src/hooks/use-quote-history.ts`, `app/src/hooks/use-refresh-on-new-day.ts`, `app/src/app/(tabs)/index.tsx` |

---

## 1. The API client

All network access goes through one 18-line file.

**`app/src/lib/api-client.ts`**

```ts
const DEFAULT_API_BASE_URL = 'http://localhost:8080';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL;

export class ApiError extends Error {}

export async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);
  if (!response.ok) {
    throw new ApiError(`Request to ${path} failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

export function resolveImageUrl(path: string | null): string | null {
  if (!path) return null;
  return `${API_BASE_URL}${path}`;
}
```

### 1.1 The base URL is decided at build time

`process.env.EXPO_PUBLIC_API_BASE_URL` looks like a Node environment read, but it is **not read at runtime**. When Metro bundles the app, it **replaces** the expression with the literal string from your environment. After that there is no `process.env` on the phone.

| Where the value comes from | When |
|---|---|
| `app/.env.local` (copied from `.env.example`) | Local development: `http://localhost:8080` |
| `eas.json` → `build.preview.env` and `build.production.env` | Cloud builds: `https://my-quote-for-you-today.bsdc.dev` |
| The `DEFAULT_API_BASE_URL` constant | If nothing is set |

Consequences:

- **Changing `.env.local` needs a Metro restart** (the value is baked into the bundle).
- **Only variables prefixed `EXPO_PUBLIC_` are exposed**, on purpose: anything else would be a secret that cannot be kept in an app binary. *Never put a secret in an `EXPO_PUBLIC_` variable.*
- From a simulator, `localhost` is your Mac. From an **Android emulator** it is the emulator itself, so use `10.0.2.2`; from a **physical device** use your computer's LAN IP (`app/.env.example` says so).

> **Coming from Angular:** this is `environment.ts` / `fileReplacements`, with the replacement done by the bundler. Angular bakes values at build time too; the surprise is only the `process.env` spelling.

### 1.2 `fetchJson<T>`

| Piece | Meaning |
|---|---|
| `async function … Promise<T>` | Exactly C#'s `async Task<T>`: `await` pauses the function, not the thread |
| `<T>` | A **generic**: the caller says what shape it expects: `fetchJson<TodayQuote>(…)` |
| `fetch(url)` | The standard `fetch`, provided by React Native; the same API as a browser |
| `response.ok` | `true` for status 200 to 299. **`fetch` does not throw on 404 or 500**: only on network failure |
| `throw new ApiError(…)` | Turns a non-2xx status into a rejection so callers have one failure path |
| `as T` | A **type assertion**. See below |

### 1.3 `as T` is a promise, not a check

```ts
return (await response.json()) as T;
```

`response.json()` returns `any`. `as T` tells the compiler "trust me" and then **erases itself**: at runtime nothing verifies that the data has the shape of `T`. If the server sent `{"id": "oops"}` the app would carry on with a string where a `number` is declared.

That is a reasonable trade for data from *your own* API, whose shape is under your control. Compare it with the notes engine (chapter [12](12-notes-core.md)), where the data comes from a **file a user picked**: there, every field is validated by hand. The rule of thumb: *assert for data you control, validate for data you do not.*

### 1.4 `resolveImageUrl`

The API sends a **path** (`/api/v1/quote/3/image`), because it does not know its own public hostname (chapter [5](05-api-http.md)). The app prepends its base URL:

| `path` | Result |
|---|---|
| `null` or `undefined` or `''` | `null` (no image; the UI shows the text-only layout) |
| `/api/v1/quote/3/image` | `https://my-quote-for-you-today.bsdc.dev/api/v1/quote/3/image` |

The returned absolute URL is handed to `expo-image`, which downloads and caches it.

---

## 2. The shapes on the wire

**`app/src/types/quote.ts`**

```ts
export type TodayQuote = {
  id: number;
  /** Absent when the API predates quote uuids. */
  uuid?: string;
  text: string;
  author: string | null;
  image_url: string | null;
  /** The owner's hand-written tags, lower case. Absent when the API predates themes; `[]` when a quote has none. */
  themes?: string[];
};

export type HistoryItem = {
  id: number;
  /** Absent when the API predates quote uuids. */
  uuid?: string;
  text: string;
  author: string | null;
  image_url: string | null;
  published_on: string;
  /** The owner's hand-written tags, lower case. Absent when the API predates themes; `[]` when a quote has none. */
  themes?: string[];
};

export type HistoryPage = {
  items: HistoryItem[];
  next_cursor: string | null;
};
```

These mirror the Go DTOs from chapter [5](05-api-http.md), and the field names are `snake_case` because they are **the JSON's names** (the app does not rename them on the way in).

| JSON key (Go DTO) | TypeScript | What actually arrives |
|---|---|---|
| `id` | `number` | always |
| `uuid` | `uuid?: string` | always, from the current API. Optional so an **older deployed API** (before migration `0002`) does not break the app, and so the notes UI can switch itself off |
| `text` | `string` | always |
| `author` | `string \| null` | **key absent** when there is no author (Go's `omitempty`) |
| `image_url` | `string \| null` | **key absent** when there is no picture |
| `published_on` | `string` | always, in history items |
| `themes` | `themes?: string[]` | always, from an API with migration `0004`, and `[]` when the owner has tagged nothing. Optional so an **older deployed API** does not break the app; chapter [4](04-api-database.md) has the table behind it |
| `next_cursor` | `string \| null` | always present; `null` means last page |

> [!NOTE]
> The types say `string | null`, but for `author` and `image_url` the key is *missing*, which in JavaScript reads as `undefined`. The code copes: `quote.author ?? null` turns `undefined` into `null`, and `resolveImageUrl` tests `!path`, which is true for both. A more precise declaration would be `author?: string`. It is a small gap between the type and reality, and a good example of why `??` is everywhere.

---

## 3. Today: a three-state machine

Chapter [7](07-react-for-angular-developers.md) walked through this hook line by line. Here is its *shape*:

**`app/src/hooks/use-today-quote.ts`**

```ts
export type TodayQuoteState =
  | { status: 'loading'; quote: null }
  | { status: 'success'; quote: TodayQuote }
  | { status: 'error'; quote: null };
```

```mermaid
stateDiagram-v2
  [*] --> loading: screen mounts
  loading --> success: 200 OK
  loading --> error: network failure<br/>or non-2xx
  error --> loading: user taps "Try again"
  success --> [*]
```

The route is thin: it calls the hook, lets the desktop window's keyboard shortcut refresh it while it is the screen in front (chapter [27](27-the-desktop-shell.md)), and hands the result to a component.

**`app/src/app/(tabs)/index.tsx`**

```tsx
export default function TodayScreen() {
  const today = useTodayQuote();
  // Every tab stays mounted behind the one shown, so the shortcut must go to this
  // screen only while it is the one in front.
  const focused = useIsFocused();
  useRefreshShortcut(today.refresh, focused);

  return <TodayView {...today} />;
}
```

`{...today}` passes every field of the hook's result (`status`, `quote`, `refreshStatus`, `retry`, `refresh`) as a prop of the same name. The component, which takes plain props and calls no hook, is a plain `switch` on `status`:

**`app/src/components/today-view.tsx`**

```tsx
export function TodayView({ status, quote, refreshStatus, retry, refresh }: TodayViewProps) {
  if (status === 'success') {
    return (
      <View style={styles.fill}>
        <QuoteDetail
          // A new day's quote starts at the top with its own note, not where the last one was left.
          key={quote.id}
          text={quote.text}
          author={quote.author ?? null}
          imageUrl={resolveImageUrl(quote.image_url)}
          uuid={quote.uuid}
          // The Today endpoint returns no date.
          publishedOn={null}
          refreshing={refreshStatus === 'refreshing'}
          onRefresh={refresh}
        />
        {pullToRefreshAvailable() ? (
          refreshStatus === 'failed' && <RefreshFailedNotice onRetry={refresh} />
        ) : (
          // The web has no pull to refresh, so a button does it and shows a failure itself.
          <RefreshButton status={refreshStatus} onRefresh={refresh} />
        )}
      </View>
    );
  }
```

**`app/src/components/today-view.tsx`**

```tsx
  return (
    <View style={styles.centered}>
      {status === 'loading' && <ActivityIndicator color={Manuscript.gold} size="large" />}
      {status === 'error' && (
        <View style={styles.errorContent}>
          <ThemedText style={styles.errorText}>The day&apos;s wisdom is taking a moment to arrive.</ThemedText>
          <Pressable onPress={retry}>
            <ThemedText style={styles.retryText}>Try again.</ThemedText>
          </Pressable>
        </View>
      )}
    </View>
  );
```

Two details:

- **`publishedOn={null}`**: the Today endpoint has no date field (it is "today"), so the note snapshot stores `null`. The comment in the code records that this is deliberate.
- **The error text is a sentence, not a status code.** The user gets a friendly message and a retry link; the cause is in neither place (the app does not even log it).

### 3.1 Refreshing without losing the quote

`load` is for the first time: it empties the screen (`quote: null`) and shows the spinner. Asking again *while a quote is on screen* needs the opposite: leave the quote where it is, and swap it only when the new answer arrives. That is `refresh`:

**`app/src/hooks/use-today-quote.ts`**

```ts
  const refresh = useCallback(() => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    // ...
    setRefreshStatus('refreshing');
    fetchJson<TodayQuote>('/api/v1/quote/today')
      .then((quote) => {
        setState({ status: 'success', quote });
        // ...
        setRefreshStatus('idle');
      })
      .catch(() => setRefreshStatus('failed'))
      .finally(() => {
        refreshInFlight.current = false;
      });
  }, []);
```

The two `// ...` lines hide the two lines that record *which day* the quote is from. Section 3.2 puts them back.

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> refreshing: refresh()
  refreshing --> idle: the new quote arrives
  refreshing --> failed: network failure<br/>or non-2xx
  failed --> refreshing: refresh() again
```

Three choices to notice:

| Choice | Why |
|---|---|
| `refreshStatus` is a **second piece of state** (`'idle'`, `'refreshing'` or `'failed'`, the `RefreshStatus` type in `app/src/types/refresh.ts`), not a fourth variant of `TodayQuoteState` | The quote has to stay in `state` while it refreshes. A screen reads `status` for *what to show* and `refreshStatus` for *whether it is being brought up to date* |
| A failure sets `'failed'` and leaves `state` alone | The reader keeps the quote they had. Only a failed *first* load shows the error screen; a failed refresh is a small notice on top of a working screen |
| `refreshInFlight` is a **ref** | The guard `if (refreshInFlight.current) return` has to answer *now*. A state value still says "idle" until React re-renders, and a double tap or a held-down key can call `refresh` twice before that |

`.finally` is the third of a promise's three handlers (`then`, `catch`, `finally`) and runs whichever way the request ended; it is where the guard is released.

> **Coming from C#:** `.then` / `.catch` / `.finally` are the `try` / `catch` / `finally` of a promise.
>
> **Coming from Angular:** in RxJS you would write `refresh$.pipe(exhaustMap(() => http.get(url)))`. `exhaustMap` ignores new triggers while the inner request is running, which is what the ref guard does by hand.

`load` gained one line, `setRefreshStatus('idle')`, so that a fresh load forgets an older failure: without it, an error screen whose "Try again." worked would open on a new quote with "couldn't refresh" still attached. A test pins that case (`forgets an earlier failed refresh when retry() loads the quote again`).

On Today, `TodayView` (shown above) passes `refresh` to the scroll view's pull-to-refresh and to a notice that appears when a refresh failed (chapter [17](17-the-quote-screen.md), section 3.5); on the web, which cannot pull, a button does both jobs (chapter [16](16-ui-building-blocks.md), section 10). It also gives the quote screen `key={quote.id}`, so a new day's quote opens at the top with its own note, while the same quote coming back changes nothing.

### 3.2 Fetching again when the day changes

The API's "today" is the **UTC date** (chapter [5](05-api-http.md)): at 00:00 UTC the server starts handing out the next quote. The phone does not know that. The Today screen stays mounted while the app waits in the background, so without help a reader who opens the app the next morning sees yesterday's quote until they pull down or relaunch.

One fix is wrong: fetching **every time the app comes to the front**. The quote changes once a day, and a request each time the reader glances at another app costs battery and server time for nothing. So the hook remembers *which day* its quote is from, and asks again only when that day is no longer today. The memory is one more piece of state, next to `refreshStatus`:

**`app/src/hooks/use-today-quote.ts`**

```ts
  // The UTC day the quote on screen was asked for, or null while there is none. It is
  // the day the request went out on, not the day the answer came back on: a request
  // that crosses midnight may bring the old day's quote, and the next return to the
  // app should ask again.
  const [loadedOn, setLoadedOn] = useState<string | null>(null);
```

`load` and `refresh` each read the day when the request leaves, and store it when the answer arrives. This is `refresh` with the lines that section 3.1 skipped:

**`app/src/hooks/use-today-quote.ts`**

```ts
  const refresh = useCallback(() => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    const day = utcDay();
    setRefreshStatus('refreshing');
    fetchJson<TodayQuote>('/api/v1/quote/today')
      .then((quote) => {
        setState({ status: 'success', quote });
        setLoadedOn(day);
        setRefreshStatus('idle');
      })
```

A day is a plain string such as `'2026-10-16'`, and `utcDay()` writes it. It lives in `lib/` because three files use it and it needs no React:

**`app/src/lib/utc-day.ts`**

```ts
export function utcDay(now: Date = new Date()): string {
  // toISOString() always writes UTC, as `2026-10-16T00:01:00.000Z`; the date is its first ten characters.
  return now.toISOString().slice(0, 10);
}
```

The data hook then gives the day and `refresh` to a second, small hook, which listens for the app coming back:

**`app/src/hooks/use-today-quote.ts`**

```ts
  // The quote changes at 00:00 UTC. When the app comes back to the front on a later
  // day, fetch the new one; the old one stays on screen until it arrives.
  useRefreshOnNewDay(loadedOn, refresh);
```

**`app/src/hooks/use-refresh-on-new-day.ts`**

```ts
export function useRefreshOnNewDay(loadedOn: string | null, refresh: () => void) {
  // The newest values, read when the app comes back. Listening again each time they
  // change would work, but History's `refresh` changes whenever its list does.
  const latest = useRef({ loadedOn, refresh });
  useEffect(() => {
    latest.current = { loadedOn, refresh };
  });

  useEffect(() => {
    const refreshIfNewDay = () => {
      const { loadedOn, refresh } = latest.current;
      // A different day, not only a later one: a device clock set back should ask
      // the server too, which knows the real day.
      if (loadedOn !== null && loadedOn !== utcDay()) refresh();
    };

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshIfNewDay();
    });

    // On the web `AppState` is built on `visibilitychange`, and a window that stays
    // visible does not fire it: switching to another app and back sends only `blur` and
    // then `focus` (measured in a macOS WKWebView window). So the window's `focus` counts
    // as coming back too. A phone has no such events, so ask before listening.
    const hasWindowEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWindowEvents) window.addEventListener('focus', refreshIfNewDay);

    return () => {
      subscription.remove();
      if (hasWindowEvents) window.removeEventListener('focus', refreshIfNewDay);
    };
  }, []);
}
```

`AppState` is React Native's "is the app in front or not" API (the notepad uses it too, chapter [17](17-the-quote-screen.md)). Its `'change'` event hands the handler the new state: `'active'` when the app is in front. One reader's night looks like this:

```mermaid
sequenceDiagram
  participant R as Reader
  participant H as useTodayQuote
  participant S as Server

  Note over H: 23:50 UTC on the 15th<br/>loadedOn = 15th
  R->>H: switches to another app ('background')
  R->>H: comes back at 00:05 UTC on the 16th ('active')
  Note over H: 15th ≠ 16th
  H->>S: GET /api/v1/quote/today
  Note over H: the old quote stays on screen
  S-->>H: the 16th's quote
  Note over H: loadedOn = 16th
  R->>H: switches away and back at 00:20
  Note over H: 16th = 16th, so nothing is sent
```

Seven choices in those few lines, and each has a test that fails without it:

| Choice | Why |
|---|---|
| `loadedOn` is the day the request **left**, not the day the answer arrived | A request that crosses midnight can come back with the old day's quote. Recording the arrival day would mark that stale quote as fresh for the whole new day. Recording the departure day costs, at worst, one extra request |
| A failed refresh leaves `loadedOn` alone | The reader keeps the old quote, and the next return tries again, until one works. A phone that has just woken may not have its network back yet, so a first try can fail |
| `loadedOn !== null` | Nothing is loaded while the first request is out, or after it failed. The spinner and the "Try again." link already handle those |
| `!==`, not `<` | Any other day counts, so a device clock that was set back asks the server too. The server knows the real day |
| The newest `loadedOn` and `refresh` sit in a ref (`latest`) | `useQuoteHistory` makes a new `refresh` whenever its list changes. Reading the newest from a ref lets the hook listen once. `useRefreshShortcut` does the same (chapter [27](27-the-desktop-shell.md)) |
| It also listens to the window's `focus`, after asking whether the window has an event system | Where a window stays visible, `AppState` hears nothing when the reader comes back from another app. The question is "does this `window` have events?", not "is this the desktop?": a browser window whose focus moved benefits too, and a phone, which has none, skips it. A tab switch sends both signals, and the day check plus the in-flight guard turn the second into nothing: a test pins one request for the two |
| The hook is called inside `useTodayQuote`, not in the route | The shortcut is called from the route because it depends on which tab is in front. This depends on the age of the data, so it lives with the data. It also gets a test there: a route file cannot hold one, because Expo Router takes every file under `app/` for a screen |

**What "comes back to the front" means.**

| Where | `'active'` arrives when |
|---|---|
| iPhone, iPad, Android | The app returns from the home screen, another app or the lock screen. On iOS the Notification Center and the app switcher report `'inactive'` and then `'active'` again; the day check makes those harmless |
| The web, and the desktop window | React Native Web builds `AppState` on the browser's `visibilitychange` event: `'active'` when the tab or window becomes visible again after being hidden (another tab, a minimised window). A window that stays visible while the reader is in another app is not hidden, so `AppState` says nothing. The hook listens to the window's `focus` as well, and it fires on that return (chapter [27](27-the-desktop-shell.md), section 5, has the measurements) |

**How it is tested.** The test needs two things from outside: the clock and the listener. Fake timers also fake `Date`, so `jest.setSystemTime(...)` sets the clock. React Native's Jest setup replaces `AppState` with a mock, so the test reads back what the hook gave to `addEventListener` and calls the handler itself:

**`app/src/hooks/use-refresh-on-new-day.test.ts`**

```ts
/** The 'change' handler the hook gave to AppState, and the subscription AppState handed back. */
function registered() {
  const index = addListener.mock.calls.findIndex(([event]) => event === 'change');
  expect(index).toBeGreaterThanOrEqual(0);
  return {
    handler: addListener.mock.calls[index][1] as (state: AppStateStatus) => void,
    subscription: addListener.mock.results[index].value as { remove: jest.Mock },
  };
}
```

Every "does nothing" test calls `registered()` too. Without that, a test that expects nothing to happen would pass for a hook that never listens at all.

> **Coming from Angular:** it is `fromEvent(document, 'visibilitychange')` piped through two `filter`s (visible, and a different day) into `refresh`.
>
> **Coming from C#:** in .NET MAUI this is the window's `Resumed` event. The day check is the part you add yourself: a resume event says the app came back, never whether its data is old.

### 3.3 What the hook does *not* do

| Behaviour | Status |
|---|---|
| Refetch on request | **Yes.** `refresh()` (section 3.1) |
| Refetch when the app returns to the foreground | **Only when the UTC day has changed.** Section 3.2: coming back on the day the quote was fetched on does nothing |
| Refetch at midnight while the app stays in front | **No.** Nothing reports the change, so a window left on screen across 00:00 UTC keeps yesterday's quote until the app is left and returned to, or `refresh()` is called |
| Time out a slow request | **No.** It relies on the platform's network timeout |
| Cancel a request when the screen unmounts | **No** `AbortController`; the late result is simply ignored by the unmounted state |
| Cache between launches | **No.** Every launch fetches |

> [!NOTE]
> These are not bugs in a product this small, but know them. The one a reader could notice is the third: a desktop window left open across a date change still shows the old quote until something brings the app back to the front. A timer would close it (exercise C2 in chapter [24](24-exercises.md)).

---

## 4. History: pagination from the client side

This hook is the most intricate code in the data layer, because *paging with a cursor while the user can also retry* is genuinely tricky.

### 4.1 The state

**`app/src/hooks/use-quote-history.ts`**

```ts
const PAGE_SIZE = 20;

type HistoryState = {
  status: 'loading' | 'success' | 'error';
  items: HistoryItem[];
  nextCursor: string | null;
  isLoadingMore: boolean;
  loadMoreError: boolean;
};

const INITIAL_STATE: HistoryState = {
  status: 'loading',
  items: [],
  nextCursor: null,
  isLoadingMore: false,
  loadMoreError: false,
};
```

Two *levels* of status: `status` describes the **first page** (the whole screen is loading, failed, or showing data), while `isLoadingMore` and `loadMoreError` describe the **next pages** (a small spinner or "tap to retry" row at the list's edge, with the existing items still visible).

### 4.2 Building the URL

**`app/src/hooks/use-quote-history.ts`**

```ts
function historyPath(before: string | null): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) params.set('before', before);
  return `/api/v1/quotes/history?${params.toString()}`;
}
```

`URLSearchParams` builds and **escapes** the query string. The first page sends only `limit`; later pages add `before=<cursor>` (chapter [4](04-api-database.md)'s keyset pagination).

### 4.3 The first page, and a counter that outlives renders

**`app/src/hooks/use-quote-history.ts`**

```ts
  const generation = useRef(0);

  const loadFirstPage = useCallback(() => {
    const gen = ++generation.current;
    // ...
    setRefreshStatus('idle');
    // ...
    setState(INITIAL_STATE);
    fetchJson<HistoryPage>(historyPath(null))
      .then((page) => {
        if (generation.current !== gen) return;
        setState({
          status: 'success',
          items: page.items,
          nextCursor: page.next_cursor,
          isLoadingMore: false,
          loadMoreError: false,
        });
        // ...
      })
      .catch(() => {
        if (generation.current !== gen) return;
        setState({ ...INITIAL_STATE, status: 'error' });
      });
  }, []);
```

`setRefreshStatus('idle')` is there so that a reload forgets an older failed refresh (section 4.6). The `// ...` lines are about which day the list is from (section 4.7).

`generation` is a **ref**: a number that persists across renders and can be changed without causing one. Every time the first page is (re)loaded the counter goes up, and each request remembers the number it started under. When a response arrives it asks: *"am I still the latest?"* If not, it throws itself away.

### 4.4 The race it prevents

The problem it solves is real, and a test (`a loadMore in flight when retry() is called does not corrupt post-retry state`) pins it:

```mermaid
sequenceDiagram
  participant U as User
  participant H as useQuoteHistory
  participant N as Network

  Note over H: page 1 loaded, generation = 1
  U->>H: scrolls up, loadMore()
  H->>N: GET ...before=2026-09-04 (slow)<br/>remembers gen = 1
  U->>H: taps Retry, retry()
  Note over H: generation = 2, state reset
  H->>N: GET first page again (fast)
  N-->>H: first page (gen 2: accepted)
  N-->>H: the OLD page arrives (gen 1)
  Note over H: 1 ≠ 2, so it is IGNORED
```

Without the counter the late page-2 response would be appended after the fresh page 1, producing a list that is out of order or has duplicates. The comment in the source spells out the reasoning; it is worth reading in full.

### 4.5 Loading more

**`app/src/hooks/use-quote-history.ts`**

```ts
  const loadMore = useCallback(() => {
    const gen = generation.current;
    setState((current) => {
      if (current.status !== 'success' || current.isLoadingMore || !current.nextCursor) {
        return current;
      }
      const cursor = current.nextCursor;
      fetchJson<HistoryPage>(historyPath(cursor))
```

The guard `if (… || current.isLoadingMore || !current.nextCursor) return current` makes `loadMore` **idempotent**: calling it while a page is loading, or when there are no more pages, does nothing (a test pins the no-more-pages case).

Appending the result is done with the *updater* form (chapter [7](07-react-for-angular-developers.md)):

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

> [!WARNING]
> **The least idiomatic code in the app.** `loadMore` starts the network request *inside* the `setState` updater function. React's documentation asks updaters to be **pure** (no side effects), because React may call them more than once; in **Strict Mode** (which this app does not enable) it does so deliberately, and here that would start two requests and append the same page twice. The `generation` guard does not help in that case, because both requests share one generation.
>
> It works today, and it is covered by tests, which is exactly why it is worth understanding rather than copying. The conventional shape reads the current state through a **ref** or from the render scope, decides *outside* the updater, performs the fetch in the handler, and uses the updater only to combine results.

### 4.6 Refreshing the list

Today's `refresh` swaps one quote for another. For History the equivalent has to keep something else: the **older pages the reader has already scrolled through**. Fetching the first page again and replacing the list with it would throw those away, so `refresh` lays the fresh first page **over** the list:

**`app/src/hooks/use-quote-history.ts`**

```ts
  // Fetch the newest page again without taking the list off the screen, and lay
  // it over what is shown. A failure leaves the list as it was.
  const refresh = useCallback(() => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshStatus('refreshing');
    const gen = generation.current;
    // ...
    const newestShown = state.items[0]?.published_on ?? null;
    fetchJson<HistoryPage>(historyPath(null))
      .then((page) => {
        // The list was loaded from scratch while this was out; that answer is the newer one.
        if (generation.current !== gen) return;
        if (!reachesLoadedItems(page, newestShown)) {
          // More quotes were published than one page holds: start over, rather
          // than leave a hole between the new quotes and the ones shown.
          loadFirstPage();
          return;
        }
        setState((latest) => ({ ...latest, status: 'success', ...mergeNewestPage(latest, page) }));
        // ...
        setRefreshStatus('idle');
      })
      .catch(() => {
        if (generation.current === gen) setRefreshStatus('failed');
      })
      .finally(() => {
        refreshInFlight.current = false;
      });
  }, [loadFirstPage, state.items]);
```

The two `// ...` lines record which day the list is from (section 4.7). The shape is Today's (a `refreshStatus`, a ref that guards against a second call, `.finally` releasing it) with three additions:

| Addition | Why |
|---|---|
| `reachesLoadedItems(page, newestShown)` | A new quote arrives each day, so a page of 20 almost always overlaps what is shown. After three weeks away it may not, and the quotes in between would be missing from the list. When the page does not reach back, the hook starts over with `loadFirstPage()` (section 4.3) instead of leaving a hole |
| `setState((latest) => …)` | The merge reads the **latest** state in an updater, not the `state` this function was created with, because a page of older quotes may have been added while the request was out (section 4.5). The updater does no I/O, so React may call it twice without harm |
| `generation.current !== gen` | The counter from section 4.3: if the list was loaded from scratch while this request was out, that answer is the newer one and this one is dropped |

```mermaid
flowchart TD
  A["refresh(): fetch the first page again"] --> B{"does its oldest quote<br/>reach back to the newest one shown?"}
  B -- yes --> C["lay it over the list:<br/>keep the older pages and their cursor"]
  B -- no --> D["more than a page of new quotes:<br/>load the first page from scratch"]
```

The merge is a plain function in `app/src/lib/merge-history.ts`, with no React in it, so a table of cases can test it:

**`app/src/lib/merge-history.ts`**

```ts
export function mergeNewestPage<T extends Dated>(loaded: HistoryList<T>, page: Page<T>): HistoryList<T> {
  if (page.items.length === 0) return { items: [], nextCursor: null };

  const oldestOnPage = page.items[page.items.length - 1].published_on;
  const idsOnPage = new Set(page.items.map((item) => item.id));
  // The id check matters when a quote was rescheduled: it is on the page under
  // its new date and still in the list under its old one.
  const older = loaded.items.filter(
    (item) => item.published_on < oldestOnPage && !idsOnPage.has(item.id)
  );

  return {
    items: [...page.items, ...older],
    // Older quotes kept: the list still ends where it did, so its cursor still
    // fits. None kept: the page is the whole list, and its cursor is the one.
    nextCursor: older.length > 0 ? loaded.nextCursor : page.next_cursor,
  };
}
```

A worked example:

| | Quotes, newest first | Cursor for the next older page |
|---|---|---|
| Already loaded | 09-05, 09-04, 09-03, 09-02, 09-01 | `2026-09-01` |
| The fresh first page | 09-07, 09-06, 09-05 | `2026-09-05` |
| After the merge | 09-07, 09-06, 09-05, 09-04, 09-03, 09-02, 09-01 | `2026-09-01` |

Four rules sit in those few lines, and each has a test that fails without it:

- **The page wins for every day it covers.** A quote edited on the server shows its new text, and one taken down disappears. Older quotes that were already loaded stay as they were: an edit to a three-week-old quote shows after a relaunch, not after a refresh.
- **`<`, not `<=`, when keeping older quotes.** If another quote took the oldest day the page covers, the old one must go.
- **The `Set` of ids** handles a rescheduled quote: it is on the page under its new date and still in the list under its old one. Without it the list would hold it twice, and React would see two rows with one key.
- **The cursor stays with the quotes it belongs to.** While older quotes are kept, the list still ends where it did, so its cursor still fits. If none are left, the page's own cursor takes over.

`<T extends Dated>` is a **generic with a constraint**: `T` is whatever the caller passes (here `HistoryItem`), as long as it has an `id` and a `published_on`, and the function hands back the same type, so nothing needs a cast.

> **Coming from C#:** `where T : IDated`. `Dated` is spelled out in the file instead of importing `HistoryItem` from `types/`, because chapter [10](10-app-architecture.md) says `lib/` imports nothing from the rest of the app; `fetchJson<T>` follows the same rule.

Because `lib/merge-history.ts` is a pure function that returns a new list and never changes the one it is given, it is also safe to call inside the updater above.

`HistoryBrowser` gives `refresh` to its list's pull-to-refresh and to a failure notice, and scrolls to the newest quote when a refresh brought one (chapter [18](18-history-and-notes-screens.md), section 2.8).

### 4.7 Fetching again when the day changes

A new quote joins the History list at 00:00 UTC, just as Today's changes, so `useQuoteHistory` does what section 3.2 describes for Today. It remembers the UTC day its newest page was asked for:

**`app/src/hooks/use-quote-history.ts`**

```ts
  // The UTC day the newest page on screen was asked for, or null while there is none.
  // The day the request went out on, as in `useTodayQuote`, which explains why.
  const [loadedOn, setLoadedOn] = useState<string | null>(null);
```

`loadFirstPage` and `refresh` read the day when their request leaves (`const day = utcDay()`) and store it when a page lands (`setLoadedOn(day)`): the two lines each of them hid behind `// ...` above. The hook then gives that day, with `refresh`, to `useRefreshOnNewDay`:

**`app/src/hooks/use-quote-history.ts`**

```ts
  // A new quote joins the list at 00:00 UTC. When the app comes back to the front on a
  // later day, fetch the newest page; the list stays on screen while it does.
  useRefreshOnNewDay(loadedOn, refresh);
```

Two details differ from Today:

| Detail | Why |
|---|---|
| `loadFirstPage` sets `loadedOn` back to `null` | It empties the list (`INITIAL_STATE`). A refresh that finds more new quotes than one page holds ends in `loadFirstPage` (section 4.6), and while that list loads there is nothing to bring up to date. Without the reset, coming back during the reload would start a second request beside it. A test pins that case |
| The refresh is the one from section 4.6, not a new one | The page is laid over the list with `mergeNewestPage`, so the older pages the reader loaded stay. `refresh` is a new function whenever the list changes, which is why `useRefreshOnNewDay` reads the newest one from a ref |

Which screen is in front does not matter. Chrome showed it on the web build: with Today in front and History already opened once, one return on a new day sent a request for each, and History's list had the new quote at its end when the reader opened it. On an iPhone both screens are mounted from the start (the simulator sent History's first request while Today was in front). A tab that has never been opened has no hook yet, and loads fresh when it is.

### 4.8 The whole library, for the chatbot

A chatbot tab will answer "Show me happy quotes" from the app's own quotes, and it will search them **on the phone**, so that what a person types never goes to the API. That needs every quote, not the twenty that History shows. `useQuoteLibrary` reads the same endpoint to the end, 50 quotes a page (the most the API gives), and keeps them in memory:

**`app/src/hooks/use-quote-library.ts`**

```ts
    let items: HistoryItem[] = [];
    let before: string | null = null;
    try {
      // `do ... while` because the first request has no cursor, which is also what
      // "no more pages" looks like: the body runs once before the cursor is checked.
      do {
        const page: HistoryPage = await fetchJson<HistoryPage>(historyPath(before));
        if (generation.current !== gen) return;
        items = addQuotes(items, page.items);
        // ...
        before = page.next_cursor;
      } while (before !== null);
```

It is a loop with `await` inside, where `useQuoteHistory` makes one request per call. In Angular you would reach for `expand()` on an observable; here the loop is plain, and the generation counter from section 4.3 ends it early when the screen goes away. What differs from History, and why:

| Choice | Why |
|---|---|
| `status` is `'loading'` until the **last** page is in | A half-read library would answer "nothing found" for a theme whose quotes sit on a page not read yet |
| A failed page gives `'error'` and keeps the pages that did arrive; `retry()` reads everything again | The library is a handful of requests, so starting over costs less than remembering where it stopped |
| `addQuotes` adds only the quotes whose `id` it does not hold | A page can repeat a quote the owner rescheduled while the pages loaded; it must not be in the list twice. A test pins it |
| A cursor that does not move back ends the loop with an error | The API's cursor always goes back in time, so a cursor that stands still would be asked for for ever. A test pins it |
| On a new UTC day it fetches the newest page and lays it over what it holds | The same `mergeNewestPage` and `reachesLoadedItems` as section 4.6, and the same `useRefreshOnNewDay`; a page that leaves a gap makes it read everything again |
| It shares nothing with `useQuoteHistory` | The History list loads lazily and twenty at a time; a chatbot that needed the History tab to have been scrolled first would be a trap |

The hook only reads. Finding quotes by theme is done by plain functions next to it in `app/src/lib/philosopher/` (`library.ts`), and the words of a request are turned into a theme by `keyword-matcher.ts`; both have unit tests and no network or model.

---

## 5. How the screen uses it

The History route, the only consumer, lives in chapter [10](10-app-architecture.md) (the thin route) and chapter [18](18-history-and-notes-screens.md) (the list). The contract between them is this return value:

| From the hook | Meaning for the UI |
|---|---|
| `status: 'loading'` | Full-screen spinner |
| `status: 'error'` + `retry` | Message + "Try again." |
| `status: 'success'` and `items.length === 0` | "Your history will gather here." |
| `items` (newest first) | The list (displayed oldest-at-top) |
| `isLoadingMore` | A spinner row at the top of the list |
| `loadMoreError` + `loadMore` | "Couldn't load older quotes. Tap to retry." |
| `refreshStatus` + `refresh` | The list's pull-to-refresh spinner, and a "couldn't refresh" notice over the kept list (section 4.6) |

---

## 6. Compare with what you know

| Angular | This app |
|---|---|
| `HttpClient.get<T>()` returns `Observable<T>` | `fetchJson<T>()` returns `Promise<T>` |
| `async` pipe subscribes in the template | A hook holds `{ status, data }` in state; the component reads it |
| `catchError` + `retry()` operators | `.catch` → `error` state; a `retry` function the UI calls |
| An interceptor adds base URL and error handling | `fetchJson` is the only call site, so it does both |
| `switchMap` cancels the previous request | The generation counter **ignores** the previous response (it cannot cancel the request) |
| `shareReplay` / a service cache | Nothing is cached; each screen fetches its own |
| `exhaustMap` ignores a trigger while a request is running | A `useRef` flag checked at the top of `refresh` |
| `fromEvent(document, 'visibilitychange')` plus `filter` | `AppState.addEventListener('change', …)` inside `useRefreshOnNewDay` |

---

## Recap

- One helper, `fetchJson<T>`, reads the base URL **baked in at build time** from `EXPO_PUBLIC_API_BASE_URL`.
- Types describe the contract but are not checked at runtime; the app asserts what it owns and validates what it does not.
- `useTodayQuote` is a tagged-union state machine: `loading → success | error → loading`. A `refresh()` fetches again while the quote stays on screen, with its own `refreshStatus` (`idle`, `refreshing`, `failed`).
- `useQuoteHistory` pages with a cursor, guards against double loads, and uses a **generation counter** so stale responses cannot corrupt newer state.
- `useQuoteHistory.refresh()` fetches the first page again and lays it over the list (`mergeNewestPage`), so the older pages the reader loaded stay; if the page does not reach back to what is shown, the hook starts over instead of leaving a hole.
- Both hooks also remember the UTC day their data was fetched on (`loadedOn`), and `useRefreshOnNewDay` fetches again when the app comes back on another day. Not on every return: the quote changes once a day.
- `useQuoteLibrary` reads History to the end, 50 quotes a page, for the chatbot to search on the phone. It is `'loading'` until the last page is in, drops a quote a page repeats, and gives up on a cursor that does not move back.
- The data layer has no cache and no cancellation. That keeps it small, and leaves one gap: an app that stays in front across 00:00 UTC keeps its old quote until something brings it back.

## Check yourself

<details>
<summary>1. You change <code>EXPO_PUBLIC_API_BASE_URL</code> in <code>.env.local</code> while the dev server is running. Does the app see it?</summary>

Not until Metro is restarted: the value is substituted into the JavaScript bundle at build time, not read at runtime.
</details>

<details>
<summary>2. <code>fetch</code> receives a 500 response. Does <code>fetchJson</code> throw?</summary>

Yes, but only because it checks `response.ok` and throws `ApiError`. `fetch` itself resolves normally for any HTTP status and only rejects on network failure.
</details>

<details>
<summary>3. Why does <code>useQuoteHistory</code> keep <code>generation</code> in a ref rather than state?</summary>

Changing it must not cause a re-render, and the callbacks must read its *current* value when a response arrives, not the value from the render that created them. A ref provides both.
</details>

<details>
<summary>4. A quote has no author. What does <code>TodayScreen</code> pass as <code>author</code>?</summary>

`null`. The JSON has no `author` key, so `quote.author` is `undefined`, and `quote.author ?? null` normalises it.
</details>

<details>
<summary>5. A refresh fails while Today is showing a quote. What does the reader see, and why?</summary>

The quote they had. A failed refresh sets `refreshStatus` to `'failed'` and leaves `state` alone; only a failed *first* load (or a retry) shows the error screen.
</details>

<details>
<summary>6. A reader has loaded 60 quotes and refreshes. Why does the list keep all 60, and how does the next <code>loadMore</code> know where to continue?</summary>

<code>mergeNewestPage</code> keeps every loaded quote older than the fresh page's oldest one, and the cursor that goes with them (<code>loaded.nextCursor</code>, the date the next older page starts after). Only the days the fresh page covers are replaced.
</details>

<details>
<summary>7. When does <code>refresh</code> start over with <code>loadFirstPage()</code> instead of merging, and why?</summary>

When the fresh page's oldest quote is newer than the newest one shown (<code>reachesLoadedItems</code> is false). Quotes published in between would be missing, and the list would silently skip days, so the hook loads the first page from scratch.
</details>

<details>
<summary>8. The app comes back to the front at 00:05 UTC and the refresh fails. What happens at the next return, and why?</summary>

It tries again. A failed refresh does not touch <code>loadedOn</code>, so it still names the old day and the day check still says "different". Once a refresh works, <code>loadedOn</code> becomes the new day and returns stop fetching.
</details>

<details>
<summary>9. A request leaves at 23:59:58 UTC and its answer arrives at 00:00:02. Which day does <code>loadedOn</code> hold, and why that one?</summary>

The day it left. The server may have answered just before midnight, so the quote may still be the old day's; marking it with the new day would hide that for twenty-four hours. Recording the departure day costs at most one extra request.
</details>

---

**Next:** [Chapter 12 · The notes core](12-notes-core.md)
