package config

import (
	"encoding/hex"
	"fmt"
	"os"
	"strconv"
	"strings"
)

const defaultDevKEKHex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

type Config struct {
	Port           string
	DatabaseURL    string
	MasterKEK      []byte
	VaultDir       string
	FrontendOrigin string
	PublicBaseURL  string
	CookieSecure   bool
	SeedDemo       bool
}

func Load() (*Config, error) {
	kekHex := envOrDefault("MASTER_KEK_HEX", defaultDevKEKHex)
	kek, err := hex.DecodeString(kekHex)
	if err != nil || len(kek) != 32 {
		return nil, fmt.Errorf("MASTER_KEK_HEX must be a 64-character hex string (32 bytes)")
	}

	cookieSecure, err := parseBoolEnv("COOKIE_SECURE", false)
	if err != nil {
		return nil, err
	}
	seedDemo, err := parseBoolEnv("SEED_DEMO", true)
	if err != nil {
		return nil, err
	}

	frontendOrigin := envOrDefault("FRONTEND_ORIGIN", "http://localhost:5173")

	return &Config{
		Port:           envOrDefault("PORT", "8080"),
		DatabaseURL:    envOrDefault("DATABASE_URL", "postgres://tandajaga:tandajaga_dev_secret@localhost:5433/tandajaga?sslmode=disable"),
		MasterKEK:      kek,
		VaultDir:       envOrDefault("VAULT_DIR", "./data/vault"),
		FrontendOrigin: frontendOrigin,
		PublicBaseURL:  envOrDefault("PUBLIC_BASE_URL", frontendOrigin),
		CookieSecure:   cookieSecure,
		SeedDemo:       seedDemo,
	}, nil
}

func envOrDefault(key, fallback string) string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	return v
}

func parseBoolEnv(key string, fallback bool) (bool, error) {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback, nil
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return false, fmt.Errorf("invalid boolean for %s: %w", key, err)
	}
	return b, nil
}
