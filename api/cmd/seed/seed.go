package main

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// seedQuote is one sample quote.
type seedQuote struct {
	// uuid is fixed, not random. That is what lets a second run recognise a
	// quote it already added, and lets -clear remove exactly these rows.
	uuid string
	text string
	// author is "" for a quote with no author; it is stored as NULL.
	author string
	// daysAgo is the publish date counted back from today (UTC): 0 is today,
	// 3 is three days ago, and -1 is tomorrow, which the API holds back until
	// its day arrives.
	daysAgo int
	// image is the picture to store with the quote, or nil for a text-only quote.
	image *imageSpec
	// themes are the tags the sample quote carries, written the way the
	// quote_themes table requires: lower case, no spaces around them. Most of the
	// made-up layout-stress quotes have none, on purpose: the app must cope with
	// a quote nobody tagged.
	themes []string
}

// addResult reports what addSeedQuotes did.
type addResult struct {
	added   int
	skipped int
}

// addSeedQuotes inserts the quotes that are not in the database yet, in one
// transaction. A quote is skipped, not overwritten, when its uuid is already
// present or when another quote already holds its publish date (the database
// allows one quote per date), so rows that are not ours are never touched.
func addSeedQuotes(ctx context.Context, db *sql.DB, quotes []seedQuote, today time.Time) (addResult, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return addResult{}, fmt.Errorf("begin transaction: %w", err)
	}
	// Rollback is a no-op once Commit has succeeded, so this only matters on
	// the early returns below: it undoes a half-finished run.
	defer tx.Rollback()

	var result addResult
	for _, q := range quotes {
		publishedOn := today.AddDate(0, 0, -q.daysAgo).Format("2006-01-02")

		// image and imageType stay nil, which the database stores as NULL,
		// unless the quote has a picture.
		var image, imageType any
		if q.image != nil {
			data, err := renderImage(*q.image)
			if err != nil {
				return addResult{}, fmt.Errorf("draw image for %s: %w", q.uuid, err)
			}
			image, imageType = data, imageContentType
		}

		// ON CONFLICT DO NOTHING skips a row that would break a UNIQUE rule
		// (uuid or date) instead of failing the whole run. is_active = 1
		// because the API only serves active quotes.
		res, err := tx.ExecContext(ctx, `
			INSERT INTO quotes (uuid, text, author, image, image_content_type, published_on, is_active)
			VALUES (?, ?, ?, ?, ?, ?, 1)
			ON CONFLICT DO NOTHING`,
			q.uuid, q.text, nullIfEmpty(q.author), image, imageType, publishedOn)
		if err != nil {
			return addResult{}, fmt.Errorf("insert %s: %w", q.uuid, err)
		}

		n, err := res.RowsAffected()
		if err != nil {
			return addResult{}, fmt.Errorf("count rows for %s: %w", q.uuid, err)
		}
		if n == 0 {
			result.skipped++
		} else {
			result.added++
		}

		// Tag the quote. The SELECT ... WHERE EXISTS tags only a quote that is in
		// the database: a sample quote skipped because another quote holds its date
		// is not, and a tag for it would point at nothing. OR IGNORE makes a second
		// run harmless, and lets a database seeded before themes existed gain its
		// tags without its quotes being touched.
		for _, theme := range q.themes {
			if _, err := tx.ExecContext(ctx, `
				INSERT OR IGNORE INTO quote_themes (quote_uuid, theme)
				SELECT ?, ? WHERE EXISTS (SELECT 1 FROM quotes WHERE uuid = ?)`,
				q.uuid, theme, q.uuid); err != nil {
				return addResult{}, fmt.Errorf("tag %s with %q: %w", q.uuid, theme, err)
			}
		}
	}

	if err := tx.Commit(); err != nil {
		return addResult{}, fmt.Errorf("commit: %w", err)
	}
	return result, nil
}

// removeSeedQuotes deletes the quotes whose uuids are in quotes, and nothing
// else. It returns how many rows it removed.
func removeSeedQuotes(ctx context.Context, db *sql.DB, quotes []seedQuote) (int, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	removed := 0
	for _, q := range quotes {
		// Their tags first: a tag is keyed on the uuid and is not removed with the
		// quote, because the database has no foreign key to do it. Only the sample
		// quotes' own uuids are touched, so tags on other quotes stay.
		if _, err := tx.ExecContext(ctx, `DELETE FROM quote_themes WHERE quote_uuid = ?`, q.uuid); err != nil {
			return 0, fmt.Errorf("delete themes of %s: %w", q.uuid, err)
		}
		res, err := tx.ExecContext(ctx, `DELETE FROM quotes WHERE uuid = ?`, q.uuid)
		if err != nil {
			return 0, fmt.Errorf("delete %s: %w", q.uuid, err)
		}
		n, err := res.RowsAffected()
		if err != nil {
			return 0, fmt.Errorf("count rows for %s: %w", q.uuid, err)
		}
		removed += int(n)
	}

	if err := tx.Commit(); err != nil {
		return 0, fmt.Errorf("commit: %w", err)
	}
	return removed, nil
}

// nullIfEmpty turns "" into a SQL NULL. It returns any (an interface) because
// the value is either nil or a string, and database/sql accepts both.
func nullIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}
