package main

import (
	"context"
	"database/sql"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
)

const (
	taggedUUID   = "5eed0000-0000-4000-8000-000000000011"
	untaggedUUID = "5eed0000-0000-4000-8000-000000000012"
)

// taggedQuotes is the smallest dataset that matters to themes: a quote with two
// of them and a quote with none.
var taggedQuotes = []seedQuote{
	{uuid: taggedUUID, text: "Tagged.", author: "An Author", daysAgo: 0, themes: []string{"philosophy", "hope"}},
	{uuid: untaggedUUID, text: "Untagged.", daysAgo: 1},
}

// themesOf returns the themes stored for one quote uuid, sorted.
func themesOf(t *testing.T, db *sql.DB, uuid string) []string {
	t.Helper()
	rows, err := db.Query(`SELECT theme FROM quote_themes WHERE quote_uuid = ? ORDER BY theme`, uuid)
	if err != nil {
		t.Fatalf("themes of %s: %v", uuid, err)
	}
	defer rows.Close()
	var themes []string
	for rows.Next() {
		var theme string
		if err := rows.Scan(&theme); err != nil {
			t.Fatalf("scan: %v", err)
		}
		themes = append(themes, theme)
	}
	return themes
}

func TestAddSeedQuotes_TagsEachQuoteWithItsThemes(t *testing.T) {
	db, _ := openTestDB(t)

	if _, err := addSeedQuotes(context.Background(), db, taggedQuotes, today); err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}

	if got, want := themesOf(t, db, taggedUUID), []string{"hope", "philosophy"}; !reflect.DeepEqual(got, want) {
		t.Errorf("themes of the tagged quote = %v, want %v", got, want)
	}
	if got := themesOf(t, db, untaggedUUID); len(got) != 0 {
		t.Errorf("themes of the untagged quote = %v, want none", got)
	}
}

func TestAddSeedQuotes_SecondRunDoesNotDuplicateOrFailOnThemes(t *testing.T) {
	db, _ := openTestDB(t)
	ctx := context.Background()
	if _, err := addSeedQuotes(ctx, db, taggedQuotes, today); err != nil {
		t.Fatalf("first run: %v", err)
	}

	if _, err := addSeedQuotes(ctx, db, taggedQuotes, today); err != nil {
		t.Fatalf("second run: %v", err)
	}

	if got := themesOf(t, db, taggedUUID); len(got) != 2 {
		t.Errorf("themes after two runs = %v, want the same two", got)
	}
}

// A development database seeded before themes existed has the quotes and no tags.
// Running the command again must add the tags without touching the quotes.
func TestAddSeedQuotes_TagsAQuoteAnEarlierRunAddedWithoutThemes(t *testing.T) {
	db, _ := openTestDB(t)
	ctx := context.Background()
	untagged := []seedQuote{{uuid: taggedUUID, text: "Tagged.", author: "An Author", daysAgo: 0}}
	if _, err := addSeedQuotes(ctx, db, untagged, today); err != nil {
		t.Fatalf("first run: %v", err)
	}

	if _, err := addSeedQuotes(ctx, db, taggedQuotes, today); err != nil {
		t.Fatalf("second run: %v", err)
	}

	if got := themesOf(t, db, taggedUUID); len(got) != 2 {
		t.Errorf("themes = %v, want both added on the second run", got)
	}
}

// When another quote already holds the date, the sample quote is skipped. It is
// not in the database, so tagging its uuid would leave a tag for nothing.
func TestAddSeedQuotes_DoesNotTagAQuoteThatWasSkipped(t *testing.T) {
	db, _ := openTestDB(t)
	foreignDate := today.Format("2006-01-02")
	if _, err := db.Exec(`INSERT INTO quotes (text, published_on, is_active) VALUES ('Not ours.', ?, 1)`, foreignDate); err != nil {
		t.Fatalf("insert foreign quote: %v", err)
	}

	res, err := addSeedQuotes(context.Background(), db, taggedQuotes[:1], today)
	if err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}

	if res.skipped != 1 {
		t.Fatalf("skipped = %d, want 1 (the date is taken)", res.skipped)
	}
	if got := themesOf(t, db, taggedUUID); len(got) != 0 {
		t.Errorf("a skipped quote was tagged: %v", got)
	}
}

func TestRemoveSeedQuotes_RemovesTheirThemesAndLeavesOtherTags(t *testing.T) {
	db, _ := openTestDB(t)
	ctx := context.Background()
	if _, err := addSeedQuotes(ctx, db, taggedQuotes, today); err != nil {
		t.Fatalf("seed: %v", err)
	}
	const foreign = "00000000-0000-4000-8000-00000000f00d"
	if _, err := db.Exec(`INSERT INTO quotes (uuid, text, published_on, is_active) VALUES (?, 'Mine.', '2020-01-01', 1)`, foreign); err != nil {
		t.Fatalf("insert foreign quote: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO quote_themes (quote_uuid, theme) VALUES (?, 'love')`, foreign); err != nil {
		t.Fatalf("tag foreign quote: %v", err)
	}

	if _, err := removeSeedQuotes(ctx, db, taggedQuotes); err != nil {
		t.Fatalf("remove: %v", err)
	}

	if got := themesOf(t, db, taggedUUID); len(got) != 0 {
		t.Errorf("sample themes left behind: %v", got)
	}
	if got := themesOf(t, db, foreign); !reflect.DeepEqual(got, []string{"love"}) {
		t.Errorf("another quote's tags = %v, want [love] untouched", got)
	}
}

func TestSeedQuotes_ThemesAreLowerCaseTrimmedAndUniquePerQuote(t *testing.T) {
	for _, q := range seedQuotes {
		seen := map[string]bool{}
		for _, theme := range q.themes {
			if theme == "" || theme != strings.ToLower(strings.TrimSpace(theme)) {
				t.Errorf("quote %s: theme %q must be non-empty, lower case and trimmed", q.uuid, theme)
			}
			if seen[theme] {
				t.Errorf("quote %s: theme %q is listed twice", q.uuid, theme)
			}
			seen[theme] = true
		}
	}
}

func TestSeedQuotes_CarryEnoughThemesToTryTheChatbot(t *testing.T) {
	counts := map[string]int{}
	untagged := 0
	for _, q := range seedQuotes {
		if len(q.themes) == 0 {
			untagged++
		}
		for _, theme := range q.themes {
			counts[theme]++
		}
	}

	if len(counts) < 8 {
		t.Errorf("%d distinct themes in the sample data, want at least 8", len(counts))
	}
	shared := 0
	for _, n := range counts {
		if n >= 2 {
			shared++
		}
	}
	if shared < 3 {
		t.Errorf("%d themes have two or more quotes, want at least 3, so a request finds several", shared)
	}
	if untagged == 0 {
		t.Error("every sample quote is tagged: keep some untagged, so the app meets a quote with no themes")
	}
}

func TestSeedQuotes_AreServedWithTheirThemes(t *testing.T) {
	path := filepath.Join(t.TempDir(), "themes.db")
	if err := run(context.Background(), path, false, time.Now().UTC()); err != nil {
		t.Fatalf("run: %v", err)
	}
	st, err := store.Open(path)
	if err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	defer st.Close()

	items, _, err := st.History(context.Background(), nil, 50)
	if err != nil {
		t.Fatalf("History: %v", err)
	}

	byUUID := map[string][]string{}
	for _, q := range items {
		byUUID[q.UUID] = q.Themes
	}
	for _, q := range seedQuotes {
		if q.daysAgo < 0 {
			continue // scheduled for tomorrow: History holds it back
		}
		want := append([]string(nil), q.themes...)
		sort.Strings(want)
		if got := byUUID[q.uuid]; len(got) != len(want) || (len(want) > 0 && !reflect.DeepEqual(got, want)) {
			t.Errorf("themes of %s = %v, want %v", q.uuid, got, want)
		}
	}
}
