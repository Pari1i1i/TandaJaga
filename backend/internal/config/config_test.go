package config_test

import (
	"testing"

	"github.com/stellaray/tandajaga/backend/internal/config"
)

func TestLoadUsesDefaultsWhenEnvUnset(t *testing.T) {
	t.Setenv("PORT", "")
	t.Setenv("DATABASE_URL", "")
	t.Setenv("MASTER_KEK_HEX", "")
	t.Setenv("VAULT_DIR", "")
	t.Setenv("FRONTEND_ORIGIN", "")
	t.Setenv("COOKIE_SECURE", "")
	t.Setenv("SEED_DEMO", "")

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("expected default config to load, got error: %v", err)
	}
	if cfg.Port != "8080" {
		t.Errorf("expected default Port 8080, got %q", cfg.Port)
	}
	if len(cfg.MasterKEK) != 32 {
		t.Errorf("expected 32-byte MasterKEK, got %d bytes", len(cfg.MasterKEK))
	}
	if !cfg.SeedDemo {
		t.Errorf("expected SeedDemo default true")
	}
}

func TestLoadAppliesEnvOverrides(t *testing.T) {
	t.Setenv("PORT", "9090")
	t.Setenv("DATABASE_URL", "postgres://custom:pass@localhost:5433/db?sslmode=disable")
	t.Setenv("MASTER_KEK_HEX", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
	t.Setenv("VAULT_DIR", "/tmp/tj-vault")
	t.Setenv("FRONTEND_ORIGIN", "https://tandajaga.id")
	t.Setenv("COOKIE_SECURE", "true")
	t.Setenv("SEED_DEMO", "false")

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.Port != "9090" {
		t.Errorf("expected Port 9090, got %q", cfg.Port)
	}
	if !cfg.CookieSecure {
		t.Errorf("expected CookieSecure true")
	}
	if cfg.SeedDemo {
		t.Errorf("expected SeedDemo false")
	}
	if cfg.MasterKEK[0] != 0xaa {
		t.Errorf("expected MasterKEK[0] == 0xaa, got 0x%x", cfg.MasterKEK[0])
	}
}

func TestLoadRejectsInvalidMasterKEK(t *testing.T) {
	t.Setenv("MASTER_KEK_HEX", "short_or_not_hex")

	if _, err := config.Load(); err == nil {
		t.Fatal("expected error for invalid MASTER_KEK_HEX, got nil")
	}
}
