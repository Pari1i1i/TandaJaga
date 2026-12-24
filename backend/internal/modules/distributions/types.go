package distributions

import (
	"errors"
	"fmt"
	"time"
)

var (
	ErrNotFound     = errors.New("distribusi dokumen tidak ditemukan")
	ErrNotRevocable = errors.New("hanya tautan terkendali yang dapat dicabut aksesnya")
)

func DeriveStatus(
	mode string,
	revokedAt *time.Time,
	expiresAt *time.Time,
	viewsUsed int,
	maxViews int,
	failedPinAttempts int,
	maxPinAttempts int,
	now time.Time,
) string {
	if mode == "protected_export" {
		return "exported"
	}
	if revokedAt != nil {
		return "revoked"
	}
	if maxPinAttempts > 0 && failedPinAttempts >= maxPinAttempts {
		return "locked"
	}
	if expiresAt != nil && now.After(*expiresAt) {
		return "expired"
	}
	if maxViews > 0 && viewsUsed >= maxViews {
		return "exhausted"
	}
	return "active"
}

func FormatAccessEventMessage(eventType, recipientName, trackingID, deviceLabel string) string {
	switch eventType {
	case "created":
		return fmt.Sprintf("Distribusi untuk %s (%s) dibuat", recipientName, trackingID)
	case "unlocked":
		return fmt.Sprintf("%s membuka dokumen (%s)", recipientName, deviceLabel)
	case "pin_failed":
		return fmt.Sprintf("Percobaan PIN salah pada tautan %s (%s)", recipientName, trackingID)
	case "auto_locked":
		return fmt.Sprintf("Tautan %s (%s) dikunci otomatis setelah 3x salah PIN", recipientName, trackingID)
	case "revoked":
		return fmt.Sprintf("Akses tautan untuk %s (%s) dicabut oleh pemilik", recipientName, trackingID)
	case "blocked":
		return fmt.Sprintf("Akses ditolak pada tautan %s (%s)", recipientName, trackingID)
	default:
		return fmt.Sprintf("Aktivitas pada %s (%s)", recipientName, trackingID)
	}
}

type DistributionItem struct {
	ID                string     `json:"id" example:"550e8400-e29b-41d4-a716-446655440000"`
	TrackingID        string     `json:"tracking_id" example:"TJ-8K2M-9P1Q"`
	Mode              string     `json:"mode" example:"controlled_link"`
	RecipientName     string     `json:"recipient_name" example:"HRD PT Nusantara"`
	Purpose           string     `json:"purpose" example:"Lamaran Kerja Staf IT"`
	ContextMode       string     `json:"context_mode" example:"formal"`
	OutputFormat      string     `json:"output_format" example:"live_stream"`
	Status            string     `json:"status" example:"active"`
	MaxViews          int        `json:"max_views" example:"3"`
	ViewsUsed         int        `json:"views_used" example:"1"`
	RequiresPIN       bool       `json:"requires_pin" example:"true"`
	FailedPinAttempts int        `json:"failed_pin_attempts" example:"0"`
	MaxPinAttempts    int        `json:"max_pin_attempts" example:"3"`
	ExpiresAt         *time.Time `json:"expires_at,omitempty"`
	RevokedAt         *time.Time `json:"revoked_at,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
}

type PaginationMeta struct {
	Page       int `json:"page" example:"1"`
	Limit      int `json:"limit" example:"20"`
	Total      int `json:"total" example:"4"`
	TotalPages int `json:"total_pages" example:"1"`
}

type DashboardSummary struct {
	TotalDistributions int `json:"total_distributions" example:"4"`
	ActiveLinks        int `json:"active_links" example:"1"`
	ProtectedExports   int `json:"protected_exports" example:"1"`
	AlertCount         int `json:"alert_count" example:"1"`
}

type ActivityEvent struct {
	ID             string    `json:"id"`
	EventType      string    `json:"event_type" example:"unlocked"`
	DistributionID string    `json:"distribution_id"`
	TrackingID     string    `json:"tracking_id" example:"TJ-8K2M-9P1Q"`
	RecipientName  string    `json:"recipient_name" example:"HRD PT Nusantara"`
	DeviceLabel    string    `json:"device_label" example:"Dari perangkat HP"`
	Message        string    `json:"message"`
	CreatedAt      time.Time `json:"created_at"`
}

type ListDistributionsResponse struct {
	Items        []DistributionItem `json:"items"`
	Pagination   PaginationMeta     `json:"pagination"`
	Summary      *DashboardSummary  `json:"summary,omitempty"`
	RecentEvents []ActivityEvent    `json:"recent_events,omitempty"`
}

type RedactionItem struct {
	FieldLabel string  `json:"field_label"`
	NormX      float64 `json:"norm_x"`
	NormY      float64 `json:"norm_y"`
	NormW      float64 `json:"norm_w"`
	NormH      float64 `json:"norm_h"`
}

type AccessLogItem struct {
	ID          string    `json:"id"`
	EventType   string    `json:"event_type"`
	DeviceLabel string    `json:"device_label"`
	IPMasked    string    `json:"ip_masked"`
	Message     string    `json:"message"`
	CreatedAt   time.Time `json:"created_at"`
}

type DistributionDetailResponse struct {
	ID                     string          `json:"id"`
	TrackingID             string          `json:"tracking_id"`
	Mode                   string          `json:"mode"`
	RecipientName          string          `json:"recipient_name"`
	Purpose                string          `json:"purpose"`
	ContextMode            string          `json:"context_mode"`
	OutputFormat           string          `json:"output_format"`
	Status                 string          `json:"status"`
	SHA256Hash             string          `json:"sha256_hash,omitempty"`
	DocumentTitle          string          `json:"document_title,omitempty"`
	OriginalMime           string          `json:"original_mime,omitempty"`
	WidthPx                int             `json:"width_px,omitempty"`
	HeightPx               int             `json:"height_px,omitempty"`
	MaxViews               int             `json:"max_views"`
	ViewsUsed              int             `json:"views_used"`
	RequiresPIN            bool            `json:"requires_pin"`
	FailedPinAttempts      int             `json:"failed_pin_attempts"`
	MaxPinAttempts         int             `json:"max_pin_attempts"`
	ExpiresAt              *time.Time      `json:"expires_at,omitempty"`
	RevokedAt              *time.Time      `json:"revoked_at,omitempty"`
	CreatedAt              time.Time       `json:"created_at"`
	ShareURL               string          `json:"share_url,omitempty"`
	QRCodeDataURL          string          `json:"qr_code_data_url,omitempty"`
	StrippedExifCategories []string        `json:"stripped_exif_categories"`
	Redactions             []RedactionItem `json:"redactions"`
	AccessLogs             []AccessLogItem `json:"access_logs"`
}

type RevokeResponse struct {
	DistributionID string    `json:"distribution_id"`
	TrackingID     string    `json:"tracking_id"`
	Status         string    `json:"status" example:"revoked"`
	RevokedAt      time.Time `json:"revoked_at"`
	VaultPurged    bool      `json:"vault_purged"`
	AlreadyRevoked bool      `json:"already_revoked"`
}

