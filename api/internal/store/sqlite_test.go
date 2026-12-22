package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"testing"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
	"github.com/pressly/goose/v3"
)

func TestOpen_RunsMigrationsAndCreatesTable(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	var name string
	err = s.db.QueryRow(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'quotes'`).Scan(&name)
	if err != nil {
		t.Fatalf("expected quotes table to exist: %v", err)
	}
	if name != "quotes" {
		t.Fatalf("expected table name 'quotes', got %q", name)
	}
}

func TestOpen_SecondOpenIsNoOp(t *testing.T) {
	// Running migrations against an already-migrated schema must not error.
	s1, err := Open(":memory:")
	if err != nil {
		t.Fatalf("first Open: %v", err)
	}
	s1.Close()

	// A fresh :memory: DB per Open() call is expected (SQLite :memory: is
	// process-local, not shared across connections), so this just proves
	// Open() is safe to call repeatedly without erroring - the real
	// "migrate an existing file twice" case is exercised by hand via
	// `podman compose restart` during manual verification (Task 12).
	s2, err := Open(":memory:")
	if err != nil {
		t.Fatalf("second Open: %v", err)
	}
	defer s2.Close()

	var count int
	if err := s2.db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'quotes'`).Scan(&count); err != nil {
		t.Fatalf("count tables: %v", err)
	}
	if count != 1 {
		t.Fatalf("expected exactly 1 quotes table, got %d", count)
	}
}

// WAL mode cannot be verified against ":memory:" - SQLite silently keeps
// in-memory databases on the "memory" journal mode no matter what PRAGMA
// you issue, since WAL requires a real file for its separate -wal file.
// This uses a temp file instead, which is where WAL mode actually matters
// in production (concurrent reads while the host's sqlite3 CLI writes).
func TestOpen_EnablesWALModeOnFileBackedDB(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "test.db")

	s, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	var journalMode string
	if err := s.db.QueryRow(`PRAGMA journal_mode`).Scan(&journalMode); err != nil {
		t.Fatalf("PRAGMA journal_mode: %v", err)
	}
	if journalMode != "wal" {
		t.Fatalf("expected journal_mode 'wal', got %q", journalMode)
	}
}

func TestOpen_SetsBusyTimeout(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	var busyTimeout int
	if err := s.db.QueryRow(`PRAGMA busy_timeout`).Scan(&busyTimeout); err != nil {
		t.Fatalf("PRAGMA busy_timeout: %v", err)
	}
	if busyTimeout != 5000 {
		t.Fatalf("expected busy_timeout 5000, got %d", busyTimeout)
	}
}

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
	id, err := res.LastInsertId()
	if err != nil {
		t.Fatalf("last insert id: %v", err)
	}
	return id
}

func todayString() string {
	return time.Now().UTC().Format("2006-01-02")
}

func TestTodayQuote_ReturnsScheduledActiveQuote(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	id := insertQuote(t, s, "The unexamined life is not worth living.", &today, true, nil, nil)

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.ID != id {
		t.Errorf("ID = %d, want %d", q.ID, id)
	}
	if q.Text != "The unexamined life is not worth living." {
		t.Errorf("Text = %q", q.Text)
	}
}

func TestTodayQuote_MapsAllFieldsIncludingImage(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	img := []byte{0xFF, 0xD8, 0xFF}
	res, err := s.db.Exec(
		`INSERT INTO quotes (text, author, image, image_content_type, published_on, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
		"Full field quote", "Marcus Aurelius", img, "image/jpeg", today,
	)
	if err != nil {
		t.Fatalf("insert: %v", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		t.Fatalf("last insert id: %v", err)
	}

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.ID != id {
		t.Errorf("ID = %d, want %d", q.ID, id)
	}
	if q.Author == nil || *q.Author != "Marcus Aurelius" {
		t.Errorf("Author = %v, want %q", q.Author, "Marcus Aurelius")
	}
	if !q.HasImage {
		t.Error("HasImage = false, want true")
	}
	if q.ImageContentType == nil || *q.ImageContentType != "image/jpeg" {
		t.Errorf("ImageContentType = %v, want %q", q.ImageContentType, "image/jpeg")
	}
	if q.PublishedOn == nil || *q.PublishedOn != today {
		t.Errorf("PublishedOn = %v, want %q", q.PublishedOn, today)
	}
}

func TestTodayQuote_MapsNullFieldsToNilPointers(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	insertQuote(t, s, "No author, no image", &today, true, nil, nil)

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.Author != nil {
		t.Errorf("Author = %v, want nil", *q.Author)
	}
	if q.HasImage {
		t.Error("HasImage = true, want false")
	}
	if q.ImageContentType != nil {
		t.Errorf("ImageContentType = %v, want nil", *q.ImageContentType)
	}
}

func TestTodayQuote_IgnoresInactiveQuote(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	insertQuote(t, s, "Inactive today", &today, false, nil, nil)

	_, err = s.TodayQuote(context.Background())
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestTodayQuote_IgnoresUnscheduledQuote(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	insertQuote(t, s, "Never scheduled", nil, true, nil, nil)

	_, err = s.TodayQuote(context.Background())
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestTodayQuote_NoRowsAtAll(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	_, err = s.TodayQuote(context.Background())
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestTodayQuote_FallsBackToMostRecentPastQuoteWhenNoneToday(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	yesterday := dateOffset(-1)
	id := insertQuote(t, s, "Yesterday's wisdom", &yesterday, true, nil, nil)

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.ID != id {
		t.Errorf("ID = %d, want %d", q.ID, id)
	}
}

func TestTodayQuote_FallsBackToMostRecentOfSeveralPastQuotes(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	threeDaysAgo := dateOffset(-3)
	oneDayAgo := dateOffset(-1)
	insertQuote(t, s, "Three days ago", &threeDaysAgo, true, nil, nil)
	wantID := insertQuote(t, s, "One day ago", &oneDayAgo, true, nil, nil)

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.ID != wantID {
		t.Errorf("ID = %d, want %d (most recent past quote)", q.ID, wantID)
	}
}

func TestTodayQuote_PrefersExactTodayOverPastWhenBothExist(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	yesterday := dateOffset(-1)
	today := todayString()
	insertQuote(t, s, "Yesterday's wisdom", &yesterday, true, nil, nil)
	wantID := insertQuote(t, s, "Today's wisdom", &today, true, nil, nil)

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.ID != wantID {
		t.Errorf("ID = %d, want %d (today's quote, not the fallback)", q.ID, wantID)
	}
}

func TestTodayQuote_IgnoresFutureDatedQuote(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	tomorrow := dateOffset(1)
	insertQuote(t, s, "Scheduled for tomorrow", &tomorrow, true, nil, nil)

	_, err = s.TodayQuote(context.Background())
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound (future-dated quote must not leak early), got %v", err)
	}
}

func TestTodayQuote_IgnoresInactivePastQuoteWhenFallingBack(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	yesterday := dateOffset(-1)
	insertQuote(t, s, "Inactive yesterday", &yesterday, false, nil, nil)

	_, err = s.TodayQuote(context.Background())
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func dateOffset(days int) string {
	return time.Now().UTC().AddDate(0, 0, days).Format("2006-01-02")
}

func TestHistory_OrdersDescAndExcludesFutureAndInactive(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	yesterday := dateOffset(-1)
	today := dateOffset(0)
	tomorrow := dateOffset(1)
	twoDaysAgo := dateOffset(-2)

	insertQuote(t, s, "two days ago", &twoDaysAgo, true, nil, nil)
	insertQuote(t, s, "yesterday inactive", &yesterday, false, nil, nil) // excluded: inactive
	insertQuote(t, s, "today", &today, true, nil, nil)
	insertQuote(t, s, "tomorrow", &tomorrow, true, nil, nil) // excluded: future
	insertQuote(t, s, "unscheduled", nil, true, nil, nil)    // excluded: no published_on

	items, nextCursor, err := s.History(context.Background(), nil, 20)
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if nextCursor != nil {
		t.Errorf("expected nil nextCursor, got %v", *nextCursor)
	}
	if len(items) != 2 {
		t.Fatalf("expected 2 items, got %d: %+v", len(items), items)
	}
	if items[0].Text != "today" || items[1].Text != "two days ago" {
		t.Fatalf("unexpected order: %+v", items)
	}
}

func TestHistory_Pagination(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	// 3 published, active quotes on 3 distinct past days.
	d0 := dateOffset(0)
	d1 := dateOffset(-1)
	d2 := dateOffset(-2)
	insertQuote(t, s, "day 0", &d0, true, nil, nil)
	insertQuote(t, s, "day 1", &d1, true, nil, nil)
	insertQuote(t, s, "day 2", &d2, true, nil, nil)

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
	if err != nil {
		t.Fatalf("History page 2: %v", err)
	}
	if len(page2) != 1 || page2[0].Text != "day 2" {
		t.Fatalf("unexpected page2: %+v", page2)
	}
	if cursor2 != nil {
		t.Fatalf("expected nil cursor2 (no more pages), got %v", *cursor2)
	}
}

func TestHistory_NonPositiveLimitDoesNotPanicAndClampsToOne(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	d0 := dateOffset(0)
	d1 := dateOffset(-1)
	insertQuote(t, s, "day 0", &d0, true, nil, nil)
	insertQuote(t, s, "day 1", &d1, true, nil, nil)

	items, _, err := s.History(context.Background(), nil, 0)
	if err != nil {
		t.Fatalf("History(limit=0): %v", err)
	}
	if len(items) > 1 {
		t.Fatalf("expected at most 1 item for limit=0, got %d: %+v", len(items), items)
	}

	items, _, err = s.History(context.Background(), nil, -1)
	if err != nil {
		t.Fatalf("History(limit=-1): %v", err)
	}
	if len(items) > 1 {
		t.Fatalf("expected at most 1 item for limit=-1, got %d: %+v", len(items), items)
	}
}

func TestHistory_EmptyReturnsEmptySliceNotNil(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	items, cursor, err := s.History(context.Background(), nil, 20)
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if items == nil {
		t.Fatal("expected non-nil empty slice")
	}
	if len(items) != 0 {
		t.Fatalf("expected 0 items, got %d", len(items))
	}
	if cursor != nil {
		t.Fatalf("expected nil cursor, got %v", *cursor)
	}
}

func TestImage_ReturnsBytesAndContentType(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	contentType := "image/jpeg"
	imgBytes := []byte{0xFF, 0xD8, 0xFF, 0x00}
	id := insertQuote(t, s, "with image", &today, true, imgBytes, &contentType)

	data, ct, err := s.Image(context.Background(), id)
	if err != nil {
		t.Fatalf("Image: %v", err)
	}
	if ct != "image/jpeg" {
		t.Errorf("contentType = %q", ct)
	}
	if len(data) != 4 || data[0] != 0xFF {
		t.Errorf("unexpected data: %v", data)
	}
}

func TestImage_NotFoundWhenNoImage(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	id := insertQuote(t, s, "no image", &today, true, nil, nil)

	_, _, err = s.Image(context.Background(), id)
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestImage_NotFoundWhenIdMissing(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	_, _, err = s.Image(context.Background(), 9999)
	if !errors.Is(err, quote.ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

// uuidV4Pattern matches an RFC 4122 version-4 UUID in lowercase hyphenated form.
var uuidV4Pattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func TestMigration0002_BackfillsExistingRowsWithDistinctV4UUIDs(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer db.Close()

	goose.SetBaseFS(migrationsFS)
	if err := goose.SetDialect("sqlite3"); err != nil {
		t.Fatalf("set dialect: %v", err)
	}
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

	rows, err := db.Query(`SELECT uuid FROM quotes ORDER BY id`)
	if err != nil {
		t.Fatalf("select uuids: %v", err)
	}
	defer rows.Close()
	seen := map[string]bool{}
	for rows.Next() {
		var u string
		if err := rows.Scan(&u); err != nil {
			t.Fatalf("scan: %v", err)
		}
		if !uuidV4Pattern.MatchString(u) {
			t.Errorf("uuid %q is not a v4 UUID", u)
		}
		if seen[u] {
			t.Errorf("uuid %q was assigned to more than one row", u)
		}
		seen[u] = true
	}
	if len(seen) != 3 {
		t.Fatalf("expected 3 distinct uuids, got %d", len(seen))
	}
}

func TestMigration0002_InsertWithoutUUIDGetsOne(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	id := insertQuote(t, s, "no uuid supplied", &today, true, nil, nil)

	var got string
	if err := s.db.QueryRow(`SELECT uuid FROM quotes WHERE id = ?`, id).Scan(&got); err != nil {
		t.Fatalf("select uuid: %v", err)
	}
	if !uuidV4Pattern.MatchString(got) {
		t.Fatalf("uuid %q is not a v4 UUID", got)
	}
}

func TestMigration0002_ExplicitUUIDIsKept(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	want := "11111111-1111-4111-8111-111111111111"
	if _, err := s.db.Exec(`INSERT INTO quotes (text, uuid) VALUES (?, ?)`, "explicit", want); err != nil {
		t.Fatalf("insert: %v", err)
	}

	var got string
	if err := s.db.QueryRow(`SELECT uuid FROM quotes WHERE text = 'explicit'`).Scan(&got); err != nil {
		t.Fatalf("select: %v", err)
	}
	if got != want {
		t.Fatalf("uuid = %q, want %q", got, want)
	}
}

func TestMigration0002_UUIDMustBeUnique(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	dup := "22222222-2222-4222-8222-222222222222"
	if _, err := s.db.Exec(`INSERT INTO quotes (text, uuid) VALUES (?, ?)`, "one", dup); err != nil {
		t.Fatalf("first insert: %v", err)
	}
	if _, err := s.db.Exec(`INSERT INTO quotes (text, uuid) VALUES (?, ?)`, "two", dup); err == nil {
		t.Fatal("expected a unique-constraint error for a duplicate uuid, got nil")
	}
}

func TestMigration0002_UUIDCannotBeChangedButOtherColumnsCan(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	id := insertQuote(t, s, "original", &today, true, nil, nil)

	_, err = s.db.Exec(`UPDATE quotes SET uuid = ? WHERE id = ?`, "33333333-3333-4333-8333-333333333333", id)
	if err == nil {
		t.Fatal("expected an error when changing uuid, got nil")
	}
	if !regexp.MustCompile(`immutable`).MatchString(err.Error()) {
		t.Fatalf("error %q does not mention immutability", err)
	}

	if _, err := s.db.Exec(`UPDATE quotes SET text = ? WHERE id = ?`, "edited", id); err != nil {
		t.Fatalf("editing text must still work: %v", err)
	}
}

func TestTodayQuote_IncludesUUID(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	today := todayString()
	id := insertQuote(t, s, "has a uuid", &today, true, nil, nil)
	var want string
	if err := s.db.QueryRow(`SELECT uuid FROM quotes WHERE id = ?`, id).Scan(&want); err != nil {
		t.Fatalf("select uuid: %v", err)
	}

	q, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if q.UUID == "" || q.UUID != want {
		t.Fatalf("UUID = %q, want %q", q.UUID, want)
	}
}

func TestHistory_IncludesDistinctUUIDsPerQuote(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	d0 := dateOffset(0)
	d1 := dateOffset(-1)
	insertQuote(t, s, "day 0", &d0, true, nil, nil)
	insertQuote(t, s, "day 1", &d1, true, nil, nil)

	items, _, err := s.History(context.Background(), nil, 20)
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if len(items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(items))
	}
	if items[0].UUID == "" || items[1].UUID == "" {
		t.Fatalf("expected both items to carry a uuid, got %q and %q", items[0].UUID, items[1].UUID)
	}
	if items[0].UUID == items[1].UUID {
		t.Fatalf("expected distinct uuids, both were %q", items[0].UUID)
	}
}

// notRealDates are published_on values that are not a date written as
// YYYY-MM-DD. SQLite stores any text in a TEXT column and compares text
// character by character, so before the guard these came back as "published":
// "19th September 2028" sorts below "2026-10-25" because '1' < '2'. Production
// held hundreds of rows like that, and the app crashed formatting them.
var notRealDates = []struct {
	name string
	date string
}{
	{"ordinal day and month name", "19th September 2028"},
	{"ordinal day on the first", "1st September 2026"},
	{"day that does not exist in the month", "2000-02-30"},
	{"month 13", "2000-13-01"},
	{"month and day not padded to two digits", "2000-9-5"},
	{"date followed by a time", "2000-10-01 12:00"},
	{"slashes instead of dashes", "2000/10/01"},
	{"empty string", ""},
	{"words", "not a date"},
}

func TestTodayQuote_IgnoresRowsWhoseDateIsNotARealDate(t *testing.T) {
	for _, tc := range notRealDates {
		t.Run(tc.name, func(t *testing.T) {
			s, err := Open(":memory:")
			if err != nil {
				t.Fatalf("Open: %v", err)
			}
			defer s.Close()

			insertQuote(t, s, "bad date", &tc.date, true, nil, nil)

			_, err = s.TodayQuote(context.Background())
			if !errors.Is(err, quote.ErrNotFound) {
				t.Fatalf("published_on %q: expected ErrNotFound, got %v", tc.date, err)
			}
		})
	}
}

func TestHistory_ServesOnlyRealDatesAndTheirCursorsAreDates(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer s.Close()

	d0, d1, d2 := dateOffset(0), dateOffset(-1), dateOffset(-2)
	insertQuote(t, s, "day 0", &d0, true, nil, nil)
	insertQuote(t, s, "day 1", &d1, true, nil, nil)
	insertQuote(t, s, "day 2", &d2, true, nil, nil)
	for i, tc := range notRealDates {
		date := tc.date
		if date == "" {
			// The unique index on published_on allows many NULLs but only one empty string.
			date = " "
		}
		insertQuote(t, s, "bad date "+tc.name+string(rune('a'+i)), &date, true, nil, nil)
	}

	page1, cursor1, err := s.History(context.Background(), nil, 2)
	if err != nil {
		t.Fatalf("History page 1: %v", err)
	}
	if len(page1) != 2 || page1[0].Text != "day 0" || page1[1].Text != "day 1" {
		t.Fatalf("unexpected page 1: %+v", page1)
	}
	if cursor1 == nil || *cursor1 != d1 {
		t.Fatalf("expected the cursor to be the date %q, got %v", d1, cursor1)
	}

	page2, cursor2, err := s.History(context.Background(), cursor1, 2)
	if err != nil {
		t.Fatalf("History page 2: %v", err)
	}
	if len(page2) != 1 || page2[0].Text != "day 2" || cursor2 != nil {
		t.Fatalf("unexpected page 2 %+v (cursor %v): rows with bad dates must not appear", page2, cursor2)
	}
}

// legacyDBAtVersion2 opens a file database migrated to version 2, the schema
// production had before migration 0003, and returns it ready for hand-run
// INSERTs of rows with whatever published_on text the owner typed.
func legacyDBAtVersion2(t *testing.T) *sql.DB {
	t.Helper()
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "legacy.db"))
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	goose.SetBaseFS(migrationsFS)
	if err := goose.SetDialect("sqlite3"); err != nil {
		t.Fatalf("set dialect: %v", err)
	}
	if err := goose.UpTo(db, "migrations", 2); err != nil {
		t.Fatalf("migrate to version 2: %v", err)
	}
	return db
}

func insertLegacyRow(t *testing.T, db *sql.DB, text string, publishedOn any) int64 {
	t.Helper()
	res, err := db.Exec(`INSERT INTO quotes (text, published_on, is_active) VALUES (?, ?, 1)`, text, publishedOn)
	if err != nil {
		t.Fatalf("insert %q: %v", text, err)
	}
	id, _ := res.LastInsertId()
	return id
}

func publishedOnOf(t *testing.T, db *sql.DB, id int64) sql.NullString {
	t.Helper()
	var v sql.NullString
	if err := db.QueryRow(`SELECT published_on FROM quotes WHERE id = ?`, id).Scan(&v); err != nil {
		t.Fatalf("select published_on of %d: %v", id, err)
	}
	return v
}

func TestMigration0003_ConvertsReadableDatesToRealDates(t *testing.T) {
	cases := []struct {
		name, before, after string
	}{
		{"first of the month", "1st September 2026", "2026-09-01"},
		{"second", "2nd October 2026", "2026-10-02"},
		{"third", "3rd November 2026", "2026-11-03"},
		{"nineteenth, two digits", "19th September 2028", "2028-09-19"},
		{"eleventh is th, not st", "11th December 2026", "2026-12-11"},
		{"twenty-first", "21st January 2027", "2027-01-21"},
		{"thirty-first", "31st March 2027", "2027-03-31"},
		{"leap day in a leap year", "29th February 2028", "2028-02-29"},
		{"upper case", "8TH MARCH 2027", "2027-03-08"},
		{"lower-case month", "7th march 2027", "2027-03-07"},
		{"day written with a leading zero", "06th April 2027", "2027-04-06"},
	}
	months := []string{"January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"}
	for i, m := range months {
		cases = append(cases, struct{ name, before, after string }{"every month: " + m, fmt.Sprintf("5th %s 2027", m), fmt.Sprintf("2027-%02d-05", i+1)})
	}

	db := legacyDBAtVersion2(t)
	ids := make([]int64, len(cases))
	for i, tc := range cases {
		ids[i] = insertLegacyRow(t, db, tc.name, tc.before)
	}
	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest: %v", err)
	}
	for i, tc := range cases {
		if got := publishedOnOf(t, db, ids[i]); !got.Valid || got.String != tc.after {
			t.Errorf("%s: %q became %v, want %q", tc.name, tc.before, got, tc.after)
		}
	}
}

func TestMigration0003_LeavesEverythingElseAlone(t *testing.T) {
	untouched := []struct {
		name string
		date any
	}{
		{"a day that does not exist in the month", "30th February 2027"},
		{"29th February in a year that is not a leap year", "29th February 2027"},
		{"31st of a 30-day month", "31st April 2027"},
		{"unknown month spelling", "1st Septembre 2026"},
		{"abbreviated month", "1st Sept 2026"},
		{"words", "garbage"},
		{"already a real date", "2026-09-13"},
		{"a date with a time", "2026-09-14 12:00"},
		{"no date at all", nil},
	}
	db := legacyDBAtVersion2(t)
	ids := make([]int64, len(untouched))
	for i, tc := range untouched {
		ids[i] = insertLegacyRow(t, db, tc.name, tc.date)
	}
	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest (it must not fail on odd data): %v", err)
	}
	for i, tc := range untouched {
		got := publishedOnOf(t, db, ids[i])
		switch want := tc.date.(type) {
		case nil:
			if got.Valid {
				t.Errorf("%s: NULL became %q", tc.name, got.String)
			}
		case string:
			if !got.Valid || got.String != want {
				t.Errorf("%s: %q became %v, want it unchanged", tc.name, want, got)
			}
		}
	}
}

// The unique index on published_on allows one quote per day. A scheduled quote
// whose date a real-dated row already holds is left as it is, hidden, instead of
// failing the migration (a failed migration means the API does not start).
func TestMigration0003_DoesNotTakeADateAnotherRowHolds(t *testing.T) {
	db := legacyDBAtVersion2(t)
	holder := insertLegacyRow(t, db, "holds the day", "2026-09-13")
	scheduled := insertLegacyRow(t, db, "scheduled for the same day", "13th September 2026")
	other := insertLegacyRow(t, db, "a different day", "14th September 2026")

	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest: %v", err)
	}
	if got := publishedOnOf(t, db, holder); got.String != "2026-09-13" {
		t.Errorf("the row that held the day changed to %v", got)
	}
	if got := publishedOnOf(t, db, scheduled); got.String != "13th September 2026" {
		t.Errorf("the scheduled row should stay as written, got %v", got)
	}
	if got := publishedOnOf(t, db, other); got.String != "2026-09-14" {
		t.Errorf("the neighbouring row should convert, got %v", got)
	}
}

func TestMigration0003_TwoSpellingsOfOneDay_LowestIdWins(t *testing.T) {
	db := legacyDBAtVersion2(t)
	first := insertLegacyRow(t, db, "first spelling", "5th March 2027")
	second := insertLegacyRow(t, db, "second spelling", "05th March 2027")

	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest: %v", err)
	}
	if got := publishedOnOf(t, db, first); got.String != "2027-03-05" {
		t.Errorf("lowest id should take the day, got %v", got)
	}
	if got := publishedOnOf(t, db, second); got.String != "05th March 2027" {
		t.Errorf("the other spelling should stay as written, got %v", got)
	}
}

func TestMigration0003_ChangesOnlyPublishedOn(t *testing.T) {
	db := legacyDBAtVersion2(t)
	insertLegacyRow(t, db, "a scheduled quote", "1st September 2026")

	snapshot := func() string {
		var id int64
		var uuid, text string
		var author sql.NullString
		var active int
		if err := db.QueryRow(`SELECT id, uuid, text, author, is_active FROM quotes`).Scan(&id, &uuid, &text, &author, &active); err != nil {
			t.Fatalf("snapshot: %v", err)
		}
		return fmt.Sprint(id, uuid, text, author, active)
	}
	before := snapshot()
	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest: %v", err)
	}
	if after := snapshot(); after != before {
		t.Errorf("id, uuid, text, author or is_active changed:\n before %s\n after  %s", before, after)
	}
}

// ordinalDate writes a day the way the production rows are written:
// "25th October 2026".
func ordinalDate(d time.Time) string {
	suffix := "th"
	if day := d.Day(); day%100 < 11 || day%100 > 13 {
		switch day % 10 {
		case 1:
			suffix = "st"
		case 2:
			suffix = "nd"
		case 3:
			suffix = "rd"
		}
	}
	return fmt.Sprintf("%d%s %s %d", d.Day(), suffix, d.Month(), d.Year())
}

// The point of the migration: a schedule typed as readable dates becomes
// today's quote and a History, instead of a hidden pile.
func TestMigration0003_ScheduleTypedAsReadableDatesBecomesTodayAndHistory(t *testing.T) {
	db := legacyDBAtVersion2(t)
	now := time.Now().UTC()
	for _, offset := range []int{-2, -1, 0, 1} {
		insertLegacyRow(t, db, fmt.Sprintf("day %+d", offset), ordinalDate(now.AddDate(0, 0, offset)))
	}
	if err := goose.Up(db, "migrations"); err != nil {
		t.Fatalf("migrate to latest: %v", err)
	}

	s := &Store{db: db}
	today, err := s.TodayQuote(context.Background())
	if err != nil {
		t.Fatalf("TodayQuote: %v", err)
	}
	if today.Text != "day +0" {
		t.Errorf("today's quote is %q, want %q", today.Text, "day +0")
	}
	items, _, err := s.History(context.Background(), nil, 20)
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if len(items) != 3 || items[0].Text != "day +0" || items[1].Text != "day -1" || items[2].Text != "day -2" {
		t.Errorf("history is %+v, want today, yesterday and the day before, newest first", items)
	}
}

// There is no way back: the original text is not kept. Down refuses, so a stray
// goose down cannot mark the migration undone while the data stays converted.
func TestMigration0003_DownRefusesAndLeavesTheDataAlone(t *testing.T) {
	db := legacyDBAtVersion2(t)
	id := insertLegacyRow(t, db, "scheduled", "1st September 2026")
	// Stop at 0003, not at the latest: goose down reverts the newest migration
	// that was applied, so migrating further would test that one instead.
	if err := goose.UpTo(db, "migrations", 3); err != nil {
		t.Fatalf("migrate to version 3: %v", err)
	}
	err := goose.Down(db, "migrations")
	if err == nil {
		t.Fatal("goose down on migration 0003 should fail")
	}
	if got := publishedOnOf(t, db, id); got.String != "2026-09-01" {
		t.Errorf("the failed down changed the data: %v", got)
	}
	version, err := goose.GetDBVersion(db)
	if err != nil || version != 3 {
		t.Errorf("version after the refused down = %d (err %v), want 3", version, err)
	}
}
