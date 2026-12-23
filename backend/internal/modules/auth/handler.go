package auth

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

type RegisterRequest struct {
	FullName string `json:"full_name" example:"Alya Rahma"`
	Email    string `json:"email" example:"alya@example.com"`
	Password string `json:"password" example:"Password#123"`
}

type LoginRequest struct {
	Email    string `json:"email" example:"owner@tandajaga.demo"`
	Password string `json:"password" example:"DemoOwner#2026"`
}

type UserProfile struct {
	ID        string    `json:"id" example:"550e8400-e29b-41d4-a716-446655440000"`
	Email     string    `json:"email" example:"owner@tandajaga.demo"`
	FullName  string    `json:"full_name" example:"Fachri Hidayat"`
	Role      string    `json:"role" example:"owner"`
	CreatedAt time.Time `json:"created_at,omitempty"`
}

type AuthResponse struct {
	User      UserProfile `json:"user"`
	CSRFToken string      `json:"csrf_token" example:"9f86d081884c7d659a2feaa0c55ad015"`
}

type LogoutResponse struct {
	Status string `json:"status" example:"logged_out"`
}

type Handler struct {
	svc          *Service
	cookieSecure bool
}

func NewHandler(svc *Service, cookieSecure bool) *Handler {
	return &Handler{svc: svc, cookieSecure: cookieSecure}
}

// HandleRegister godoc
// @Summary Daftar akun pemilik dokumen baru
// @Description Mendaftarkan akun Owner baru, menerbitkan cookie sesi HttpOnly, dan langsung mengembalikan profil serta CSRF token.
// @Tags Auth
// @Accept json
// @Produce json
// @Param payload body RegisterRequest true "Data pendaftaran akun"
// @Success 201 {object} AuthResponse
// @Failure 400 {object} map[string]any
// @Failure 409 {object} map[string]any
// @Failure 429 {object} map[string]any
// @Router /auth/register [post]
func (h *Handler) HandleRegister(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Format JSON tidak valid.")
		return
	}

	res, err := h.svc.Register(r.Context(), req.FullName, req.Email, req.Password, r.RemoteAddr, r.UserAgent())
	if err != nil {
		switch {
		case errors.Is(err, ErrValidation):
			writeErr(w, http.StatusBadRequest, "VALIDATION_ERROR", err.Error())
		case errors.Is(err, ErrEmailExists):
			writeErr(w, http.StatusConflict, "EMAIL_EXISTS", "Email sudah terdaftar. Silakan masuk menggunakan akun tersebut.")
		default:
			writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal mendaftarkan akun.")
		}
		return
	}

	h.setSessionCookie(w, res.RawToken, int(res.SessionTTL.Seconds()))
	writeJSON(w, http.StatusCreated, AuthResponse{
		User:      res.User,
		CSRFToken: res.CSRFToken,
	})
}

// HandleLogin godoc
// @Summary Masuk ke akun TandaJaga
// @Description Memverifikasi kredensial Owner atau Security Admin (Argon2id), menerbitkan cookie sesi HttpOnly, dan mengembalikan CSRF token.
// @Tags Auth
// @Accept json
// @Produce json
// @Param payload body LoginRequest true "Kredensial masuk"
// @Success 200 {object} AuthResponse
// @Failure 400 {object} map[string]any
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Failure 429 {object} map[string]any
// @Router /auth/login [post]
func (h *Handler) HandleLogin(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "BAD_REQUEST", "Format JSON tidak valid.")
		return
	}

	res, err := h.svc.Login(r.Context(), req.Email, req.Password, r.RemoteAddr, r.UserAgent())
	if err != nil {
		switch {
		case errors.Is(err, ErrInvalidCredentials):
			writeErr(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Email atau kata sandi tidak sesuai.")
		case errors.Is(err, ErrAccountSuspended):
			writeErr(w, http.StatusForbidden, "ACCOUNT_SUSPENDED", "Akun Anda sedang ditangguhkan oleh administrator.")
		default:
			writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal memproses permintaan masuk.")
		}
		return
	}

	h.setSessionCookie(w, res.RawToken, int(res.SessionTTL.Seconds()))
	writeJSON(w, http.StatusOK, AuthResponse{
		User:      res.User,
		CSRFToken: res.CSRFToken,
	})
}

// HandleLogout godoc
// @Summary Keluar dari sesi aktif
// @Description Mencabut sesi aktif di PostgreSQL dan menghapus cookie sesi browser. Membutuhkan header X-CSRF-Token.
// @Tags Auth
// @Produce json
// @Security CookieAuth
// @Security CSRFToken
// @Success 200 {object} LogoutResponse
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /auth/logout [post]
func (h *Handler) HandleLogout(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	if err := h.svc.Logout(r.Context(), user.SessionID); err != nil {
		writeErr(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Gagal mencabut sesi.")
		return
	}

	h.setSessionCookie(w, "", -1)
	writeJSON(w, http.StatusOK, LogoutResponse{Status: "logged_out"})
}

// HandleMe godoc
// @Summary Ambil profil pengguna aktif
// @Description Mengembalikan identitas pengguna yang sedang masuk, peran akses, dan CSRF token sesi aktif.
// @Tags Auth
// @Produce json
// @Security CookieAuth
// @Success 200 {object} AuthResponse
// @Failure 401 {object} map[string]any
// @Router /auth/me [get]
func (h *Handler) HandleMe(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		writeErr(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi tidak ditemukan.")
		return
	}

	writeJSON(w, http.StatusOK, AuthResponse{
		User: UserProfile{
			ID:       user.ID.String(),
			Email:    user.Email,
			FullName: user.FullName,
			Role:     user.Role,
		},
		CSRFToken: user.CSRFToken,
	})
}

func (h *Handler) setSessionCookie(w http.ResponseWriter, val string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     middleware.SessionCookieName,
		Value:    val,
		Path:     "/",
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   maxAge,
	})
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
