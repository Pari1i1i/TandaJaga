package auth_test

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
)

func setupAuthTestEnv(t *testing.T) (*pgxpool.Pool, http.Handler, *auth.Repository) {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		dsn = "postgres://tandajaga:tandajaga_dev_secret@localhost:5433/tandajaga?sslmode=disable"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	pool, err := database.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("Connect postgres: %v", err)
	}
	t.Cleanup(pool.Close)

	if _, err := pool.Exec(ctx, "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"); err != nil {
		t.Fatalf("reset schema: %v", err)
	}
	if err := database.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("RunMigrations: %v", err)
	}
	kek, _ := hex.DecodeString("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	if err := database.SeedDemoData(ctx, pool, kek); err != nil {
		t.Fatalf("SeedDemoData: %v", err)
	}

	repo := auth.NewRepository(pool)
	svc := auth.NewService(repo)
	handler := auth.NewHandler(svc, false)

	r := chi.NewRouter()
	r.Route("/api/v1", func(api chi.Router) {
		api.Post("/auth/register", handler.HandleRegister)
		api.Post("/auth/login", handler.HandleLogin)
		api.Group(func(prot chi.Router) {
			prot.Use(middleware.RequireAuth(repo))
			prot.Get("/auth/me", handler.HandleMe)
			prot.Post("/auth/logout", handler.HandleLogout)
		})
		api.Group(func(ownerOnly chi.Router) {
			ownerOnly.Use(middleware.RequireAuth(repo))
			ownerOnly.Use(middleware.RequireRole("owner", repo))
			ownerOnly.Get("/owner-probe", func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(http.StatusOK)
			})
		})
	})

	return pool, r, repo
}

func findCookie(cookies []*http.Cookie, name string) *http.Cookie {
	for _, c := range cookies {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func TestAuthRegisterAutoLoginAndDuplicateRejection(t *testing.T) {
	_, router, _ := setupAuthTestEnv(t)

	body := `{"full_name":"Alya Rahma","email":"alya@example.com","password":"Password#123"}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewBufferString(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("register expected 201, got %d (%s)", rec.Code, rec.Body.String())
	}

	sessCookie := findCookie(rec.Result().Cookies(), middleware.SessionCookieName)
	if sessCookie == nil || sessCookie.Value == "" || !sessCookie.HttpOnly {
		t.Fatalf("expected HttpOnly session cookie on register, got %+v", sessCookie)
	}

	var resp auth.AuthResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal register response: %v", err)
	}
	if resp.User.Email != "alya@example.com" || resp.User.Role != "owner" || resp.CSRFToken == "" {
		t.Fatalf("unexpected register payload: %+v", resp)
	}

	// Duplicate email returns 409 Conflict
	reqDup := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", bytes.NewBufferString(body))
	reqDup.Header.Set("Content-Type", "application/json")
	recDup := httptest.NewRecorder()
	router.ServeHTTP(recDup, reqDup)
	if recDup.Code != http.StatusConflict {
		t.Fatalf("duplicate register expected 409, got %d", recDup.Code)
	}
}

func TestAuthLoginMeLogoutAndSuspendedGuard(t *testing.T) {
	pool, router, _ := setupAuthTestEnv(t)

	// 1. Wrong password returns 401 and records warning audit log
	badBody := `{"email":"owner@tandajaga.demo","password":"WrongPassword!"}`
	reqBad := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(badBody))
	reqBad.Header.Set("Content-Type", "application/json")
	recBad := httptest.NewRecorder()
	router.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusUnauthorized {
		t.Fatalf("wrong password expected 401, got %d", recBad.Code)
	}

	var failedLogs int
	_ = pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs
		WHERE action = 'login_failed' AND target_id = 'owner@tandajaga.demo' AND severity = 'warning'
	`).Scan(&failedLogs)
	if failedLogs < 1 {
		t.Fatal("expected login_failed warning entry in security_audit_logs")
	}

	// 2. Suspended user returns 403
	suspBody := `{"email":"raka@mail.id","password":"DemoOwner#2026"}`
	reqSusp := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(suspBody))
	reqSusp.Header.Set("Content-Type", "application/json")
	recSusp := httptest.NewRecorder()
	router.ServeHTTP(recSusp, reqSusp)
	if recSusp.Code != http.StatusForbidden {
		t.Fatalf("suspended login expected 403, got %d", recSusp.Code)
	}

	// 3. Valid owner login returns 200 + cookie + csrf_token
	okBody := `{"email":"owner@tandajaga.demo","password":"DemoOwner#2026"}`
	reqLogin := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(okBody))
	reqLogin.Header.Set("Content-Type", "application/json")
	recLogin := httptest.NewRecorder()
	router.ServeHTTP(recLogin, reqLogin)
	if recLogin.Code != http.StatusOK {
		t.Fatalf("owner login expected 200, got %d (%s)", recLogin.Code, recLogin.Body.String())
	}

	sessCookie := findCookie(recLogin.Result().Cookies(), middleware.SessionCookieName)
	var loginResp auth.AuthResponse
	_ = json.Unmarshal(recLogin.Body.Bytes(), &loginResp)

	// 4. GET /auth/me with cookie succeeds
	reqMe := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	reqMe.AddCookie(sessCookie)
	recMe := httptest.NewRecorder()
	router.ServeHTTP(recMe, reqMe)
	if recMe.Code != http.StatusOK {
		t.Fatalf("/auth/me expected 200, got %d", recMe.Code)
	}

	// 5. POST /auth/logout without CSRF returns 403
	reqLoNoCSRF := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	reqLoNoCSRF.AddCookie(sessCookie)
	recLoNoCSRF := httptest.NewRecorder()
	router.ServeHTTP(recLoNoCSRF, reqLoNoCSRF)
	if recLoNoCSRF.Code != http.StatusForbidden {
		t.Fatalf("logout without CSRF expected 403, got %d", recLoNoCSRF.Code)
	}

	// 6. POST /auth/logout with CSRF revokes session and subsequent /auth/me returns 401
	reqLo := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	reqLo.AddCookie(sessCookie)
	reqLo.Header.Set(middleware.CSRFHeaderName, loginResp.CSRFToken)
	recLo := httptest.NewRecorder()
	router.ServeHTTP(recLo, reqLo)
	if recLo.Code != http.StatusOK {
		t.Fatalf("logout expected 200, got %d", recLo.Code)
	}

	reqMeAfter := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	reqMeAfter.AddCookie(sessCookie)
	recMeAfter := httptest.NewRecorder()
	router.ServeHTTP(recMeAfter, reqMeAfter)
	if recMeAfter.Code != http.StatusUnauthorized {
		t.Fatalf("/auth/me after logout expected 401, got %d", recMeAfter.Code)
	}
}

func TestBlindAdminBlockedOnOwnerRoutePersistsAuditLog(t *testing.T) {
	pool, router, _ := setupAuthTestEnv(t)

	loginBody := `{"email":"admin@tandajaga.demo","password":"DemoAdmin#2026"}`
	reqLogin := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(loginBody))
	reqLogin.Header.Set("Content-Type", "application/json")
	recLogin := httptest.NewRecorder()
	router.ServeHTTP(recLogin, reqLogin)
	if recLogin.Code != http.StatusOK {
		t.Fatalf("admin login expected 200, got %d", recLogin.Code)
	}
	adminCookie := findCookie(recLogin.Result().Cookies(), middleware.SessionCookieName)

	reqProbe := httptest.NewRequest(http.MethodGet, "/api/v1/owner-probe", nil)
	reqProbe.AddCookie(adminCookie)
	recProbe := httptest.NewRecorder()
	router.ServeHTTP(recProbe, reqProbe)
	if recProbe.Code != http.StatusForbidden {
		t.Fatalf("Blind Admin on owner route expected 403, got %d", recProbe.Code)
	}

	var blockedCount int
	_ = pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs
		WHERE action = 'admin_doc_access_blocked' AND target_id = '/api/v1/owner-probe' AND severity = 'blocked'
	`).Scan(&blockedCount)
	if blockedCount != 1 {
		t.Fatalf("expected 1 persisted blocked audit record for /api/v1/owner-probe, got %d", blockedCount)
	}
}
