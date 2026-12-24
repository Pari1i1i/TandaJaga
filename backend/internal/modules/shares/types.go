package shares

import (
	"errors"
	"time"
)

var (
	ErrNotFound         = errors.New("tautan dokumen tidak ditemukan")
	ErrValidation       = errors.New("validasi permintaan tidak terpenuhi")
	ErrInvalidTicket    = errors.New("tiket pratinjau tidak valid atau sudah digunakan")
	ErrVaultUnavailable = errors.New("berkas terenkripsi sudah tidak tersedia di vault")
)

type ShareMetaResponse struct {
	Status            string     `json:"status" example:"active"`
	CanUnlock         bool       `json:"can_unlock" example:"true"`
	RecipientName     string     `json:"recipient_name" example:"HRD PT Nusantara"`
	Purpose           string     `json:"purpose" example:"Lamaran Kerja"`
	SenderName        string     `json:"sender_name" example:"Fachri Hidayat"`
	RequiresPIN       bool       `json:"requires_pin" example:"true"`
	MaxViews          int        `json:"max_views" example:"3"`
	ViewsUsed         int        `json:"views_used" example:"1"`
	RemainingViews    int        `json:"remaining_views" example:"2"`
	FailedPinAttempts int        `json:"failed_pin_attempts" example:"0"`
	MaxPinAttempts    int        `json:"max_pin_attempts" example:"3"`
	ExpiresAt         time.Time  `json:"expires_at"`
	RevokedAt         *time.Time `json:"revoked_at,omitempty"`
}

type UnlockRequest struct {
	PIN            string `json:"pin,omitempty" example:"4821"`
	HumanConfirmed bool   `json:"human_confirmed" example:"true"`
}

type UnlockResponse struct {
	ViewTicket       string    `json:"view_ticket"`
	ViewURL          string    `json:"view_url"`
	ExpiresInSeconds int       `json:"expires_in_seconds" example:"60"`
	ViewsUsed        int       `json:"views_used" example:"1"`
	MaxViews         int       `json:"max_views" example:"3"`
	RemainingViews   int       `json:"remaining_views" example:"2"`
	TrackingID       string    `json:"tracking_id" example:"TJ-8K2M-9P1Q"`
	RecipientName    string    `json:"recipient_name" example:"HRD PT Nusantara"`
	Purpose          string    `json:"purpose" example:"Lamaran Kerja"`
	ViewedAt         time.Time `json:"viewed_at"`
}

type UnlockOutcomeError struct {
	HTTPStatus        int
	Code              string
	Message           string
	LinkStatus        string
	RemainingAttempts *int
}

func (e *UnlockOutcomeError) Error() string {
	return e.Message
}

