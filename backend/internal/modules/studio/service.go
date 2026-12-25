package studio

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/media"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

var ErrValidation = errors.New("validasi gagal")

type Service struct {
	repo          *Repository
	vaultStore    *vault.Store
	broker        *sse.Broker
	masterKEK     []byte
	publicBaseURL string
}

func NewService(repo *Repository, vaultStore *vault.Store, masterKEK []byte, publicBaseURL string) *Service {
	return &Service{
		repo:          repo,
		vaultStore:    vaultStore,
		masterKEK:     masterKEK,
		publicBaseURL: strings.TrimRight(strings.TrimSpace(publicBaseURL), "/"),
	}
}

func (s *Service) SetEventBroker(broker *sse.Broker) {
	s.broker = broker
}

type UploadedFile struct {
	Filename string
	Bytes    []byte
}

type ExportRequest struct {
	OwnerID       uuid.UUID
	Files         []UploadedFile
	RecipientName string
	Purpose       string
	ContextMode   string
	OutputFormat  string
	Redactions    []media.RedactionBox
	RemoteAddr    string
	UserAgent     string
}

type ExportResult struct {
	Data               []byte
	ContentType        string
	Filename           string
	TrackingID         string
	SHA256Hash         string
	OutputFormat       string
	StrippedCategories []string
}

type ControlledLinkRequest struct {
	OwnerID        uuid.UUID
	File           UploadedFile
	RecipientName  string
	Purpose        string
	ContextMode    string
	Redactions     []media.RedactionBox
	MaxViews       int
	ExpiresInHours int
	PIN            string
	RemoteAddr     string
	UserAgent      string
}

type ControlledLinkResponse struct {
	DistributionID         string    `json:"distribution_id" example:"550e8400-e29b-41d4-a716-446655440000"`
	TrackingID             string    `json:"tracking_id" example:"TJ-8K2M-9P1Q"`
	ShareURL               string    `json:"share_url" example:"http://localhost:5173/s/abcdef123456"`
	QRCodeDataURL          string    `json:"qr_code_data_url" example:"data:image/png;base64,..."`
	ExpiresAt              time.Time `json:"expires_at"`
	MaxViews               int       `json:"max_views" example:"3"`
	RequiresPIN            bool      `json:"requires_pin" example:"true"`
	StrippedExifCategories []string  `json:"stripped_exif_categories"`
}

func (s *Service) Inspect(raw []byte) (media.InspectResult, error) {
	return media.InspectImage(raw)
}

func (s *Service) ExportProtected(ctx context.Context, req ExportRequest) (ExportResult, error) {
	if len(req.Files) == 0 || len(req.Files) > media.MaxExportFiles {
		return ExportResult{}, fmt.Errorf("%w: unggah minimal 1 dan maksimal %d berkas gambar", ErrValidation, media.MaxExportFiles)
	}

	recipient := strings.TrimSpace(req.RecipientName)
	purpose := strings.TrimSpace(req.Purpose)
	if len(recipient) < 2 || len(recipient) > 150 {
		return ExportResult{}, fmt.Errorf("%w: nama penerima harus antara 2 sampai 150 karakter", ErrValidation)
	}
	if len(purpose) < 2 || len(purpose) > 200 {
		return ExportResult{}, fmt.Errorf("%w: tujuan pengiriman harus antara 2 sampai 200 karakter", ErrValidation)
	}

	contextMode, err := media.NormalizeContextMode(req.ContextMode)
	if err != nil {
		return ExportResult{}, fmt.Errorf("%w: mode proteksi tidak valid", ErrValidation)
	}

	outFmt := strings.ToLower(strings.TrimSpace(req.OutputFormat))
	if outFmt == "" {
		if len(req.Files) > 1 {
			outFmt = "pdf_merged"
		} else {
			outFmt = "image_jpeg"
		}
	}
	switch outFmt {
	case "image_jpeg":
		if len(req.Files) > 1 {
			return ExportResult{}, fmt.Errorf("%w: ekspor multi-dokumen hanya mendukung format pdf_merged", ErrValidation)
		}
	case "pdf_single":
		if len(req.Files) > 1 {
			outFmt = "pdf_merged"
		}
	case "pdf_merged":
		// valid for 1..5 files
	default:
		return ExportResult{}, fmt.Errorf("%w: format keluaran harus image_jpeg, pdf_single, atau pdf_merged", ErrValidation)
	}

	trackingID, err := crypto.GenerateTrackingID()
	if err != nil {
		return ExportResult{}, fmt.Errorf("generate tracking id: %w", err)
	}

	now := time.Now().UTC()
	processedPages := make([][]byte, 0, len(req.Files))
	catSeen := make(map[string]struct{})
	allCategories := make([]string, 0)
	var singleDoc *DocumentRow

	redactionsByFile := make(map[int][]media.RedactionBox)
	for _, box := range req.Redactions {
		if box.FileIndex < 0 || box.FileIndex >= len(req.Files) {
			return ExportResult{}, fmt.Errorf("%w: indeks berkas sensor (%d) di luar jangkauan", ErrValidation, box.FileIndex)
		}
		redactionsByFile[box.FileIndex] = append(redactionsByFile[box.FileIndex], box)
	}

	for idx, f := range req.Files {
		rgba, info, err := media.DecodeCleanAndResize(f.Bytes)
		if err != nil {
			return ExportResult{}, fmt.Errorf("%w: berkas #%d (%v)", ErrValidation, idx+1, err)
		}

		// Apply only the redaction boxes belonging to this specific file
		if boxes := redactionsByFile[idx]; len(boxes) > 0 {
			if err := media.ApplyRedactions(rgba, boxes); err != nil {
				return ExportResult{}, fmt.Errorf("%w: %v", ErrValidation, err)
			}
		}

		watermarked := media.ApplyWatermark(rgba, media.WatermarkOptions{
			RecipientName: recipient,
			Purpose:       purpose,
			TrackingID:    trackingID,
			Timestamp:     now,
			ContextMode:   contextMode,
		})

		cleanJPG, err := media.EncodeCleanJPEG(watermarked, 88)
		if err != nil {
			return ExportResult{}, err
		}
		processedPages = append(processedPages, cleanJPG)

		for _, cat := range info.StrippedCategories {
			if _, ok := catSeen[cat]; !ok {
				catSeen[cat] = struct{}{}
				allCategories = append(allCategories, cat)
			}
		}

		if len(req.Files) == 1 {
			title := strings.TrimSpace(f.Filename)
			if title == "" {
				title = "Dokumen Terproteksi"
			}
			if len(title) > 200 {
				title = title[:200]
			}
			singleDoc = &DocumentRow{
				ID:                uuid.New(),
				OwnerID:           req.OwnerID,
				Title:             title,
				StorageMode:       "zero_retention",
				OriginalMime:      info.MimeType,
				OriginalSizeBytes: info.SizeBytes,
				WidthPx:           info.Width,
				HeightPx:          info.Height,
			}
		}
	}

	var finalBytes []byte
	var contentType string
	var filename string

	if outFmt == "image_jpeg" {
		finalBytes = processedPages[0]
		contentType = "image/jpeg"
		filename = fmt.Sprintf("tandajaga-%s.jpg", strings.ToLower(trackingID))
	} else {
		pdfBytes, err := media.MergeImagesToPDF(processedPages, trackingID, recipient, purpose, now)
		if err != nil {
			return ExportResult{}, err
		}
		finalBytes = pdfBytes
		contentType = "application/pdf"
		filename = fmt.Sprintf("tandajaga-%s.pdf", strings.ToLower(trackingID))
	}

	sha256Hash := crypto.SHA256Hex(finalBytes)

	distID := uuid.New()
	err = s.repo.SaveProtectedExport(ctx, ProtectedExportRecord{
		Document:           singleDoc,
		DistributionID:     distID,
		OwnerID:            req.OwnerID,
		TrackingID:         trackingID,
		RecipientName:      recipient,
		Purpose:            purpose,
		ContextMode:        contextMode,
		OutputFormat:       outFmt,
		SHA256Hash:         sha256Hash,
		Redactions:         req.Redactions,
		StrippedCategories: allCategories,
		DeviceLabel:        deviceLabelFromUA(req.UserAgent),
		IPMasked:           crypto.MaskIP(req.RemoteAddr),
		UserAgent:          req.UserAgent,
	})
	if err != nil {
		return ExportResult{}, err
	}

	if s.broker != nil {
		s.broker.Publish(req.OwnerID, sse.Event{
			EventType:      "created",
			DistributionID: distID.String(),
			TrackingID:     trackingID,
			RecipientName:  recipient,
			DeviceLabel:    deviceLabelFromUA(req.UserAgent),
			Message:        fmt.Sprintf("Ekspor terproteksi untuk %s (%s) dibuat", recipient, trackingID),
			CreatedAt:      now,
		})
	}

	return ExportResult{
		Data:               finalBytes,
		ContentType:        contentType,
		Filename:           filename,
		TrackingID:         trackingID,
		SHA256Hash:         sha256Hash,
		OutputFormat:       outFmt,
		StrippedCategories: allCategories,
	}, nil
}

func (s *Service) CreateControlledLink(ctx context.Context, req ControlledLinkRequest) (ControlledLinkResponse, error) {
	recipient := strings.TrimSpace(req.RecipientName)
	purpose := strings.TrimSpace(req.Purpose)
	if len(recipient) < 2 || len(recipient) > 150 {
		return ControlledLinkResponse{}, fmt.Errorf("%w: nama penerima harus antara 2 sampai 150 karakter", ErrValidation)
	}
	if len(purpose) < 2 || len(purpose) > 200 {
		return ControlledLinkResponse{}, fmt.Errorf("%w: tujuan pengiriman harus antara 2 sampai 200 karakter", ErrValidation)
	}

	contextMode, err := media.NormalizeContextMode(req.ContextMode)
	if err != nil {
		return ControlledLinkResponse{}, fmt.Errorf("%w: mode proteksi tidak valid", ErrValidation)
	}

	maxViews := req.MaxViews
	if maxViews == 0 {
		maxViews = 1
	}
	if maxViews < 1 || maxViews > 20 {
		return ControlledLinkResponse{}, fmt.Errorf("%w: batas kuota buka harus antara 1 sampai 20", ErrValidation)
	}

	expiresInHours := req.ExpiresInHours
	if expiresInHours == 0 {
		expiresInHours = 24
	}
	if expiresInHours < 1 || expiresInHours > 168 {
		return ControlledLinkResponse{}, fmt.Errorf("%w: masa berlaku tautan harus antara 1 sampai 168 jam", ErrValidation)
	}

	var pinHash *string
	cleanPIN := strings.TrimSpace(req.PIN)
	if cleanPIN != "" {
		if !isValidPIN(cleanPIN) {
			return ControlledLinkResponse{}, fmt.Errorf("%w: PIN harus berupa 4 sampai 8 digit angka", ErrValidation)
		}
		hashed, err := crypto.HashPassword(cleanPIN)
		if err != nil {
			return ControlledLinkResponse{}, fmt.Errorf("hash pin: %w", err)
		}
		pinHash = &hashed
	}

	rgba, info, err := media.DecodeCleanAndResize(req.File.Bytes)
	if err != nil {
		return ControlledLinkResponse{}, fmt.Errorf("%w: %v", ErrValidation, err)
	}
	if len(req.Redactions) > 0 {
		if err := media.ApplyRedactions(rgba, req.Redactions); err != nil {
			return ControlledLinkResponse{}, fmt.Errorf("%w: %v", ErrValidation, err)
		}
	}

	// Store redacted, EXIF-free clean JPEG encrypted in vault; dynamic watermark is rendered on view
	cleanBaseJPEG, err := media.EncodeCleanJPEG(rgba, 88)
	if err != nil {
		return ControlledLinkResponse{}, err
	}

	env, err := crypto.EncryptEnvelope(s.masterKEK, cleanBaseJPEG)
	if err != nil {
		return ControlledLinkResponse{}, fmt.Errorf("encrypt document envelope: %w", err)
	}

	docID := uuid.New()
	var (
		blobPath  string
		vaultBlob []byte
	)
	if s.vaultStore != nil {
		blobPath, err = s.vaultStore.WriteCiphertext(docID, env.Ciphertext)
		if err != nil {
			return ControlledLinkResponse{}, fmt.Errorf("store encrypted blob: %w", err)
		}
	} else {
		blobPath = "db://" + docID.String()
		vaultBlob = env.Ciphertext
	}

	cleanupDiskBlob := func() {
		if s.vaultStore != nil && blobPath != "" {
			_ = s.vaultStore.DeleteCiphertext(blobPath)
		}
	}

	trackingID, err := crypto.GenerateTrackingID()
	if err != nil {
		cleanupDiskBlob()
		return ControlledLinkResponse{}, fmt.Errorf("generate tracking id: %w", err)
	}

	rawShareToken, err := crypto.GenerateRandomToken(24)
	if err != nil {
		cleanupDiskBlob()
		return ControlledLinkResponse{}, fmt.Errorf("generate share token: %w", err)
	}
	tokenHash := crypto.HashTokenSHA256(rawShareToken)
	encToken, tokenNonce, err := crypto.SealAESGCM(s.masterKEK, []byte(rawShareToken))
	if err != nil {
		cleanupDiskBlob()
		return ControlledLinkResponse{}, fmt.Errorf("seal share token: %w", err)
	}

	title := strings.TrimSpace(req.File.Filename)
	if title == "" {
		title = "Dokumen Terkendali"
	}
	if len(title) > 200 {
		title = title[:200]
	}

	distID := uuid.New()
	expiresAt := time.Now().UTC().Add(time.Duration(expiresInHours) * time.Hour)

	err = s.repo.SaveControlledLink(ctx, ControlledLinkRecord{
		Document: DocumentRow{
			ID:                docID,
			OwnerID:           req.OwnerID,
			Title:             title,
			StorageMode:       "vault",
			OriginalMime:      info.MimeType,
			OriginalSizeBytes: info.SizeBytes,
			WidthPx:           info.Width,
			HeightPx:          info.Height,
		},
		Vault: VaultRow{
			DocumentID:        docID,
			EncryptedBlobPath: blobPath,
			EncryptedBlob:     vaultBlob,
			WrappedDEK:        env.WrappedDEK,
			DEKNonce:          env.DEKNonce,
			ContentNonce:      env.ContentNonce,
		},
		DistributionID:      distID,
		TrackingID:          trackingID,
		RecipientName:       recipient,
		Purpose:             purpose,
		ContextMode:         contextMode,
		ShareTokenHash:      tokenHash,
		EncryptedShareToken: encToken,
		TokenNonce:          tokenNonce,
		PinHash:             pinHash,
		MaxViews:            maxViews,
		ExpiresAt:           expiresAt,
		Redactions:          req.Redactions,
		StrippedCategories:  info.StrippedCategories,
		DeviceLabel:         deviceLabelFromUA(req.UserAgent),
		IPMasked:            crypto.MaskIP(req.RemoteAddr),
		UserAgent:           req.UserAgent,
	})
	if err != nil {
		cleanupDiskBlob()
		return ControlledLinkResponse{}, err
	}

	if s.broker != nil {
		s.broker.Publish(req.OwnerID, sse.Event{
			EventType:      "created",
			DistributionID: distID.String(),
			TrackingID:     trackingID,
			RecipientName:  recipient,
			DeviceLabel:    deviceLabelFromUA(req.UserAgent),
			Message:        fmt.Sprintf("Tautan terkendali untuk %s (%s) dibuat", recipient, trackingID),
			CreatedAt:      time.Now().UTC(),
		})
	}

	shareURL := fmt.Sprintf("%s/s/%s", s.publicBaseURL, rawShareToken)
	qrDataURL, err := media.GenerateQRBase64(shareURL)
	if err != nil {
		return ControlledLinkResponse{}, err
	}

	cats := info.StrippedCategories
	if cats == nil {
		cats = []string{}
	}

	return ControlledLinkResponse{
		DistributionID:         distID.String(),
		TrackingID:             trackingID,
		ShareURL:               shareURL,
		QRCodeDataURL:          qrDataURL,
		ExpiresAt:              expiresAt,
		MaxViews:               maxViews,
		RequiresPIN:            pinHash != nil,
		StrippedExifCategories: cats,
	}, nil
}

func isValidPIN(pin string) bool {
	if len(pin) < 4 || len(pin) > 8 {
		return false
	}
	for _, r := range pin {
		if !unicode.IsDigit(r) {
			return false
		}
	}
	return true
}

func deviceLabelFromUA(ua string) string {
	lower := strings.ToLower(ua)
	if strings.Contains(lower, "mobile") || strings.Contains(lower, "android") || strings.Contains(lower, "iphone") {
		return "Dari perangkat HP"
	}
	return "Perangkat Laptop"
}

