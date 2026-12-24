package admin

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

type Service struct {
	repo *Repository
}

func NewService(repo *Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) GetStats(ctx context.Context) (AdminStatsResponse, error) {
	return s.repo.GetStats(ctx)
}

func (s *Service) ListUsers(ctx context.Context, search, status string, page, limit int) (AdminUsersResponse, error) {
	page, limit = normalizePagination(page, limit)
	return s.repo.ListUsers(ctx, search, status, page, limit)
}

func (s *Service) UpdateUserStatus(
	ctx context.Context,
	actorAdminID uuid.UUID,
	targetUserID uuid.UUID,
	isSuspended bool,
	remoteAddr string,
) (UpdateUserStatusResponse, error) {
	if actorAdminID == targetUserID {
		return UpdateUserStatusResponse{}, fmt.Errorf("%w: admin tidak dapat menangguhkan akunnya sendiri", ErrValidation)
	}
	return s.repo.UpdateUserStatus(ctx, actorAdminID, targetUserID, isSuspended, crypto.MaskIP(remoteAddr))
}

func (s *Service) ListAuditLogs(ctx context.Context, severity, search string, page, limit int) (AdminAuditLogsResponse, error) {
	page, limit = normalizePagination(page, limit)
	return s.repo.ListAuditLogs(ctx, severity, search, page, limit)
}

func normalizePagination(page, limit int) (int, int) {
	if page < 1 {
		page = 1
	}
	if limit <= 0 {
		limit = 20
	}
	if limit > 50 {
		limit = 50
	}
	return page, limit
}

