// Command seed fills a development database with sample quotes, so the app has
// something to show without inserting rows by hand.
//
//	go run ./cmd/seed -db ./data/quotes.db           add the sample quotes
//	go run ./cmd/seed -db ./data/quotes.db -clear    remove exactly those quotes
//
// It is a developer tool and is deliberately not a migration: migrations are
// embedded in the server, which runs them against the production database at
// startup, while this command is not part of the production image at all.
package main

import (
	"context"
	"database/sql"
	"flag"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
	// The blank import registers the "sqlite" driver with database/sql, the
	// same driver the store package uses.
	_ "modernc.org/sqlite"
)

func main() {
	dbPath := flag.String("db", "", "path to the SQLite database file (required)")
	clearSeed := flag.Bool("clear", false, "remove the sample quotes instead of adding them")
	flag.Parse()

	if *dbPath == "" {
		fmt.Fprintln(os.Stderr, "usage: seed -db <path> [-clear]")
		os.Exit(2)
	}

	if err := run(context.Background(), *dbPath, *clearSeed, time.Now().UTC()); err != nil {
		log.Fatal(err)
	}
}

// run adds the sample quotes to the database at dbPath, or removes them when
// clearSeed is set. Dates are counted back from today, which is UTC like the
// server's own notion of "today".
func run(ctx context.Context, dbPath string, clearSeed bool, today time.Time) error {
	// store.Open creates the file if needed and applies any pending
	// migrations, so this works on a brand-new database too. Only that side
	// effect is wanted, so the handle is closed straight away.
	st, err := store.Open(dbPath)
	if err != nil {
		return fmt.Errorf("prepare database: %w", err)
	}
	if err := st.Close(); err != nil {
		return fmt.Errorf("close database: %w", err)
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return fmt.Errorf("open database: %w", err)
	}
	defer db.Close()

	// One connection, so the busy timeout below applies to every statement,
	// and a wait instead of an error if the API is reading at that moment.
	db.SetMaxOpenConns(1)
	if _, err := db.ExecContext(ctx, `PRAGMA busy_timeout=5000`); err != nil {
		return fmt.Errorf("set busy timeout: %w", err)
	}

	if clearSeed {
		removed, err := removeSeedQuotes(ctx, db, seedQuotes)
		if err != nil {
			return err
		}
		fmt.Printf("removed %d sample quotes from %s\n", removed, dbPath)
		return nil
	}

	res, err := addSeedQuotes(ctx, db, seedQuotes, today)
	if err != nil {
		return err
	}
	fmt.Printf("added %d sample quotes to %s", res.added, dbPath)
	if res.skipped > 0 {
		fmt.Printf(" (%d skipped: already there, or their date is taken)", res.skipped)
	}
	fmt.Println()
	return nil
}
