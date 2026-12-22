# 24 · Exercises

> Learn by changing things. Four code exercises with verified model solutions, four reading exercises, and four design questions, in rising difficulty.

| | |
|---|---|
| **You will practise** | Tracing a request · changing the Go API test-first · changing the React app test-first · fixing a documented rough edge · reasoning about design |
| **You should already know** | The chapters each exercise points to |
| **Time** | 3 to 6 hours for everything |

> [!IMPORTANT]
> **Do these on a throwaway branch and do not merge them.** The exercises change real files. Each *model solution* below was run against the code at the tip of the PR stack: the new tests were seen **failing first** where noted, and the whole API and app suites passed afterwards. Try first; the answers are folded.

### How to work an exercise

1. `git switch -c exercise/<name>` from your up-to-date checkout.
2. Write the **failing test** first (chapter [6](06-api-tests.md) for Go, chapter [20](20-testing-the-app.md) for the app).
3. Make it pass with the smallest change.
4. Run the area's checks (chapter [23](23-working-in-this-repo.md), section 3).
5. Compare with the model solution. Differences are fine; read why the model does what it does.

---

## Part A: Read and explain (no code changes)

### A1. Trace the request

Follow `GET /api/v1/quote/today` from `TodayScreen` to SQLite and back. Name **every function** on the way, in order, with the file it is in.

<details>
<summary>Answer</summary>

| # | Function | File |
|---|---|---|
| 1 | `TodayScreen` calls `useTodayQuote()` and hands the result to `TodayView` | `app/src/app/(tabs)/index.tsx` |
| 2 | `load` (inside the hook) calls `fetchJson<TodayQuote>('/api/v1/quote/today')` | `app/src/hooks/use-today-quote.ts` |
| 3 | `fetchJson` calls `fetch(API_BASE_URL + path)` | `app/src/lib/api-client.ts` |
| 4 | The HTTPS proxy (Caddy in production) forwards to the API on port 8080 | not in this repository |
| 5 | `http.Server` → `withCORS` → `ServeMux` → `handler.handleToday` | `api/internal/httpapi/server.go`, `handlers.go` |
| 6 | `QuoteStore.TodayQuote(ctx)` → `Store.TodayQuote` | `api/internal/store/sqlite.go` |
| 7 | `QueryRowContext(...)` then `scanQuote(row)` | `api/internal/store/sqlite.go` |
| 8 | `writeJSON(w, 200, todayResponse{...})` | `api/internal/httpapi/server.go`, `dto.go` |
| 9 | `.then(quote => setState({ status: 'success', quote }))`, the screen re-renders and `TodayView` draws the quote | `use-today-quote.ts`, `app/src/components/today-view.tsx` |
</details>

### A2. The missing author

A quote has no author. Describe, field by field, what the **database**, the **Go struct**, the **JSON** and the **TypeScript object** contain.

<details>
<summary>Answer</summary>

Database: `author` is `NULL`. Scanned into a `sql.NullString` with `Valid = false`. `quote.Quote.Author` is a **`nil *string`**. In the DTO, `Author *string` with `omitempty` means the key is **absent** from the JSON. In TypeScript, `quote.author` is `undefined` (typed `string | null`), and `quote.author ?? null` normalises it to `null` for `QuoteDetail`.
</details>

### A3. One keystroke, three saves?

A user types "Hello" quickly (five keystrokes within half a second) and then taps Save. How many times is `notes.json` written, and why?

<details>
<summary>Answer</summary>

Once. Each keystroke restarts the 600 ms debounce timer (`saveNote`), so no write is scheduled until typing pauses. Tapping **Save** calls `flush()`, which runs `persist()` immediately and cancels the timer. If the field is already clean there is nothing to write.
</details>

### A4. Kill it at the worst moment

The app is force-quit exactly after `notes.json` has been renamed to `notes.json.bak` but before `notes.json.tmp` has been renamed to `notes.json`. What does the next launch do, and what status does `load()` report?

<details>
<summary>Answer</summary>

`notes.json` is missing, `.tmp` holds the newer complete document, `.bak` the previous. `load()` reads `.tmp` (the first valid file after the missing main one), reports **`recovered`**, returns the new notes, and heals `notes.json` through the same safe-write protocol. Nothing is lost and nothing is set aside.
</details>

---

## Part B: Change the API

### B1. Add `GET /api/v1/quotes/count`

**Goal:** return `{"count": N}`, where N is the number of quotes the API would show (active, scheduled, not in the future).

**Touches:** the `QuoteStore` interface, `store/sqlite.go`, a handler, a DTO, a route, and tests in both packages. **Read:** chapters [3](03-api-architecture.md), [5](05-api-http.md) and [6](06-api-tests.md).

**Hints**

- Start with the handler test and `fakeStore`: add `count` and `countErr` fields and a `Count` method.
- The SQL is the `WHERE` clause of `TodayQuote`, with `SELECT COUNT(*)`.
- Reuse the 500 handling pattern from `handleToday`.

**Check:** `go build ./... && go vet ./... && go test ./... -race`, then `curl localhost:8080/api/v1/quotes/count`.

<details>
<summary>Model solution (verified: whole suite green, <code>-race</code>)</summary>

In `internal/httpapi/server.go`, add to the interface and the router:

```go
type QuoteStore interface {
	TodayQuote(ctx context.Context) (quote.Quote, error)
	History(ctx context.Context, before *string, limit int) (items []quote.Quote, nextCursor *string, err error)
	Image(ctx context.Context, id int64) (data []byte, contentType string, err error)
	Count(ctx context.Context) (int, error)
}
```

```go
	mux.HandleFunc("GET /api/v1/quotes/count", h.handleCount)
```

In `internal/httpapi/dto.go`, add:

```go
type countResponse struct {
	Count int `json:"count"`
}
```

In `internal/httpapi/handlers.go`, add:

```go
func (h *handler) handleCount(w http.ResponseWriter, r *http.Request) {
	n, err := h.store.Count(r.Context())
	if err != nil {
		log.Printf("httpapi: count: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, countResponse{Count: n})
}
```

In `internal/store/sqlite.go`, add:

```go
// Count returns how many quotes the API would show: active, scheduled, and
// not in the future.
func (s *Store) Count(ctx context.Context) (int, error) {
	today := time.Now().UTC().Format("2006-01-02")
	var n int
	err := s.db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM quotes
		WHERE is_active = 1 AND date(published_on) = published_on AND published_on <= ?
	`, today).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count quotes: %w", err)
	}
	return n, nil
}
```

**Tests**: a handler test (`{"count":42}` plus a store-error case) and a store test that inserts five rows (past, today, future, inactive, unscheduled) and expects `2`. Note the new interface method **forced** `fakeStore` to change, which is the compiler enforcing the contract.
</details>

### B2. Make `busy_timeout` apply to every connection (chapter 4)

**Goal:** fix the documented rough edge: `PRAGMA busy_timeout` set through `db.Exec` reaches only one pooled connection.

**Hints**

- First **write a test that fails**: hold two connections with `s.db.Conn(ctx)` and read `PRAGMA busy_timeout` on each. The second returns `0`.
- Connection-level settings go in the DSN: `path + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)"`.
- `:memory:` is a special case (one pinned connection), so keep an explicit `Exec` there so `TestOpen_SetsBusyTimeout` stays green.

<details>
<summary>Model solution (verified red → green; whole suite green)</summary>

In `internal/store/sqlite.go`, the head of `Open` becomes:

```go
func Open(path string) (*Store, error) {
	// Connection-level pragmas go in the DSN so that EVERY connection the
	// pool opens gets them; a PRAGMA run through db.Exec reaches only one.
	dsn := path
	if path != ":memory:" {
		dsn = path + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)"
	}

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}

	if path == ":memory:" {
		db.SetMaxOpenConns(1)
		if _, err := db.Exec(`PRAGMA busy_timeout=5000`); err != nil {
			db.Close()
			return nil, fmt.Errorf("set busy timeout: %w", err)
		}
	}
	// ... goose setup unchanged ...
```

**The test** (red against the original `Open`: `connection 2 busy_timeout = 0 ms, want 5000`):

```go
func TestOpen_EveryPooledConnectionHasTheBusyTimeout(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "pool.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	ctx := context.Background()
	for i := 1; i <= 2; i++ {
		conn, err := s.db.Conn(ctx)
		if err != nil {
			t.Fatalf("conn %d: %v", i, err)
		}
		defer conn.Close()

		var ms int
		if err := conn.QueryRowContext(ctx, `PRAGMA busy_timeout`).Scan(&ms); err != nil {
			t.Fatalf("PRAGMA on conn %d: %v", i, err)
		}
		if ms != 5000 {
			t.Errorf("connection %d busy_timeout = %d ms, want 5000", i, ms)
		}
	}
}
```

A path that already contains `?` would need merging; the model keeps paths simple. That limitation is worth noting in the PR.
</details>

---

## Part C: Change the app

### C1. Show a character count in the notepad

**Goal:** below the text field show `5 characters` while the draft is non-empty, and nothing when it is empty.

**Touches:** `components/notes-panel.tsx` and its test. **Read:** chapters [7](07-react-for-angular-developers.md) and [17](17-the-quote-screen.md).

**Hints**

- The count is **derived** from `draft`: no new state, no effect.
- In the test, type with `fireEvent.changeText(screen.getByLabelText('Your note'), 'Hello')`.
- Reuse the `setup()` helper and the fake-timer `afterEach` already in `notes-panel.test.tsx`.

<details>
<summary>Model solution (verified: the whole <code>notes-panel</code> suite stays green, <code>tsc</code> clean)</summary>

In `components/notes-panel.tsx`, after the `TextInput`, inside `ContentColumn`:

```tsx
        {draft.length > 0 && (
          <ThemedText testID="note-length" style={styles.status}>
            {draft.length} characters
          </ThemedText>
        )}
```

In `components/notes-panel.test.tsx`, add:

```tsx
describe('NotesPanel character count', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(async () => {
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    jest.useRealTimers();
  });

  it('shows no count for an empty note, then the length of what is typed', async () => {
    await setup();
    expect(screen.queryByTestId('note-length')).not.toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Your note'), 'Hello');

    expect(screen.getByText('5 characters')).toBeOnTheScreen();
  });
});
```

Production code changed by six lines. (A real version would pluralise "1 character"; add that as a follow-up test.)
</details>

### C2. Refresh Today when the window stays open across midnight (chapter 11)

**Goal:** if 00:00 UTC passes while the app stays in front (a desktop window left open on screen), Today and History fetch what is new by themselves, a few seconds later. Do **not** poll: one timer, set for just after the next midnight, is enough.

**Touches:** `hooks/use-refresh-on-new-day.ts` and its test. **Read:** chapter [11](11-fetching-data.md), sections 3.2, 3.3 and 4.7.

**Why it is not already done:** the app fetches when it *comes back* to the front on a new day (section 3.2). A window that never leaves the front sends no event at midnight, so nothing runs. (A phone locks its screen sooner or later, and that counts as leaving.)

**Hints**

- `useRefreshOnNewDay` already holds `loadedOn` and the newest `refresh` (in `latest`). The timer is a new effect next to the one that listens to `AppState`.
- A UTC day is exactly 86,400,000 ms of epoch time, so the time left until the next 00:00 UTC is `86_400_000 - (Date.now() % 86_400_000)`.
- Return a cleanup that clears the timer, and give the effect `loadedOn` as its dependency: when a refresh moves the data to the new day, the effect runs again and sets the timer for the next midnight. Set nothing while `loadedOn` is `null`.
- Fire a few seconds **after** midnight, not at it. Why? Think of a device clock that runs a little ahead of the server's: which quote would it fetch, and which day would it write down for it?
- In the test, fake timers fake `Date` too: `jest.setSystemTime(...)` sets the clock, and `jest.advanceTimersByTime(...)` inside `act` moves it.

<details>
<summary>Model solution (verified red → green; the whole app suite and <code>tsc</code> clean; four mutations caught)</summary>

In `hooks/use-refresh-on-new-day.ts`, two constants under the imports, and one more effect at the end of the hook:

```ts
/** A UTC day is exactly this many milliseconds of epoch time. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Wait a little past midnight, not for it: a device clock a few seconds ahead of the
 * server's would otherwise fetch the old quote and record it as the new day's.
 */
const MIDNIGHT_MARGIN_MS = 5_000;

// ... inside useRefreshOnNewDay, after the AppState effect:

  // Nothing reports midnight passing while the app stays in front, so wait for it with
  // one timer. It is set again when the data moves to the new day, because `loadedOn`
  // changes then.
  useEffect(() => {
    if (loadedOn === null) return;
    const untilMidnight = DAY_MS - (Date.now() % DAY_MS);
    const timer = setTimeout(() => latest.current.refresh(), untilMidnight + MIDNIGHT_MARGIN_MS);
    return () => clearTimeout(timer);
  }, [loadedOn]);
```

**The test** (in `use-refresh-on-new-day.test.ts`; it fails first with `Expected number of calls: 1`, `Received number of calls: 0`, because no timer is ever set):

```ts
  describe('when midnight passes while the app stays in front', () => {
    it('refreshes by itself a few seconds after 00:00 UTC, once', async () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      const refresh = jest.fn();
      await render({ loadedOn: '2026-10-15', refresh });

      await act(async () => {
        jest.advanceTimersByTime(30_000); // 23:59:30
      });
      expect(refresh).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(33_000); // 00:00:03: midnight has passed, the margin has not
      });
      expect(refresh).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(7_000); // 00:00:10
      });
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });
```

Two more tests in the same block: the timer is set again once `loadedOn` moves to the new day (`refresh` is called a second time a day later), and no timer is set while `loadedOn` is `null` or after the screen has gone. Four mutations each fail one of the three: dropping the `null` check, dropping the cleanup, dropping the dependency, dropping the margin.

Two things the timer does not do. It does not retry a failed refresh: `loadedOn` stays on the old day, so the next *return* tries again (section 3.2), but no new timer is set. And a phone's JavaScript timers do not reliably run while the app is in the background, which is why the `AppState` listener stays: the two cover different cases.
</details>

---

## Part D: Design questions

No code. Discuss, or write a short design note, then check against the chapter.

### D1. A cold deep link

`myquoteforyoutoday://quote/999` shows "This page has slipped from the archive." because the quote data travels in route parameters. **Sketch the change** that would make it work. Which layers change, and what is the compatibility story for installed apps?

<details>
<summary>Discussion</summary>

API: add `GET /api/v1/quote/{id}` (exercise B1's pattern) returning one quote *including `uuid` and `published_on`*. App: in `QuoteDetailScreen`, when `text` is missing, fetch by `id` with a small hook (a `loading`/`success`/`not-found` state machine like `useTodayQuote`) instead of showing the archive message; keep passing params for the fast path from History. Compatibility: the endpoint is *additive*, so old apps are unaffected; **the API must be deployed before the app that uses it** (say so at the top of both PRs, per `AGENTS.md`). Chapters [5](05-api-http.md), [9](09-routing.md) and [11](11-fetching-data.md).
</details>

### D2. More than one note per quote

Product asks: "let me keep several notes on a quote". What changes in the **data model**, the **file format**, the **merge rules** and the **UI**? What does `schemaVersion` do for you?

<details>
<summary>Discussion</summary>

The note's identity can no longer be `quoteUuid`: it needs its own id (a client-generated UUID). The document becomes `notes: Note[]` with `quoteUuid` as a *foreign* key, grouped by it. That is `schemaVersion: 2`. The loader must **read v1** and migrate on load (each v1 note becomes one v2 note whose id is derived or generated), while a v1 build must **refuse** v2 files with `newer-version`: exactly what the parser does today. Merge: by note id, not quote uuid; duplicates are far less likely, but "newer wins with a divider" still applies per note. UI: the quote screen shows a list, the sticky header and notepad edit the selected one. Chapters [12](12-notes-core.md) and [14](14-notes-repository-and-react.md); the design spec calls this out as a "schema v2 migration".
</details>

### D3. A desktop `FileOps`

Write the TypeScript **signature** (not the implementation) of `createTauriFileOps()` and list the five behaviours your adapter must preserve so the *existing* file-store tests pass unchanged.

<details>
<summary>Discussion</summary>

`export function createTauriFileOps(): FileOps`. It must: (1) return `null` from `read` for a missing file instead of throwing; (2) create the directory lazily on `write`; (3) make `move` **overwrite** its destination and **reject** when the source is missing; (4) resolve `exists` to a boolean without throwing; (5) interpret all names relative to one notes directory. Run the same `notes-file-store` contract tests against it with the plugin mocked. Chapters [13](13-notes-storage.md) and [19](19-platforms-and-desktop.md).

This adapter now exists: `app/src/lib/notes/tauri-file-ops.ts` has all five behaviours (read it in chapter [27](27-the-desktop-shell.md), section 3), and `tauri-file-ops.test.ts` runs the shared suite against it with a fake of Tauri's file plugin. Compare it with your answer.
</details>

### D4. Which rough edge would you fix first?

This tutorial documented a handful (the splash overlay's template artwork, `go.mod`'s stale `// indirect` markers, `gofmt` not enforced, the fetch inside a state updater, unused template packages, no app CI, no refetch when the app stays open across midnight, `busy_timeout`). Rank them by **user impact × effort**, justify the top two, and say how you would deliver each as a stack of PRs.

<details>
<summary>One reasonable answer</summary>

User-visible first: the **splash overlay** (a blue Expo logo flash on every cold start; a small isolated PR) and **a window left open across midnight** (exercise C2). Then the cheap guards: **`gofmt` in CI** (one workflow step) and **app CI** (a workflow that runs `jest` and `tsc`; bigger, but it protects everything). `busy_timeout` and the updater side effect are latent risks with no user-visible symptom today: worth a test-first fix, but later. Each as its own PR on `main` (or one stack when they build on each other), with a "what I did *not* verify" section.
</details>

---

## Where to go from here

- **Pick up the desktop release groundwork** (chapters [19](19-platforms-and-desktop.md) and [27](27-the-desktop-shell.md)) when you want a project that spans every layer: installers, signing, store listings and the self-updater are all still to do.

---

**Next:** [Chapter 25 · File map](25-file-map.md)
