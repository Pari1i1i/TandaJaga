package tracer

import (
	"errors"

	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
)

var ErrValidation = errors.New("masukkan Tracking ID atau unggah berkas untuk dilacak")

type SearchJSONRequest struct {
	TrackingID string `json:"tracking_id" example:"TJ-8K2M-9P1Q"`
}

type SearchResponse struct {
	Matched         bool                                      `json:"matched" example:"true"`
	MatchMethod     string                                    `json:"match_method" example:"tracking_id"`
	ComputedSHA256  string                                    `json:"computed_sha256,omitempty"`
	QueryTrackingID string                                    `json:"query_tracking_id,omitempty"`
	Result          *distributions.DistributionDetailResponse `json:"result,omitempty"`
}

