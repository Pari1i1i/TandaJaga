package middleware_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

type stubSessionStore struct {
	expectedHash string
	user         *middleware.AuthUser
	suspended    bool
}

func (s *stubSessionStore) ResolveSession(_ context.Context, tokenHash string) (*middleware.AuthUser, bool, error) {
	if tokenHash != s.expectedHash {
		return nil, false, nil
	}
	return s.user, s.suspended, nil
}

type stubAuditor struct {
	events []middleware.SecurityEvent
}

func (a *stubAuditor) RecordSecurityEvent(_ context.Context, ev middleware.SecurityEvent) error {
	a.events = append(a.events, ev)
	return nil
}

func TestRequireAuthRejectsMissingAndInvalidCookie(t *testing.T) {
	store := &stubSessionStore{expectedHash: crypto.HashTokenSHA256("valid-token")}
	h := middleware.RequireAuth(store)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	reqNoCookie := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	recNoCookie := httptest.NewRecorder()
	h.ServeHTTP(recNoCookie, reqNoCookie)
	if recNoCookie.Code != http.StatusUnauthorized {
		t.Fatalf("missing cookie: expected 401, got %d", recNoCookie.Code)
	}

	reqBad := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	reqBad.AddCookie(&http.Cookie{Name: middleware.SessionCookieName, Value: "wrong-token"})
	recBad := httptest.NewRecorder()
	h.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusUnauthorized {
		t.Fatalf("invalid cookie: expected 401, got %d", recBad.Code)
	}
}

func TestRequireAuthBlocksSuspendedUserAndEnforcesCSRFOnMutations(t *testing.T) {
	user := &middleware.AuthUser{
		ID:        uuid.New(),
		Email:     "owner@tandajaga.demo",
		FullName:  "Fachri Hidayat",
		Role:      "owner",
		SessionID: uuid.New(),
		CSRFToken: "csrf-secret-123",
	}

	// Suspended user gets 403
	suspStore := &stubSessionStore{
		expectedHash: crypto.HashTokenSHA256("tok-susp"),
		user:         user,
		suspended:    true,
	}
	suspHandler := middleware.RequireAuth(suspStore)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	reqSusp := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	reqSusp.AddCookie(&http.Cookie{Name: middleware.SessionCookieName, Value: "tok-susp"})
	recSusp := httptest.NewRecorder()
	suspHandler.ServeHTTP(recSusp, reqSusp)
	if recSusp.Code != http.StatusForbidden {
		t.Fatalf("suspended account: expected 403, got %d", recSusp.Code)
	}

	// Active user
	activeStore := &stubSessionStore{
		expectedHash: crypto.HashTokenSHA256("tok-ok"),
		user:         user,
		suspended:    false,
	}
	var gotUser *middleware.AuthUser
	h := middleware.RequireAuth(activeStore)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotUser = middleware.UserFromContext(r.Context())
		w.WriteHeader(http.StatusOK)
	}))

	// GET works without CSRF header
	reqGet := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	reqGet.AddCookie(&http.Cookie{Name: middleware.SessionCookieName, Value: "tok-ok"})
	recGet := httptest.NewRecorder()
	h.ServeHTTP(recGet, reqGet)
	if recGet.Code != http.StatusOK || gotUser == nil || gotUser.Email != user.Email {
		t.Fatalf("GET expected 200 with AuthUser in context, got code=%d user=%v", recGet.Code, gotUser)
	}

	// POST without CSRF header fails 403
	reqPostNoCSRF := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	reqPostNoCSRF.AddCookie(&http.Cookie{Name: middleware.SessionCookieName, Value: "tok-ok"})
	recPostNoCSRF := httptest.NewRecorder()
	h.ServeHTTP(recPostNoCSRF, reqPostNoCSRF)
	if recPostNoCSRF.Code != http.StatusForbidden {
		t.Fatalf("POST without CSRF expected 403, got %d", recPostNoCSRF.Code)
	}

	// POST with valid CSRF header passes 200
	reqPostOK := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	reqPostOK.AddCookie(&http.Cookie{Name: middleware.SessionCookieName, Value: "tok-ok"})
	reqPostOK.Header.Set(middleware.CSRFHeaderName, "csrf-secret-123")
	recPostOK := httptest.NewRecorder()
	h.ServeHTTP(recPostOK, reqPostOK)
	if recPostOK.Code != http.StatusOK {
		t.Fatalf("POST with valid CSRF expected 200, got %d", recPostOK.Code)
	}
}

func TestRequireRoleEnforcesBlindAdminBoundaryAndWritesBlockedAudit(t *testing.T) {
	adminUser := &middleware.AuthUser{
		ID:        uuid.New(),
		Email:     "admin@tandajaga.demo",
		FullName:  "Super Admin",
		Role:      "security_admin",
		SessionID: uuid.New(),
		CSRFToken: "csrf-admin",
	}
	store := &stubSessionStore{
		expectedHash: crypto.HashTokenSHA256("tok-admin"),
		user:         adminUser,
	}
	auditor := &stubAuditor{}

	ownerOnlyRoute := middleware.RequireAuth(store)(
		middleware.RequireRole("owner", auditor)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusOK)
		})),
	)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/distributions", nil)
	req.RemoteAddr = "182.1.24.44:5000"
	req.AddCookie(&http.Cookie{Name: middleware.SessionCookieName, Value: "tok-admin"})
	rec := httptest.NewRecorder()
	ownerOnlyRoute.ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("Blind Admin hitting owner route expected 403, got %d", rec.Code)
	}
	if len(auditor.events) != 1 {
		t.Fatalf("expected 1 blocked audit event, got %d", len(auditor.events))
	}
	ev := auditor.events[0]
	if ev.Severity != "blocked" || ev.Action != "admin_doc_access_blocked" {
		t.Fatalf("unexpected audit event: %+v", ev)
	}
}
