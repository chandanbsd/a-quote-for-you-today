# 02 · Go for C# developers

> Enough Go to read every line of the API, taught through the API's own code and compared with C# at each step.

| | |
|---|---|
| **You will learn** | Modules and packages · how a Go program starts · structs, methods and interfaces · errors as values · pointers, `nil`, slices and maps · `defer` · `context.Context` · `//go:embed` · the handful of gotchas that bite C# developers |
| **You should already know** | C# basics. Chapter [1](01-rosetta-stone.md) has the full C# ↔ Go table |
| **Reading time** | about 45 minutes |
| **Code touched** | `api/go.mod`, `api/cmd/server/main.go`, `api/internal/quote/quote.go`, `api/internal/httpapi/*.go`, `api/internal/store/sqlite.go` |

---

## 1. Why Go looks the way it does

Go was designed at Google for large teams writing network services. Its main goal is that **any Go file is readable by any Go programmer** in a few minutes. To get there, the designers left out a lot on purpose:

| C# has | Go has | The effect |
|---|---|---|
| Classes, inheritance, `virtual`/`override` | Structs, methods, interfaces. **No inheritance** | You compose small pieces instead of building hierarchies |
| Exceptions | **Errors are ordinary return values** | The failure path is visible on the page |
| Properties, events, delegates, attributes | Fields, functions, struct tags | Fewer concepts |
| Method overloading, optional parameters | **One function, one signature** | `Open` means exactly one thing |
| LINQ | `for` loops | You write the loop; it is five lines, not one |
| `async` / `await` | Plain blocking calls plus *goroutines* | No function colouring |
| A big formatting debate | **`gofmt`** formats every file the same way | Nobody argues about style |
| Dependency injection frameworks | Pass things as arguments | `main` wires everything by hand |

The result is a language you can learn in a weekend and *keep in your head*. The cost is a little repetition, which you will notice in every handler.

### The toolchain in one table

| You type | It does | .NET equivalent |
|---|---|---|
| `go build ./...` | Compile every package under here (and throw the result away; it is a check) | `dotnet build` |
| `go build -o server ./cmd/server` | Produce one **self-contained executable** (fully static when `CGO_ENABLED=0`, as in this repo's Containerfile) | `dotnet publish -r linux-x64 --self-contained` |
| `go run ./cmd/server` | Build and run | `dotnet run` |
| `go test ./...` | Run every `*_test.go` | `dotnet test` |
| `go test ./... -race` | The same, with the data-race detector | (no direct equivalent) |
| `go vet ./...` | Static checks for suspicious code | Roslyn analyzers |
| `gofmt -w .` / `go fmt ./...` | Rewrite files into the one canonical format | `dotnet format` |
| `go mod tidy` | Fix `go.mod` and `go.sum` to match the imports | `dotnet restore` + tidying `.csproj` |

> [!TIP]
> Run the three checks this repository's CI runs, from `api/`: `go build ./... && go vet ./... && go test ./... -race`.

---

## 2. Modules and packages

### The module: `go.mod`

**`api/go.mod`**

```go
module github.com/chandanbsd/a-quote-for-you-today/api

go 1.26.12
```

A **module** is a tree of Go code with a `go.mod` at its root. The first line is its *name*, which doubles as the **import prefix** for every package inside it. The `go` line is the language/toolchain version.

> **Coming from C#:** `go.mod` is the `.csproj` (name, target framework, `PackageReference`s). `go.sum` is `packages.lock.json`: a file of hashes so a build is reproducible and tamper-evident.

The rest of the file lists dependencies. You will notice every one is marked `// indirect`:

```go
	github.com/pressly/goose/v3 v3.28.0 // indirect
```

> [!NOTE]
> `// indirect` normally means "needed only by one of your dependencies, not imported by your own code". Here goose and the SQLite driver *are* imported directly by `store/sqlite.go`, so the markers are stale: running `go mod tidy` would remove them. It is harmless (the build is unaffected) but untidy, and a good example of why Go ships `go mod tidy`.

### The package: a directory

In Go, **a package is a directory**, and every `.go` file in it begins with the same `package name` line. There is no `namespace` block and no project file listing files; the directory *is* the unit.

```text
api/
├── go.mod
├── cmd/server/            package main      ← an executable
├── internal/quote/        package quote     ← the domain type
├── internal/httpapi/      package httpapi   ← HTTP layer
└── internal/store/        package store     ← SQLite layer
```

Three rules to remember:

1. **`package main` with a `func main()` is a program.** Every other package is a library. `cmd/<name>/` is only a convention for "an executable lives here".
2. **Capitalised names are public; lowercase names are private to the package.** There is no `public` or `private` keyword. `store.Open` can be called from outside; `scanQuote` cannot.
3. **A folder called `internal/` can only be imported by code inside its parent folder.** Here that means only code under `api/` can import `api/internal/store`. It is the compiler enforcing "this is not a public library", the way C#'s `internal` does for an assembly.

Imports are always full paths, grouped by convention (standard library first, then everything else):

**`api/cmd/server/main.go`**

```go
import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/community"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/httpapi"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
)
```

You then use the *last segment* as the qualifier: `httpapi.NewServer`, `store.Open`, `community.Open`, `http.Server`, `time.Second`, `filepath.Join`.

> [!IMPORTANT]
> An **unused import or an unused local variable is a compile error**, not a warning. That is why you will never see dead code piling up in Go.

---

## 3. A program, line by line

Here is the entire entry point of the API. Read it once, then we take it apart.

**`api/cmd/server/main.go`**

```go
package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/community"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/httpapi"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
)

type config struct {
	dbPath          string
	communityDBPath string
	port            string
}

func loadConfig() config {
	dbPath := getenvDefault("DATABASE_PATH", "./quotes.db")
	return config{
		dbPath: dbPath,
		// By default community.db sits next to quotes.db: the production
		// container sets DATABASE_PATH only, and that folder is the only one
		// it can write to. So the deploy needs no compose change for it.
		communityDBPath: getenvDefault("COMMUNITY_DATABASE_PATH", filepath.Join(filepath.Dir(dbPath), "community.db")),
		port:            getenvDefault("PORT", "8080"),
	}
}

func getenvDefault(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	cfg := loadConfig()

	st, err := store.Open(cfg.dbPath)
	if err != nil {
		log.Fatalf("open store at %s: %v", cfg.dbPath, err)
	}
	defer st.Close()

	// Opening it here runs its migrations at start-up, as quotes.db's are.
	// Nothing reads or writes it yet: the endpoints arrive in the next PRs.
	communityStore, err := community.Open(cfg.communityDBPath)
	if err != nil {
		log.Fatalf("open community store at %s: %v", cfg.communityDBPath, err)
	}
	defer communityStore.Close()

	handler := httpapi.NewServer(st)
	addr := ":" + cfg.port
	log.Printf("quote-api listening on %s (db=%s, community db=%s)", addr, cfg.dbPath, cfg.communityDBPath)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
```

### 3.1 Types and literals

**`api/cmd/server/main.go`**

```go
type config struct {
	dbPath          string
	communityDBPath string
	port            string
}
```

A `struct` is a bag of fields: the closest thing to a C# `record` or a plain class with fields only. The field name comes **first**, then the type (`dbPath string`, the opposite of `string dbPath`). The type is lowercase, so it is private to the package. There is no constructor and no getter.

**`api/cmd/server/main.go`**

```go
func loadConfig() config {
	dbPath := getenvDefault("DATABASE_PATH", "./quotes.db")
	return config{
		dbPath: dbPath,
		// By default community.db sits next to quotes.db: the production
		// container sets DATABASE_PATH only, and that folder is the only one
		// it can write to. So the deploy needs no compose change for it.
		communityDBPath: getenvDefault("COMMUNITY_DATABASE_PATH", filepath.Join(filepath.Dir(dbPath), "community.db")),
		port:            getenvDefault("PORT", "8080"),
	}
}
```

`config{ dbPath: …, port: … }` is a **composite literal**: you create a value by naming its fields, like a C# object initialiser (`new Config { DbPath = … }`). The trailing comma is required when the closing brace is on its own line. The function returns the struct *by value*.

`dbPath := …` declares a local variable and infers its type, like C#'s `var`. It is read twice: once for the field, once to put `community.db` in the same folder (`filepath.Dir` is C#'s `Path.GetDirectoryName`, `filepath.Join` its `Path.Combine`).

### 3.2 Functions, multiple results and the short `if`

**`api/cmd/server/main.go`**

```go
func getenvDefault(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
```

- `key, def string` declares **two parameters of the same type**.
- The return type goes **after** the parameter list.
- `if v := os.Getenv(key); v != ""` is an `if` with an **initialiser statement**: `v` exists only inside the `if` and its `else`. You will see `if err := …; err != nil` constantly.
- There are no parentheses around the condition, but the braces are mandatory.

> **Coming from C#:** there is no `?:` ternary. You write the `if`. There is also no `Environment.GetEnvironmentVariable(...) ?? "default"`; `getenvDefault` *is* that helper.

### 3.3 `main`: wiring by hand

**`api/cmd/server/main.go`**

```go
	cfg := loadConfig()

	st, err := store.Open(cfg.dbPath)
	if err != nil {
		log.Fatalf("open store at %s: %v", cfg.dbPath, err)
	}
	defer st.Close()
```

Four things happen in these few lines, and each is a core Go idea.

1. **`:=` declares and assigns.** `cfg := loadConfig()` makes a new variable and infers its type. It only works inside functions. (`var cfg config = loadConfig()` is the long form you will almost never see.)
2. **A function can return several values.** `store.Open` returns `(*Store, error)`. The caller must take both (or write `_` to discard one on purpose).
3. **`if err != nil` is the error handling.** There is no `try`. We come back to this in section 5.
4. **`defer` schedules a call to run when the *enclosing function* returns**, whichever way it returns. It is Go's `finally` / `using`. Deferred calls run last-in, first-out.

> [!NOTE]
> In *this* program, `defer st.Close()` never actually runs. `main` only ends by calling `log.Fatal`, which calls `os.Exit(1)` immediately, and `os.Exit` skips deferred calls. It is harmless here (SQLite's write-ahead log is crash-safe, and the process is dying anyway), but it is the classic Go surprise, and section 8 demonstrates it.

### 3.4 Pointers and the server value

**`api/cmd/server/main.go`**

```go
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
```

- `&http.Server{…}` creates the struct and takes **its address**, giving a `*http.Server` (a pointer). Go has no class/struct split: everything is a value, and you *choose* to share one by passing a pointer.
- `5 * time.Second` is a typed constant of type `time.Duration`: there is no `TimeSpan.FromSeconds(5)`, you multiply.
- The four timeouts are not decoration. They defend against slow clients holding connections open (a "slowloris" attack). Kestrel has similar knobs under `KestrelServerLimits`.
- `ListenAndServe` **blocks** until the server fails; it only ever returns an error.

---

## 4. Methods, interfaces and zero values

### 4.1 Methods live outside the struct

**`api/internal/httpapi/handlers.go`**

```go
type handler struct {
	store QuoteStore
}

func (h *handler) handleHealthz(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte("ok"))
}
```

The part in parentheses before the method name, `(h *handler)`, is the **receiver**: it is the C# `this`, but you name it yourself (`h`) and declare it explicitly. Because it is `*handler`, the method receives a pointer to the struct, so it can read (and, if it wanted, modify) the real value instead of a copy.

| | C# | Go |
|---|---|---|
| Declared | inside the `class { }` | anywhere in the same package, outside the type |
| `this` | implicit | the named receiver |
| Pointer vs value | decided by `class` vs `struct` | decided **per method** by `*T` vs `T` |
| Convention | | if one method needs a pointer receiver, give them all pointer receivers |

### 4.2 Interfaces are satisfied, not declared

**`api/internal/httpapi/server.go`**

```go
type QuoteStore interface {
	TodayQuote(ctx context.Context) (quote.Quote, error)
	History(ctx context.Context, before *string, limit int) (items []quote.Quote, nextCursor *string, err error)
	Image(ctx context.Context, id int64) (data []byte, contentType string, err error)
}
```

This says: "*anything* with these three methods is a `QuoteStore`". The type `store.Store` never writes `implements QuoteStore`. It just happens to have the methods, and that is enough.

```mermaid
flowchart LR
  subgraph httpapi["package httpapi (the consumer)"]
    iface["interface QuoteStore<br/>TodayQuote · History · Image"]
    h["handler { store QuoteStore }"]
    h --> iface
  end
  subgraph store["package store (the provider)"]
    s["struct Store<br/>TodayQuote · History · Image"]
  end
  subgraph tests["package httpapi tests"]
    f["struct fakeStore<br/>TodayQuote · History · Image"]
  end
  s -. "satisfies (implicitly)" .-> iface
  f -. "satisfies (implicitly)" .-> iface
```

Two consequences you should internalise:

1. **The interface belongs to the code that *uses* it.** `httpapi` declares exactly the three methods it needs. `store` knows nothing about `httpapi` and does not import it. In C# you would more often put `IQuoteStore` next to (or beneath) the implementation.
2. **Test doubles are free.** `fakeStore` in the tests is a four-line struct. No mocking library, no `Mock<IQuoteStore>`.

The compiler checks the match where you *use* the value. In `main.go`, `httpapi.NewServer(st)` only compiles if `*store.Store` has all three methods with the exact signatures.

> **Coming from C#:** this is structural typing (like TypeScript) rather than nominal typing (like C#). It is also why Go has no `abstract class`: you do not need a base to share a shape.

### 4.3 Zero values replace most `null`s

Every Go type has a **zero value** that is valid and usable: `0` for numbers, `""` for strings, `false`, `nil` for pointers/slices/maps/interfaces, and a struct of zero fields. A declared-but-unassigned variable is never "uninitialised".

**`api/internal/quote/quote.go`**

```go
type Quote struct {
	ID               int64
	UUID             string
	Text             string
	Author           *string
	HasImage         bool
	ImageContentType *string
	PublishedOn      *string
	// Themes are the lower-case words the owner tagged this quote with, such as
	// "hope" or "philosophy", sorted. A quote nobody tagged has none: the slice is
	// nil, which Go treats as an empty list (the HTTP layer sends it as []).
	Themes []string
}
```

`Text` is a plain `string`: always present (database column `NOT NULL`). `Author` is `*string`: **a pointer is how Go says "maybe absent"**. `nil` means "no author"; otherwise it points at a string. (C# 8's `string?` plays the same role.) `Themes` is a slice, and a `nil` slice is already a usable empty list: `len` gives 0, `range` runs zero times and `append` works on it, so a quote nobody tagged needs no special case in the Go code. The one place the difference shows is JSON, which writes a nil slice as `null` (chapter [5](05-api-http.md)). The comment above the struct explains why dates are strings too:

**`api/internal/quote/quote.go`**

```go
// Quote is the shared domain type returned by the store and consumed by
// the HTTP layer. Dates are ISO strings ("YYYY-MM-DD"), never time.Time —
// SQLite has no native date type and string comparison already sorts
// them correctly.
```

---

## 5. Errors are values

### 5.1 The convention

A function that can fail returns an `error` as its **last** result. `nil` means success. The caller checks it **immediately**:

```go
st, err := store.Open(cfg.dbPath)
if err != nil {
    log.Fatalf("open store at %s: %v", cfg.dbPath, err)
}
```

`error` is just a one-method interface (`Error() string`). There are no exception types, no stack unwinding, and no `finally`.

| C# | Go |
|---|---|
| `try { x = Foo(); } catch (IOException e) { … }` | `x, err := Foo(); if err != nil { … }` |
| `throw new InvalidOperationException("…")` | `return fmt.Errorf("…")` |
| `catch (NotFoundException)` | `if errors.Is(err, ErrNotFound)` |
| `throw new X("msg", inner)` | `fmt.Errorf("msg: %w", err)` |
| An unhandled exception crashes the request | An *unchecked* error silently continues with a zero value |

That last row is the price. The compiler does not force you to look at `err`. The discipline is: **every call that returns an error is followed by `if err != nil`**, and you will read hundreds of them.

### 5.2 A sentinel error

**`api/internal/quote/quote.go`**

```go
var ErrNotFound = errors.New("not found")
```

This is a package-level variable holding one specific error value. Code that means "there is no such row" returns *this* value, and code that cares compares against it.

### 5.3 Wrapping adds context, `errors.Is` sees through it

**`api/internal/store/sqlite.go`**

```go
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
```

`%w` **wraps**: the new error's message reads `open database: <inner message>`, and the inner error is still reachable. That is how a deeply nested failure produces a readable chain, and how `errors.Is` can still find the sentinel afterwards. I ran the following to check the details (the output is real, from Go 1.26):

*Illustration, not from the repo:*

```go
var ErrNotFound = errors.New("not found")

func find(id int) (Quote, error) {
	if id != 1 {
		return Quote{}, fmt.Errorf("find quote %d: %w", id, ErrNotFound)
	}
	return Quote{ID: 1, Text: "hi"}, nil
}

_, err := find(2)
fmt.Println("err         :", err)                          // find quote 2: not found
fmt.Println("Is NotFound :", errors.Is(err, ErrNotFound))  // true
fmt.Println("== NotFound :", err == ErrNotFound)           // false
```

> [!WARNING]
> Always use **`errors.Is`**, never `==`, once anything might have wrapped the error. The `==` above is `false` even though the error "is" `ErrNotFound`.

### 5.4 What the handlers do with them

**`api/internal/httpapi/handlers.go`**

```go
	q, err := h.store.TodayQuote(r.Context())
	if errors.Is(err, quote.ErrNotFound) {
		writeError(w, http.StatusNotFound, "no quote available for today")
		return
	}
	if err != nil {
		log.Printf("httpapi: today: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
```

Three branches, each the right response for its meaning. Note the third: the real error goes to the **server log**, but the client only gets the generic `"internal error"`. Never leak database messages to callers. It is also the rule of thumb for Go errors: **handle an error once**. Either return it (adding context) or deal with it (log + respond), not both.

---

## 6. Pointers, `nil`, slices and maps

### 6.1 Pointers in thirty seconds

```go
q1 := Quote{ID: 1}
q2 := q1        // a COPY: structs are values
q2.ID = 99
p := &q1        // p holds q1's ADDRESS
p.ID = 7        // writes through to q1 (Go auto-dereferences with the dot)
// q1.ID is 7, q2.ID is 99
```

There is no pointer arithmetic. A pointer is simply "a reference that may be nil". In practice you meet them in three places: `*string` for optional values, `*T` receivers, and `&T{…}` to create something you intend to share.

### 6.2 The database edge: `sql.NullString`

Reading a nullable column needs somewhere to put "no value". The store scans into `sql.NullString` (a string plus a `Valid` flag) and converts to the domain's `*string`:

**`api/internal/store/sqlite.go`**

```go
func nullableString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}
```

> **Coming from C#:** `Valid` is `HasValue`; the whole thing is `string?`. The conversion lives in one tiny function so the rest of the code never sees `sql.NullString`.

### 6.3 Slices and maps

A **slice** (`[]T`) is Go's `List<T>`: a growable view over an array. A **map** (`map[K]V`) is `Dictionary<K,V>`.

**`api/internal/store/sqlite.go`**

```go
	items := make([]quote.Quote, 0, limit)
	for rows.Next() {
		q, err := scanQuote(rows)
		if err != nil {
			return nil, nil, fmt.Errorf("scan history row: %w", err)
		}
		items = append(items, q)
	}
```

- `make([]quote.Quote, 0, limit)` creates an **empty** slice with room for `limit` elements (length 0, capacity `limit`).
- `append` returns the (possibly new) slice. You must assign it back: `items = append(items, q)`.
- A `for` loop is the only loop: `for rows.Next() { … }` is a `while`; `for i, v := range xs { … }` is a `foreach`.

**`api/internal/store/sqlite.go`**

```go
	var nextCursor *string
	if len(items) > limit {
		items = items[:limit]
		cursor := *items[limit-1].PublishedOn
		nextCursor = &cursor
	}
```

- `items[:limit]` is **slicing**: the first `limit` elements, without copying.
- `*items[limit-1].PublishedOn` **dereferences** the `*string` to get the `string`.
- `nextCursor = &cursor` stores the address of a local variable. In C# this would be a lifetime bug; in Go the compiler moves `cursor` to the heap automatically ("escape analysis").

### 6.4 The nil-slice trap

A `nil` slice and an empty slice behave the same in Go code but **serialise differently to JSON**. This is the reason the history handler allocates with `make`:

*Illustration, not from the repo (run with Go 1.26):*

```go
var nilItems []string
a, _ := json.Marshal(resp{Items: nilItems})
b, _ := json.Marshal(resp{Items: make([]string, 0)})
// a: {"items":null,"next":null}
// b: {"items":[],"next":null}
```

An app that does `response.items.map(...)` crashes on `null`. The handler therefore builds its list with `make`, and a test pins the output `{"items":[],"next_cursor":null}`:

**`api/internal/httpapi/handlers.go`**

```go
	respItems := make([]historyItem, 0, len(items))
```

---

## 7. `context.Context`

Every store method takes a `ctx context.Context` as its first parameter:

**`api/internal/httpapi/server.go`**

```go
	TodayQuote(ctx context.Context) (quote.Quote, error)
```

A `Context` carries a **deadline and a cancellation signal** for one unit of work, here "one HTTP request". The server creates it; if the client disconnects, the context is cancelled, and `QueryRowContext(ctx, …)` stops waiting on the database.

**`api/internal/httpapi/handlers.go`**

```go
	q, err := h.store.TodayQuote(r.Context())
```

> **Coming from C#:** this is `CancellationToken`, passed explicitly and conventionally first. There is no ambient "current request" the way `HttpContext.Current` once was, and nothing is hidden in thread-local storage.

---

## 8. `defer`, in a demonstration

`defer` appears next to every resource that needs closing:

**`api/internal/store/sqlite.go`**

```go
	defer rows.Close()
```

Three rules, verified by running real Go:

*Illustration, not from the repo (output shown as comments):*

```go
func deferOrder() {
	for i := 1; i <= 3; i++ {
		defer fmt.Println("deferred", i)
	}
	x := "before"
	defer fmt.Println("defer saw x =", x) // arguments are evaluated NOW
	x = "after"
	fmt.Println("body done, x =", x)
}
// body done, x = after
// defer saw x = before
// deferred 3
// deferred 2
// deferred 1
```

1. Deferred calls run **after** the function body, in **last-in, first-out** order.
2. A deferred call's **arguments are evaluated when `defer` executes**, not when it runs.
3. `os.Exit` (and therefore `log.Fatal`) **skips deferred calls**.

---

## 9. Two kinds of "magic" that Go does have

### 9.1 `//go:embed`: files compiled into the binary

**`api/internal/store/sqlite.go`**

```go
//go:embed migrations/*.sql
var migrationsFS embed.FS
```

The comment above the variable is a compiler **directive**: it makes the build copy every `migrations/*.sql` file *into the executable*, exposed as a read-only file system. That is why the container image needs nothing but the binary, and why a migration can never be "forgotten" at deploy time. (Chapter [4](04-api-database.md) shows what reads it.)

> **Coming from C#:** embedded resources (`<EmbeddedResource Include="…"/>`), except it is one line and typed.

### 9.2 Blank imports: importing for side effects

**`api/internal/store/sqlite.go`**

```go
	_ "modernc.org/sqlite"
```

Importing a package with the **blank identifier** `_` means "run this package's initialisation but I will not call anything from it directly". The SQLite driver registers itself under the name `"sqlite"` in its `init()` function. Code then asks `database/sql` for `sql.Open("sqlite", path)` and never mentions the driver package again.

> **Coming from C#:** `DbProviderFactories.RegisterFactory(...)`, done by the act of referencing the package.

---

## 10. Concurrency: what you do not have to write

The word "goroutine" is on every Go brochure, and this code base uses **none**. You still run on them, so know three facts:

1. `net/http` starts **a goroutine per request**. Two requests can run `handleToday` at the same moment.
2. Therefore shared data must be safe to use concurrently. Here the only shared things are the `handler` struct (read-only after startup) and `*sql.DB`, which is a **connection pool designed for concurrent use**.
3. `go test -race` instruments the program and reports unsynchronised access. CI runs it for exactly this reason.

If you ever write `go someFunc()` or a `chan`, you are taking on the same care as writing multi-threaded C#.

---

## 11. Formatting and naming, enforced by tools

- **`gofmt` decides layout**: tabs for indentation, braces on the same line, import ordering. Editors run it on save. There is nothing to configure.
- **Capitalisation is visibility** (section 2). `Store`, `Open`, `Close` are public API; `scanQuote`, `nullableString`, `rowScanner` are internals.
- **Names are short and local.** A receiver is `h` or `s`, not `this` or `handler`. The smaller the scope, the shorter the name (`q`, `w`, `r`, `i`).
- **Doc comments** are plain `//` lines directly above the declaration, starting with the name (`// Open opens …`). Tools show them on hover.
- **Files are lower-case, named for their content**: `sqlite.go`, `handlers.go`, `server.go`, `dto.go`. Tests sit beside the code in `*_test.go`.

---

## 12. Gotchas for C# developers

| Gotcha | What happens | The fix |
|---|---|---|
| **Shadowing with `:=`** | `err := …` inside an inner block creates a *new* `err`, hiding the outer one. The outer stays `nil` | Use `=` when you mean to assign; keep scopes small |
| **Forgetting `if err != nil`** | The program continues with a zero value | Make it muscle memory; `go vet` and linters catch some |
| **`log.Fatal` / `os.Exit` skip `defer`** | Cleanup does not run | Only call them in `main`, where exiting is the point |
| **Nil map write panics** | `var m map[string]int; m["a"] = 1` panics | `m := map[string]int{}` or `make` |
| **Nil slice marshals to `null`** | JSON clients break | Build lists with `make([]T, 0, n)` |
| **`==` on errors** | Misses wrapped errors | `errors.Is` / `errors.As` |
| **Copying structs** | Assignment and passing copy the whole value | Pass `*T` when you mean to share or to avoid big copies |
| **Date formatting layouts** | `Format("2006-01-02")` uses the *reference date* `Mon Jan 2 15:04:05 MST 2006`, not `yyyy-MM-dd` | Memorise `2006-01-02 15:04:05` |
| **Loop-variable capture** | Before Go 1.22, closures in a `for` shared one variable. Since 1.22 each iteration has its own | Nothing: this repo requires 1.26 |
| **Unused things don't compile** | A variable, import or label left over is an error | Delete it, or `_ =` it deliberately |

The date one deserves its demonstration, because it looks like a typo the first time:

**`api/internal/store/sqlite.go`**

```go
	today := time.Now().UTC().Format("2006-01-02")
```

`"2006-01-02"` is not an example date: it is the **layout language**. Go picks `1` (month), `2` (day), `3`/`15` (hour), `4` (minute), `5` (second) and `2006` (year) from one reference moment. Format `15 October 2026` with `"02/01/06"` and you get `15/10/26`.

---

## Recap

- A module (`go.mod`) contains packages (directories). Capital letter = exported. `internal/` = private to the module.
- `main` wires everything by hand: build config, open the store, build the handler, listen.
- Structs hold data, methods are declared outside with a receiver, interfaces are satisfied implicitly and usually defined by the consumer.
- Errors are returned, wrapped with `%w`, tested with `errors.Is`, and handled once.
- Pointers mean "optional" or "shared"; zero values replace most nulls; slices and maps need `make`.
- `defer` runs at function exit, LIFO, and not on `os.Exit`.
- `context.Context` is the cancellation token.
- `//go:embed` compiles files into the binary; `_` imports register drivers.

## Check yourself

<details>
<summary>1. <code>func (s *Store) Close() error</code>: what are <code>s</code> and <code>*Store</code>?</summary>

`s` is the receiver name (Go's explicit `this`), and `*Store` says the method gets a pointer to the `Store` value rather than a copy. Because `Close` and the other methods are on the pointer, callers hold a `*Store`, which is what `store.Open` returns.
</details>

<details>
<summary>2. Why does <code>httpapi</code> not import <code>store</code>?</summary>

It does not need to. It declares the `QuoteStore` interface with exactly the methods it uses, and `main.go` (which imports both) passes a `*store.Store` where a `QuoteStore` is expected. Dependencies point *toward* the abstraction, and the handlers can be tested with a fake.
</details>

<details>
<summary>3. A handler gets <code>err != nil</code> from the store and it is <em>not</em> <code>ErrNotFound</code>. What should the client see, and what should the log see?</summary>

The client sees a 500 with the generic message `"internal error"`. The log sees the real error (`log.Printf("httpapi: today: %v", err)`). That keeps internal details private while still letting you debug.
</details>

<details>
<summary>4. What is the difference between <code>make([]T, 0, 20)</code> and <code>var xs []T</code> for JSON output?</summary>

`make(…)` is an empty, non-nil slice and marshals to `[]`. `var xs []T` is a nil slice and marshals to `null`.
</details>

<details>
<summary>5. Why is there a blank import <code>_ "modernc.org/sqlite"</code>?</summary>

To run the driver package's `init()`, which registers it with `database/sql` under the name `"sqlite"`. Nothing from the package is called by name afterwards.
</details>

---

**Next:** [Chapter 03 · The API's architecture](03-api-architecture.md)
