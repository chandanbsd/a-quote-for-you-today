# Quote API

A small, read-only HTTP API over a SQLite file. It serves today's quote, a
paged history, and each quote's picture. There is no write API by design:
quotes are added to the database directly (see
[Adding quotes](#adding-quotes)).

## Run it locally

From this directory:

```bash
DATABASE_PATH=./data/quotes.db go run ./cmd/server
```

- **`DATABASE_PATH`** is the SQLite file (default `./quotes.db`). It is created
  if it does not exist. `data/` is git-ignored, so keep your local database
  there.
- **`PORT`** is the port to listen on (default `8080`).
- **Migrations run by themselves.** On every start the server applies any
  pending migration from `internal/store/migrations`, using
  [goose](https://github.com/pressly/goose) embedded in the binary. There is no
  separate migrate step, and `go build` does not create a database: the file
  only appears when the server (or the seed command below) opens it.

Check that it is up:

```bash
curl localhost:8080/healthz
curl localhost:8080/api/v1/quote/today
curl 'localhost:8080/api/v1/quotes/history?limit=5'
```

A quote that has a picture reports it as `image_url` in its JSON, and the picture is at
`/api/v1/quote/<id>/image`. Every quote also carries `themes`: the lower-case words the
owner tagged it with, `[]` when it has none (see [Adding quotes](#adding-quotes)).

## Adding quotes

Back up first (the command is at the end of the next section), then insert with `sqlite3`.
`published_on` must be written `YYYY-MM-DD`; any other text hides the quote without an error.

```sql
INSERT INTO quotes (text, author, published_on, is_active)
VALUES ('The unexamined life is not worth living.', 'Socrates', '2026-09-10', 1);
```

The `uuid` is filled in by a trigger. To tag a quote with a theme (one lower-case word), give
the quote's `id`:

```sql
INSERT INTO quote_themes (quote_uuid, theme) SELECT uuid, 'wisdom' FROM quotes WHERE id = 1;
```

To correct a quote, `UPDATE` it. Deleting and inserting it again gives it a new `uuid`, which
orphans any note written on it.

## Sample data for development

An empty database has nothing to show, and inserting rows by hand is slow. The
seed command fills a database with 30 sample quotes:

```bash
go run ./cmd/seed -db ./data/quotes.db            # add the sample quotes
go run ./cmd/seed -db ./data/quotes.db -clear     # remove exactly those quotes
```

What you get, chosen to exercise the app's layouts:

- **Lengths from one word to about 1,450 characters**, including a
  multi-paragraph quote, verse over several lines, and quotes with no author or
  a very long one.
- **Text that is awkward to lay out**: accents, Chinese, Arabic (right to
  left), emoji, markup characters, and words longer than the screen is wide.
- **Five quotes with a picture**: portrait, landscape, a very wide panorama, a
  pale one (is light text still readable?), and a portrait under a very long
  quote.
- **Themes on 21 of the 30 quotes**, 11 different words, most shared by two or more
  quotes (`philosophy`, `wisdom`, `peace`, `hope`), so a request for a theme finds
  several. The made-up layout quotes stay untagged on purpose, so the app meets a
  quote with none.
- **29 published quotes, today and the 28 days before**, so History has a
  second page, plus **one scheduled for tomorrow** that must not appear yet.

Things to know:

- **It is safe to run twice.** Each sample quote has a fixed uuid, so a second
  run adds nothing. A quote is skipped, never overwritten, if its uuid or its
  publish date is already taken. Tags are added with `INSERT OR IGNORE`, so a
  second run also gives a database seeded before themes existed its tags, and a
  skipped quote is never tagged.
- **`-clear` removes only the sample quotes and their tags**, matched by those
  uuids. Anything else in the database, tags included, stays.
- **Dates are counted back from the day you run it.** To move them forward,
  run `-clear` and then run it again.
- **Sample quotes credited to "Seed data" are made up.** The others are public
  domain and attributed.
- **It is a development tool and is not a migration**, on purpose. Migrations
  are embedded in the server and run against the production database at
  startup, so a migration that inserted sample quotes would put them in front of
  real users on the next deploy. The seed command is not part of the production
  image, so it cannot reach the live database.

Back up a database you care about before changing it:

```bash
sqlite3 data/quotes.db ".backup 'data/quotes-before-seed.db'"
```

## Checks

```bash
go build ./...
go vet ./...
go test ./... -race
```
