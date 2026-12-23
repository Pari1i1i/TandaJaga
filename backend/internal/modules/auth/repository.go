package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

var (
	ErrEmailExists = errors.New("email already registered")
	ErrUserNotFound = errors.New("user not found")
)

type UserRecord struct {
	ID           uuid.UUID
	Email        string
	FullName     string
	PasswordHash string
	Role         string
	IsSuspended  bool
	CreatedAt    time.Time
}

type SessionRecord struct {
	ID        uuid.UUID
	UserID    uuid.UUID
	TokenHash string
	CSRFToken string
	IPMasked  string
	UserAgent string
	ExpiresAt time.Time
}

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) CreateUser(ctx context.Context, u UserRecord) (UserRecord, error) {
	if u.ID == uuid.Nil {
		u.ID = uuid.New()
	}
	err := r.pool.QueryRow(ctx, `
		INSERT INTO users (id, email, full_name, password_hash, role, is_suspended)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING created_at
	`, u.ID, u.Email, u.FullName, u.PasswordHash, u.Role, u.IsSuspended).Scan(&u.CreatedAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return UserRecord{}, ErrEmailExists
		}
		return UserRecord{}, fmt.Errorf("insert user: %w", err)
	}
	return u, nil
}

func (r *Repository) FindUserByEmail(ctx context.Context, email string) (UserRecord, error) {
	var u UserRecord
	err := r.pool.QueryRow(ctx, `
		SELECT id, email, full_name, password_hash, role, is_suspended, created_at
		FROM users
		WHERE email = $1
	`, email).Scan(&u.ID, &u.Email, &u.FullName, &u.PasswordHash, &u.Role, &u.IsSuspended, &u.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return UserRecord{}, ErrUserNotFound
	}
	if err != nil {
		return UserRecord{}, fmt.Errorf("find user by email: %w", err)
	}
	return u, nil
}

func (r *Repository) CreateSession(ctx context.Context, s SessionRecord) error {
	if s.ID == uuid.Nil {
		s.ID = uuid.New()
	}
	_, err := r.pool.Exec(ctx, `
		INSERT INTO sessions (id, user_id, token_hash, csrf_token, ip_masked, user_agent, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, s.ID, s.UserID, s.TokenHash, s.CSRFToken, s.IPMasked, s.UserAgent, s.ExpiresAt)
	if err != nil {
		return fmt.Errorf("insert session: %w", err)
	}
	return nil
}

func (r *Repository) RevokeSession(ctx context.Context, sessionID uuid.UUID) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE sessions
		SET revoked_at = NOW()
		WHERE id = $1 AND revoked_at IS NULL
	`, sessionID)
	if err != nil {
		return fmt.Errorf("revoke session: %w", err)
	}
	return nil
}

// ResolveSession implements middleware.SessionLookup.
func (r *Repository) ResolveSession(ctx context.Context, tokenHash string) (*middleware.AuthUser, bool, error) {
	var u middleware.AuthUser
	var isSuspended bool

	err := r.pool.QueryRow(ctx, `
		SELECT u.id, u.email, u.full_name, u.role, u.is_suspended, s.id, s.csrf_token
		FROM sessions s
		JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1
		  AND s.revoked_at IS NULL
		  AND s.expires_at > NOW()
	`, tokenHash).Scan(&u.ID, &u.Email, &u.FullName, &u.Role, &isSuspended, &u.SessionID, &u.CSRFToken)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("resolve session: %w", err)
	}
	return &u, isSuspended, nil
}

// RecordSecurityEvent implements middleware.AuditWriter.
func (r *Repository) RecordSecurityEvent(ctx context.Context, ev middleware.SecurityEvent) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO security_audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, severity, summary_text, ip_masked)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
	`, uuid.New(), ev.ActorUserID, ev.ActorRole, ev.Action, ev.TargetType, ev.TargetID, ev.Severity, ev.SummaryText, ev.IPMasked)
	if err != nil {
		return fmt.Errorf("insert security audit log: %w", err)
	}
	return nil
}
