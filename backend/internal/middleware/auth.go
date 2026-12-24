package middleware

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"net/http"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

const (
	SessionCookieName = "tandajaga_session"
	CSRFHeaderName    = "X-CSRF-Token"
)

type ctxKey string

const authUserCtxKey ctxKey = "auth_user"

type AuthUser struct {
	ID        uuid.UUID
	Email     string
	FullName  string
	Role      string
	SessionID uuid.UUID
	CSRFToken string
}

type SecurityEvent struct {
	ActorUserID *uuid.UUID
	ActorRole   string
	Action      string
	TargetType  string
	TargetID    string
	Severity    string
	SummaryText string
	IPMasked    string
}

type SessionLookup interface {
	ResolveSession(ctx context.Context, tokenHash string) (*AuthUser, bool, error)
}

type AuditWriter interface {
	RecordSecurityEvent(ctx context.Context, ev SecurityEvent) error
}

func WithAuthUser(ctx context.Context, user *AuthUser) context.Context {
	return context.WithValue(ctx, authUserCtxKey, user)
}

func UserFromContext(ctx context.Context) *AuthUser {
	u, _ := ctx.Value(authUserCtxKey).(*AuthUser)
	return u
}

func RequireAuth(store SessionLookup) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			cookie, err := r.Cookie(SessionCookieName)
			if err != nil || cookie.Value == "" {
				writeMiddlewareError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi login tidak ditemukan.")
				return
			}

			tokenHash := crypto.HashTokenSHA256(cookie.Value)
			user, isSuspended, err := store.ResolveSession(r.Context(), tokenHash)
			if err != nil || user == nil {
				writeMiddlewareError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Sesi login tidak valid atau telah berakhir.")
				return
			}
			if isSuspended {
				writeMiddlewareError(w, http.StatusForbidden, "ACCOUNT_SUSPENDED", "Akun Anda sedang ditangguhkan oleh administrator.")
				return
			}

			if isMutatingMethod(r.Method) {
				provided := r.Header.Get(CSRFHeaderName)
				if provided == "" || subtle.ConstantTimeCompare([]byte(provided), []byte(user.CSRFToken)) != 1 {
					writeMiddlewareError(w, http.StatusForbidden, "CSRF_INVALID", "Token keamanan CSRF tidak valid.")
					return
				}
			}

			ctx := context.WithValue(r.Context(), authUserCtxKey, user)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireRole(allowedRole string, auditor AuditWriter) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			user := UserFromContext(r.Context())
			if user == nil {
				writeMiddlewareError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Autentikasi diperlukan.")
				return
			}

			if user.Role != allowedRole {
				if auditor != nil {
					actorID := user.ID
					action := "cross_role_access_blocked"
					targetType := "route"
					summary := "Percobaan akses panel admin oleh pengguna ditolak"
					if user.Role == "security_admin" && allowedRole == "owner" {
						action = "admin_doc_access_blocked"
						targetType = "document"
						summary = "Akses berkas oleh Super Admin ditolak"
					}
					_ = auditor.RecordSecurityEvent(r.Context(), SecurityEvent{
						ActorUserID: &actorID,
						ActorRole:   user.Role,
						Action:      action,
						TargetType:  targetType,
						TargetID:    r.URL.Path,
						Severity:    "blocked",
						SummaryText: summary,
						IPMasked:    crypto.MaskIP(r.RemoteAddr),
					})
				}
				writeMiddlewareError(w, http.StatusForbidden, "FORBIDDEN", "Anda tidak memiliki izin mengakses sumber daya ini.")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func isMutatingMethod(method string) bool {
	switch method {
	case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		return true
	default:
		return false
	}
}

func writeMiddlewareError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{
		"error": map[string]string{
			"code":    code,
			"message": message,
		},
	})
}
