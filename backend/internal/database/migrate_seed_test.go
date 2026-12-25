package database_test

import (
	"context"
	"encoding/hex"
	"testing"
	"time"

	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/database"
)

func TestMigrationsCreateStrict3NFSchemaAndIndexesIdempotently(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	pool := database.OpenIsolatedTestPool(t)

	if err := database.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("first RunMigrations failed: %v", err)
	}
	if err := database.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("second RunMigrations (idempotency) failed: %v", err)
	}

	expectedTables := []string{
		"users",
		"sessions",
		"documents",
		"document_vaults",
		"distributions",
		"share_links",
		"distribution_redactions",
		"distribution_stripped_exifs",
		"access_logs",
		"security_audit_logs",
	}
	for _, tbl := range expectedTables {
		var exists bool
		err := pool.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM information_schema.tables
				WHERE table_schema = 'public' AND table_name = $1
			)`, tbl).Scan(&exists)
		if err != nil || !exists {
			t.Fatalf("expected table %q to exist (err=%v)", tbl, err)
		}
	}

	// Strict 3NF checks: share_links must not store derived status, and documents must not store encryption keys.
	var forbiddenCount int
	err := pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM information_schema.columns
		WHERE table_schema = 'public'
		  AND ((table_name = 'share_links' AND column_name = 'status')
		    OR (table_name = 'documents' AND column_name IN ('wrapped_dek', 'encrypted_blob_path')))
	`).Scan(&forbiddenCount)
	if err != nil {
		t.Fatalf("query columns failed: %v", err)
	}
	if forbiddenCount != 0 {
		t.Fatalf("expected 0 denormalized/vault columns in share_links/documents, got %d", forbiddenCount)
	}

	expectedIndexes := []string{
		"idx_distributions_tracking_id",
		"idx_distributions_sha256_hash",
		"idx_distributions_owner_created",
		"idx_share_links_token_hash",
		"idx_access_logs_dist_created",
		"idx_security_audit_created",
	}
	for _, idx := range expectedIndexes {
		var exists bool
		err := pool.QueryRow(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM pg_indexes
				WHERE schemaname = 'public' AND indexname = $1
			)`, idx).Scan(&exists)
		if err != nil || !exists {
			t.Fatalf("expected index %q to exist (err=%v)", idx, err)
		}
	}
}

func TestSeedDemoDataCreatesVerifiableAccountsAndIsIdempotent(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	pool := database.OpenIsolatedTestPool(t)
	if err := database.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("RunMigrations failed: %v", err)
	}

	kek, _ := hex.DecodeString("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")

	if err := database.SeedDemoData(ctx, pool, kek); err != nil {
		t.Fatalf("first SeedDemoData failed: %v", err)
	}

	var distCountFirst, auditCountFirst int
	_ = pool.QueryRow(ctx, "SELECT COUNT(*) FROM distributions").Scan(&distCountFirst)
	_ = pool.QueryRow(ctx, "SELECT COUNT(*) FROM security_audit_logs").Scan(&auditCountFirst)
	if distCountFirst < 4 {
		t.Fatalf("expected at least 4 demo distributions, got %d", distCountFirst)
	}
	if auditCountFirst < 4 {
		t.Fatalf("expected at least 4 demo audit logs, got %d", auditCountFirst)
	}

	// Second call must be a safe no-op without duplicating rows.
	if err := database.SeedDemoData(ctx, pool, kek); err != nil {
		t.Fatalf("second SeedDemoData failed: %v", err)
	}
	var distCountSecond, auditCountSecond int
	_ = pool.QueryRow(ctx, "SELECT COUNT(*) FROM distributions").Scan(&distCountSecond)
	_ = pool.QueryRow(ctx, "SELECT COUNT(*) FROM security_audit_logs").Scan(&auditCountSecond)
	if distCountFirst != distCountSecond || auditCountFirst != auditCountSecond {
		t.Fatalf("seeder not idempotent: dist %d->%d, audit %d->%d",
			distCountFirst, distCountSecond, auditCountFirst, auditCountSecond)
	}

	// Verify Argon2id password hashes for both demo accounts.
	for _, tc := range []struct {
		email string
		pass  string
		role  string
	}{
		{"owner@tandajaga.demo", "DemoOwner#2026", "owner"},
		{"admin@tandajaga.demo", "DemoAdmin#2026", "security_admin"},
	} {
		var hash, role string
		err := pool.QueryRow(ctx, "SELECT password_hash, role FROM users WHERE email = $1", tc.email).Scan(&hash, &role)
		if err != nil {
			t.Fatalf("missing seeded user %s: %v", tc.email, err)
		}
		if role != tc.role {
			t.Fatalf("expected role %s for %s, got %s", tc.role, tc.email, role)
		}
		ok, err := crypto.VerifyPassword(tc.pass, hash)
		if err != nil || !ok {
			t.Fatalf("password verification failed for %s (ok=%v, err=%v)", tc.email, ok, err)
		}
	}

	// Verify EnsureBootstrapAdmin creates a security_admin account and is idempotent.
	if err := database.EnsureBootstrapAdmin(ctx, pool, "Bootstrap@Local.Test", "SuperSecret#2026"); err != nil {
		t.Fatalf("first EnsureBootstrapAdmin failed: %v", err)
	}
	if err := database.EnsureBootstrapAdmin(ctx, pool, "bootstrap@local.test", "DifferentPass#2026"); err != nil {
		t.Fatalf("second EnsureBootstrapAdmin failed: %v", err)
	}
	var bootHash, bootRole string
	if err := pool.QueryRow(ctx, "SELECT password_hash, role FROM users WHERE email = 'bootstrap@local.test'").Scan(&bootHash, &bootRole); err != nil {
		t.Fatalf("query bootstrap admin: %v", err)
	}
	if bootRole != "security_admin" {
		t.Fatalf("expected security_admin role, got %s", bootRole)
	}
	if ok, err := crypto.VerifyPassword("SuperSecret#2026", bootHash); err != nil || !ok {
		t.Fatalf("bootstrap admin password mismatch (ok=%v, err=%v)", ok, err)
	}
}
