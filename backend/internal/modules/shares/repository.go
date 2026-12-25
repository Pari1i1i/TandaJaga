package shares

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
)

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

type ShareMetaRow struct {
	RecipientName     string
	Purpose           string
	SenderName        string
	RequiresPIN       bool
	MaxViews          int
	ViewsUsed         int
	FailedPinAttempts int
	MaxPinAttempts    int
	ExpiresAt         time.Time
	RevokedAt         *time.Time
}

type UnlockTxResult struct {
	OwnerID           uuid.UUID
	DistributionID    uuid.UUID
	TrackingID        string
	RecipientName     string
	Purpose           string
	ViewsUsed         int
	MaxViews          int
	Status            string
	Blocked           bool
	PINInvalid        bool
	AutoLocked        bool
	RemainingAttempts int
	EventID           string
	EventType         string
	OccurredAt        time.Time
}

type VaultViewRecord struct {
	TrackingID        string
	RecipientName     string
	Purpose           string
	ContextMode       string
	EncryptedBlobPath string
	EncryptedBlob     []byte
	WrappedDEK        []byte
	DEKNonce          []byte
	ContentNonce      []byte
}

func (r *Repository) GetMetaByTokenHash(ctx context.Context, tokenHash string) (*ShareMetaRow, error) {
	var row ShareMetaRow
	err := r.pool.QueryRow(ctx, `
		SELECT
			d.recipient_name,
			d.purpose,
			u.full_name,
			(sl.pin_hash IS NOT NULL) AS requires_pin,
			sl.max_views,
			sl.views_used,
			sl.failed_pin_attempts,
			sl.max_pin_attempts,
			sl.expires_at,
			sl.revoked_at
		FROM share_links sl
		JOIN distributions d ON d.id = sl.distribution_id
		JOIN users u ON u.id = d.owner_id
		WHERE sl.share_token_hash = $1
	`, tokenHash).Scan(
		&row.RecipientName,
		&row.Purpose,
		&row.SenderName,
		&row.RequiresPIN,
		&row.MaxViews,
		&row.ViewsUsed,
		&row.FailedPinAttempts,
		&row.MaxPinAttempts,
		&row.ExpiresAt,
		&row.RevokedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("query share meta: %w", err)
	}
	return &row, nil
}

func (r *Repository) UnlockAtomic(
	ctx context.Context,
	tokenHash string,
	pin string,
	ipMasked string,
	userAgent string,
	deviceLabel string,
) (UnlockTxResult, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return UnlockTxResult{}, fmt.Errorf("begin unlock tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		distID            uuid.UUID
		ownerID           uuid.UUID
		trackingID        string
		recipientName     string
		purpose           string
		pinHash           *string
		maxViews          int
		viewsUsed         int
		maxPinAttempts    int
		failedPinAttempts int
		expiresAt         time.Time
		revokedAt         *time.Time
	)

	err = tx.QueryRow(ctx, `
		SELECT
			d.id,
			d.owner_id,
			d.tracking_id,
			d.recipient_name,
			d.purpose,
			sl.pin_hash,
			sl.max_views,
			sl.views_used,
			sl.max_pin_attempts,
			sl.failed_pin_attempts,
			sl.expires_at,
			sl.revoked_at
		FROM share_links sl
		JOIN distributions d ON d.id = sl.distribution_id
		WHERE sl.share_token_hash = $1
		FOR UPDATE OF sl
	`, tokenHash).Scan(
		&distID,
		&ownerID,
		&trackingID,
		&recipientName,
		&purpose,
		&pinHash,
		&maxViews,
		&viewsUsed,
		&maxPinAttempts,
		&failedPinAttempts,
		&expiresAt,
		&revokedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UnlockTxResult{}, ErrNotFound
		}
		return UnlockTxResult{}, fmt.Errorf("lock share_link: %w", err)
	}

	now := time.Now().UTC()
	status := distributions.DeriveStatus(
		"controlled_link",
		revokedAt,
		&expiresAt,
		viewsUsed,
		maxViews,
		failedPinAttempts,
		maxPinAttempts,
		now,
	)

	// 1. Link already inactive (revoked, locked, expired, exhausted)
	if status != "active" {
		evID := uuid.New()
		if _, err := tx.Exec(ctx, `
			INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent, created_at)
			VALUES ($1, $2, 'blocked', $3, $4, $5, $6)
		`, evID, distID, deviceLabel, ipMasked, userAgent, now); err != nil {
			return UnlockTxResult{}, fmt.Errorf("insert blocked access log: %w", err)
		}
		if err := tx.Commit(ctx); err != nil {
			return UnlockTxResult{}, err
		}
		return UnlockTxResult{
			OwnerID:        ownerID,
			DistributionID: distID,
			TrackingID:     trackingID,
			RecipientName:  recipientName,
			Purpose:        purpose,
			ViewsUsed:      viewsUsed,
			MaxViews:       maxViews,
			Status:         status,
			Blocked:        true,
			EventID:        evID.String(),
			EventType:      "blocked",
			OccurredAt:     now,
		}, nil
	}

	// 2. Verify PIN if enabled
	if pinHash != nil {
		ok, verifyErr := crypto.VerifyPassword(pin, *pinHash)
		if verifyErr != nil || !ok {
			newFailed := failedPinAttempts + 1
			if _, err := tx.Exec(ctx, `
				UPDATE share_links SET failed_pin_attempts = $1 WHERE distribution_id = $2
			`, newFailed, distID); err != nil {
				return UnlockTxResult{}, fmt.Errorf("increment failed_pin_attempts: %w", err)
			}

			evID := uuid.New()
			if _, err := tx.Exec(ctx, `
				INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent, created_at)
				VALUES ($1, $2, 'pin_failed', $3, $4, $5, $6)
			`, evID, distID, deviceLabel, ipMasked, userAgent, now); err != nil {
				return UnlockTxResult{}, fmt.Errorf("insert pin_failed log: %w", err)
			}

			autoLocked := newFailed >= maxPinAttempts
			eventType := "pin_failed"
			nextStatus := "active"
			if autoLocked {
				nextStatus = "locked"
				eventType = "auto_locked"
				evID = uuid.New()
				if _, err := tx.Exec(ctx, `
					INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent, created_at)
					VALUES ($1, $2, 'auto_locked', $3, $4, $5, $6)
				`, evID, distID, deviceLabel, ipMasked, userAgent, now); err != nil {
					return UnlockTxResult{}, fmt.Errorf("insert auto_locked log: %w", err)
				}

				summary := fmt.Sprintf("%s dikunci (%dx salah PIN)", trackingID, maxPinAttempts)
				if _, err := tx.Exec(ctx, `
					INSERT INTO security_audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, severity, summary_text, ip_masked, created_at)
					VALUES ($1, NULL, 'guest', 'pin_auto_lock', 'distribution', $2, 'critical', $3, $4, $5)
				`, uuid.New(), trackingID, summary, ipMasked, now); err != nil {
					return UnlockTxResult{}, fmt.Errorf("insert pin_auto_lock audit: %w", err)
				}
			}

			if err := tx.Commit(ctx); err != nil {
				return UnlockTxResult{}, err
			}

			remaining := maxPinAttempts - newFailed
			if remaining < 0 {
				remaining = 0
			}
			return UnlockTxResult{
				OwnerID:           ownerID,
				DistributionID:    distID,
				TrackingID:        trackingID,
				RecipientName:     recipientName,
				Purpose:           purpose,
				ViewsUsed:         viewsUsed,
				MaxViews:          maxViews,
				Status:            nextStatus,
				PINInvalid:        true,
				AutoLocked:        autoLocked,
				RemainingAttempts: remaining,
				EventID:           evID.String(),
				EventType:         eventType,
				OccurredAt:        now,
			}, nil
		}
	}

	// 3. Valid unlock: atomically increment views_used & log unlocked
	newViews := viewsUsed + 1
	if _, err := tx.Exec(ctx, `
		UPDATE share_links SET views_used = $1 WHERE distribution_id = $2
	`, newViews, distID); err != nil {
		return UnlockTxResult{}, fmt.Errorf("increment views_used: %w", err)
	}

	evID := uuid.New()
	if _, err := tx.Exec(ctx, `
		INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent, created_at)
		VALUES ($1, $2, 'unlocked', $3, $4, $5, $6)
	`, evID, distID, deviceLabel, ipMasked, userAgent, now); err != nil {
		return UnlockTxResult{}, fmt.Errorf("insert unlocked access log: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return UnlockTxResult{}, err
	}

	nextStatus := "active"
	if newViews >= maxViews {
		nextStatus = "exhausted"
	}

	return UnlockTxResult{
		OwnerID:        ownerID,
		DistributionID: distID,
		TrackingID:     trackingID,
		RecipientName:  recipientName,
		Purpose:        purpose,
		ViewsUsed:      newViews,
		MaxViews:       maxViews,
		Status:         nextStatus,
		EventID:        evID.String(),
		EventType:      "unlocked",
		OccurredAt:     now,
	}, nil
}

func (r *Repository) GetVaultForView(ctx context.Context, distID uuid.UUID) (*VaultViewRecord, error) {
	var rec VaultViewRecord
	err := r.pool.QueryRow(ctx, `
		SELECT
			d.tracking_id,
			d.recipient_name,
			d.purpose,
			d.context_mode,
			dv.encrypted_blob_path,
			dv.encrypted_blob,
			dv.wrapped_dek,
			dv.dek_nonce,
			dv.content_nonce
		FROM distributions d
		JOIN document_vaults dv ON dv.document_id = d.document_id
		WHERE d.id = $1
	`, distID).Scan(
		&rec.TrackingID,
		&rec.RecipientName,
		&rec.Purpose,
		&rec.ContextMode,
		&rec.EncryptedBlobPath,
		&rec.EncryptedBlob,
		&rec.WrappedDEK,
		&rec.DEKNonce,
		&rec.ContentNonce,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrVaultUnavailable
		}
		return nil, fmt.Errorf("query vault for view: %w", err)
	}
	return &rec, nil
}

