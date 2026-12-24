package studio

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"

	"github.com/stellaray/tandajaga/backend/internal/media"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

const (
	maxSingleMultipartMem = 12 << 20 // 12 MB
	maxExportMultipartMem = 52 << 20 // 52 MB (up to 5 x 10MB)
)

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// HandleInspect godoc
// @Summary Inspeksi magic bytes dan metadata EXIF gambar
// @Description Memvalidasi berkas JPEG/PNG (maksimal 10 MB) dan membaca daftar metadata EXIF (GPS, kamera, waktu, orientasi) langsung di memori tanpa menyimpan file ke server.
// @Tags Studio
// @Accept mpfd
// @Produce json
// @Security CookieAuth
// @Security CSRFToken
// @Param file formData file true "Berkas gambar JPEG atau PNG (maks 10 MB)"
// @Success 200 {object} media.InspectResult
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /studio/inspect [post]
func (h *Handler) HandleInspect(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxSingleMultipartMem)
	if err := r.ParseMultipartForm(maxSingleMultipartMem); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Gagal membaca unggahan multipart atau ukuran berkas melebihi batas.")
		return
	}

	uploaded, err := readSingleUploadedFile(r, "file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", err.Error())
		return
	}

	res, err := h.svc.Inspect(uploaded.Bytes)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "INVALID_IMAGE", err.Error())
		return
	}

	writeJSON(w, http.StatusOK, res)
}

// HandleExport godoc
// @Summary Ekspor dokumen terproteksi (Zero-Retention di RAM)
// @Description Memproses 1 sampai 5 berkas gambar di memori tanpa menyimpan ke server: hapus EXIF total, smart resize, sensor piksel permanen, cetak watermark kontekstual + Tracking ID, dan kembalikan berkas JPG atau PDF gabungan beserta header X-Tracking-Id dan X-File-Sha256.
// @Tags Studio
// @Accept mpfd
// @Produce octet-stream
// @Security CookieAuth
// @Security CSRFToken
// @Param files formData file true "1 sampai 5 berkas gambar JPEG atau PNG"
// @Param recipient_name formData string true "Nama penerima dokumen"
// @Param purpose formData string true "Tujuan pengiriman dokumen"
// @Param doc_type formData string false "Tipe dokumen: ektp_flat, ektp_selfie, general"
// @Param context_mode formData string false "Mode watermark: formal (ramah OCR) atau full_protection"
// @Param output_format formData string false "Format keluaran: image_jpeg, pdf_single, atau pdf_merged"
// @Param redactions formData string false "JSON array koordinat kotak sensor terstandardisasi [0..1]"
// @Success 200 {file} binary
// @Header 200 {string} X-Tracking-Id "Kode pelacakan unik dokumen"
// @Header 200 {string} X-File-Sha256 "Hash SHA-256 berkas keluaran"
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /studio/export [post]
func (h *Handler) HandleExport(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxExportMultipartMem)
	if err := r.ParseMultipartForm(maxExportMultipartMem); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Gagal membaca unggahan multipart atau total ukuran melebihi batas.")
		return
	}

	files, err := readMultipleUploadedFiles(r)
	if err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", err.Error())
		return
	}

	redactions, err := parseRedactionsJSON(r.FormValue("redactions"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}

	res, err := h.svc.ExportProtected(r.Context(), ExportRequest{
		OwnerID:       user.ID,
		Files:         files,
		RecipientName: r.FormValue("recipient_name"),
		Purpose:       r.FormValue("purpose"),
		DocType:       r.FormValue("doc_type"),
		ContextMode:   r.FormValue("context_mode"),
		OutputFormat:  r.FormValue("output_format"),
		Redactions:    redactions,
		RemoteAddr:    r.RemoteAddr,
		UserAgent:     r.UserAgent(),
	})
	if err != nil {
		if errors.Is(err, ErrValidation) {
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memproses ekspor dokumen terproteksi.")
		return
	}

	w.Header().Set("Content-Type", res.ContentType)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, res.Filename))
	w.Header().Set("X-Tracking-Id", res.TrackingID)
	w.Header().Set("X-File-Sha256", res.SHA256Hash)
	w.Header().Set("Cache-Control", "no-store, no-cache")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(res.Data)
}

// HandleControlledLink godoc
// @Summary Buat tautan terkendali (Controlled Link) terenkripsi AES-256-GCM
// @Description Membersihkan EXIF, membakar sensor piksel permanen, mengenkripsi berkas dengan envelope AES-256-GCM ke vault lokal, dan mengembalikan tautan terkendali, Tracking ID, serta QR Code.
// @Tags Studio
// @Accept mpfd
// @Produce json
// @Security CookieAuth
// @Security CSRFToken
// @Param file formData file true "Berkas gambar JPEG atau PNG (maks 10 MB)"
// @Param recipient_name formData string true "Nama penerima dokumen"
// @Param purpose formData string true "Tujuan pengiriman dokumen"
// @Param doc_type formData string false "Tipe dokumen: ektp_flat, ektp_selfie, general"
// @Param context_mode formData string false "Mode watermark dinamis: formal atau full_protection"
// @Param redactions formData string false "JSON array koordinat kotak sensor terstandardisasi [0..1]"
// @Param max_views formData int false "Batas kuota buka (1 sampai 20, default 1)"
// @Param expires_in_hours formData int false "Masa berlaku tautan dalam jam (1 sampai 168, default 24)"
// @Param pin formData string false "PIN opsional 4 sampai 8 digit angka"
// @Success 201 {object} ControlledLinkResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /studio/controlled-link [post]
func (h *Handler) HandleControlledLink(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	r.Body = http.MaxBytesReader(w, r.Body, maxSingleMultipartMem)
	if err := r.ParseMultipartForm(maxSingleMultipartMem); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Gagal membaca unggahan multipart atau ukuran berkas melebihi batas.")
		return
	}

	uploaded, err := readSingleUploadedFile(r, "file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", err.Error())
		return
	}

	redactions, err := parseRedactionsJSON(r.FormValue("redactions"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		return
	}

	maxViews, err := parseOptionalInt(r.FormValue("max_views"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", "Nilai max_views harus berupa angka.")
		return
	}
	expiresInHours, err := parseOptionalInt(r.FormValue("expires_in_hours"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", "Nilai expires_in_hours harus berupa angka.")
		return
	}

	resp, err := h.svc.CreateControlledLink(r.Context(), ControlledLinkRequest{
		OwnerID:        user.ID,
		File:           uploaded,
		RecipientName:  r.FormValue("recipient_name"),
		Purpose:        r.FormValue("purpose"),
		DocType:        r.FormValue("doc_type"),
		ContextMode:    r.FormValue("context_mode"),
		Redactions:     redactions,
		MaxViews:       maxViews,
		ExpiresInHours: expiresInHours,
		PIN:            r.FormValue("pin"),
		RemoteAddr:     r.RemoteAddr,
		UserAgent:      r.UserAgent(),
	})
	if err != nil {
		if errors.Is(err, ErrValidation) {
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal membuat tautan terkendali.")
		return
	}

	writeJSON(w, http.StatusCreated, resp)
}

func readSingleUploadedFile(r *http.Request, fieldName string) (UploadedFile, error) {
	file, header, err := r.FormFile(fieldName)
	if err != nil {
		return UploadedFile{}, fmt.Errorf("berkas pada field '%s' wajib diunggah", fieldName)
	}
	defer func() { _ = file.Close() }()

	data, err := readBoundedFile(file)
	if err != nil {
		return UploadedFile{}, err
	}
	return UploadedFile{Filename: header.Filename, Bytes: data}, nil
}

func readMultipleUploadedFiles(r *http.Request) ([]UploadedFile, error) {
	if r.MultipartForm == nil {
		return nil, fmt.Errorf("form multipart tidak valid")
	}
	headers := r.MultipartForm.File["files"]
	if len(headers) == 0 {
		headers = r.MultipartForm.File["file"]
	}
	if len(headers) == 0 {
		return nil, fmt.Errorf("minimal 1 berkas gambar wajib diunggah")
	}
	if len(headers) > media.MaxExportFiles {
		return nil, fmt.Errorf("maksimal %d berkas dalam satu kali ekspor", media.MaxExportFiles)
	}

	out := make([]UploadedFile, 0, len(headers))
	for _, hdr := range headers {
		f, err := hdr.Open()
		if err != nil {
			return nil, fmt.Errorf("gagal membuka berkas %s", hdr.Filename)
		}
		data, readErr := readBoundedFile(f)
		_ = f.Close()
		if readErr != nil {
			return nil, readErr
		}
		out = append(out, UploadedFile{Filename: hdr.Filename, Bytes: data})
	}
	return out, nil
}

func readBoundedFile(f multipart.File) ([]byte, error) {
	limited := io.LimitReader(f, media.MaxUploadBytes+1)
	data, err := io.ReadAll(limited)
	if err != nil {
		return nil, fmt.Errorf("gagal membaca isi berkas")
	}
	if len(data) == 0 {
		return nil, media.ErrEmptyFile
	}
	if len(data) > media.MaxUploadBytes {
		return nil, media.ErrFileTooLarge
	}
	return data, nil
}

func parseRedactionsJSON(raw string) ([]media.RedactionBox, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	var boxes []media.RedactionBox
	if err := json.Unmarshal([]byte(trimmed), &boxes); err != nil {
		return nil, fmt.Errorf("format JSON redactions tidak valid")
	}
	return boxes, nil
}

func parseOptionalInt(raw string) (int, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, nil
	}
	return strconv.Atoi(trimmed)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}

