package store

import (
	"context"
	"database/sql"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/pressly/goose/v3"
)

// memoryStore opens a migrated in-memory store and closes it when the test ends.
func memoryStore(t *testing.T) *Store {
	t.Helper()
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

// uuidOf returns the uuid the database gave a quote (migration 0002 fills it in).
func uuidOf(t *testing.T, s *Store, id int64) string {
	t.Helper()
	var uuid string
	if err := s.db.QueryRow(`SELECT uuid FROM quotes WHERE id = ?`, id).Scan(&uuid); err != nil {
		t.Fatalf("uuid of quote %d: %v", id, err)
	}
	return uuid
}

// tag attaches themes to the quote with that uuid, the way the owner does by hand.
func tag(t *testing.T, db *sql.DB, uuid string, themes ...string) {
	t.Helper()
	for _, theme := range themes {
		if _, err := db.Exec(`INSERT INTO quote_themes (quote_uuid, theme) VALUES (?, ?)`, uuid, theme); err != nil {
			t.Fatalf("tag %s with %q: %v", uuid, theme, err)
		}
	}
}

func TestTodayQuote_ReturnsItsThemesSortedByName(t *testing.T) {
	s := memoryStore(t)
	today := todayString()
	id := insertQuote(t, s, "Hope is the thing with feathers.", &today, true, nil, nil)
	// Inserted out of order on purpose: the order must not depend on it.
	tag(t, s.db, uuidOf(t, s, id), "hope", "happiness", "philosophy")

	got, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}

	want := []string{"happiness", "hope", "philosophy"}
	if !reflect.DeepEqual(got.Themes, want) {
		t.Errorf("Themes = %v, want %v", got.Themes, want)
	}
}

func TestTodayQuote_WithoutThemesHasNone(t *testing.T) {
	s := memoryStore(t)
	today := todayString()
	insertQuote(t, s, "Nobody tagged me.", &today, true, nil, nil)

	got, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}

	if len(got.Themes) != 0 {
		t.Errorf("Themes = %v, want none", got.Themes)
	}
}

func TestHistory_GivesEachQuoteItsOwnThemes(t *testing.T) {
	s := memoryStore(t)
	dates := []string{dateOffset(0), dateOffset(-1), dateOffset(-2)}
	texts := []string{"first", "second", "third"}
	ids := make([]int64, len(texts))
	for i, text := range texts {
		ids[i] = insertQuote(t, s, text, &dates[i], true, nil, nil)
	}
	// The middle quote is left untagged, to catch themes spilling into a neighbour.
	tag(t, s.db, uuidOf(t, s, ids[0]), "hope")
	tag(t, s.db, uuidOf(t, s, ids[2]), "philosophy", "death")

	items, _, err := s.History(context.Background(), nil, 10)
	if err != nil {
		t.Fatalf("History: %v", err)
	}

	got := map[string][]string{}
	for _, q := range items {
		got[q.Text] = q.Themes
	}
	want := map[string][]string{
		"first":  {"hope"},
		"second": nil,
		"third":  {"death", "philosophy"},
	}
	for text, themes := range want {
		if len(got[text]) != len(themes) || (len(themes) > 0 && !reflect.DeepEqual(got[text], themes)) {
			t.Errorf("themes of %q = %v, want %v", text, got[text], themes)
		}
	}
	if len(items) != 3 || items[0].Text != "first" || items[2].Text != "third" {
		t.Errorf("History order changed: %v", []string{items[0].Text, items[len(items)-1].Text})
	}
}

func TestHistory_IgnoresATagThatBelongsToNoQuote(t *testing.T) {
	s := memoryStore(t)
	today := todayString()
	insertQuote(t, s, "The only quote.", &today, true, nil, nil)
	tag(t, s.db, "5eed0000-0000-4000-8000-00000000dead", "hope")

	items, _, err := s.History(context.Background(), nil, 10)
	if err != nil {
		t.Fatalf("History: %v", err)
	}

	if len(items) != 1 || len(items[0].Themes) != 0 {
		t.Errorf("items = %+v, want one quote with no themes", items)
	}
}

func TestMigration0004_AThemeMustBeLowerCaseTrimmedAndNotEmpty(t *testing.T) {
	s := memoryStore(t)
	today := todayString()
	uuid := uuidOf(t, s, insertQuote(t, s, "q", &today, true, nil, nil))

	cases := []struct {
		name    string
		theme   string
		allowed bool
	}{
		{"a plain lower-case word", "hope", true},
		{"upper case", "Hope", false},
		{"a leading space", " hope", false},
		{"a trailing space", "hope ", false},
		{"empty", "", false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := s.db.Exec(`INSERT INTO quote_themes (quote_uuid, theme) VALUES (?, ?)`, uuid, c.theme)
			if c.allowed && err != nil {
				t.Errorf("theme %q was refused: %v", c.theme, err)
			}
			if !c.allowed && err == nil {
				t.Errorf("theme %q was accepted, want it refused", c.theme)
			}
		})
	}
}

func TestMigration0004_AQuoteHasEachThemeOnlyOnce(t *testing.T) {
	s := memoryStore(t)
	today := todayString()
	uuid := uuidOf(t, s, insertQuote(t, s, "q", &today, true, nil, nil))
	tag(t, s.db, uuid, "hope")

	_, err := s.db.Exec(`INSERT INTO quote_themes (quote_uuid, theme) VALUES (?, 'hope')`, uuid)

	if err == nil {
		t.Error("tagging a quote twice with the same theme should fail")
	}
}

// databaseAtVersion3 is what production looked like before this migration:
// migrated to 0003, with one quote in it. The returned path can be opened by Open.
func databaseAtVersion3(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "before-0004.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	goose.SetBaseFS(migrationsFS)
	if err := goose.SetDialect("sqlite3"); err != nil {
		t.Fatalf("set dialect: %v", err)
	}
	if err := goose.UpTo(db, "migrations", 3); err != nil {
		t.Fatalf("migrate to version 3: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO quotes (text, published_on, is_active) VALUES ('Already live.', ?, 1)`, todayString()); err != nil {
		t.Fatalf("insert: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
	return path
}

func TestMigration0004_LeavesExistingQuotesAloneAndUntagged(t *testing.T) {
	path := databaseAtVersion3(t)

	s, err := Open(path) // applies 0004 to the existing file
	if err != nil {
		t.Fatalf("Open after version 3: %v", err)
	}
	defer s.Close()

	got, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if got.Text != "Already live." || len(got.Themes) != 0 {
		t.Errorf("quote = %q with themes %v, want the existing quote with none", got.Text, got.Themes)
	}
}

// Hand-entered tags cannot be rebuilt, so going back must stop, as it does for 0003.
func TestMigration0004_DownRefusesAndKeepsTheTags(t *testing.T) {
	s := memoryStore(t)
	today := todayString()
	uuid := uuidOf(t, s, insertQuote(t, s, "q", &today, true, nil, nil))
	tag(t, s.db, uuid, "hope")

	if err := goose.Down(s.db, "migrations"); err == nil {
		t.Fatal("goose down on migration 0004 should fail")
	}

	var n int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM quote_themes`).Scan(&n); err != nil || n != 1 {
		t.Errorf("tags after the refused down = %d (err %v), want 1", n, err)
	}
	version, err := goose.GetDBVersion(s.db)
	if err != nil || version != 4 {
		t.Errorf("version after the refused down = %d (err %v), want 4", version, err)
	}
}
