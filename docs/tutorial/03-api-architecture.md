# 03 · The API's architecture

> Four small packages, one direction of dependency, and a `main` function that wires them together by hand.

| | |
|---|---|
| **You will learn** | The package layout and why it is shaped that way · the composition root · configuration · the life of one request through the layers · what the API deliberately leaves out |
| **You should already know** | Chapter [2](02-go-for-csharp-developers.md) (Go syntax, interfaces, errors) |
| **Reading time** | about 25 minutes |
| **Code touched** | `api/cmd/server/main.go`, `api/internal/httpapi/server.go`, `api/internal/quote/quote.go`, `api/compose.yaml` |

---

## 1. The shape in one picture

```mermaid
flowchart TD
  main["<b>cmd/server</b><br/>package main<br/>reads config, wires, listens"]
  httpapi["<b>internal/httpapi</b><br/>routes · handlers · JSON shapes · CORS"]
  store["<b>internal/store</b><br/>SQLite · migrations"]
  quote["<b>internal/quote</b><br/>Quote type · ErrNotFound"]
  goose["pressly/goose<br/>(migrations)"]
  sqlite["modernc.org/sqlite<br/>(driver)"]

  main --> httpapi
  main --> store
  httpapi --> quote
  store --> quote
  store --> goose
  store --> sqlite
```

That is the **entire** import graph of production code (checked with `go list`). Three observations:

1. **`quote` imports nothing.** It is the shared vocabulary: the `Quote` struct and one sentinel error.
2. **`httpapi` and `store` never import each other.** They only meet inside `main`. Neither can reach into the other's internals.
3. **Third-party code is confined to `store`.** If you changed database, `httpapi` would not notice.

> **Coming from C#:** this is a miniature "clean architecture": a domain type in the middle, an HTTP adapter on one side, a persistence adapter on the other, and the composition root outside everything. The difference is how little ceremony it needs. There is no `IQuoteRepository` project, no DI container and no `Startup` class.

---

## 2. What each package is for

| Package | Files | Lines | Single responsibility | Knows about |
|---|---|---:|---|---|
| `quote` | `quote.go` | 21 | The data shape everyone agrees on, and the "not found" signal | nothing |
| `httpapi` | `server.go`, `handlers.go`, `dto.go` | 210 | Turn HTTP requests into store calls and results into JSON | `quote` |
| `store` | `sqlite.go`, `migrations/*.sql` | 175 + 64 | Open the database, migrate it, run queries, map rows to `quote.Quote` | `quote`, SQL |
| `main` (`cmd/server`) | `main.go` | 55 | Read config, build the pieces, start listening | everything |

A useful test of a layer: **what would you have to change if…**

| If you… | You change | Nothing else moves because… |
|---|---|---|
| Rename a JSON field | `httpapi/dto.go` | The domain type and SQL are untouched |
| Add a column to the table | a new migration, `store/sqlite.go` | The handlers only see `quote.Quote` |
| Add an endpoint | `httpapi` (route + handler), the `QuoteStore` interface, `store` | `main` is unchanged unless it needs new config |
| Move from SQLite to PostgreSQL | `store` only | `httpapi` depends on an interface |

---

## 3. The composition root

Every non-trivial program has one place where concrete things are chosen and connected. Here it is `main`:

**`api/cmd/server/main.go`**

```go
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
```

Read it as a recipe:

1. Read configuration from the environment.
2. Build the **store** (this also migrates the database; chapter [4](04-api-database.md)).
3. Open the **community store**: a second SQLite file, `community.db`, for the quotes people write in the app. It has its own migrations and is kept apart so that nothing written by users can touch `quotes.db`. No route uses it yet.
4. Build the **HTTP handler** and hand it the store.
5. Start serving (the next lines, covered in chapter [2](02-go-for-csharp-developers.md)).

If you know ASP.NET Core, the same wiring looks like this *(illustration, not from the repo)*:

```csharp
var builder = WebApplication.CreateBuilder(args);

// "services.AddSingleton<IQuoteStore, SqliteQuoteStore>()", the DI container's job:
builder.Services.AddSingleton<IQuoteStore>(_ =>
    new SqliteQuoteStore(builder.Configuration["DATABASE_PATH"] ?? "./quotes.db"));
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin()));

var app = builder.Build();
app.UseCors();                                   // middleware pipeline
app.MapGet("/api/v1/quote/today",                // routing
    async (IQuoteStore store, CancellationToken ct) => Results.Ok(await store.TodayQuoteAsync(ct)));
app.Run();
```

| ASP.NET Core | This Go program |
|---|---|
| `WebApplication.CreateBuilder` + `AddSingleton` | `loadConfig()`, `store.Open(...)` |
| The DI container resolves `IQuoteStore` into handlers | `httpapi.NewServer(st)` passes it explicitly |
| `app.UseCors()` | `withCORS(mux)` wraps the router |
| `app.MapGet(...)` | `mux.HandleFunc("GET /...", ...)` |
| `app.Run()` | `srv.ListenAndServe()` |

There is no framework in the middle. **"Dependency injection" is a function call with arguments.** The benefit is that you can read `main` top to bottom and know the entire object graph.

---

## 4. Configuration

The API has exactly three settings, all environment variables:

**`api/cmd/server/main.go`**

```go
func loadConfig() config {
	dbPath := getenvDefault("DATABASE_PATH", "./quotes.db")
	return config{
		dbPath: dbPath,
		// ...
		communityDBPath: getenvDefault("COMMUNITY_DATABASE_PATH", filepath.Join(filepath.Dir(dbPath), "community.db")),
		port:            getenvDefault("PORT", "8080"),
	}
}
```

| Variable | Default | Meaning | Set by |
|---|---|---|---|
| `DATABASE_PATH` | `./quotes.db` | Where the SQLite file lives (created if missing) | `compose.yaml` → `/data/quotes.db` in the container |
| `COMMUNITY_DATABASE_PATH` | `community.db` in the folder of `DATABASE_PATH` | Where the community database lives (created if missing) | Nobody yet: the default puts it in `/data`, the one folder the container can write to |
| `PORT` | `8080` | TCP port to listen on, inside the container | `compose.yaml` |

In the container, the data directory is a **mounted volume**, so the database survives redeploys:

**`api/compose.yaml`**

```yaml
    environment:
      DATABASE_PATH: /data/quotes.db
      PORT: 8080
    volumes:
      - ${DATA_DIR:-./data}:/data
```

`${DATA_DIR:-./data}` is shell-style "use `$DATA_DIR`, or `./data` if unset". A production setup would rather *require* it to be set, with `${DATA_DIR:?message}`.

Configuration is even **tested**:

**`api/cmd/server/main_test.go`**

```go
func TestLoadConfig_EnvOverrides(t *testing.T) {
	t.Setenv("DATABASE_PATH", "/data/quotes.db")
	t.Setenv("COMMUNITY_DATABASE_PATH", "/other/community.db")
	t.Setenv("PORT", "9090")

	cfg := loadConfig()

	if cfg.dbPath != "/data/quotes.db" {
		t.Errorf("dbPath = %q, want %q", cfg.dbPath, "/data/quotes.db")
	}
// ...
```

`t.Setenv` sets a variable for the duration of one test and restores it afterwards: the Go equivalent of a test fixture that fiddles with `Environment.SetEnvironmentVariable` and cleans up for you.

---

## 5. One request through the layers

This is the same journey as chapter [0](00-big-picture.md)'s diagram, but zoomed in on the Go side and named after the actual functions.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant Srv as http.Server
  participant CORS as withCORS
  participant Mux as ServeMux
  participant H as handler.handleToday
  participant St as store.Store
  participant DB as SQLite file

  C->>Srv: GET /api/v1/quote/today
  Note over Srv: its own goroutine,<br/>timeouts apply
  Srv->>CORS: ServeHTTP(w, r)
  CORS->>CORS: w.Header().Set("Access-Control-Allow-Origin", "*")
  CORS->>Mux: next.ServeHTTP(w, r)
  Mux->>H: matches "GET /api/v1/quote/today"
  H->>St: TodayQuote(r.Context())
  St->>DB: QueryRowContext(ctx, SELECT ... LIMIT 1)
  DB-->>St: row
  St->>St: scanQuote(row) maps to quote.Quote
  St-->>H: quote.Quote, nil
  H->>H: build todayResponse DTO
  H-->>C: writeJSON(w, 200, dto)
```

Notice the **onion**: `withCORS` wraps the mux, the mux selects a handler, the handler calls an interface, the store calls SQL. Each layer only talks to its neighbour, and the response unwinds the same way.

The code for the first half is five lines:

**`api/internal/httpapi/server.go`**

```go
func NewServer(store QuoteStore) http.Handler {
	h := &handler{store: store}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/quote/today", h.handleToday)
// ...
	return withCORS(mux)
}
```

Chapter [5](05-api-http.md) covers each piece in detail. For now, hold on to this: **`NewServer` returns an `http.Handler`**, which is just "something that can answer a request". The `http.Server` in `main` neither knows nor cares what is inside.

---

## 6. Why the dependency points inward

Draw the arrows between the packages that *use* each other, and then ask which way the knowledge flows.

```mermaid
flowchart LR
  subgraph outer["Edges (replaceable)"]
    A["httpapi<br/>speaks HTTP + JSON"]
    B["store<br/>speaks SQL"]
  end
  subgraph inner["Centre (stable)"]
    Q["quote<br/>Quote, ErrNotFound"]
  end
  A --> Q
  B --> Q
```

- The **centre knows nothing** about HTTP or SQL.
- Each **edge knows the centre** and one outside technology.
- A fake store in a test is just another edge.

The practical payoff shows up in the tests. Handler tests need no database, and store tests need no HTTP server:

| Test layer | What is real | What is faked | Chapter |
|---|---|---|---|
| Handler tests (`httpapi`) | Router, handlers, JSON | The whole store (`fakeStore`) | [6](06-api-tests.md) |
| Store tests (`store`) | SQL, migrations, SQLite (in memory) | Nothing | [6](06-api-tests.md) |
| Config test (`main`) | `loadConfig` | Environment | [6](06-api-tests.md) |

---

## 7. Process lifecycle

| Moment | What happens | Where |
|---|---|---|
| **Start** | Read env → open database → set pragmas → run migrations → build handler → listen. If *any* step before listening fails, the process logs and **exits with status 1** | `main`, `store.Open` |
| **Serving** | One goroutine per request; the connection pool is shared | `net/http`, `database/sql` |
| **Crash or deploy** | Process exits; the container manager restarts it (`restart: unless-stopped`) | `compose.yaml` |
| **Stop** | The process receives a signal and dies. There is **no graceful shutdown code**: in-flight requests are cut, which is acceptable for a read-only service with sub-millisecond queries | none |

> [!NOTE]
> **`/healthz` only proves the process is up.** `handleHealthz` writes `ok` without touching the database. In production the proxy polls it to decide whether to send requests here. A database that is unreadable would still report healthy until a real request failed. That is a reasonable trade for a read-only service on one server, but know it before you rely on it.

---

## 8. What the API deliberately leaves out

Knowing the *absences* is half of knowing the architecture.

| Absent | Why that is fine here | Where the job is done instead |
|---|---|---|
| **Authentication / authorisation** | All data is public and read-only | n/a |
| **Write endpoints** | Quotes are curated by hand | `sqlite3` run on the server ([`api/README.md`](../../api/README.md#adding-quotes)) |
| **TLS** | A reverse proxy does it better | Caddy |
| **Rate limiting** | Same | Caddy, with its rate-limit plugin |
| **Compression, security headers** | Same | Caddy (`encode gzip`, `header { … }`) |
| **Caching headers** | Not set; every request hits SQLite, which is fast enough | n/a |
| **Structured logging, metrics, tracing** | One small service | `log` to stderr, captured by the container runtime |
| **Graceful shutdown** | See section 7 | n/a |
| **An ORM** | Four queries | Raw SQL in `store` |

---

## 9. Where does X live?

| Concern | File |
|---|---|
| Program entry, wiring | `api/cmd/server/main.go` |
| Environment variables | `api/cmd/server/main.go` (`loadConfig`) |
| Route table | `api/internal/httpapi/server.go` (`NewServer`) |
| CORS | `api/internal/httpapi/server.go` (`withCORS`) |
| JSON response shapes | `api/internal/httpapi/dto.go` |
| Query parameter parsing (`limit`, `before`) | `api/internal/httpapi/handlers.go` |
| Status codes and error mapping | `api/internal/httpapi/handlers.go` |
| SQL queries | `api/internal/store/sqlite.go` |
| Schema | `api/internal/store/migrations/*.sql` |
| The domain type | `api/internal/quote/quote.go` |
| Container build | `api/Containerfile` |

---

## Recap

- Four packages, one direction of dependency: `main` → `httpapi` / `store` → `quote`.
- `main` is the composition root. Dependency injection is a function call.
- Configuration is two environment variables with defaults, tested with `t.Setenv`.
- A request passes `http.Server` → `withCORS` → `ServeMux` → handler → store → SQLite and unwinds the same way.
- The API omits auth, writes, TLS, rate limiting and graceful shutdown on purpose; Caddy and the deployer cover the rest.

## Check yourself

<details>
<summary>1. Which packages does <code>httpapi</code> import from this repository?</summary>

Only `quote`. It never imports `store`; it declares its own `QuoteStore` interface and `main` supplies the implementation.
</details>

<details>
<summary>2. You want <code>GET /api/v1/quote/{id}</code> to return one quote by id. Which layers change?</summary>

`store` (a new query method), the `QuoteStore` interface in `httpapi/server.go`, a handler and a route in `httpapi`, and tests in both. `quote` and `main` do not need to change.
</details>

<details>
<summary>3. The database file is deleted while the server is running. What does <code>/healthz</code> report?</summary>

Still `ok`. The handler does not touch the database. (Real requests would start failing with 500.)
</details>

<details>
<summary>4. Why can <code>httpapi</code>'s tests run without any database at all?</summary>

Because the handlers depend on the `QuoteStore` interface, and the tests pass a small `fakeStore` struct that satisfies it.
</details>

---

**Next:** [Chapter 04 · The database](04-api-database.md)
