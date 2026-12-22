package main

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
	_ "modernc.org/sqlite"
)

// today is fixed so the expected dates in these tests never depend on the
// day they run.
var today = time.Date(2026, 10, 12, 0, 0, 0, 0, time.UTC)

// threeQuotes is a small dataset of the shapes that matter to the mechanism:
// a dated quote with an author, one without an author, and a scheduled one.
var threeQuotes = []seedQuote{
	{uuid: "5eed0000-0000-4000-8000-000000000001", text: "Today's quote.", author: "An Author", daysAgo: 0},
	{uuid: "5eed0000-0000-4000-8000-000000000002", text: "Yesterday's, anonymous.", daysAgo: 1},
	{uuid: "5eed0000-0000-4000-8000-000000000003", text: "Not yet.", author: "Someone", daysAgo: -1},
}

// openTestDB returns a connection to a fresh, fully migrated database file.
func openTestDB(t *testing.T) (*sql.DB, string) {
	t.Helper()

	path := filepath.Join(t.TempDir(), "test.db")
	st, err := store.Open(path) // creates the file and runs the real migrations
	if err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	if err := st.Close(); err != nil {
		t.Fatalf("close store: %v", err)
	}

	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return db, path
}

func countRows(t *testing.T, db *sql.DB) int {
	t.Helper()

	var n int
	if err := db.QueryRow(`SELECT COUNT(*) FROM quotes`).Scan(&n); err != nil {
		t.Fatalf("count quotes: %v", err)
	}
	return n
}

func TestAddSeedQuotes_InsertsEachQuoteWithItsDateAndActive(t *testing.T) {
	db, _ := openTestDB(t)

	res, err := addSeedQuotes(context.Background(), db, threeQuotes, today)
	if err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}
	if res.added != 3 || res.skipped != 0 {
		t.Fatalf("got %+v, want 3 added and 0 skipped", res)
	}

	want := map[string]string{
		"5eed0000-0000-4000-8000-000000000001": "2026-10-12",
		"5eed0000-0000-4000-8000-000000000002": "2026-10-11",
		"5eed0000-0000-4000-8000-000000000003": "2026-10-13",
	}
	for uuid, date := range want {
		var publishedOn string
		var active int
		err := db.QueryRow(`SELECT published_on, is_active FROM quotes WHERE uuid = ?`, uuid).Scan(&publishedOn, &active)
		if err != nil {
			t.Fatalf("read %s: %v", uuid, err)
		}
		if publishedOn != date {
			t.Errorf("%s: published_on = %q, want %q", uuid, publishedOn, date)
		}
		if active != 1 {
			t.Errorf("%s: is_active = %d, want 1", uuid, active)
		}
	}
}

func TestAddSeedQuotes_StoresNoAuthorAsNull(t *testing.T) {
	db, _ := openTestDB(t)

	if _, err := addSeedQuotes(context.Background(), db, threeQuotes, today); err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}

	var author sql.NullString
	err := db.QueryRow(`SELECT author FROM quotes WHERE uuid = ?`, "5eed0000-0000-4000-8000-000000000002").Scan(&author)
	if err != nil {
		t.Fatalf("read author: %v", err)
	}
	if author.Valid {
		t.Fatalf("author = %q, want NULL", author.String)
	}
}

func TestAddSeedQuotes_SecondRunAddsNothing(t *testing.T) {
	db, _ := openTestDB(t)
	ctx := context.Background()

	if _, err := addSeedQuotes(ctx, db, threeQuotes, today); err != nil {
		t.Fatalf("first run: %v", err)
	}
	res, err := addSeedQuotes(ctx, db, threeQuotes, today)
	if err != nil {
		t.Fatalf("second run: %v", err)
	}

	if res.added != 0 || res.skipped != 3 {
		t.Fatalf("got %+v, want 0 added and 3 skipped", res)
	}
	if n := countRows(t, db); n != 3 {
		t.Fatalf("row count = %d, want 3", n)
	}
}

func TestAddSeedQuotes_SkipsAQuoteWhoseDateIsAlreadyTaken(t *testing.T) {
	db, _ := openTestDB(t)
	// A quote that is not ours already sits on yesterday's date.
	_, err := db.Exec(`INSERT INTO quotes (text, author, published_on, is_active) VALUES ('Mine, keep me.', 'Me', '2026-10-11', 1)`)
	if err != nil {
		t.Fatalf("insert foreign quote: %v", err)
	}

	res, err := addSeedQuotes(context.Background(), db, threeQuotes, today)
	if err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}

	if res.added != 2 || res.skipped != 1 {
		t.Fatalf("got %+v, want 2 added and 1 skipped", res)
	}
	var text string
	if err := db.QueryRow(`SELECT text FROM quotes WHERE published_on = '2026-10-11'`).Scan(&text); err != nil {
		t.Fatalf("read the foreign quote: %v", err)
	}
	if text != "Mine, keep me." {
		t.Fatalf("the quote on that date is %q, want it untouched", text)
	}
}

func TestRemoveSeedQuotes_RemovesOnlyTheSeedQuotes(t *testing.T) {
	db, _ := openTestDB(t)
	ctx := context.Background()
	if _, err := addSeedQuotes(ctx, db, threeQuotes, today); err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}
	_, err := db.Exec(`INSERT INTO quotes (text, author, published_on, is_active) VALUES ('Mine, keep me.', 'Me', '2026-09-01', 1)`)
	if err != nil {
		t.Fatalf("insert foreign quote: %v", err)
	}

	removed, err := removeSeedQuotes(ctx, db, threeQuotes)
	if err != nil {
		t.Fatalf("removeSeedQuotes: %v", err)
	}

	if removed != 3 {
		t.Fatalf("removed = %d, want 3", removed)
	}
	if n := countRows(t, db); n != 1 {
		t.Fatalf("row count = %d, want only the foreign quote left", n)
	}
}

func TestRemoveSeedQuotes_OnAnEmptyDatabaseRemovesNothing(t *testing.T) {
	db, _ := openTestDB(t)

	removed, err := removeSeedQuotes(context.Background(), db, threeQuotes)
	if err != nil {
		t.Fatalf("removeSeedQuotes: %v", err)
	}
	if removed != 0 {
		t.Fatalf("removed = %d, want 0", removed)
	}
}

// The real dataset must be served by the real read path the app uses, with
// scheduled quotes held back.
func TestSeedQuotes_AreServedByTheStore(t *testing.T) {
	path := filepath.Join(t.TempDir(), "served.db")
	// The store decides "today" from the clock, so seed relative to the clock.
	if err := run(context.Background(), path, false, time.Now().UTC()); err != nil {
		t.Fatalf("run: %v", err)
	}

	st, err := store.Open(path)
	if err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	defer st.Close()

	var wantToday string
	visible := 0
	for _, q := range seedQuotes {
		if q.daysAgo == 0 {
			wantToday = q.text
		}
		if q.daysAgo >= 0 {
			visible++
		}
	}

	got, err := st.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if got.Text != wantToday {
		t.Errorf("today's quote = %q, want %q", got.Text, wantToday)
	}

	items, _, err := st.History(context.Background(), nil, 50)
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if len(items) != visible {
		t.Errorf("History returned %d quotes, want %d (scheduled ones are held back)", len(items), visible)
	}
}

func TestRun_CreatesAMissingDatabaseAndSeedsIt(t *testing.T) {
	path := filepath.Join(t.TempDir(), "brand-new.db")

	if err := run(context.Background(), path, false, today); err != nil {
		t.Fatalf("run: %v", err)
	}

	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	defer db.Close()
	if n := countRows(t, db); n != len(seedQuotes) {
		t.Fatalf("row count = %d, want %d", n, len(seedQuotes))
	}
}

func TestRun_ClearRemovesTheSeedQuotesAndLeavesOthers(t *testing.T) {
	path := filepath.Join(t.TempDir(), "clear.db")
	ctx := context.Background()
	if err := run(ctx, path, false, today); err != nil {
		t.Fatalf("seed: %v", err)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	defer db.Close()
	_, err = db.Exec(`INSERT INTO quotes (text, author, published_on, is_active) VALUES ('Mine, keep me.', 'Me', '2020-01-01', 1)`)
	if err != nil {
		t.Fatalf("insert foreign quote: %v", err)
	}

	if err := run(ctx, path, true, today); err != nil {
		t.Fatalf("clear: %v", err)
	}

	if n := countRows(t, db); n != 1 {
		t.Fatalf("row count = %d, want only the foreign quote left", n)
	}
}
