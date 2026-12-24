package studio

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/media"
)

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

type DocumentRow struct {
	ID                uuid.UUID
	OwnerID           uuid.UUID
	Title             string
	DocType           string
	StorageMode       string
	OriginalMime      string
	OriginalSizeBytes int64
	WidthPx           int
	HeightPx          int
}

type VaultRow struct {
	DocumentID        uuid.UUID
	EncryptedBlobPath string
	WrappedDEK        []byte
	DEKNonce          []byte
	ContentNonce      []byte
}

type ProtectedExportRecord struct {
	Document           *DocumentRow // nil when multi-file zero-retention merged PDF
	DistributionID     uuid.UUID
	OwnerID            uuid.UUID
	TrackingID         string
	RecipientName      string
	Purpose            string
	ContextMode        string
	OutputFormat       string
	SHA256Hash         string
	Redactions         []media.RedactionBox
	StrippedCategories []string
	DeviceLabel        string
	IPMasked           string
	UserAgent          string
}

type ControlledLinkRecord struct {
	Document            DocumentRow
	Vault               VaultRow
	DistributionID      uuid.UUID
	TrackingID          string
	RecipientName       string
	Purpose             string
	ContextMode         string
	ShareTokenHash      string
	EncryptedShareToken []byte
	TokenNonce          []byte
	PinHash             *string
	MaxViews            int
	ExpiresAt           time.Time
	Redactions          []media.RedactionBox
	StrippedCategories  []string
	DeviceLabel         string
	IPMasked            string
	UserAgent           string
}

func (r *Repository) SaveProtectedExport(ctx context.Context, rec ProtectedExportRecord) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin export tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var docID *uuid.UUID
	if rec.Document != nil {
		_, err := tx.Exec(ctx, `
			INSERT INTO documents (id, owner_id, title, doc_type, storage_mode, original_mime, original_size_bytes, width_px, height_px)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, rec.Document.ID, rec.Document.OwnerID, rec.Document.Title, rec.Document.DocType, rec.Document.StorageMode,
			rec.Document.OriginalMime, rec.Document.OriginalSizeBytes, rec.Document.WidthPx, rec.Document.HeightPx)
		if err != nil {
			return fmt.Errorf("insert zero_retention document: %w", err)
		}
		idCopy := rec.Document.ID
		docID = &idCopy
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO distributions (id, owner_id, document_id, mode, tracking_id, recipient_name, purpose, context_mode, output_format, sha256_hash)
		VALUES ($1, $2, $3, 'protected_export', $4, $5, $6, $7, $8, $9)
	`, rec.DistributionID, rec.OwnerID, docID, rec.TrackingID, rec.RecipientName, rec.Purpose, rec.ContextMode, rec.OutputFormat, rec.SHA256Hash)
	if err != nil {
		return fmt.Errorf("insert protected_export distribution: %w", err)
	}

	for _, box := range rec.Redactions {
		label := box.FieldLabel
		if label == "" {
			label = "Area Sensitif"
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO distribution_redactions (id, distribution_id, field_label, norm_x, norm_y, norm_w, norm_h)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, uuid.New(), rec.DistributionID, label, box.X, box.Y, box.W, box.H); err != nil {
			return fmt.Errorf("insert export redaction: %w", err)
		}
	}

	for _, cat := range rec.StrippedCategories {
		if _, err := tx.Exec(ctx, `
			INSERT INTO distribution_stripped_exifs (id, distribution_id, tag_category)
			VALUES ($1, $2, $3)
		`, uuid.New(), rec.DistributionID, cat); err != nil {
			return fmt.Errorf("insert export stripped exif: %w", err)
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent)
		VALUES ($1, $2, 'created', $3, $4, $5)
	`, uuid.New(), rec.DistributionID, rec.DeviceLabel, rec.IPMasked, rec.UserAgent); err != nil {
		return fmt.Errorf("insert export created log: %w", err)
	}

	return tx.Commit(ctx)
}

func (r *Repository) SaveControlledLink(ctx context.Context, rec ControlledLinkRecord) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin controlled link tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if _, err := tx.Exec(ctx, `
		INSERT INTO documents (id, owner_id, title, doc_type, storage_mode, original_mime, original_size_bytes, width_px, height_px)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
	`, rec.Document.ID, rec.Document.OwnerID, rec.Document.Title, rec.Document.DocType, rec.Document.StorageMode,
		rec.Document.OriginalMime, rec.Document.OriginalSizeBytes, rec.Document.WidthPx, rec.Document.HeightPx); err != nil {
		return fmt.Errorf("insert vault document: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO document_vaults (document_id, encrypted_blob_path, wrapped_dek, dek_nonce, content_nonce)
		VALUES ($1, $2, $3, $4, $5)
	`, rec.Vault.DocumentID, rec.Vault.EncryptedBlobPath, rec.Vault.WrappedDEK, rec.Vault.DEKNonce, rec.Vault.ContentNonce); err != nil {
		return fmt.Errorf("insert document_vaults: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO distributions (id, owner_id, document_id, mode, tracking_id, recipient_name, purpose, context_mode, output_format)
		VALUES ($1, $2, $3, 'controlled_link', $4, $5, $6, $7, 'live_stream')
	`, rec.DistributionID, rec.Document.OwnerID, rec.Document.ID, rec.TrackingID, rec.RecipientName, rec.Purpose, rec.ContextMode); err != nil {
		return fmt.Errorf("insert controlled_link distribution: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO share_links (distribution_id, share_token_hash, encrypted_share_token, token_nonce, pin_hash, max_views, views_used, max_pin_attempts, failed_pin_attempts, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, 0, 3, 0, $7)
	`, rec.DistributionID, rec.ShareTokenHash, rec.EncryptedShareToken, rec.TokenNonce, rec.PinHash, rec.MaxViews, rec.ExpiresAt); err != nil {
		return fmt.Errorf("insert share_links: %w", err)
	}

	for _, box := range rec.Redactions {
		label := box.FieldLabel
		if label == "" {
			label = "Area Sensitif"
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO distribution_redactions (id, distribution_id, field_label, norm_x, norm_y, norm_w, norm_h)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, uuid.New(), rec.DistributionID, label, box.X, box.Y, box.W, box.H); err != nil {
			return fmt.Errorf("insert controlled link redaction: %w", err)
		}
	}

	for _, cat := range rec.StrippedCategories {
		if _, err := tx.Exec(ctx, `
			INSERT INTO distribution_stripped_exifs (id, distribution_id, tag_category)
			VALUES ($1, $2, $3)
		`, uuid.New(), rec.DistributionID, cat); err != nil {
			return fmt.Errorf("insert controlled link stripped exif: %w", err)
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent)
		VALUES ($1, $2, 'created', $3, $4, $5)
	`, uuid.New(), rec.DistributionID, rec.DeviceLabel, rec.IPMasked, rec.UserAgent); err != nil {
		return fmt.Errorf("insert controlled link created log: %w", err)
	}

	return tx.Commit(ctx)
}

