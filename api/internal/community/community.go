// Package community stores the quotes people write and send from the app, in
// a SQLite file of its own (community.db), apart from the quotes of the day.
//
// Two programs open this file: the API, which inserts contributions, and the
// admin dashboard, which reviews them. The API owns the schema: Open runs the
// migrations, and OpenNoMigrate (for the dashboard) refuses to start on a
// schema older than its code, so the two never race to migrate the same file.
package community

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"

	"github.com/pressly/goose/v3"
	_ "modernc.org/sqlite"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// busyTimeoutMillis is how long a connection waits for the other program's
// write lock before giving up with "database is locked". Writes here take
// milliseconds, so five seconds is far more than a real wait needs.
const busyTimeoutMillis = 5000

// Store wraps the community database. Its methods arrive with the endpoints
// and dashboard pages that use them.
type Store struct {
	db *sql.DB
}

// Open opens (creating it if needed) the community database at path and runs
// any pending migration. The API calls this.
func Open(path string) (*Store, error) {
	db, err := openDB(path)
	if err != nil {
		return nil, err
	}

	provider, err := newMigrationProvider(db)
	if err != nil {
		db.Close()
		return nil, err
	}
	if _, err := provider.Up(context.Background()); err != nil {
		db.Close()
		return nil, fmt.Errorf("run community migrations: %w", err)
	}

	return &Store{db: db}, nil
}

// OpenNoMigrate opens the community database without changing its schema,
// and refuses one with migrations still pending. The admin dashboard calls
// this: the API is the only program that migrates the file.
func OpenNoMigrate(path string) (*Store, error) {
	db, err := openDB(path)
	if err != nil {
		return nil, err
	}

	provider, err := newMigrationProvider(db)
	if err != nil {
		db.Close()
		return nil, err
	}
	pending, err := provider.HasPending(context.Background())
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("check community migrations: %w", err)
	}
	if pending {
		db.Close()
		return nil, fmt.Errorf("community database at %s has pending migrations: start the API first, it migrates the file", path)
	}

	return &Store{db: db}, nil
}

// Close closes the database.
func (s *Store) Close() error {
	return s.db.Close()
}

// openDB opens the file with its settings in the connection string.
//
// database/sql keeps a pool of connections and opens new ones when it needs
// them. A PRAGMA run with db.Exec reaches only the connection that ran it, so
// a second connection would wait 0 ms for a lock and fail at once. Written in
// the connection string (the modernc driver's _pragma parameter), the settings
// apply to every connection the pool opens:
//   - journal_mode(WAL): readers never wait for the writer;
//   - busy_timeout: a writer waits for the other program's lock;
//   - _txlock=immediate: a transaction takes the write lock when it starts,
//     not when it first writes. Two transactions that both read and then
//     write would otherwise deadlock, and busy_timeout cannot help with that.
func openDB(path string) (*sql.DB, error) {
	dsn := fmt.Sprintf("file:%s?_pragma=journal_mode(WAL)&_pragma=busy_timeout(%d)&_txlock=immediate",
		path, busyTimeoutMillis)
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open community database: %w", err)
	}
	// sql.Open does not connect yet; Ping does, so a bad path fails here.
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, fmt.Errorf("open community database at %s: %w", path, err)
	}
	return db, nil
}

// newMigrationProvider returns goose's migration runner for this database.
//
// internal/store uses goose's package-level functions (goose.SetBaseFS,
// goose.Up), which keep their settings in global variables. With two
// databases in one program, those globals would point at whichever package
// set them last. A Provider holds its own settings, like an object made with
// `new` in C# instead of a static class.
func newMigrationProvider(db *sql.DB) (*goose.Provider, error) {
	migrations, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		return nil, fmt.Errorf("community migrations folder: %w", err)
	}
	provider, err := goose.NewProvider(goose.DialectSQLite3, db, migrations)
	if err != nil {
		return nil, fmt.Errorf("community migrations: %w", err)
	}
	return provider, nil
}
