package shares

import (
	"bytes"
	"context"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/media"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

type Service struct {
	repo       *Repository
	vaultStore *vault.Store
	tickets    *ViewTicketStore
	broker     *sse.Broker
	masterKEK  []byte
}

func NewService(
	repo *Repository,
	vaultStore *vault.Store,
	tickets *ViewTicketStore,
	broker *sse.Broker,
	masterKEK []byte,
) *Service {
	return &Service{
		repo:       repo,
		vaultStore: vaultStore,
		tickets:    tickets,
		broker:     broker,
		masterKEK:  masterKEK,
	}
}

func (s *Service) GetMeta(ctx context.Context, rawToken string) (ShareMetaResponse, error) {
	cleanToken := strings.TrimSpace(rawToken)
	if cleanToken == "" {
		return ShareMetaResponse{}, ErrNotFound
	}
	tokenHash := crypto.HashTokenSHA256(cleanToken)
	row, err := s.repo.GetMetaByTokenHash(ctx, tokenHash)
	if err != nil {
		return ShareMetaResponse{}, err
	}

	status := distributions.DeriveStatus(
		"controlled_link",
		row.RevokedAt,
		&row.ExpiresAt,
		row.ViewsUsed,
		row.MaxViews,
		row.FailedPinAttempts,
		row.MaxPinAttempts,
		time.Now().UTC(),
	)

	remaining := row.MaxViews - row.ViewsUsed
	if remaining < 0 {
		remaining = 0
	}

	return ShareMetaResponse{
		Status:            status,
		CanUnlock:         status == "active",
		RecipientName:     row.RecipientName,
		Purpose:           row.Purpose,
		SenderName:        row.SenderName,
		RequiresPIN:       row.RequiresPIN,
		MaxViews:          row.MaxViews,
		ViewsUsed:         row.ViewsUsed,
		RemainingViews:    remaining,
		FailedPinAttempts: row.FailedPinAttempts,
		MaxPinAttempts:    row.MaxPinAttempts,
		ExpiresAt:         row.ExpiresAt,
		RevokedAt:         row.RevokedAt,
	}, nil
}

func (s *Service) Unlock(
	ctx context.Context,
	rawToken string,
	req UnlockRequest,
	remoteAddr string,
	userAgent string,
) (UnlockResponse, error) {
	cleanToken := strings.TrimSpace(rawToken)
	if cleanToken == "" {
		return UnlockResponse{}, ErrNotFound
	}
	if !req.HumanConfirmed {
		return UnlockResponse{}, fmt.Errorf("%w: konfirmasi verifikasi manusia wajib disetujui", ErrValidation)
	}

	tokenHash := crypto.HashTokenSHA256(cleanToken)
	ipMasked := crypto.MaskIP(remoteAddr)
	deviceLabel := deviceLabelFromUA(userAgent)

	res, err := s.repo.UnlockAtomic(ctx, tokenHash, strings.TrimSpace(req.PIN), ipMasked, userAgent, deviceLabel)
	if err != nil {
		return UnlockResponse{}, err
	}

	if s.broker != nil {
		s.broker.Publish(res.OwnerID, sse.Event{
			ID:             res.EventID,
			EventType:      res.EventType,
			DistributionID: res.DistributionID.String(),
			TrackingID:     res.TrackingID,
			RecipientName:  res.RecipientName,
			DeviceLabel:    deviceLabel,
			Message:        distributions.FormatAccessEventMessage(res.EventType, res.RecipientName, res.TrackingID, deviceLabel),
			CreatedAt:      res.OccurredAt,
		})
	}

	if res.Blocked {
		return UnlockResponse{}, blockedStatusToError(res.Status)
	}

	if res.PINInvalid {
		if res.AutoLocked {
			rem := 0
			return UnlockResponse{}, &UnlockOutcomeError{
				HTTPStatus:        http.StatusForbidden,
				Code:              "LINK_LOCKED",
				Message:           "Tautan terkunci otomatis karena batas percobaan PIN terlampaui.",
				LinkStatus:        "locked",
				RemainingAttempts: &rem,
			}
		}
		rem := res.RemainingAttempts
		return UnlockResponse{}, &UnlockOutcomeError{
			HTTPStatus:        http.StatusUnauthorized,
			Code:              "PIN_INVALID",
			Message:           fmt.Sprintf("PIN tidak sesuai. Sisa percobaan: %d kali.", rem),
			LinkStatus:        "active",
			RemainingAttempts: &rem,
		}
	}

	ticket, _, err := s.tickets.Issue(tokenHash, res.DistributionID)
	if err != nil {
		return UnlockResponse{}, fmt.Errorf("issue view ticket: %w", err)
	}

	remaining := res.MaxViews - res.ViewsUsed
	if remaining < 0 {
		remaining = 0
	}

	viewURL := fmt.Sprintf("/api/v1/public/shares/%s/view?ticket=%s", url.PathEscape(cleanToken), url.QueryEscape(ticket))
	return UnlockResponse{
		ViewTicket:       ticket,
		ViewURL:          viewURL,
		ExpiresInSeconds: s.tickets.TTLSeconds(),
		ViewsUsed:        res.ViewsUsed,
		MaxViews:         res.MaxViews,
		RemainingViews:   remaining,
		TrackingID:       res.TrackingID,
		RecipientName:    res.RecipientName,
		Purpose:          res.Purpose,
		ViewedAt:         res.OccurredAt,
	}, nil
}

func (s *Service) RenderProtectedView(ctx context.Context, rawToken, ticket string) ([]byte, error) {
	cleanToken := strings.TrimSpace(rawToken)
	if cleanToken == "" || strings.TrimSpace(ticket) == "" {
		return nil, ErrInvalidTicket
	}

	tokenHash := crypto.HashTokenSHA256(cleanToken)
	entry, ok := s.tickets.Consume(strings.TrimSpace(ticket), tokenHash)
	if !ok {
		return nil, ErrInvalidTicket
	}

	rec, err := s.repo.GetVaultForView(ctx, entry.DistributionID)
	if err != nil {
		return nil, err
	}

	var ciphertext []byte
	if len(rec.EncryptedBlob) > 0 {
		ciphertext = rec.EncryptedBlob
	} else {
		if s.vaultStore == nil {
			return nil, ErrVaultUnavailable
		}
		var readErr error
		ciphertext, readErr = s.vaultStore.ReadCiphertext(rec.EncryptedBlobPath)
		if readErr != nil {
			return nil, ErrVaultUnavailable
		}
	}

	plaintext, err := crypto.DecryptEnvelope(
		s.masterKEK,
		rec.WrappedDEK,
		rec.DEKNonce,
		rec.ContentNonce,
		ciphertext,
	)
	if err != nil {
		return nil, fmt.Errorf("decrypt vault document: %w", err)
	}
	defer clear(plaintext)

	img, _, err := image.Decode(bytes.NewReader(plaintext))
	if err != nil {
		return nil, fmt.Errorf("decode decrypted image: %w", err)
	}

	watermarked := media.ApplyWatermark(img, media.WatermarkOptions{
		RecipientName: rec.RecipientName,
		Purpose:       rec.Purpose,
		TrackingID:    rec.TrackingID,
		Timestamp:     time.Now().UTC(),
		ContextMode:   rec.ContextMode,
	})

	return media.EncodeCleanJPEG(watermarked, 88)
}

func blockedStatusToError(status string) *UnlockOutcomeError {
	switch status {
	case "revoked":
		return &UnlockOutcomeError{
			HTTPStatus: http.StatusForbidden,
			Code:       "LINK_REVOKED",
			Message:    "Akses dokumen ini telah dicabut oleh pemilik.",
			LinkStatus: "revoked",
		}
	case "locked":
		return &UnlockOutcomeError{
			HTTPStatus: http.StatusForbidden,
			Code:       "LINK_LOCKED",
			Message:    "Tautan ini terkunci karena terlalu banyak percobaan PIN yang salah.",
			LinkStatus: "locked",
		}
	case "expired":
		return &UnlockOutcomeError{
			HTTPStatus: http.StatusForbidden,
			Code:       "LINK_EXPIRED",
			Message:    "Masa berlaku tautan dokumen ini telah berakhir.",
			LinkStatus: "expired",
		}
	default:
		return &UnlockOutcomeError{
			HTTPStatus: http.StatusForbidden,
			Code:       "LINK_EXHAUSTED",
			Message:    "Kuota buka tautan dokumen ini sudah habis.",
			LinkStatus: "exhausted",
		}
	}
}

func deviceLabelFromUA(ua string) string {
	lower := strings.ToLower(ua)
	if strings.Contains(lower, "mobile") || strings.Contains(lower, "android") || strings.Contains(lower, "iphone") {
		return "Dari perangkat HP"
	}
	return "Perangkat Laptop"
}

