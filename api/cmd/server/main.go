package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/community"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/httpapi"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
)

type config struct {
	dbPath          string
	communityDBPath string
	port            string
}

func loadConfig() config {
	dbPath := getenvDefault("DATABASE_PATH", "./quotes.db")
	return config{
		dbPath: dbPath,
		// By default community.db sits next to quotes.db: the production
		// container sets DATABASE_PATH only, and that folder is the only one
		// it can write to. So the deploy needs no compose change for it.
		communityDBPath: getenvDefault("COMMUNITY_DATABASE_PATH", filepath.Join(filepath.Dir(dbPath), "community.db")),
		port:            getenvDefault("PORT", "8080"),
	}
}

func getenvDefault(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	cfg := loadConfig()

	st, err := store.Open(cfg.dbPath)
	if err != nil {
		log.Fatalf("open store at %s: %v", cfg.dbPath, err)
	}
	defer st.Close()

	// Opening it here runs its migrations at start-up, as quotes.db's are.
	// Nothing reads or writes it yet: the endpoints arrive in the next PRs.
	communityStore, err := community.Open(cfg.communityDBPath)
	if err != nil {
		log.Fatalf("open community store at %s: %v", cfg.communityDBPath, err)
	}
	defer communityStore.Close()

	handler := httpapi.NewServer(st)
	addr := ":" + cfg.port
	log.Printf("quote-api listening on %s (db=%s, community db=%s)", addr, cfg.dbPath, cfg.communityDBPath)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
