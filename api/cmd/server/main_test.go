package main

import (
	"testing"
)

func TestLoadConfig_Defaults(t *testing.T) {
	t.Setenv("DATABASE_PATH", "")
	t.Setenv("PORT", "")

	cfg := loadConfig()

	if cfg.dbPath != "./quotes.db" {
		t.Errorf("dbPath = %q, want %q", cfg.dbPath, "./quotes.db")
	}
	if cfg.port != "8080" {
		t.Errorf("port = %q, want %q", cfg.port, "8080")
	}
}

func TestLoadConfig_EnvOverrides(t *testing.T) {
	t.Setenv("DATABASE_PATH", "/data/quotes.db")
	t.Setenv("PORT", "9090")

	cfg := loadConfig()

	if cfg.dbPath != "/data/quotes.db" {
		t.Errorf("dbPath = %q, want %q", cfg.dbPath, "/data/quotes.db")
	}
	if cfg.port != "9090" {
		t.Errorf("port = %q, want %q", cfg.port, "9090")
	}
}
