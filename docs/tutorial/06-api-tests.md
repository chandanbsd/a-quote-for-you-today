# 06 · Testing the API

> 70 tests, no mocking library, and a seam (an interface) that makes the HTTP layer and the SQL layer testable on their own.

| | |
|---|---|
| **You will learn** | How `go test` works · the three layers of tests here · fakes instead of mocks · `httptest` · table-driven tests · testing a migration against legacy data · what CI runs · how to add a test |
| **You should already know** | Chapters [2](02-go-for-csharp-developers.md) to [5](05-api-http.md) |
| **Reading time** | about 30 minutes |
| **Code touched** | `api/cmd/server/main_test.go`, `api/internal/httpapi/handlers_test.go`, `api/internal/store/sqlite_test.go`, `.github/workflows/ci.yml` |

---

## 1. `go test` in one table

There is no test framework to install. Testing is built into the language and the toolchain.

| Idea | xUnit / NUnit | Go |
|---|---|---|
| Where tests live | A separate test project | **Next to the code**, in `*_test.go` files in the same directory |
| A test | `[Fact] public void X()` | `func TestX(t *testing.T)`. The name must start with `Test` |
| Parameterised test | `[Theory]` + `[InlineData]` | A **table-driven** loop over a slice of cases |
| Assertion | `Assert.Equal(expected, actual)` | `if got != want { t.Errorf("…") }`: plain `if`s, no assertion library |
| Stop the test now | an exception | `t.Fatalf(...)` (stops) vs `t.Errorf(...)` (records, continues) |
| Setup / teardown | constructor, `IDisposable` | helper functions, `defer`, `t.Cleanup` |
| Temporary folder | `Path.GetTempPath()` + cleanup | `t.TempDir()` (deleted automatically) |
| Environment variable | `Environment.SetEnvironmentVariable` + restore | `t.Setenv` (restored automatically) |
| Mocking | Moq, NSubstitute | A small **hand-written fake struct** |
| Run | `dotnet test` | `go test ./...` |

Because tests are in the same package, they can reach **unexported** names such as `parseLimit`, `loadConfig` and `Store.db`. That is deliberate: Go favours testing the real internals over contorting the design to expose them.

---

## 2. The three layers

```mermaid
flowchart TD
  subgraph T1["cmd/server (2 tests)"]
    c["loadConfig<br/>defaults and overrides"]
  end
  subgraph T2["internal/httpapi (22 tests)"]
    h["router + handlers + JSON<br/><b>real</b>"]
    f["QuoteStore<br/><b>fakeStore</b>"]
    h --> f
  end
  subgraph T3["internal/store (46 tests)"]
    s["queries + migrations<br/><b>real SQLite</b> in memory or in a temp file"]
  end
```

| Suite | Count | Real | Faked | Speed |
|---|---:|---|---|---|
| `cmd/server` | 2 | `loadConfig` | the environment (`t.Setenv`) | instant |
| `internal/httpapi` | 22 | routing, handlers, JSON encoding | the entire store | instant |
| `internal/store` | 46 | SQL, goose migrations, the SQLite engine | nothing | milliseconds |
| **Total** | **70** | | | about 3 seconds with `-race` |

The counts are top-level `Test…` functions, counted by `grep -c '^func Test'`, because no tool in `docs/tutorial/tools` measures Go tests. (The table said 29 and 49 while the diagram said 38 and 58; the store really had 38 before themes, so the table was the stale one.) The seed command's own 28 tests (`api/cmd/seed`) are outside this chapter's three layers.

> [!NOTE]
> There is **no** end-to-end test that starts the real server and calls it over a socket. The two halves are tested against the interface that joins them, which is why that interface matters.

---

## 3. Anatomy of a handler test

**`api/internal/httpapi/handlers_test.go`**

```go
func TestHandleHealthz(t *testing.T) {
	srv := NewServer(&fakeStore{})
	req := httptest.NewRequest("GET", "/healthz", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if rec.Body.String() != "ok" {
		t.Fatalf("body = %q, want %q", rec.Body.String(), "ok")
	}
}
```

Arrange, act, assert, with three helpers from the standard library's `net/http/httptest`:

| Call | Purpose | ASP.NET Core equivalent |
|---|---|---|
| `httptest.NewRequest("GET", "/healthz", nil)` | Build a request **without a network** | `new DefaultHttpContext()` / `HttpClient` from `WebApplicationFactory` |
| `httptest.NewRecorder()` | A fake `ResponseWriter` that records status, headers and body | the response body stream of a test server |
| `srv.ServeHTTP(rec, req)` | Call the handler **directly**, as the server would | `client.GetAsync(...)` |

No port is opened, so these tests are fast and cannot collide.

### The `%q` verb

`%q` prints a string **quoted**, so an empty string or one with a trailing newline is visible in the failure message: `body = "ok\n", want "ok"`. Use `%d` for ints, `%v` for "whatever, nicely".

---

## 4. Fakes instead of mocks

**`api/internal/httpapi/handlers_test.go`**

```go
// fakeStore is a test double for QuoteStore. Each field controls what the
// corresponding method returns; later tasks add more fields as needed.
type fakeStore struct {
	todayQuote quote.Quote
	todayErr   error

	historyItems  []quote.Quote
	historyCursor *string
	historyErr    error

	imageData        []byte
	imageContentType string
	imageErr         error
}

func (f *fakeStore) TodayQuote(ctx context.Context) (quote.Quote, error) {
	return f.todayQuote, f.todayErr
}
```

A **fake** is a tiny real implementation with scripted answers. There is no `Setup(x => x.TodayQuote(...)).Returns(...)` DSL: you set a field, and the method returns it. Two benefits:

1. **It reads like data.** `&fakeStore{todayErr: quote.ErrNotFound}` says exactly what the scenario is.
2. **The compiler checks it.** If someone adds a method to `QuoteStore`, `fakeStore` stops compiling, and you are told at once, instead of a mock silently returning a default.

The failure scenarios are the interesting ones, and each is one line of setup:

**`api/internal/httpapi/handlers_test.go`**

```go
func TestHandleToday_NotFound(t *testing.T) {
	srv := NewServer(&fakeStore{todayErr: quote.ErrNotFound})
	req := httptest.NewRequest("GET", "/api/v1/quote/today", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 404 {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
```

Compare with `TestHandleToday_StoreError`, which sets `todayErr: errors.New("boom")` and expects 500: the same handler, two different error *kinds*, two different status codes.

### Checking JSON without a client class

**`api/internal/httpapi/handlers_test.go`**

```go
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["id"] != float64(12) {
		t.Errorf("id = %v", body["id"])
	}
```

The test decodes into `map[string]any` rather than back into `todayResponse`. That is on purpose: it asserts the **wire format** (keys and types) independently of the Go structs, so renaming a struct field cannot silently change what clients see. Note `float64(12)`: JSON numbers decode to `float64` in an untyped map.

---

## 5. Table-driven tests

When the same logic must be checked against many inputs, Go uses a **table**: a slice (or map) of cases and a loop.

**`api/internal/httpapi/handlers_test.go`**

```go
func TestParseLimit(t *testing.T) {
	cases := map[string]int{
// ...
	}
	for raw, want := range cases {
		if got := parseLimit(raw); got != want {
			t.Errorf("parseLimit(%q) = %d, want %d", raw, got, want)
		}
	}
}
```

The keys are the inputs and the values the expected outputs (`"": 20, "10": 10, "0": 20, "-5": 20, "abc": 20, "50": 50, "999": 50`). It is compact and it works.

The more common idiom, and the one `AGENTS.md` asks for in new tests ("table-driven tests with readable case names"), uses a struct per case and `t.Run` so each case reports **under its own name**:

*Illustration, not from the repo:*

```go
func TestParseLimit(t *testing.T) {
	tests := []struct {
		name string
		raw  string
		want int
	}{
		{"empty falls back to the default", "", 20},
		{"a valid value is kept", "10", 10},
		{"zero falls back to the default", "0", 20},
		{"negative falls back to the default", "-5", 20},
		{"not a number falls back to the default", "abc", 20},
		{"the maximum is allowed", "50", 50},
		{"above the maximum is clamped", "999", 50},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := parseLimit(tc.raw); got != tc.want {
				t.Errorf("parseLimit(%q) = %d, want %d", tc.raw, got, tc.want)
			}
		})
	}
}
```

A failure then reads `--- FAIL: TestParseLimit/above_the_maximum_is_clamped`, and you can run one case with `go test -run 'TestParseLimit/above'`. In C# terms this is a `[Theory]` with a `DisplayName` per `InlineData`.

---

## 6. Store tests: a real database, in memory

**`api/internal/store/sqlite_test.go`**

```go
func insertQuote(t *testing.T, s *Store, text string, publishedOn *string, isActive bool, image []byte, imageContentType *string) int64 {
	t.Helper()
	active := 0
	if isActive {
		active = 1
	}
	res, err := s.db.Exec(
		`INSERT INTO quotes (text, published_on, is_active, image, image_content_type) VALUES (?, ?, ?, ?, ?)`,
		text, publishedOn, active, image, imageContentType,
	)
	if err != nil {
		t.Fatalf("insert quote: %v", err)
	}
```

Notes:

- **`t.Helper()`** marks this function as a helper: if it calls `t.Fatalf`, the failure is reported at the *caller's* line, which is where the problem is.
- The test reaches `s.db` directly (same package) to insert rows that the production `Store` has no method for: the API never writes.
- Dates are built relative to *now* (`dateOffset(-1)`), so the tests do not rot as the calendar moves:

**`api/internal/store/sqlite_test.go`**

```go
func dateOffset(days int) string {
	return time.Now().UTC().AddDate(0, 0, days).Format("2006-01-02")
}
```

### A full scenario: pagination

**`api/internal/store/sqlite_test.go`**

```go
	page1, cursor1, err := s.History(context.Background(), nil, 2)
	if err != nil {
		t.Fatalf("History page 1: %v", err)
	}
	if len(page1) != 2 || page1[0].Text != "day 0" || page1[1].Text != "day 1" {
		t.Fatalf("unexpected page1: %+v", page1)
	}
	if cursor1 == nil || *cursor1 != d1 {
		t.Fatalf("expected cursor %q, got %v", d1, cursor1)
	}

	page2, cursor2, err := s.History(context.Background(), cursor1, 2)
```

Three quotes, `limit=2`: the first page has two and a cursor, the second page has one and no cursor. It exercises the `limit+1` logic (chapter [4](04-api-database.md)) from the outside.

### A file on disk where the behaviour needs one

Some things cannot be checked in memory, and the test says why:

**`api/internal/store/sqlite_test.go`**

```go
// WAL mode cannot be verified against ":memory:" - SQLite silently keeps
// in-memory databases on the "memory" journal mode no matter what PRAGMA
// you issue, since WAL requires a real file for its separate -wal file.
// This uses a temp file instead, which is where WAL mode actually matters
// in production (concurrent reads while the host's sqlite3 CLI writes).
func TestOpen_EnablesWALModeOnFileBackedDB(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "test.db")
```

`t.TempDir()` creates a unique directory and deletes it when the test ends.

---

## 7. Testing a migration against old data

A migration that adds a column and **backfills** existing rows is only truly tested if there *are* existing rows. This test builds that situation deliberately:

**`api/internal/store/sqlite_test.go`**

```go
	// Bring the database to the schema that existed before the uuid column,
	// then add rows exactly as the hand-run INSERTs in api/README.md do.
	if err := goose.UpTo(db, "migrations", 1); err != nil {
		t.Fatalf("migrate to version 1: %v", err)
	}
	for _, text := range []string{"first", "second", "third"} {
		if _, err := db.Exec(`INSERT INTO quotes (text, is_active) VALUES (?, 1)`, text); err != nil {
			t.Fatalf("insert legacy row: %v", err)
		}
	}

	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest: %v", err)
	}
```

The sequence is the trick: **migrate to version 1 → insert rows like production has → migrate to latest → assert**. The assertions then check that all three rows got a UUID matching the v4 pattern and that no two are equal.

The other `TestMigration0002_…` tests each pin one rule of the migration:

| Test | Rule it pins |
|---|---|
| `…InsertWithoutUUIDGetsOne` | the default trigger fills `uuid` for a hand-written insert |
| `…ExplicitUUIDIsKept` | the trigger does not overwrite a supplied value |
| `…UUIDMustBeUnique` | the unique index rejects duplicates |
| `…UUIDCannotBeChangedButOtherColumnsCan` | the immutability trigger fires **only** for `uuid` |

`TestMigration0003_…` (seven tests) follow the same pattern for the data migration of section 4.4 of chapter [4](04-api-database.md): a table of readable dates and what each must become, a table of text that must stay as it is, a date another row holds, two spellings of one day, that only `published_on` changes, and a refusing `Down`.

`TestMigration0004_…` (four tests) cover the themes table of section 4.5: a table of spellings the `CHECK` must accept or refuse, a theme given to a quote only once, a database migrated to version 3 and then opened (its quote must survive, untagged), and a refusing `Down`. One older test needed a fix because of it: `TestMigration0003_DownRefuses…` used to migrate to the latest version before it called `goose.Down`, which reverts the *newest* migration. That was `0003` until `0004` existed, so it now stops at `goose.UpTo(db, "migrations", 3)`. Any test of a `Down` must name the version it migrates to.

---

## 8. What CI runs

**`.github/workflows/ci.yml`**

```yaml
      - name: go build
        run: go build ./...

      - name: go vet
        run: go vet ./...

      - name: go test
        run: go test ./... -race

      - name: govulncheck
        run: go run golang.org/x/vuln/cmd/govulncheck@v1.7.0 ./...
```

| Step | Catches |
|---|---|
| `go build ./...` | Compile errors in every package |
| `go vet ./...` | Suspicious constructs (wrong `Printf` verbs, copied locks, unreachable code) |
| `go test ./... -race` | Failing tests and **data races** |
| `govulncheck` | Known vulnerabilities in the Go standard library and your dependencies that your code actually reaches |

> [!NOTE]
> CI does **not** run `gofmt`. At the time of writing, `gofmt -l .` reports one file, `internal/httpapi/handlers_test.go`, whose struct fields and map literal are not aligned the way `gofmt` wants (two cosmetic differences). Run `gofmt -l .` before you commit; adding it to CI is a one-line follow-up.

> [!TIP]
> `govulncheck` can turn CI red *without any code change*, when a new advisory lands for the Go version in `go.mod`. The fix is usually to raise the `go` line (for example `1.26.10` to `1.26.12`). It is the build telling you a vulnerability database learned something new.

---

## 9. Add a test: a worked example

**Goal:** prove that `GET /api/v1/quotes/history?limit=7&before=2026-09-05` passes those exact values to the store. Today nothing checks that `limit` and `before` are *forwarded*.

**Step 1.** Let the fake remember what it was called with. Add two fields to `fakeStore` and record them in `History`:

*Illustration, not from the repo (this compiles and passes against the real code):*

```go
type fakeStore struct {
	// ... existing fields ...

	// What History was last called with.
	historyBefore *string
	historyLimit  int
}

func (f *fakeStore) History(ctx context.Context, before *string, limit int) ([]quote.Quote, *string, error) {
	f.historyBefore, f.historyLimit = before, limit
	return f.historyItems, f.historyCursor, f.historyErr
}
```

**Step 2.** Write the test:

```go
func TestHandleHistory_PassesQueryParametersToTheStore(t *testing.T) {
	fake := &fakeStore{historyItems: []quote.Quote{}}
	srv := NewServer(fake)
	req := httptest.NewRequest("GET", "/api/v1/quotes/history?limit=7&before=2026-09-05", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if fake.historyLimit != 7 {
		t.Errorf("limit = %d, want 7", fake.historyLimit)
	}
	if fake.historyBefore == nil || *fake.historyBefore != "2026-09-05" {
		t.Errorf("before = %v, want 2026-09-05", fake.historyBefore)
	}
}
```

**Step 3.** Run it, from `api/`:

```bash
go test ./internal/httpapi -run TestHandleHistory_PassesQueryParametersToTheStore -v
```

**Step 4.** *Make it fail on purpose*: temporarily change `parseLimit` to always return `20` and re-run. If the test does not go red, it is not testing what you think. (`AGENTS.md` asks for the same discipline: a bug fix starts with a failing test.)

---

## Recap

- Go tests are `Test…` functions in `_test.go` files beside the code; no framework needed.
- Handler tests use `httptest` and a hand-written `fakeStore`; store tests use real SQLite in memory (or a temp file).
- Table-driven tests with `t.Run` give each case its own name.
- Migrations are tested by building the *old* world first, then migrating.
- CI runs build, vet, `test -race` and govulncheck. It does not run `gofmt`.

## Check yourself

<details>
<summary>1. Why is <code>fakeStore</code> preferable to a mocking library here?</summary>

It is a few lines, it reads like data, and the compiler enforces that it still satisfies `QuoteStore`. A mock framework adds a dependency and a DSL for something a struct does just as well.
</details>

<details>
<summary>2. What does <code>t.Helper()</code> change?</summary>

When the helper fails the test, the reported file and line are the *caller's*, not the helper's, so you land on the test that set up the bad situation.
</details>

<details>
<summary>3. Why can <code>TestOpen_EnablesWALModeOnFileBackedDB</code> not use <code>:memory:</code>?</summary>

SQLite ignores `journal_mode=WAL` for in-memory databases, because WAL needs a real file for its `-wal` companion. The test uses `t.TempDir()`.
</details>

<details>
<summary>4. How do you test that a backfill works on rows that predate the migration?</summary>

`goose.UpTo(db, "migrations", 1)` to reach the old schema, insert rows as production would, then `goose.Up` to apply the new migration and assert on the result.
</details>

---

**Next:** [Chapter 07 · React for Angular developers](07-react-for-angular-developers.md)
