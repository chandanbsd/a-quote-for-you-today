# 04 · The database

> One SQLite file, four migrations, four queries, and the reasoning behind each choice.

| | |
|---|---|
| **You will learn** | What SQLite is and why it fits · the schema, column by column · how the store opens the database and migrates it · how `database/sql` and the pool behave · the three migrations in detail · keyset pagination · tags in a second table · one real sharp edge |
| **You should already know** | SQL basics. Chapters [2](02-go-for-csharp-developers.md) and [3](03-api-architecture.md) |
| **Reading time** | about 40 minutes |
| **Code touched** | `api/internal/store/sqlite.go`, `api/internal/store/migrations/0001_init.sql`, `0002_quote_uuid.sql`, `0003_iso_published_on.sql`, `0004_quote_themes.sql`, `deploy/backup-quotes-db.sh` |

---

## 1. SQLite in five minutes

If your database experience is SQL Server or PostgreSQL, SQLite will feel strange for about ten minutes, then wonderfully simple.

| | SQL Server / PostgreSQL | SQLite |
|---|---|---|
| **What it is** | A server process you connect to over a network | A **library** linked into your program. The "server" is your own process |
| **Storage** | Many files managed by the server | **One file** (here `quotes.db`) |
| **Setup** | Install, configure, create logins | None. Opening a path creates the file |
| **Concurrency** | Many writers | **Many readers, one writer at a time** |
| **Types** | Strict, rich (`datetime`, `bit`, `uuid`) | **Dynamic**, with "affinities": `TEXT`, `INTEGER`, `REAL`, `BLOB`. No date or boolean type |
| **Backups** | Tools, log shipping | Copy the file safely with `.backup` |

For *this* product, it is the right tool: the data is a few hundred rows, written by one human occasionally and read by one process. A database server would add a network hop, credentials, patching and a second thing to keep alive, for no gain.

### Write-ahead logging (WAL)

By default SQLite locks the whole file while writing. In **WAL mode**, writers append to a separate `-wal` file and readers keep reading the main file, so **a reader never waits for a writer and vice versa**. That matters here because two programs touch the same file:

- the **API** reads all day, and
- an **administrator** occasionally runs the `sqlite3` command-line tool to add a quote.

The mode is stored *inside* the database file, so setting it once is enough.

### The driver is pure Go

`modernc.org/sqlite` is SQLite translated to Go, so it needs **no C compiler** and no `cgo`. This is why the Containerfile can build with `CGO_ENABLED=0` and ship a single static binary in an otherwise empty image (chapter [21](21-build-tooling.md)).

---

## 2. The schema

```mermaid
erDiagram
  quotes {
    INTEGER id PK "AUTOINCREMENT, used in the image URL"
    TEXT text "NOT NULL"
    TEXT author "optional"
    BLOB image "optional picture bytes"
    TEXT image_content_type "for example image/jpeg"
    TEXT published_on "YYYY-MM-DD, unique when set"
    INTEGER is_active "0 or 1, default 0"
    TEXT created_at "ISO timestamp, default now"
    TEXT uuid UK "added in migration 0002"
  }
```

There is **one table**. Column by column:

| Column | Declared as | Why |
|---|---|---|
| `id` | `INTEGER PRIMARY KEY AUTOINCREMENT` | A cheap surrogate key. It appears in URLs such as `/api/v1/quote/12/image`. `AUTOINCREMENT` guarantees SQLite never reuses a deleted id |
| `text` | `TEXT NOT NULL` | The quote itself. The only mandatory content |
| `author` | `TEXT` | Nullable: some quotes are anonymous |
| `image`, `image_content_type` | `BLOB`, `TEXT` | The picture is **stored in the row**, not on disk or in object storage. Fine for a handful of small images; it keeps backup a single file |
| `published_on` | `TEXT` | The date this quote becomes "today's", as `YYYY-MM-DD` (UTC). Text sorts correctly because ISO dates are lexicographic, and the queries serve a row only when the text really is such a date (section 5.1) |
| `is_active` | `INTEGER NOT NULL DEFAULT 0` | A 0/1 kill switch. New rows are **off** until someone turns them on |
| `created_at` | `TEXT NOT NULL DEFAULT (strftime(…))` | Bookkeeping; the API never reads it |
| `uuid` | `TEXT` (added later) | A stable identity (section 6) |

> **Coming from C#:** SQLite has no `datetime`, so dates are strings; no `bit`, so booleans are `0`/`1`. The Go layer converts at the boundary. `quote.Quote` carries `PublishedOn *string` for exactly that reason.

### Two indexes that encode rules

**`api/internal/store/migrations/0001_init.sql`**

```sql
CREATE UNIQUE INDEX quotes_published_on_unique
  ON quotes (published_on)
  WHERE published_on IS NOT NULL;
```

This is a **partial unique index**: `published_on` must be unique *among rows where it is not null*. The business rule it enforces: **at most one quote per day**, while any number of undated drafts can exist.

I tried to break it against a real database:

```text
$ sqlite3 quotes.db "INSERT INTO quotes (text, published_on, is_active) VALUES ('same day', date('now'), 1);"
Error: stepping, UNIQUE constraint failed: quotes.published_on (19)
```

Putting a rule in the schema (rather than only in code) means it holds no matter *who* writes: the Go API, the administrator's `sqlite3` session, or a future script.

The second index, `quotes_uuid_unique`, does the same job for `uuid`.

---

## 3. Opening the database

`store.Open` is the only way to get a `*Store`. It does four jobs, in order: open, tune, migrate, return.

**`api/internal/store/sqlite.go`**

```go
func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
```

### 3.1 `database/sql`: Go's ADO.NET

`database/sql` is the standard database API. You never import a driver by name in code that *uses* the database: you ask for a driver by its registered string.

| Go `database/sql` | .NET ADO.NET |
|---|---|
| `*sql.DB` | A connection **pool** plus factory (not one connection!) |
| `db.QueryRowContext(ctx, sql, args…)` | `command.ExecuteReaderAsync(ct)` for one row |
| `db.QueryContext(...)` → `*sql.Rows` | `ExecuteReaderAsync` iterating a `DbDataReader` |
| `rows.Next()` / `rows.Scan(&a, &b)` | `reader.Read()` / `reader.GetString(0)` |
| `?` placeholders | `@name` parameters |
| `sql.NullString` | `reader.IsDBNull(i) ? null : …` |

> [!IMPORTANT]
> **`*sql.DB` is a pool, not a connection.** Two queries can run on two different underlying connections at once. Anything that is *per connection* (pragmas, temporary tables, transactions) needs care. Section 3.3 is a real example.

### 3.2 The in-memory special case

**`api/internal/store/sqlite.go`**

```go
	if path == ":memory:" {
		// database/sql pools connections; a second connection to a
		// ":memory:" DSN gets its own separate, unmigrated database.
		// Pin the pool to a single connection so tests (the only callers
		// that ever use ":memory:") can't hit that hazard.
		db.SetMaxOpenConns(1)
	}
```

`:memory:` is SQLite's "database that lives in RAM and vanishes". Each *connection* gets its own private one. The tests use it for speed, so the pool is pinned to one connection or a second connection would see an empty, unmigrated database.

### 3.3 Pragmas, and a sharp edge

**`api/internal/store/sqlite.go`**

```go
	if _, err := db.Exec(`PRAGMA journal_mode=WAL`); err != nil {
		db.Close()
		return nil, fmt.Errorf("set WAL mode: %w", err)
	}

	if _, err := db.Exec(`PRAGMA busy_timeout=5000`); err != nil {
		db.Close()
		return nil, fmt.Errorf("set busy timeout: %w", err)
	}
```

A **`PRAGMA`** is a SQLite setting. Two are set here:

- `journal_mode=WAL` is stored in the database file, so one call is enough for every connection, now and later.
- `busy_timeout=5000` means "if the file is locked, wait up to 5 seconds before failing with *database is locked*".

> [!WARNING]
> **`busy_timeout` is a per-connection setting, and `db.Exec` runs on just one connection.** I verified this with a throwaway test that held two pooled connections open at once and asked each for its value:
>
> ```text
> connection 1 busy_timeout = 5000 ms, connection 2 busy_timeout = 0 ms
> ```
>
> Any pooled connection other than the one that ran the pragma has **no** timeout and fails immediately on a lock. It is harmless *today*: the API only reads, and in WAL mode readers do not wait for writers. But if the API ever writes, or an administrator's long-running `sqlite3` transaction blocks a checkpoint, the second connection would error instead of waiting.
>
> The fix is to put the pragmas in the connection string, so **every** connection the pool opens gets them. I verified this too:
>
> ```text
> DSN pragmas: conn1 busy_timeout=5000 journal=wal | conn2 busy_timeout=5000 journal=wal
> ```
>
> using a DSN of the form `path?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)`. The existing test, `TestOpen_SetsBusyTimeout`, passes today only because `:memory:` pins the pool to a single connection. Treat this as a known rough edge, not a bug report: nothing is failing.

### 3.4 Migrate and return

**`api/internal/store/sqlite.go`**

```go
	goose.SetBaseFS(migrationsFS)
	if err := goose.SetDialect("sqlite3"); err != nil {
		db.Close()
		return nil, fmt.Errorf("set goose dialect: %w", err)
	}
	if err := goose.Up(db, "migrations"); err != nil {
		db.Close()
		return nil, fmt.Errorf("run migrations: %w", err)
	}

	return &Store{db: db}, nil
```

Every failure path calls `db.Close()` before returning. There is no `using`, so the cleanup is written out by hand at each exit.

---

## 4. Migrations with goose

### 4.1 The idea

A **migration** is a numbered, one-way-then-back change to the schema. The tool keeps a table recording which numbers have run, and on start-up applies any that are missing. You know this from EF Core (`dotnet ef migrations add`, `Update-Database`); the difference is that here **you write the SQL** and the files are **embedded in the executable**, so the migrations always travel with the code.

| Concept | EF Core | goose (this repo) |
|---|---|---|
| A migration | C# class with `Up`/`Down` | `NNNN_name.sql` with `-- +goose Up` and `-- +goose Down` sections |
| Version table | `__EFMigrationsHistory` | `goose_db_version` |
| Run on start | `context.Database.Migrate()` | `goose.Up(db, "migrations")` |
| Generated from the model | Yes | No: hand-written |

When the server starts against a fresh file you see this in the log (real output):

```text
2026/10/15 17:34:11 OK   0001_init.sql (364.29µs)
2026/10/15 17:34:11 OK   0002_quote_uuid.sql (734.17µs)
2026/10/15 17:34:11 goose: successfully migrated database to version: 2
```

and the bookkeeping table contains:

```text
sqlite> SELECT version_id, is_applied FROM goose_db_version ORDER BY id;
0|1
1|1
2|1
```

Starting the server a second time applies nothing: both versions are already recorded.

### 4.2 Migration 0001: the table

**`api/internal/store/migrations/0001_init.sql`**

```sql
-- +goose Up
CREATE TABLE quotes (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  text                TEXT NOT NULL,
  author              TEXT,
  image               BLOB,
  image_content_type  TEXT,
  published_on        TEXT,
  is_active           INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
-- ...
-- +goose Down
DROP TABLE quotes;
```

### 4.3 Migration 0002: a stable identity

This is the more interesting file, and a good lesson in how to evolve a live database without losing data.

**The problem.** The app will let users attach notes to a quote, stored on the *device*. The key must be something that is (a) the same in every database copy and across restores, and (b) never reused. The integer `id` fails both: it is assigned by whichever database the quote was inserted into.

**The plan**, step by step:

**`api/internal/store/migrations/0002_quote_uuid.sql`**

```sql
-- +goose Up
ALTER TABLE quotes ADD COLUMN uuid TEXT;
```

*Step 1: add the column.* SQLite cannot add a `NOT NULL` column to a table that already has rows without a default, so the column starts nullable.

**`api/internal/store/migrations/0002_quote_uuid.sql`**

```sql
-- Backfill every existing row with a random RFC 4122 v4 UUID. randomblob() is
-- re-evaluated per row, so each row gets its own value.
UPDATE quotes
SET uuid = lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
           substr(lower(hex(randomblob(2))), 2) || '-' ||
           substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' ||
           lower(hex(randomblob(6)))
WHERE uuid IS NULL;
```

*Step 2: give every existing row a UUID.* SQLite has no `uuid()` function, so the migration builds a **version 4** UUID from random bytes. Pull the expression apart:

| Fragment | Produces | Rule it satisfies |
|---|---|---|
| `lower(hex(randomblob(4)))` | 8 hex characters | first group |
| `'-' \|\| lower(hex(randomblob(2)))` | `-` + 4 hex | second group |
| `'-4' \|\| substr(lower(hex(randomblob(2))), 2)` | `-4` + 3 hex | third group **starts with `4`**: the "version 4" marker |
| `substr('89ab', 1 + (random() & 3), 1)` | one of `8`, `9`, `a`, `b` | fourth group's first digit: the RFC 4122 "variant" marker. `random() & 3` is a number from 0 to 3 |
| `\|\| substr(lower(hex(randomblob(2))), 2)` | 3 more hex | rest of the fourth group |
| `'-' \|\| lower(hex(randomblob(6)))` | `-` + 12 hex | last group |

Result: strings like `53a8953b-57da-4a88-b3f9-5c34dff5ecf9`, in the 8-4-4-4-12 shape. The test suite checks each backfilled value against the v4 pattern and that no two rows share one.

**`api/internal/store/migrations/0002_quote_uuid.sql`**

```sql
CREATE UNIQUE INDEX quotes_uuid_unique ON quotes (uuid);
```

*Step 3: make it unique.*

**`api/internal/store/migrations/0002_quote_uuid.sql`**

```sql
-- +goose StatementBegin
CREATE TRIGGER quotes_uuid_default
AFTER INSERT ON quotes
WHEN NEW.uuid IS NULL
BEGIN
  UPDATE quotes
-- ...
  WHERE id = NEW.id;
END;
-- +goose StatementEnd
```

*Step 4: fill it in for new rows too.* Quotes are inserted by hand-typed SQL that **does not mention `uuid`** (see [`api/README.md`](../../api/README.md#adding-quotes)). A **trigger** is a stored reaction: after every insert whose `uuid` is null, run an `UPDATE` that sets it. The `-- +goose StatementBegin/End` markers tell goose "this block is one statement, do not split it at the semicolons inside". Without them goose would cut the trigger body at the first `;`.

**`api/internal/store/migrations/0002_quote_uuid.sql`**

```sql
-- A quote's identity must never change: users' notes are keyed on it.
-- +goose StatementBegin
CREATE TRIGGER quotes_uuid_immutable
BEFORE UPDATE OF uuid ON quotes
WHEN OLD.uuid IS NOT NULL AND NEW.uuid IS NOT OLD.uuid
BEGIN
  SELECT RAISE(ABORT, 'quotes.uuid is immutable');
END;
-- +goose StatementEnd
```

*Step 5: forbid changing it.* A `BEFORE UPDATE` trigger aborts any statement that tries to change a non-null `uuid`. Checked against a real database:

```text
$ sqlite3 quotes.db "UPDATE quotes SET uuid = 'changed' WHERE id = 1;"
Error: stepping, quotes.uuid is immutable (19)
```

**`api/internal/store/migrations/0002_quote_uuid.sql`**

```sql
-- +goose Down
DROP TRIGGER quotes_uuid_immutable;
DROP TRIGGER quotes_uuid_default;
DROP INDEX quotes_uuid_unique;
ALTER TABLE quotes DROP COLUMN uuid;
```

*The way back*, in reverse order.

> [!CAUTION]
> `goose down` reverts the **latest applied** migration, which may be the one that *creates the table*. Repository rules (`AGENTS.md` §5): back the database up first, run `goose status`, and never run tests or experiments against `api/data/quotes.db`. Migrations run automatically when the API starts, so a bad migration is a production incident the moment it is deployed.

### 4.4 Migration 0003: from `19th September 2028` to `2028-09-19`

This one rewrites **data**, not the schema, and it is the example of a migration that must never fail: the API runs migrations when it starts, so a migration that stops with an error is an API that does not start.

**The problem.** Quotes are added by hand-typed SQL, and SQLite accepts any text in a `TEXT` column. Hundreds of quotes in production were typed with `published_on` the way people say a date, `19th September 2028`, not `YYYY-MM-DD`. The queries (section 5.1) serve a quote only when `published_on` is a real date, so those quotes were hidden; before that guard existed they were served, sorted among the real dates, and crashed the app's History screen.

**The plan:** read the readable ones into a scratch table as real dates, then copy across only the ones that are safe.

**`api/internal/store/migrations/0003_iso_published_on.sql`**

```sql
CREATE TEMP TABLE readable_dates AS
SELECT id,
       printf('%04d-%02d-%02d',
              CAST(substr(published_on, -4) AS INTEGER),
-- ...
              CAST(substr(published_on, 1, instr(published_on, ' ') - 3) AS INTEGER)) AS iso
FROM quotes
WHERE lower(published_on) GLOB '[0-9]*[a-z][a-z] [a-z]* [0-9][0-9][0-9][0-9]'
  AND date(published_on) IS NOT published_on;
```

*Step 1: take the text apart.* A `TEMP` table lives only for this connection. Reading `19th September 2028`:

| Fragment | Gives |
|---|---|
| `substr(published_on, -4)` | the last four characters, the year `2028` |
| `substr(published_on, 1, instr(published_on, ' ') - 3)` | the characters before the first space, minus the two-letter ending (`th`): the day `19` |
| a `CASE` over the lower-cased text between the first and last space | the month number, from `january` to `december`; any other spelling gives `NULL` |
| `printf('%04d-%02d-%02d', …)` | the three numbers as `2028-09-19` |
| the `GLOB` and `date(…) IS NOT published_on` | only rows shaped like `<day><ending> <word> <year>` that are not real dates yet |

**`api/internal/store/migrations/0003_iso_published_on.sql`**

```sql
UPDATE quotes
SET published_on = (SELECT iso FROM readable_dates WHERE readable_dates.id = quotes.id)
WHERE id IN (
  SELECT r.id
  FROM readable_dates r
  WHERE date(r.iso) = r.iso
    AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.published_on = r.iso)
    AND r.id = (SELECT MIN(r2.id) FROM readable_dates r2 WHERE r2.iso = r.iso)
);
```

*Step 2: copy across only what is safe.* Each condition is a way the migration could have failed or lied:

- `date(r.iso) = r.iso` skips dates that do not exist (`30th February`), including the `NULL` from an unknown month.
- `NOT EXISTS (… q.published_on = r.iso)` skips a date another row already holds. The unique index (section 2) allows one quote per day, and an `UPDATE` that broke it would abort the migration. The row that was there first keeps the day.
- `r.id = (SELECT MIN(…))` lets only the lowest id take a date that two readable rows both name, for the same reason.

A row skipped by any of them is left exactly as it was, hidden. After the deploy, `SELECT id, published_on FROM quotes WHERE date(published_on) IS NOT published_on;` lists them.

**`api/internal/store/migrations/0003_iso_published_on.sql`**

```sql
-- +goose Down
```

*There is no way back*: the original text is not kept. The `Down` section holds one statement that fails on purpose, so a stray `goose down` stops with an error and cannot mark the migration undone while the data stays converted. The way back is the backup `deploy.yml` takes before every deploy.

The tests (`TestMigration0003_…`, chapter [6](06-api-tests.md)) use the same trick as for `0002`: migrate to version 2, insert rows the way the owner typed them, migrate to latest, assert. They cover every month, the endings `st`, `nd`, `rd` and `th`, upper case, dates that do not exist, the date another row holds, two spellings of one day, that only `published_on` changes, and that the schedule becomes today's quote and a History.

### 4.5 Migration 0004: themes

The chatbot tab finds quotes by theme (`hope`, `philosophy`). The owner tags quotes by hand, as with dates, so this migration only adds a place for the tags:

**`api/internal/store/migrations/0004_quote_themes.sql`**

```sql
CREATE TABLE quote_themes (
  quote_uuid TEXT NOT NULL,
  theme      TEXT NOT NULL CHECK (length(theme) > 0 AND theme = lower(theme) AND theme = trim(theme)),
  PRIMARY KEY (quote_uuid, theme)
);
```

Coming from C#: this is the join table you would get from a many-to-many in Entity Framework, with no entity class for it. One quote has many themes, and one theme belongs to many quotes. Three choices in it are worth knowing:

| Choice | Why |
|---|---|
| Keyed on `quote_uuid`, not on `id` | Section 6: ids differ between databases and can be reused after a restore, while the uuid is the quote's identity. A tag keyed on `id` could end up on a different quote |
| No foreign key | The store never runs `PRAGMA foreign_keys = ON` (section 3.3 shows the two pragmas it does set), and SQLite ignores foreign keys unless asked on each connection, so a constraint would look protective and do nothing. A tag whose quote is gone is never read: the store asks only for the tags of the quotes it returns |
| A `CHECK` on the theme | The owner types these by hand. Without it `Hope` and `hope` would be two themes, and `' hope'` a third. The rule is checked on every `INSERT`, whoever runs it. (SQLite's `lower()` folds ASCII only.) |

*`Down` refuses*, as in `0003`: the tags are typed by hand and cannot be rebuilt, so a stray `goose down` fails on purpose instead of dropping them. The tests (`TestMigration0004_…`) cover the `CHECK` cases, a theme given to a quote only once, existing quotes staying as they were (migrate a database to version 3, then open it), and the refusal. The older `TestMigration0003_DownRefuses…` now migrates only up to version 3 before it runs `Down`, because `goose down` reverts the *newest* applied migration, which is now `0004`.

---

## 5. The four queries

### 5.1 Today's quote

**`api/internal/store/sqlite.go`**

```go
func (s *Store) TodayQuote(ctx context.Context) (quote.Quote, error) {
// ...
	today := time.Now().UTC().Format("2006-01-02")
	row := s.db.QueryRowContext(ctx, `
		SELECT id, uuid, text, author, image IS NOT NULL, image_content_type, published_on
		FROM quotes
		WHERE is_active = 1 AND date(published_on) = published_on AND published_on <= ?
		ORDER BY published_on DESC
		LIMIT 1
	`, today)
	q, err := scanQuote(row)
	if err != nil {
		return quote.Quote{}, err
	}
	// attachThemes works on a slice, so the one quote travels in a slice of one.
	quotes := []quote.Quote{q}
	if err := s.attachThemes(ctx, quotes); err != nil {
		return quote.Quote{}, err
	}
	return quotes[0], nil
}
```

Read the `WHERE` clause aloud: *"active, dated with a real date, and not in the future"*, then take the **latest**. Four consequences:

1. **A quote stays "today's" until a newer one arrives.** If nothing is scheduled for today, the query falls back to the most recent earlier quote rather than failing.
2. **Future quotes stay hidden** until their date.
3. **"Today" is the UTC date for everyone.** At 00:00 UTC the quote flips worldwide, whatever the user's local time.
4. **A `published_on` that is not a real date is ignored.** SQLite has no date type: the column is plain text, compared character by character, as if you had stored dates in a `varchar` column in SQL Server. `date(published_on) = published_on` is true only for a date that exists, written exactly `YYYY-MM-DD` (`date()` gives `NULL` for anything it cannot read, and a comparison with `NULL` is never true, so it also rejects an empty date). Without it, a row dated `19th September 2028` sorted *below* `2026-10-25` (because `'1' < '2'`), was served as a past quote, and the app's History screen crashed trying to format it.

Other details worth noticing:

- `image IS NOT NULL` is selected as a boolean *instead of* the bytes, so listing quotes never drags megabytes of image data through the database or the wire. Bytes are fetched only by the image endpoint.
- The `?` is a **bound parameter**, never string concatenation. All four queries are parameterised, so SQL injection is structurally impossible (it is a line item in the security checklist). The themes query (section 5.5) joins only `?` placeholders into its text; the values still travel as arguments.
- `QueryRowContext(ctx, …)` takes the request's context (chapter [2](02-go-for-csharp-developers.md)): if the client goes away, the query is abandoned.

### 5.2 History, and why it is paged by a *cursor*

**`api/internal/store/sqlite.go`**

```go
	// Fetch one extra row so we can tell whether there's a next page
	// without a second round trip.
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, uuid, text, author, image IS NOT NULL, image_content_type, published_on
		FROM quotes
		WHERE is_active = 1 AND date(published_on) = published_on AND published_on <= ?
		  AND (? = '' OR published_on < ?)
		ORDER BY published_on DESC
		LIMIT ?
	`, today, beforeVal, beforeVal, limit+1)
```

This is **keyset (cursor) pagination**. Instead of "give me page 3" (`OFFSET 40`), the client says "give me the `limit` quotes older than *this date*". The response includes `next_cursor`: the date of the last item returned.

```mermaid
flowchart LR
  subgraph data["Active, published quotes, newest first"]
    d5["Oct 15"] --- d4["Oct 14"] --- d3["Oct 13"] --- d2["Oct 12"] --- d1["Oct 11"]
  end
  r1["GET history?limit=2<br/>returns Oct 15, Oct 14<br/>next_cursor = 2026-10-14"]
  r2["GET history?limit=2&before=2026-10-14<br/>returns Oct 13, Oct 12<br/>next_cursor = 2026-10-12"]
  r3["GET history?limit=2&before=2026-10-12<br/>returns Oct 11<br/>next_cursor = null"]
  r1 --> r2 --> r3
```

Why not `OFFSET`?

| | `OFFSET` paging | Cursor paging |
|---|---|---|
| A new quote is published while you scroll | Rows shift, so you see a duplicate or miss one | Stable: "older than this date" does not move |
| Cost on page *N* | Reads and discards the first *N × size* rows | Seeks straight to the cursor (the date index) |
| Client state | A page number | An opaque string to hand back |

Two clever bits in the SQL and the code:

- **`(? = '' OR published_on < ?)`** is one query serving both "first page" (cursor empty, so the condition is true) and "next page". The cursor is passed *twice* because positional `?` placeholders cannot be reused.
- **`LIMIT limit+1`**: ask for one extra row. If it comes back, there *is* another page, and the extra row is thrown away. That answers "is there more?" without a second `COUNT` query.

**`api/internal/store/sqlite.go`**

```go
	var nextCursor *string
	if len(items) > limit {
		items = items[:limit]
		cursor := *items[limit-1].PublishedOn
		nextCursor = &cursor
	}
	// After the extra row is cut off, so no themes are read for a quote that is not returned.
	if err := s.attachThemes(ctx, items); err != nil {
		return nil, nil, err
	}
	return items, nextCursor, nil
```

Real output from the running API with five dated rows (one inactive and one in the future excluded):

```text
GET /api/v1/quotes/history?limit=2
{"items":[{"id":3,...,"published_on":"2026-10-15"},{"id":2,...,"published_on":"2026-10-14"}],"next_cursor":"2026-10-14"}

GET /api/v1/quotes/history?limit=2&before=2026-10-14
{"items":[{"id":1,...,"published_on":"2026-10-13"}],"next_cursor":null}
```

> [!NOTE]
> The cursor works because `published_on` is **unique** (section 2). If two quotes could share a date, a date alone would not identify a position, and rows would be skipped. The schema rule and the pagination scheme depend on each other.

### 5.3 Mapping a row to a domain value

Both queries select the same seven columns in the same order and share one scanning function:

**`api/internal/store/sqlite.go`**

```go
// rowScanner is satisfied by both *sql.Row and *sql.Rows.
type rowScanner interface {
	Scan(dest ...any) error
}

func scanQuote(row rowScanner) (quote.Quote, error) {
	var q quote.Quote
	var uuid, author, imageContentType, publishedOn sql.NullString
	if err := row.Scan(&q.ID, &uuid, &q.Text, &author, &q.HasImage, &imageContentType, &publishedOn); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return quote.Quote{}, quote.ErrNotFound
		}
		return quote.Quote{}, fmt.Errorf("scan quote: %w", err)
	}
	q.UUID = uuid.String
	q.Author = nullableString(author)
	q.ImageContentType = nullableString(imageContentType)
	q.PublishedOn = nullableString(publishedOn)
	return q, nil
}
```

Three small ideas:

1. **`rowScanner` is a one-method interface** defined on the spot because `*sql.Row` (one row) and `*sql.Rows` (an iterator) both have a `Scan` method but share no named interface. This is "accept interfaces" in miniature.
2. **`row.Scan(&q.ID, …)` takes pointers**: Scan writes into the variables you point at. That is how Go returns "many columns" without a tuple.
3. **Translating errors at the boundary.** `sql.ErrNoRows` is a database/sql concept; the rest of the app speaks `quote.ErrNotFound`. The store converts, so `httpapi` never imports `database/sql`.

Notice `uuid` is scanned into a `sql.NullString` and then `.String` is used: if a row somehow had no uuid, the field would be `""` rather than crashing. That is "defensive scanning" for a column that is nullable at the schema level.

### 5.4 The image

**`api/internal/store/sqlite.go`**

```go
func (s *Store) Image(ctx context.Context, id int64) ([]byte, string, error) {
	var data []byte
	var contentType sql.NullString
	row := s.db.QueryRowContext(ctx, `SELECT image, image_content_type FROM quotes WHERE id = ?`, id)
	if err := row.Scan(&data, &contentType); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", quote.ErrNotFound
		}
		return nil, "", fmt.Errorf("query image: %w", err)
	}
	if data == nil {
		return nil, "", quote.ErrNotFound
	}
	return data, contentType.String, nil
}
```

Two "not found" cases collapse into one outcome: *no such row*, and *row exists but has no picture* (`data == nil`). The caller cannot tell them apart, and does not need to.

### 5.5 Themes for a page of quotes

A quote's themes live in the other table (section 4.5), so a query that returns quotes must fetch their tags too. The tempting way is one themes query per quote, which for a page of 50 is 51 queries: the "N+1" problem you may know from Entity Framework. `attachThemes` takes all the quotes of a page and asks once:

**`api/internal/store/sqlite.go`**

```go
	placeholders := make([]string, 0, len(quotes))
	args := make([]any, 0, len(quotes))
	for _, q := range quotes {
// ...
	rows, err := s.db.QueryContext(ctx,
		`SELECT quote_uuid, theme FROM quote_themes
		 WHERE quote_uuid IN (`+strings.Join(placeholders, ",")+`)
		 ORDER BY quote_uuid, theme`, args...)
```

- **`IN (?, ?, ?)` needs one placeholder per value**, and Go has no way to bind a list to one `?`. The function builds the list of `?` characters and joins them into the SQL text. Only the question marks are string-built; the uuids go in as `args...`, so nothing a row holds can change the statement, as with a `SqlParameter` in C#.
- **The answer is a map.** The rows are read into `map[string][]string`, from uuid to that quote's themes, and each quote looks itself up. A quote with no tags is not in the map, and a missing key gives the zero value of the slice type, `nil`: "no themes", with no special case.
- **`ORDER BY quote_uuid, theme`** keeps each list sorted. The primary key `(quote_uuid, theme)` already makes SQLite return rows in that order, so removing the clause changes nothing today; it stays because SQL promises no order without it.
- **`History` calls it after cutting off the extra row** (section 5.2), so no themes are read for a quote that is not returned. `TodayQuote` puts its one quote in a slice of one to reuse the function.
- **The JSON side** (chapter [5](05-api-http.md)) turns a `nil` list into `[]`, because Go encodes a nil slice as `null`.

---

## 6. Why `uuid` exists, from the data's point of view

```mermaid
flowchart TD
  subgraph dev["Developer's database"]
    a["quote id = 3<br/>uuid = 53a8…"]
  end
  subgraph prod["Production database"]
    b["same text, id = 41<br/>uuid = c9d1…"]
  end
  note["A note keyed on id = 3<br/>would attach to a DIFFERENT quote<br/>in production, or to nothing"]
  a -.-> note
  b -.-> note
```

- Ids are per database and can change after a restore, so notes are keyed on the **uuid**.
- UUIDs are generated *per database*: the same quote text has different UUIDs in development and production. The design accepts that: end users only talk to production.
- Never "fix" a quote by deleting and re-inserting it. That mints a new `uuid` and **orphans everyone's notes**. Use `UPDATE`, which the immutable trigger permits for every other column. The same holds for themes: they are keyed on the uuid (section 4.5), so deleting and re-inserting a quote also strands its tags.

---

## 7. Operating the data

| Task | How | Reference |
|---|---|---|
| Add a quote | Run SQL with `sqlite3` on the server (there is no write API) | `api/README.md`, "Adding quotes" |
| Make it appear | `published_on` = a date written `YYYY-MM-DD`, on or before today, `is_active = 1` | section 5.1 |
| Find quotes that are hidden by a bad date | `SELECT id, published_on FROM quotes WHERE date(published_on) IS NOT published_on;` | section 4.4 |
| Tag a quote with a theme | `INSERT INTO quote_themes (quote_uuid, theme) SELECT uuid, 'hope' FROM quotes WHERE id = …`, after a backup | `api/README.md`, section 4.5 |
| Add a picture | `UPDATE quotes SET image = readfile('x.jpg'), image_content_type = 'image/jpeg' WHERE id = …` | the `sqlite3` shell's `readfile()` |
| Back up | `sqlite3 … ".backup '…'"`, **safe while the API has the file open** | below |
| Migrate | Deploy a version containing the new migration; it runs at start-up | section 4 |

**`api/README.md`**

```sql
INSERT INTO quotes (text, author, published_on, is_active)
VALUES ('The unexamined life is not worth living.', 'Socrates', '2026-09-10', 1);
```

```bash
sqlite3 quotes.db ".backup 'quotes-backup.db'"
```

> [!WARNING]
> Never back up a live WAL database by copying `quotes.db` with `cp`: part of the data may still be in the `-wal` file. `.backup` uses SQLite's own online-backup API and is consistent. `AGENTS.md` §5 gives the same advice for local work: `sqlite3 api/data/quotes.db ".backup 'api/data/quotes-before-<change>.db'"`.

---

## Recap

- SQLite is an embedded file database; WAL mode lets the API read while an administrator writes.
- One table. A partial unique index enforces "one quote per day"; booleans and dates are integers and ISO strings.
- `store.Open` opens, sets pragmas, runs embedded goose migrations and returns a `*Store`.
- Migration `0002` shows a safe way to add a required identity: add nullable column, backfill, unique index, default trigger, immutability trigger.
- Migration `0003` rewrites data without ever failing: it converts only what it can read with certainty, and skips a date that does not exist or that another row holds.
- Migration `0004` adds hand-entered theme tags in their own table, keyed on the uuid, with a `CHECK` on the spelling and a `Down` that refuses. `attachThemes` reads the tags of a whole page with one query.
- Today = newest active quote with a real date, not in the future. History = keyset pagination with `LIMIT n+1`.
- `busy_timeout` set through `db.Exec` reaches only one pooled connection; set it in the DSN if it ever matters.

## Check yourself

<details>
<summary>1. A quote is scheduled for tomorrow and is active. Does <code>GET /api/v1/quote/today</code> return it today?</summary>

No. `published_on <= today` excludes it. It becomes eligible at 00:00 UTC tomorrow.
</details>

<details>
<summary>2. Why does <code>History</code> fetch <code>limit+1</code> rows?</summary>

To learn whether another page exists. If `limit+1` rows come back, the extra one is discarded and the last returned item's date becomes `next_cursor`; if not, `next_cursor` is null.
</details>

<details>
<summary>3. An administrator runs <code>UPDATE quotes SET uuid = 'x' WHERE id = 1;</code>. What happens and why?</summary>

The statement aborts with `quotes.uuid is immutable`: the `BEFORE UPDATE OF uuid` trigger raises an error when a non-null uuid would change. Notes on devices are keyed on it.
</details>

<details>
<summary>4. Why does the migration use a trigger to default <code>uuid</code> instead of <code>DEFAULT (…)</code> on the column?</summary>

SQLite cannot add a column with a computed default to an existing table, and the hand-run `INSERT`s do not mention `uuid`. The trigger fills it in after each insert.
</details>

<details>
<summary>5. Why can the tests use <code>:memory:</code> but the pool is pinned to one connection?</summary>

Each connection to `:memory:` is its own empty database. With more than one pooled connection, queries could land on an unmigrated copy.
</details>

---

**Next:** [Chapter 05 · The HTTP layer](05-api-http.md)
