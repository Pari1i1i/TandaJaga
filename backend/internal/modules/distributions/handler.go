package distributions

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

// HandleList godoc
// @Summary Daftar riwayat distribusi dokumen milik Owner
// @Description Mengembalikan daftar distribusi (Controlled Link & Protected Export) milik Owner yang sedang masuk, mendukung filter mode, status turunan, pencarian, paginasi, serta ringkasan dashboard dan aktivitas terbaru.
// @Tags Dashboard
// @Produce json
// @Security CookieAuth
// @Param mode query string false "Filter mode: controlled_link atau protected_export"
// @Param status query string false "Filter status: active, exhausted, expired, locked, revoked, exported"
// @Param q query string false "Cari penerima, keperluan, atau Tracking ID"
// @Param page query int false "Nomor halaman (default 1)"
// @Param limit query int false "Jumlah item per halaman (default 20, maks 50)"
// @Param include_summary query bool false "Sertakan ringkasan KPI dan aktivitas terbaru"
// @Success 200 {object} ListDistributionsResponse
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /distributions [get]
func (h *Handler) HandleList(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))
	incRaw := strings.ToLower(strings.TrimSpace(q.Get("include_summary")))
	includeSummary := incRaw == "true" || incRaw == "1"

	resp, err := h.svc.List(r.Context(), ListParams{
		OwnerID:        user.ID,
		Mode:           q.Get("mode"),
		Status:         q.Get("status"),
		Query:          q.Get("q"),
		Page:           page,
		Limit:          limit,
		IncludeSummary: includeSummary,
	})
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memuat daftar distribusi.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// HandleDetail godoc
// @Summary Detail lengkap distribusi, EXIF terhapus, log akses, dan QR aktif
// @Description Mengembalikan rincian satu distribusi milik Owner termasuk area sensor, metadata EXIF yang dihapus, riwayat akses, serta tautan berbagi dan kode QR apabila tautan terkendali masih berstatus active.
// @Tags Dashboard
// @Produce json
// @Security CookieAuth
// @Param id path string true "UUID distribusi"
// @Success 200 {object} DistributionDetailResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Failure 404 {object} map[string]any
// @Router /distributions/{id} [get]
func (h *Handler) HandleDetail(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	distID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", "ID distribusi tidak valid.")
		return
	}

	resp, err := h.svc.GetDetail(r.Context(), user.ID, distID)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			writeErr(w, http.StatusNotFound, "NOT_FOUND", err.Error())
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memuat detail distribusi.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// HandleRevoke godoc
// @Summary Kill Switch instan untuk mencabut tautan terkendali
// @Description Mencabut akses Controlled Link secara permanen, menghapus ciphertext dari vault, mencatat access_logs dan security_audit_logs, serta mengirim notifikasi SSE revoked secara real-time.
// @Tags Dashboard
// @Produce json
// @Security CookieAuth
// @Security CSRFToken
// @Param id path string true "UUID distribusi"
// @Success 200 {object} RevokeResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Failure 404 {object} map[string]any
// @Router /distributions/{id}/revoke [post]
func (h *Handler) HandleRevoke(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	distID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", "ID distribusi tidak valid.")
		return
	}

	resp, err := h.svc.Revoke(r.Context(), user.ID, distID, r.RemoteAddr, r.UserAgent())
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			writeErr(w, http.StatusNotFound, "NOT_FOUND", err.Error())
			return
		}
		if errors.Is(err, ErrNotRevocable) {
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal mencabut akses tautan.")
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

