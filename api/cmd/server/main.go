package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/httpapi"
	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
)

type config struct {
	dbPath string
	port   string
}

func loadConfig() config {
	return config{
		dbPath: getenvDefault("DATABASE_PATH", "./quotes.db"),
		port:   getenvDefault("PORT", "8080"),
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

	handler := httpapi.NewServer(st)
	addr := ":" + cfg.port
	log.Printf("quote-api listening on %s (db=%s)", addr, cfg.dbPath)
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
