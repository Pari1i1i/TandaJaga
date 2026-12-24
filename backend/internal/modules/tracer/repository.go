package tracer

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
)

type Repository struct {
	pool     *pgxpool.Pool
	distRepo *distributions.Repository
}

func NewRepository(pool *pgxpool.Pool, distRepo *distributions.Repository) *Repository {
	return &Repository{
		pool:     pool,
		distRepo: distRepo,
	}
}

func (r *Repository) FindIDByTrackingID(ctx context.Context, ownerID uuid.UUID, trackingID string) (uuid.UUID, bool, error) {
	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `
		SELECT id FROM distributions
		WHERE owner_id = $1 AND UPPER(tracking_id) = UPPER($2)
		LIMIT 1
	`, ownerID, trackingID).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil, false, nil
		}
		return uuid.Nil, false, fmt.Errorf("lookup tracking_id: %w", err)
	}
	return id, true, nil
}

func (r *Repository) FindIDBySHA256(ctx context.Context, ownerID uuid.UUID, sha256Hex string) (uuid.UUID, bool, error) {
	var id uuid.UUID
	err := r.pool.QueryRow(ctx, `
		SELECT id FROM distributions
		WHERE owner_id = $1 AND sha256_hash = $2
		ORDER BY created_at DESC
		LIMIT 1
	`, ownerID, sha256Hex).Scan(&id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return uuid.Nil, false, nil
		}
		return uuid.Nil, false, fmt.Errorf("lookup sha256_hash: %w", err)
	}
	return id, true, nil
}

func (r *Repository) LoadDetail(ctx context.Context, ownerID, distID uuid.UUID) (*distributions.DistributionDetailResponse, error) {
	rec, err := r.distRepo.GetDetailByOwner(ctx, ownerID, distID)
	if err != nil {
		return nil, err
	}
	detail := rec.Detail
	return &detail, nil
}

