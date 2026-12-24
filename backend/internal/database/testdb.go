package database

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const defaultTestDSN = "postgres://tandajaga:tandajaga_dev_secret@localhost:5433/tandajaga_test?sslmode=disable"

var validDBNameRe = regexp.MustCompile(`^[a-zA-Z0-9_]+$`)

// OpenIsolatedTestPool connects to a dedicated *_test PostgreSQL database
// (auto-creating it if needed) and resets its public schema.
// It refuses to run against any database whose name does not end with "_test"
// so integration tests can never wipe the live development database.
func OpenIsolatedTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()

	dsn := strings.TrimSpace(os.Getenv("TEST_DATABASE_URL"))
	if dsn == "" {
		dsn = defaultTestDSN
	}

	parsed, err := url.Parse(dsn)
	if err != nil {
		t.Fatalf("parse TEST_DATABASE_URL: %v", err)
	}

	dbName := strings.TrimPrefix(parsed.Path, "/")
	if dbName == "" || !strings.HasSuffix(dbName, "_test") {
		t.Fatalf("refusing to reset non-test database %q: database name must end with _test", dbName)
	}
	if !validDBNameRe.MatchString(dbName) {
		t.Fatalf("invalid test database name %q", dbName)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	ensureTestDatabase(t, ctx, parsed, dbName)

	pool, err := Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("connect test database %q: %v", dbName, err)
	}
	t.Cleanup(pool.Close)

	if _, err := pool.Exec(ctx, "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"); err != nil {
		t.Fatalf("reset public schema in %q: %v", dbName, err)
	}

	return pool
}

func ensureTestDatabase(t *testing.T, ctx context.Context, parsed *url.URL, dbName string) {
	t.Helper()

	adminURL := *parsed
	adminURL.Path = "/postgres"

	conn, err := pgx.Connect(ctx, adminURL.String())
	if err != nil {
		t.Fatalf("connect maintenance database postgres: %v", err)
	}
	defer func() { _ = conn.Close(ctx) }()

	var exists bool
	if err := conn.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)", dbName).Scan(&exists); err != nil {
		t.Fatalf("check test database %q: %v", dbName, err)
	}
	if exists {
		return
	}

	if _, err := conn.Exec(ctx, fmt.Sprintf(`CREATE DATABASE "%s"`, dbName)); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && (pgErr.Code == "42P04" || pgErr.Code == "23505") {
			return
		}
		t.Fatalf("create test database %q: %v", dbName, err)
	}
}

