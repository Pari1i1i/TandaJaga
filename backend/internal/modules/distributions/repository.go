package distributions

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

type DetailRecord struct {
	Detail              DistributionDetailResponse
	EncryptedShareToken []byte
	TokenNonce          []byte
}

type RevokeTxResult struct {
	DistributionID uuid.UUID
	TrackingID     string
	RecipientName  string
	RevokedAt      time.Time
	BlobPath       string
	VaultPurged    bool
	AlreadyRevoked bool
	EventID        string
}

func (r *Repository) ListByOwner(
	ctx context.Context,
	ownerID uuid.UUID,
	modeFilter string,
	statusFilter string,
	query string,
	page int,
	limit int,
) ([]DistributionItem, int, DashboardSummary, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT
			d.id,
			d.tracking_id,
			d.mode,
			d.recipient_name,
			d.purpose,
			d.context_mode,
			d.output_format,
			d.created_at,
			sl.max_views,
			sl.views_used,
			(sl.pin_hash IS NOT NULL) AS requires_pin,
			sl.failed_pin_attempts,
			sl.max_pin_attempts,
			sl.expires_at,
			sl.revoked_at
		FROM distributions d
		LEFT JOIN share_links sl ON sl.distribution_id = d.id
		WHERE d.owner_id = $1
		ORDER BY d.created_at DESC
	`, ownerID)
	if err != nil {
		return nil, 0, DashboardSummary{}, fmt.Errorf("query owner distributions: %w", err)
	}
	defer rows.Close()

	now := time.Now().UTC()
	var summary DashboardSummary
	filtered := make([]DistributionItem, 0)

	cleanMode := strings.ToLower(strings.TrimSpace(modeFilter))
	if cleanMode == "all" {
		cleanMode = ""
	}
	cleanStatus := strings.ToLower(strings.TrimSpace(statusFilter))
	if cleanStatus == "all" {
		cleanStatus = ""
	}
	cleanQuery := strings.ToLower(strings.TrimSpace(query))

	for rows.Next() {
		var (
			id                uuid.UUID
			trackingID        string
			mode              string
			recipientName     string
			purpose           string
			contextMode       string
			outputFormat      string
			createdAt         time.Time
			maxViews          *int
			viewsUsed         *int
			requiresPIN       *bool
			failedPinAttempts *int
			maxPinAttempts    *int
			expiresAt         *time.Time
			revokedAt         *time.Time
		)
		if err := rows.Scan(
			&id,
			&trackingID,
			&mode,
			&recipientName,
			&purpose,
			&contextMode,
			&outputFormat,
			&createdAt,
			&maxViews,
			&viewsUsed,
			&requiresPIN,
			&failedPinAttempts,
			&maxPinAttempts,
			&expiresAt,
			&revokedAt,
		); err != nil {
			return nil, 0, DashboardSummary{}, fmt.Errorf("scan distribution row: %w", err)
		}

		mv, vu, fpa, mpa := derefInt(maxViews), derefInt(viewsUsed), derefInt(failedPinAttempts), derefInt(maxPinAttempts)
		reqPin := requiresPIN != nil && *requiresPIN
		status := DeriveStatus(mode, revokedAt, expiresAt, vu, mv, fpa, mpa, now)

		summary.TotalDistributions++
		if mode == "protected_export" {
			summary.ProtectedExports++
		} else {
			if status == "active" {
				summary.ActiveLinks++
			}
			if status == "locked" {
				summary.AlertCount++
			}
		}

		if cleanMode != "" && mode != cleanMode {
			continue
		}
		if cleanStatus != "" && status != cleanStatus {
			continue
		}
		if cleanQuery != "" {
			if !strings.Contains(strings.ToLower(recipientName), cleanQuery) &&
				!strings.Contains(strings.ToLower(purpose), cleanQuery) &&
				!strings.Contains(strings.ToLower(trackingID), cleanQuery) {
				continue
			}
		}

		filtered = append(filtered, DistributionItem{
			ID:                id.String(),
			TrackingID:        trackingID,
			Mode:              mode,
			RecipientName:     recipientName,
			Purpose:           purpose,
			ContextMode:       contextMode,
			OutputFormat:      outputFormat,
			Status:            status,
			MaxViews:          mv,
			ViewsUsed:         vu,
			RequiresPIN:       reqPin,
			FailedPinAttempts: fpa,
			MaxPinAttempts:    mpa,
			ExpiresAt:         expiresAt,
			RevokedAt:         revokedAt,
			CreatedAt:         createdAt,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, 0, DashboardSummary{}, fmt.Errorf("iterate distributions: %w", err)
	}

	total := len(filtered)
	start := (page - 1) * limit
	if start >= total {
		return []DistributionItem{}, total, summary, nil
	}
	end := start + limit
	if end > total {
		end = total
	}
	return filtered[start:end], total, summary, nil
}

func (r *Repository) ListRecentEvents(ctx context.Context, ownerID uuid.UUID, limit int) ([]ActivityEvent, error) {
	if limit <= 0 {
		limit = 20
	}
	rows, err := r.pool.Query(ctx, `
		SELECT
			al.id,
			al.event_type,
			al.distribution_id,
			d.tracking_id,
			d.recipient_name,
			al.device_label,
			al.created_at
		FROM access_logs al
		JOIN distributions d ON d.id = al.distribution_id
		WHERE d.owner_id = $1
		ORDER BY al.created_at DESC
		LIMIT $2
	`, ownerID, limit)
	if err != nil {
		return nil, fmt.Errorf("query recent events: %w", err)
	}
	defer rows.Close()

	events := make([]ActivityEvent, 0)
	for rows.Next() {
		var (
			id            uuid.UUID
			eventType     string
			distID        uuid.UUID
			trackingID    string
			recipientName string
			deviceLabel   string
			createdAt     time.Time
		)
		if err := rows.Scan(&id, &eventType, &distID, &trackingID, &recipientName, &deviceLabel, &createdAt); err != nil {
			return nil, fmt.Errorf("scan recent event: %w", err)
		}
		events = append(events, ActivityEvent{
			ID:             id.String(),
			EventType:      eventType,
			DistributionID: distID.String(),
			TrackingID:     trackingID,
			RecipientName:  recipientName,
			DeviceLabel:    deviceLabel,
			Message:        FormatAccessEventMessage(eventType, recipientName, trackingID, deviceLabel),
			CreatedAt:      createdAt,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate recent events: %w", err)
	}
	return events, nil
}

func (r *Repository) GetDetailByOwner(ctx context.Context, ownerID, distID uuid.UUID) (*DetailRecord, error) {
	var (
		id                uuid.UUID
		trackingID        string
		mode              string
		recipientName     string
		purpose           string
		contextMode       string
		outputFormat      string
		sha256Hash        *string
		createdAt         time.Time
		docTitle          *string
		origMime          *string
		widthPx           *int
		heightPx          *int
		maxViews          *int
		viewsUsed         *int
		requiresPIN       *bool
		failedPinAttempts *int
		maxPinAttempts    *int
		expiresAt         *time.Time
		revokedAt         *time.Time
		encToken          []byte
		tokenNonce        []byte
	)

	err := r.pool.QueryRow(ctx, `
		SELECT
			d.id,
			d.tracking_id,
			d.mode,
			d.recipient_name,
			d.purpose,
			d.context_mode,
			d.output_format,
			d.sha256_hash,
			d.created_at,
			doc.title,
			doc.original_mime,
			doc.width_px,
			doc.height_px,
			sl.max_views,
			sl.views_used,
			(sl.pin_hash IS NOT NULL) AS requires_pin,
			sl.failed_pin_attempts,
			sl.max_pin_attempts,
			sl.expires_at,
			sl.revoked_at,
			sl.encrypted_share_token,
			sl.token_nonce
		FROM distributions d
		LEFT JOIN documents doc ON doc.id = d.document_id
		LEFT JOIN share_links sl ON sl.distribution_id = d.id
		WHERE d.id = $1 AND d.owner_id = $2
	`, distID, ownerID).Scan(
		&id,
		&trackingID,
		&mode,
		&recipientName,
		&purpose,
		&contextMode,
		&outputFormat,
		&sha256Hash,
		&createdAt,
		&docTitle,
		&origMime,
		&widthPx,
		&heightPx,
		&maxViews,
		&viewsUsed,
		&requiresPIN,
		&failedPinAttempts,
		&maxPinAttempts,
		&expiresAt,
		&revokedAt,
		&encToken,
		&tokenNonce,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("query distribution detail: %w", err)
	}

	mv, vu, fpa, mpa := derefInt(maxViews), derefInt(viewsUsed), derefInt(failedPinAttempts), derefInt(maxPinAttempts)
	status := DeriveStatus(mode, revokedAt, expiresAt, vu, mv, fpa, mpa, time.Now().UTC())

	exifs := make([]string, 0)
	exifRows, err := r.pool.Query(ctx, `
		SELECT tag_category FROM distribution_stripped_exifs WHERE distribution_id = $1 ORDER BY tag_category ASC
	`, distID)
	if err != nil {
		return nil, fmt.Errorf("query stripped exifs: %w", err)
	}
	for exifRows.Next() {
		var cat string
		if err := exifRows.Scan(&cat); err != nil {
			exifRows.Close()
			return nil, err
		}
		exifs = append(exifs, cat)
	}
	exifRows.Close()

	redactions := make([]RedactionItem, 0)
	redRows, err := r.pool.Query(ctx, `
		SELECT field_label, norm_x, norm_y, norm_w, norm_h
		FROM distribution_redactions
		WHERE distribution_id = $1
	`, distID)
	if err != nil {
		return nil, fmt.Errorf("query redactions: %w", err)
	}
	for redRows.Next() {
		var item RedactionItem
		if err := redRows.Scan(&item.FieldLabel, &item.NormX, &item.NormY, &item.NormW, &item.NormH); err != nil {
			redRows.Close()
			return nil, err
		}
		redactions = append(redactions, item)
	}
	redRows.Close()

	logs := make([]AccessLogItem, 0)
	logRows, err := r.pool.Query(ctx, `
		SELECT id, event_type, device_label, ip_masked, created_at
		FROM access_logs
		WHERE distribution_id = $1
		ORDER BY created_at DESC
		LIMIT 50
	`, distID)
	if err != nil {
		return nil, fmt.Errorf("query access logs: %w", err)
	}
	for logRows.Next() {
		var (
			logID       uuid.UUID
			eventType   string
			deviceLabel string
			ipMasked    string
			logCreated  time.Time
		)
		if err := logRows.Scan(&logID, &eventType, &deviceLabel, &ipMasked, &logCreated); err != nil {
			logRows.Close()
			return nil, err
		}
		logs = append(logs, AccessLogItem{
			ID:          logID.String(),
			EventType:   eventType,
			DeviceLabel: deviceLabel,
			IPMasked:    ipMasked,
			Message:     FormatAccessEventMessage(eventType, recipientName, trackingID, deviceLabel),
			CreatedAt:   logCreated,
		})
	}
	logRows.Close()

	return &DetailRecord{
		Detail: DistributionDetailResponse{
			ID:                     id.String(),
			TrackingID:             trackingID,
			Mode:                   mode,
			RecipientName:          recipientName,
			Purpose:                purpose,
			ContextMode:            contextMode,
			OutputFormat:           outputFormat,
			Status:                 status,
			SHA256Hash:             derefStr(sha256Hash),
			DocumentTitle:          derefStr(docTitle),
			OriginalMime:           derefStr(origMime),
			WidthPx:                derefInt(widthPx),
			HeightPx:               derefInt(heightPx),
			MaxViews:               mv,
			ViewsUsed:              vu,
			RequiresPIN:            requiresPIN != nil && *requiresPIN,
			FailedPinAttempts:      fpa,
			MaxPinAttempts:         mpa,
			ExpiresAt:              expiresAt,
			RevokedAt:              revokedAt,
			CreatedAt:              createdAt,
			StrippedExifCategories: exifs,
			Redactions:             redactions,
			AccessLogs:             logs,
		},
		EncryptedShareToken: encToken,
		TokenNonce:          tokenNonce,
	}, nil
}

func (r *Repository) RevokeControlledLink(
	ctx context.Context,
	ownerID uuid.UUID,
	distID uuid.UUID,
	ipMasked string,
	userAgent string,
	deviceLabel string,
) (RevokeTxResult, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return RevokeTxResult{}, fmt.Errorf("begin revoke tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		mode          string
		trackingID    string
		recipientName string
		docID         *uuid.UUID
		revokedAt     *time.Time
	)

	err = tx.QueryRow(ctx, `
		SELECT d.mode, d.tracking_id, d.recipient_name, d.document_id
		FROM distributions d
		WHERE d.id = $1 AND d.owner_id = $2
		FOR UPDATE
	`, distID, ownerID).Scan(&mode, &trackingID, &recipientName, &docID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return RevokeTxResult{}, ErrNotFound
		}
		return RevokeTxResult{}, fmt.Errorf("lock distribution for revoke: %w", err)
	}

	if mode != "controlled_link" {
		return RevokeTxResult{}, ErrNotRevocable
	}

	err = tx.QueryRow(ctx, `
		SELECT revoked_at
		FROM share_links
		WHERE distribution_id = $1
		FOR UPDATE
	`, distID).Scan(&revokedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return RevokeTxResult{}, ErrNotFound
		}
		return RevokeTxResult{}, fmt.Errorf("lock share_link for revoke: %w", err)
	}

	if revokedAt != nil {
		if err := tx.Commit(ctx); err != nil {
			return RevokeTxResult{}, err
		}
		return RevokeTxResult{
			DistributionID: distID,
			TrackingID:     trackingID,
			RecipientName:  recipientName,
			RevokedAt:      *revokedAt,
			VaultPurged:    false,
			AlreadyRevoked: true,
		}, nil
	}

	now := time.Now().UTC()
	if _, err := tx.Exec(ctx, `
		UPDATE share_links SET revoked_at = $1 WHERE distribution_id = $2
	`, now, distID); err != nil {
		return RevokeTxResult{}, fmt.Errorf("mark share_link revoked: %w", err)
	}

	var blobPath string
	vaultPurged := false
	if docID != nil {
		var foundPath string
		err := tx.QueryRow(ctx, `
			SELECT encrypted_blob_path FROM document_vaults WHERE document_id = $1 FOR UPDATE
		`, *docID).Scan(&foundPath)
		if err == nil {
			blobPath = foundPath
			if _, err := tx.Exec(ctx, `DELETE FROM document_vaults WHERE document_id = $1`, *docID); err != nil {
				return RevokeTxResult{}, fmt.Errorf("delete document_vaults row: %w", err)
			}
			vaultPurged = true
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return RevokeTxResult{}, fmt.Errorf("query document_vaults: %w", err)
		}

		if _, err := tx.Exec(ctx, `UPDATE documents SET deleted_at = $1 WHERE id = $2`, now, *docID); err != nil {
			return RevokeTxResult{}, fmt.Errorf("mark document deleted: %w", err)
		}
	}

	eventID := uuid.New()
	if _, err := tx.Exec(ctx, `
		INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent, created_at)
		VALUES ($1, $2, 'revoked', $3, $4, $5, $6)
	`, eventID, distID, deviceLabel, ipMasked, userAgent, now); err != nil {
		return RevokeTxResult{}, fmt.Errorf("insert revoked access log: %w", err)
	}

	summary := fmt.Sprintf("Pemilik mencabut akses tautan %s (%s)", trackingID, recipientName)
	if len(summary) > 220 {
		summary = summary[:220]
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO security_audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, severity, summary_text, ip_masked, created_at)
		VALUES ($1, $2, 'owner', 'link_revoked', 'distribution', $3, 'info', $4, $5, $6)
	`, uuid.New(), ownerID, trackingID, summary, ipMasked, now); err != nil {
		return RevokeTxResult{}, fmt.Errorf("insert revoked audit log: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return RevokeTxResult{}, fmt.Errorf("commit revoke tx: %w", err)
	}

	return RevokeTxResult{
		DistributionID: distID,
		TrackingID:     trackingID,
		RecipientName:  recipientName,
		RevokedAt:      now,
		BlobPath:       blobPath,
		VaultPurged:    vaultPurged,
		AlreadyRevoked: false,
		EventID:        eventID.String(),
	}, nil
}

func derefInt(v *int) int {
	if v == nil {
		return 0
	}
	return *v
}

func derefStr(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}
