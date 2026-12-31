package main

import (
	"testing"
)

func TestLoadConfig_Defaults(t *testing.T) {
	t.Setenv("DATABASE_PATH", "")
	t.Setenv("COMMUNITY_DATABASE_PATH", "")
	t.Setenv("PORT", "")

	cfg := loadConfig()

	if cfg.dbPath != "./quotes.db" {
		t.Errorf("dbPath = %q, want %q", cfg.dbPath, "./quotes.db")
	}
	if cfg.port != "8080" {
		t.Errorf("port = %q, want %q", cfg.port, "8080")
	}
	if cfg.communityDBPath != "community.db" {
		t.Errorf("communityDBPath = %q, want %q", cfg.communityDBPath, "community.db")
	}
}

func TestLoadConfig_EnvOverrides(t *testing.T) {
	t.Setenv("DATABASE_PATH", "/data/quotes.db")
	t.Setenv("COMMUNITY_DATABASE_PATH", "/other/community.db")
	t.Setenv("PORT", "9090")

	cfg := loadConfig()

	if cfg.dbPath != "/data/quotes.db" {
		t.Errorf("dbPath = %q, want %q", cfg.dbPath, "/data/quotes.db")
	}
	if cfg.port != "9090" {
		t.Errorf("port = %q, want %q", cfg.port, "9090")
	}
	if cfg.communityDBPath != "/other/community.db" {
		t.Errorf("communityDBPath = %q, want %q", cfg.communityDBPath, "/other/community.db")
	}
}

// The production container sets DATABASE_PATH only. Without its own variable,
// community.db must land in the same folder, which is the one folder the
// container can write to (its image has no writable working directory).
func TestLoadConfig_CommunityDatabaseSitsNextToTheQuotesDatabase(t *testing.T) {
	t.Setenv("DATABASE_PATH", "/data/quotes.db")
	t.Setenv("COMMUNITY_DATABASE_PATH", "")

	cfg := loadConfig()

	if cfg.communityDBPath != "/data/community.db" {
		t.Errorf("communityDBPath = %q, want %q", cfg.communityDBPath, "/data/community.db")
	}
}
