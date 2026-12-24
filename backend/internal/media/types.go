package media

import (
	"errors"
	"strings"
	"time"
)

const (
	MaxUploadBytes    = 10 * 1024 * 1024 // 10 MB per file
	MaxImageDimension = 1600
	MaxExportFiles    = 5
)

var (
	ErrEmptyFile       = errors.New("berkas gambar tidak boleh kosong")
	ErrFileTooLarge    = errors.New("ukuran berkas melebihi batas maksimal 10 MB")
	ErrUnsupportedMime = errors.New("format gambar harus JPEG atau PNG yang valid")
	ErrInvalidInput    = errors.New("parameter pemrosesan gambar tidak valid")
)

type RedactionBox struct {
	FieldLabel string  `json:"field_label" example:"Tanda Tangan"`
	X          float64 `json:"x" example:"0.72"`
	Y          float64 `json:"y" example:"0.68"`
	W          float64 `json:"w" example:"0.23"`
	H          float64 `json:"h" example:"0.14"`
	Style      string  `json:"style,omitempty" example:"solid"`
}

type ExifFinding struct {
	Category string `json:"category" example:"Lokasi GPS"`
	Label    string `json:"label" example:"Koordinat GPS"`
	Value    string `json:"value" example:"-6.20880, 106.84560"`
}

type InspectResult struct {
	MimeType           string        `json:"mime_type" example:"image/jpeg"`
	SizeBytes          int64         `json:"size_bytes" example:"245120"`
	Width              int           `json:"width" example:"1280"`
	Height             int           `json:"height" example:"808"`
	HasExif            bool          `json:"has_exif" example:"true"`
	Orientation        int           `json:"orientation" example:"1"`
	Findings           []ExifFinding `json:"findings"`
	StrippedCategories []string      `json:"stripped_categories"`
}

type WatermarkOptions struct {
	RecipientName string
	Purpose       string
	TrackingID    string
	Timestamp     time.Time
	DocType       string
	ContextMode   string
}

func NormalizeDocType(raw string) (string, error) {
	v := strings.ToLower(strings.TrimSpace(raw))
	if v == "" {
		return "ektp_flat", nil
	}
	switch v {
	case "ektp_flat", "ektp_selfie", "general":
		return v, nil
	default:
		return "", ErrInvalidInput
	}
}

func NormalizeContextMode(raw string) (string, error) {
	v := strings.ToLower(strings.TrimSpace(raw))
	if v == "" || v == "formal" || v == "ocr_safe" {
		return "formal", nil
	}
	if v == "full_protection" || v == "anti_pinjol" {
		return "full_protection", nil
	}
	return "", ErrInvalidInput
}

