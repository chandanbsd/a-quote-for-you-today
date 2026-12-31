package community

import (
	"fmt"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
)

// openTemp opens a migrated store on a file in a fresh temporary folder.
// A file, not ":memory:", because WAL and two processes sharing one
// database only exist for files.
func openTemp(t *testing.T) (*Store, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "community.db")
	s, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { s.Close() })
	return s, path
}

// insertContribution adds one row with only the required columns, and
// returns its id. keyHash must differ between rows (the column is UNIQUE).
func insertContribution(t *testing.T, s *Store, text, keyHash string) int64 {
	t.Helper()
	res, err := s.db.Exec(
		`INSERT INTO contributions (text, delete_key_hash) VALUES (?, ?)`, text, keyHash)
	if err != nil {
		t.Fatalf("insert contribution: %v", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		t.Fatalf("last insert id: %v", err)
	}
	return id
}

func TestOpen_CreatesTheThreeTables(t *testing.T) {
	s, _ := openTemp(t)

	for _, table := range []string{"contributions", "contribution_themes", "reports"} {
		var name string
		err := s.db.QueryRow(
			`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, table).Scan(&name)
		if err != nil {
			t.Errorf("table %s: %v", table, err)
		}
	}
}

func TestOpen_EnablesWALAndBusyTimeoutOnEveryConnection(t *testing.T) {
	s, _ := openTemp(t)

	// database/sql keeps a pool of connections. A PRAGMA run with db.Exec
	// reaches only the one connection that ran it, so the store sets both
	// in the connection string instead. Holding several connections open at
	// once forces the pool to make new ones, and each must have both.
	const n = 4
	conns := make([]interface{ Close() error }, 0, n)
	defer func() {
		for _, c := range conns {
			c.Close()
		}
	}()
	for i := 0; i < n; i++ {
		conn, err := s.db.Conn(t.Context())
		if err != nil {
			t.Fatalf("Conn %d: %v", i, err)
		}
		conns = append(conns, conn)

		var mode string
		var timeout int
		if err := conn.QueryRowContext(t.Context(), `PRAGMA journal_mode`).Scan(&mode); err != nil {
			t.Fatalf("journal_mode on connection %d: %v", i, err)
		}
		if err := conn.QueryRowContext(t.Context(), `PRAGMA busy_timeout`).Scan(&timeout); err != nil {
			t.Fatalf("busy_timeout on connection %d: %v", i, err)
		}
		if mode != "wal" {
			t.Errorf("connection %d: journal_mode = %q, want wal", i, mode)
		}
		if timeout != busyTimeoutMillis {
			t.Errorf("connection %d: busy_timeout = %d, want %d", i, timeout, busyTimeoutMillis)
		}
	}
}

func TestOpen_TwiceOnTheSameFileIsANoOp(t *testing.T) {
	_, path := openTemp(t)

	again, err := Open(path)
	if err != nil {
		t.Fatalf("second Open on a migrated file: %v", err)
	}
	again.Close()
}

func TestContributions_DefaultsAndUUID(t *testing.T) {
	s, _ := openTemp(t)
	id := insertContribution(t, s, "Plant the tree whose shade you will never sit in.", "hash-1")

	var uuid, status, createdAt string
	err := s.db.QueryRow(
		`SELECT uuid, status, created_at FROM contributions WHERE id = ?`, id).Scan(&uuid, &status, &createdAt)
	if err != nil {
		t.Fatalf("select: %v", err)
	}

	uuidV4 := regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)
	if !uuidV4.MatchString(uuid) {
		t.Errorf("uuid = %q, want a lower-case version 4 UUID", uuid)
	}
	if status != "pending" {
		t.Errorf("status = %q, want pending", status)
	}
	if !strings.HasSuffix(createdAt, "Z") {
		t.Errorf("created_at = %q, want a UTC timestamp ending in Z", createdAt)
	}
}

func TestContributions_UUIDCannotChange(t *testing.T) {
	s, _ := openTemp(t)
	id := insertContribution(t, s, "A quote", "hash-1")

	_, err := s.db.Exec(`UPDATE contributions SET uuid = 'something-else' WHERE id = ?`, id)
	if err == nil || !strings.Contains(err.Error(), "immutable") {
		t.Fatalf("changing the uuid: err = %v, want the immutable error", err)
	}
}

func TestSchema_RefusesBadRows(t *testing.T) {
	s, _ := openTemp(t)
	id := insertContribution(t, s, "A quote", "hash-1")
	var uuid string
	if err := s.db.QueryRow(`SELECT uuid FROM contributions WHERE id = ?`, id).Scan(&uuid); err != nil {
		t.Fatalf("select uuid: %v", err)
	}

	cases := []struct {
		name string
		sql  string
		args []any
	}{
		{"an unknown status", `UPDATE contributions SET status = 'maybe' WHERE id = ?`, []any{id}},
		{"a contribution with no text", `INSERT INTO contributions (delete_key_hash) VALUES ('hash-2')`, nil},
		{"a contribution with no delete key hash", `INSERT INTO contributions (text) VALUES ('Another')`, nil},
		{"two contributions with the same delete key hash", `INSERT INTO contributions (text, delete_key_hash) VALUES ('Another', 'hash-1')`, nil},
		{"a theme with a capital letter", `INSERT INTO contribution_themes (contribution_uuid, theme) VALUES (?, 'Hope')`, []any{uuid}},
		{"a theme with a space around it", `INSERT INTO contribution_themes (contribution_uuid, theme) VALUES (?, ' hope')`, []any{uuid}},
		{"an empty theme", `INSERT INTO contribution_themes (contribution_uuid, theme) VALUES (?, '')`, []any{uuid}},
		{"an unknown report reason", `INSERT INTO reports (contribution_uuid, reason) VALUES (?, 'boring')`, []any{uuid}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := s.db.Exec(tc.sql, tc.args...); err == nil {
				t.Errorf("the database accepted %s", tc.name)
			}
		})
	}
}

func TestSchema_AcceptsGoodRows(t *testing.T) {
	s, _ := openTemp(t)
	id := insertContribution(t, s, "A quote", "hash-1")
	var uuid string
	if err := s.db.QueryRow(`SELECT uuid FROM contributions WHERE id = ?`, id).Scan(&uuid); err != nil {
		t.Fatalf("select uuid: %v", err)
	}

	statements := []struct {
		sql  string
		args []any
	}{
		{`UPDATE contributions SET status = 'approved' WHERE id = ?`, []any{id}},
		{`UPDATE contributions SET status = 'hidden' WHERE id = ?`, []any{id}},
		{`UPDATE contributions SET status = 'rejected' WHERE id = ?`, []any{id}},
		{`INSERT INTO contribution_themes (contribution_uuid, theme) VALUES (?, 'hope')`, []any{uuid}},
		{`INSERT INTO reports (contribution_uuid, reason, note) VALUES (?, 'not-original', 'It is by Seneca')`, []any{uuid}},
	}
	for _, st := range statements {
		if _, err := s.db.Exec(st.sql, st.args...); err != nil {
			t.Errorf("%s: %v", st.sql, err)
		}
	}
}

// The API inserts contributions while the admin program updates them, in two
// processes. Two stores on one file stand in for the two processes: every
// write must succeed, waiting for the other's lock instead of failing with
// "database is locked".
func TestTwoStoresOnOneFile_WriteAtTheSameTime(t *testing.T) {
	api, path := openTemp(t)
	admin, err := OpenNoMigrate(path)
	if err != nil {
		t.Fatalf("OpenNoMigrate: %v", err)
	}
	defer admin.Close()

	const writes = 50
	var wg sync.WaitGroup
	errs := make(chan error, 2*writes)

	wg.Add(2)
	go func() {
		defer wg.Done()
		for i := 0; i < writes; i++ {
			_, err := api.db.Exec(`INSERT INTO contributions (text, delete_key_hash) VALUES (?, ?)`,
				fmt.Sprintf("quote %d", i), fmt.Sprintf("hash-%d", i))
			if err != nil {
				errs <- fmt.Errorf("api insert %d: %w", i, err)
			}
		}
	}()
	go func() {
		defer wg.Done()
		for i := 0; i < writes; i++ {
			_, err := admin.db.Exec(`UPDATE contributions SET status = 'approved' WHERE status = 'pending'`)
			if err != nil {
				errs <- fmt.Errorf("admin update %d: %w", i, err)
			}
		}
	}()
	wg.Wait()
	close(errs)

	for err := range errs {
		t.Error(err)
	}
	var count int
	if err := api.db.QueryRow(`SELECT COUNT(*) FROM contributions`).Scan(&count); err != nil {
		t.Fatalf("count: %v", err)
	}
	if count != writes {
		t.Errorf("rows = %d, want %d", count, writes)
	}
}

func TestOpenNoMigrate_RefusesADatabaseThatWasNeverMigrated(t *testing.T) {
	path := filepath.Join(t.TempDir(), "community.db")

	s, err := OpenNoMigrate(path)
	if err == nil {
		s.Close()
		t.Fatal("OpenNoMigrate accepted a database with pending migrations")
	}
	if !strings.Contains(err.Error(), "pending") {
		t.Errorf("err = %v, want it to say migrations are pending", err)
	}
}

func TestOpenNoMigrate_AcceptsAMigratedDatabase(t *testing.T) {
	_, path := openTemp(t)

	s, err := OpenNoMigrate(path)
	if err != nil {
		t.Fatalf("OpenNoMigrate on a migrated file: %v", err)
	}
	s.Close()
}
