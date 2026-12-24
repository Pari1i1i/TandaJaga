package shares

import (
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

type Handler struct {
	svc          *Service
	sessionStore middleware.SessionLookup
	auditor      middleware.AuditWriter
}

func NewHandler(svc *Service, sessionStore middleware.SessionLookup, auditor middleware.AuditWriter) *Handler {
	return &Handler{
		svc:          svc,
		sessionStore: sessionStore,
		auditor:      auditor,
	}
}

// HandleMeta godoc
// @Summary Gerbang informasi tautan terkendali (Anti-Bot, tidak mengurangi kuota)
// @Description Mengembalikan status turunan tautan, informasi penerima dan keperluan, sisa kuota, serta status PIN tanpa mengurangi kuota buka sehingga aman dari bot crawler pratinjau tautan.
// @Tags Guest
// @Produce json
// @Param token path string true "Token tautan berbagi"
// @Success 200 {object} ShareMetaResponse
// @Failure 404 {object} map[string]any
// @Router /public/shares/{token}/meta [get]
func (h *Handler) HandleMeta(w http.ResponseWriter, r *http.Request) {
	token := chi.URLParam(r, "token")
	resp, err := h.svc.GetMeta(r.Context(), token)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			writeErr(w, http.StatusNotFound, "NOT_FOUND", err.Error(), nil)
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memeriksa informasi tautan.", nil)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// HandleUnlock godoc
// @Summary Buka kunci tautan terkendali secara atomic dan terbitkan tiket 1x pakai
// @Description Memverifikasi konfirmasi manusia dan PIN (jika aktif) dalam transaksi database atomic, mengurangi kuota atau mengunci otomatis setelah 3x salah PIN, mengirim notifikasi SSE ke Owner, dan menerbitkan view_ticket sekali pakai (TTL 60 detik).
// @Tags Guest
// @Accept json
// @Produce json
// @Param token path string true "Token tautan berbagi"
// @Param payload body UnlockRequest true "Konfirmasi manusia dan PIN opsional"
// @Success 200 {object} UnlockResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Failure 404 {object} map[string]any
// @Router /public/shares/{token}/unlock [post]
func (h *Handler) HandleUnlock(w http.ResponseWriter, r *http.Request) {
	token := chi.URLParam(r, "token")

	var req UnlockRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Format permintaan JSON tidak valid.", nil)
		return
	}

	resp, err := h.svc.Unlock(r.Context(), token, req, r.RemoteAddr, r.UserAgent())
	if err != nil {
		var outcomeErr *UnlockOutcomeError
		if errors.As(err, &outcomeErr) {
			extra := map[string]any{
				"status": outcomeErr.LinkStatus,
			}
			if outcomeErr.RemainingAttempts != nil {
				extra["remaining_attempts"] = *outcomeErr.RemainingAttempts
			}
			writeErr(w, outcomeErr.HTTPStatus, outcomeErr.Code, outcomeErr.Message, extra)
			return
		}
		if errors.Is(err, ErrNotFound) {
			writeErr(w, http.StatusNotFound, "NOT_FOUND", err.Error(), nil)
			return
		}
		if errors.Is(err, ErrValidation) {
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error(), nil)
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal membuka akses tautan.", nil)
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// HandleView godoc
// @Summary Stream gambar dokumen ber-watermark dinamis menggunakan tiket 1x pakai
// @Description Memvalidasi dan menghanguskan view_ticket sekali pakai, mendekripsi ciphertext dokumen sementara di RAM, mencetak watermark dinamis beserta waktu akses aktual, dan mengembalikan gambar JPEG tanpa cache.
// @Tags Guest
// @Produce image/jpeg
// @Param token path string true "Token tautan berbagi"
// @Param ticket query string true "Tiket sekali pakai dari endpoint unlock"
// @Success 200 {file} binary
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Failure 404 {object} map[string]any
// @Router /public/shares/{token}/view [get]
func (h *Handler) HandleView(w http.ResponseWriter, r *http.Request) {
	// Defense-in-depth: block Blind Admin sessions from viewing any document stream
	if h.sessionStore != nil {
		if cookie, err := r.Cookie(middleware.SessionCookieName); err == nil && cookie.Value != "" {
			tokenHash := crypto.HashTokenSHA256(cookie.Value)
			if user, _, err := h.sessionStore.ResolveSession(r.Context(), tokenHash); err == nil && user != nil && user.Role == "security_admin" {
				if h.auditor != nil {
					actorID := user.ID
					_ = h.auditor.RecordSecurityEvent(r.Context(), middleware.SecurityEvent{
						ActorUserID: &actorID,
						ActorRole:   user.Role,
						Action:      "admin_doc_access_blocked",
						TargetType:  "document",
						TargetID:    r.URL.Path,
						Severity:    "blocked",
						SummaryText: "Akses berkas oleh Super Admin ditolak",
						IPMasked:    crypto.MaskIP(r.RemoteAddr),
					})
				}
				writeErr(w, http.StatusForbidden, "FORBIDDEN", "Akun Blind Admin diblokir dari pratinjau dokumen.", nil)
				return
			}
		}
	}

	token := chi.URLParam(r, "token")
	ticket := r.URL.Query().Get("ticket")

	jpegBytes, err := h.svc.RenderProtectedView(r.Context(), token, ticket)
	if err != nil {
		if errors.Is(err, ErrInvalidTicket) {
			writeErr(w, http.StatusUnauthorized, "INVALID_TICKET", err.Error(), nil)
			return
		}
		if errors.Is(err, ErrVaultUnavailable) {
			writeErr(w, http.StatusNotFound, "DOCUMENT_UNAVAILABLE", err.Error(), nil)
			return
		}
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal merender pratinjau dokumen.", nil)
		return
	}

	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("Expires", "0")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", "inline")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(jpegBytes)
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeErr(w http.ResponseWriter, status int, code, message string, extra map[string]any) {
	errObj := map[string]any{
		"code":    code,
		"message": message,
	}
	for k, v := range extra {
		errObj[k] = v
	}
	writeJSON(w, status, map[string]any{"error": errObj})
}

