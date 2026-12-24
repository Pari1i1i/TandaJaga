package tracer

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/stellaray/tandajaga/backend/internal/media"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

const maxTracerUploadMem = 12 << 20 // 12 MB

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// HandleSearch godoc
// @Summary Lacak sumber kebocoran dokumen via Tracking ID atau SHA-256 berkas
// @Description Mencocokkan Tracking ID dari watermark atau menghitung hash SHA-256 berkas yang diunggah langsung di memori (tanpa menyimpan file) terhadap riwayat distribusi milik Owner.
// @Tags Tracer
// @Accept json,mpfd
// @Produce json
// @Security CookieAuth
// @Security CSRFToken
// @Param tracking_id formData string false "Kode Tracking ID (contoh: TJ-8K2M-9P1Q)"
// @Param file formData file false "Berkas bocor untuk pencocokan SHA-256 di RAM (maks 10 MB)"
// @Success 200 {object} SearchResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /leak-tracer/search [post]
func (h *Handler) HandleSearch(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	var trackingID string
	var fileBytes []byte

	ct := strings.ToLower(r.Header.Get("Content-Type"))
	if strings.HasPrefix(ct, "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, maxTracerUploadMem)
		if err := r.ParseMultipartForm(maxTracerUploadMem); err != nil {
			writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Gagal membaca berkas unggahan atau ukuran melebihi 10 MB.")
			return
		}
		trackingID = r.FormValue("tracking_id")

		if file, _, err := r.FormFile("file"); err == nil {
			defer func() { _ = file.Close() }()
			limited := io.LimitReader(file, media.MaxUploadBytes+1)
			data, readErr := io.ReadAll(limited)
			if readErr != nil {
				writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Gagal membaca isi berkas.")
				return
			}
			if len(data) > media.MaxUploadBytes {
				writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", media.ErrFileTooLarge.Error())
				return
			}
			fileBytes = data
		}
	} else {
		var req SearchJSONRequest
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Format permintaan JSON tidak valid.")
			return
		}
		trackingID = req.TrackingID
	}

	resp, err := h.svc.Search(r.Context(), user.ID, trackingID, fileBytes)
	if err != nil {
		if errors.Is(err, ErrValidation) {
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal melakukan pelacakan dokumen.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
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

