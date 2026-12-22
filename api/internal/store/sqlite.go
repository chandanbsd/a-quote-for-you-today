package store

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
	"github.com/pressly/goose/v3"
	_ "modernc.org/sqlite"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// Store is a read-mostly wrapper around a SQLite database. The API never
// writes to it - published_on and is_active are set by hand via the
// sqlite3 CLI against the same file.
type Store struct {
	db *sql.DB
}

// Open opens (creating if needed) the SQLite database at path, enables
// WAL mode, and runs any pending goose migrations before returning.
func Open(path string) (*Store, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}

	if path == ":memory:" {
		// database/sql pools connections; a second connection to a
		// ":memory:" DSN gets its own separate, unmigrated database.
		// Pin the pool to a single connection so tests (the only callers
		// that ever use ":memory:") can't hit that hazard.
		db.SetMaxOpenConns(1)
	}

	if _, err := db.Exec(`PRAGMA journal_mode=WAL`); err != nil {
		db.Close()
		return nil, fmt.Errorf("set WAL mode: %w", err)
	}

	if _, err := db.Exec(`PRAGMA busy_timeout=5000`); err != nil {
		db.Close()
		return nil, fmt.Errorf("set busy timeout: %w", err)
	}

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
}

// Close closes the underlying database connection.
func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) TodayQuote(ctx context.Context) (quote.Quote, error) {
	// The most recently published, active quote whose date has arrived.
	// If nothing was published exactly today, this falls back to the
	// most recent earlier quote instead of erroring out - a quote stays
	// "today's" quote until a newer one is published. Future-dated rows
	// are excluded by the same published_on <= today guard History uses.
	//
	// published_on is a TEXT column and SQLite compares text character by
	// character, so a value that is not a date written YYYY-MM-DD, such as
	// "19th September 2028", would sort among the real dates and be served as
	// a past quote (it did: the app crashed formatting it). date(x) = x is true
	// only for a date that exists, written exactly that way: date() gives NULL
	// for text it cannot read, and a comparison with NULL is never true. That
	// also rejects NULL, so it replaces the old IS NOT NULL check.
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

func (s *Store) History(ctx context.Context, before *string, limit int) ([]quote.Quote, *string, error) {
	if limit < 1 {
		limit = 1
	}
	today := time.Now().UTC().Format("2006-01-02")
	beforeVal := ""
	if before != nil {
		beforeVal = *before
	}

	// The date(published_on) = published_on check is the same guard as in
	// TodayQuote: it keeps rows without a real date out of History, so every
	// next_cursor handed to the app is a date as well.
	//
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
	if err != nil {
		return nil, nil, fmt.Errorf("query history: %w", err)
	}
	defer rows.Close()

	items := make([]quote.Quote, 0, limit)
	for rows.Next() {
		q, err := scanQuote(rows)
		if err != nil {
			return nil, nil, fmt.Errorf("scan history row: %w", err)
		}
		items = append(items, q)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("iterate history rows: %w", err)
	}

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
}

// attachThemes fills in Themes for the quotes it is given, with one query for
// all of them, not one per quote. The quotes are changed in place: a slice
// shares its backing array, so assigning to quotes[i] here is seen by the caller.
func (s *Store) attachThemes(ctx context.Context, quotes []quote.Quote) error {
	// One "?" per uuid. Only the placeholders are joined into the SQL text; the
	// uuids themselves travel as arguments, so nothing a row holds can change the
	// statement (like a SqlParameter in C#, never string-built values).
	placeholders := make([]string, 0, len(quotes))
	args := make([]any, 0, len(quotes))
	for _, q := range quotes {
		if q.UUID == "" {
			continue
		}
		placeholders = append(placeholders, "?")
		args = append(args, q.UUID)
	}
	if len(args) == 0 {
		return nil
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT quote_uuid, theme FROM quote_themes
		 WHERE quote_uuid IN (`+strings.Join(placeholders, ",")+`)
		 ORDER BY quote_uuid, theme`, args...)
	if err != nil {
		return fmt.Errorf("query themes: %w", err)
	}
	defer rows.Close()

	// A map from uuid to that quote's themes. The rows come sorted, so each list does too.
	themesByUUID := make(map[string][]string)
	for rows.Next() {
		var uuid, theme string
		if err := rows.Scan(&uuid, &theme); err != nil {
			return fmt.Errorf("scan theme: %w", err)
		}
		themesByUUID[uuid] = append(themesByUUID[uuid], theme)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate themes: %w", err)
	}

	for i := range quotes {
		// A quote with no tags is not in the map, and the map's zero value for a
		// missing key is a nil slice: exactly "no themes".
		quotes[i].Themes = themesByUUID[quotes[i].UUID]
	}
	return nil
}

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

func nullableString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}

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
