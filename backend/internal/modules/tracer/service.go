package tracer

import (
	"context"
	"strings"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

type Service struct {
	repo *Repository
}

func NewService(repo *Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) Search(ctx context.Context, ownerID uuid.UUID, trackingID string, fileBytes []byte) (SearchResponse, error) {
	cleanID := strings.ToUpper(strings.TrimSpace(trackingID))
	if cleanID == "" && len(fileBytes) == 0 {
		return SearchResponse{}, ErrValidation
	}

	var computedHash string
	if len(fileBytes) > 0 {
		computedHash = crypto.SHA256Hex(fileBytes)
		distID, found, err := s.repo.FindIDBySHA256(ctx, ownerID, computedHash)
		if err != nil {
			return SearchResponse{}, err
		}
		if found {
			detail, err := s.repo.LoadDetail(ctx, ownerID, distID)
			if err != nil {
				return SearchResponse{}, err
			}
			return SearchResponse{
				Matched:         true,
				MatchMethod:     "sha256",
				ComputedSHA256:  computedHash,
				QueryTrackingID: cleanID,
				Result:          detail,
			}, nil
		}
	}

	if cleanID != "" {
		distID, found, err := s.repo.FindIDByTrackingID(ctx, ownerID, cleanID)
		if err != nil {
			return SearchResponse{}, err
		}
		if found {
			detail, err := s.repo.LoadDetail(ctx, ownerID, distID)
			if err != nil {
				return SearchResponse{}, err
			}
			return SearchResponse{
				Matched:         true,
				MatchMethod:     "tracking_id",
				ComputedSHA256:  computedHash,
				QueryTrackingID: cleanID,
				Result:          detail,
			}, nil
		}
	}

	return SearchResponse{
		Matched:         false,
		MatchMethod:     "none",
		ComputedSHA256:  computedHash,
		QueryTrackingID: cleanID,
		Result:          nil,
	}, nil
}

