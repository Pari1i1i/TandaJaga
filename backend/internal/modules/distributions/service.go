package distributions

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/media"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

type Service struct {
	repo          *Repository
	vaultStore    *vault.Store
	broker        *sse.Broker
	masterKEK     []byte
	publicBaseURL string
}

func NewService(
	repo *Repository,
	vaultStore *vault.Store,
	broker *sse.Broker,
	masterKEK []byte,
	publicBaseURL string,
) *Service {
	return &Service{
		repo:          repo,
		vaultStore:    vaultStore,
		broker:        broker,
		masterKEK:     masterKEK,
		publicBaseURL: strings.TrimRight(strings.TrimSpace(publicBaseURL), "/"),
	}
}

type ListParams struct {
	OwnerID        uuid.UUID
	Mode           string
	Status         string
	Query          string
	Page           int
	Limit          int
	IncludeSummary bool
}

func (s *Service) List(ctx context.Context, p ListParams) (ListDistributionsResponse, error) {
	page := p.Page
	if page < 1 {
		page = 1
	}
	limit := p.Limit
	if limit <= 0 {
		limit = 20
	}
	if limit > 50 {
		limit = 50
	}

	items, total, summary, err := s.repo.ListByOwner(ctx, p.OwnerID, p.Mode, p.Status, p.Query, page, limit)
	if err != nil {
		return ListDistributionsResponse{}, err
	}

	totalPages := 1
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	resp := ListDistributionsResponse{
		Items: items,
		Pagination: PaginationMeta{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
	}

	if p.IncludeSummary {
		sumCopy := summary
		resp.Summary = &sumCopy
		events, err := s.repo.ListRecentEvents(ctx, p.OwnerID, 20)
		if err != nil {
			return ListDistributionsResponse{}, err
		}
		resp.RecentEvents = events
	}

	return resp, nil
}

func (s *Service) GetDetail(ctx context.Context, ownerID, distID uuid.UUID) (DistributionDetailResponse, error) {
	rec, err := s.repo.GetDetailByOwner(ctx, ownerID, distID)
	if err != nil {
		return DistributionDetailResponse{}, err
	}

	detail := rec.Detail
	if detail.Mode == "controlled_link" &&
		detail.Status == "active" &&
		len(rec.EncryptedShareToken) > 0 &&
		len(rec.TokenNonce) > 0 {
		rawTokenBytes, err := crypto.OpenAESGCM(s.masterKEK, rec.TokenNonce, rec.EncryptedShareToken)
		if err == nil {
			shareURL := fmt.Sprintf("%s/s/%s", s.publicBaseURL, string(rawTokenBytes))
			detail.ShareURL = shareURL
			if qrDataURL, qrErr := media.GenerateQRBase64(shareURL); qrErr == nil {
				detail.QRCodeDataURL = qrDataURL
			}
		}
	}

	return detail, nil
}

func (s *Service) Revoke(ctx context.Context, ownerID, distID uuid.UUID, remoteAddr, userAgent string) (RevokeResponse, error) {
	deviceLabel := deviceLabelFromUA(userAgent)
	ipMasked := crypto.MaskIP(remoteAddr)

	res, err := s.repo.RevokeControlledLink(ctx, ownerID, distID, ipMasked, userAgent, deviceLabel)
	if err != nil {
		return RevokeResponse{}, err
	}

	if !res.AlreadyRevoked {
		if res.BlobPath != "" && !strings.HasPrefix(res.BlobPath, "db://") && s.vaultStore != nil {
			_ = s.vaultStore.DeleteCiphertext(res.BlobPath)
		}
		if s.broker != nil {
			s.broker.Publish(ownerID, sse.Event{
				ID:             res.EventID,
				EventType:      "revoked",
				DistributionID: res.DistributionID.String(),
				TrackingID:     res.TrackingID,
				RecipientName:  res.RecipientName,
				DeviceLabel:    deviceLabel,
				Message:        FormatAccessEventMessage("revoked", res.RecipientName, res.TrackingID, deviceLabel),
				CreatedAt:      res.RevokedAt,
			})
		}
	}

	return RevokeResponse{
		DistributionID: res.DistributionID.String(),
		TrackingID:     res.TrackingID,
		Status:         "revoked",
		RevokedAt:      res.RevokedAt,
		VaultPurged:    res.VaultPurged,
		AlreadyRevoked: res.AlreadyRevoked,
	}, nil
}

func deviceLabelFromUA(ua string) string {
	lower := strings.ToLower(ua)
	if strings.Contains(lower, "mobile") || strings.Contains(lower, "android") || strings.Contains(lower, "iphone") {
		return "Dari perangkat HP"
	}
	return "Perangkat Laptop"
}

