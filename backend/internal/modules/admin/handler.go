package admin

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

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

// HandleStats godoc
// @Summary Statistik agregat sistem 14 hari (Blind Admin CTE)
// @Description Mengembalikan statistik agregat harian 14 hari terakhir via CTE PostgreSQL, rasio Zero-Retention vs Vault, dan ringkasan keamanan tanpa pernah mengakses isi atau judul dokumen pengguna.
// @Tags Admin
// @Produce json
// @Security CookieAuth
// @Success 200 {object} AdminStatsResponse
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /admin/stats [get]
func (h *Handler) HandleStats(w http.ResponseWriter, r *http.Request) {
	resp, err := h.svc.GetStats(r.Context())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memuat statistik sistem.")
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// HandleListUsers godoc
// @Summary Daftar akun pengguna dan jumlah distribusi agregat
// @Description Mengembalikan daftar akun dengan filter pencarian dan status aktif/tangguhkan beserta jumlah distribusi agregat tanpa judul atau isi dokumen.
// @Tags Admin
// @Produce json
// @Security CookieAuth
// @Param search query string false "Cari email atau nama lengkap"
// @Param status query string false "Filter status: all, active, suspended"
// @Param page query int false "Nomor halaman (default 1)"
// @Param limit query int false "Jumlah item per halaman (default 20, maks 50)"
// @Success 200 {object} AdminUsersResponse
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /admin/users [get]
func (h *Handler) HandleListUsers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))

	resp, err := h.svc.ListUsers(r.Context(), q.Get("search"), q.Get("status"), page, limit)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memuat daftar pengguna.")
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// HandleUpdateUserStatus godoc
// @Summary Tangguhkan atau aktifkan kembali akun pengguna
// @Description Mengubah status is_suspended akun pengguna, langsung mencabut seluruh sesi aktif bila ditangguhkan, dan mencatat peristiwa ke security_audit_logs.
// @Tags Admin
// @Accept json
// @Produce json
// @Security CookieAuth
// @Security CSRFToken
// @Param id path string true "UUID akun pengguna"
// @Param payload body UpdateUserStatusRequest true "Status penangguhan akun"
// @Success 200 {object} UpdateUserStatusResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Failure 404 {object} map[string]any
// @Router /admin/users/{id}/status [patch]
func (h *Handler) HandleUpdateUserStatus(w http.ResponseWriter, r *http.Request) {
	actor := middleware.UserFromContext(r.Context())
	if actor == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	targetID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", "ID pengguna tidak valid.")
		return
	}

	var req UpdateUserStatusRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Format JSON tidak valid.")
		return
	}

	resp, err := h.svc.UpdateUserStatus(r.Context(), actor.ID, targetID, req.IsSuspended, r.RemoteAddr)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			writeErr(w, http.StatusNotFound, "NOT_FOUND", err.Error())
			return
		}
		if errors.Is(err, ErrValidation) {
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memperbarui status akun.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// HandleListAuditLogs godoc
// @Summary Daftar log keamanan sistem (security_audit_logs)
// @Description Mengembalikan log keamanan berpaginasi lengkap dengan hitungan badge severity (blocked, critical, warning, info).
// @Tags Admin
// @Produce json
// @Security CookieAuth
// @Param severity query string false "Filter severity: all, blocked, critical, warning, info"
// @Param search query string false "Cari ringkasan, aksi, target, atau IP"
// @Param page query int false "Nomor halaman (default 1)"
// @Param limit query int false "Jumlah item per halaman (default 20, maks 50)"
// @Success 200 {object} AdminAuditLogsResponse
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /admin/audit-logs [get]
func (h *Handler) HandleListAuditLogs(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	limit, _ := strconv.Atoi(q.Get("limit"))

	resp, err := h.svc.ListAuditLogs(r.Context(), q.Get("severity"), q.Get("search"), page, limit)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memuat log audit keamanan.")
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

