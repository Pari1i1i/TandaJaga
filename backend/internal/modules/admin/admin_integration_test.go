package admin_test

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/admin"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
)

func setupAdminTestEnv(t *testing.T) (*pgxpool.Pool, http.Handler) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	pool := database.OpenIsolatedTestPool(t)
	if err := database.RunMigrations(ctx, pool); err != nil {
		t.Fatalf("RunMigrations: %v", err)
	}
	kek, _ := hex.DecodeString("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
	if err := database.SeedDemoData(ctx, pool, kek); err != nil {
		t.Fatalf("SeedDemoData: %v", err)
	}

	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, false)

	adminRepo := admin.NewRepository(pool)
	adminSvc := admin.NewService(adminRepo)
	adminHandler := admin.NewHandler(adminSvc)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:           pool,
		AuthHandler:  authHandler,
		AdminHandler: adminHandler,
		SessionStore: authRepo,
		Auditor:      authRepo,
	})
	return pool, router
}

func loginAs(t *testing.T, router http.Handler, email, password string) (*http.Cookie, string, string) {
	t.Helper()
	payload, _ := json.Marshal(map[string]string{"email": email, "password": password})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("login %s failed (%d): %s", email, rec.Code, rec.Body.String())
	}
	var cookie *http.Cookie
	for _, c := range rec.Result().Cookies() {
		if c.Name == middleware.SessionCookieName {
			cookie = c
			break
		}
	}
	var resp auth.AuthResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	return cookie, resp.CSRFToken, resp.User.ID
}

func TestAdminStatsUsersAndAuditLogs(t *testing.T) {
	_, router := setupAdminTestEnv(t)
	adminCookie, _, _ := loginAs(t, router, "admin@tandajaga.demo", "DemoAdmin#2026")

	// 1. 14-day CTE stats without leaking any document content
	reqStats := httptest.NewRequest(http.MethodGet, "/api/v1/admin/stats", nil)
	reqStats.AddCookie(adminCookie)
	recStats := httptest.NewRecorder()
	router.ServeHTTP(recStats, reqStats)

	if recStats.Code != http.StatusOK {
		t.Fatalf("stats expected 200, got %d (%s)", recStats.Code, recStats.Body.String())
	}
	rawBody := recStats.Body.String()
	if strings.Contains(rawBody, "HRD PT Nusantara") || strings.Contains(rawBody, "wrapped_dek") {
		t.Fatalf("Blind Admin stats leaked sensitive document data: %s", rawBody)
	}

	var stats admin.AdminStatsResponse
	if err := json.Unmarshal(recStats.Body.Bytes(), &stats); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if len(stats.DailySeries) != 14 {
		t.Fatalf("expected 14 daily CTE points, got %d", len(stats.DailySeries))
	}
	if stats.Summary.TotalUsers != 4 || stats.Summary.TotalDistributions != 4 || stats.Summary.ZeroRetentionCount != 1 || stats.Summary.VaultCount != 3 {
		t.Fatalf("unexpected admin stats summary: %+v", stats.Summary)
	}

	// 2. Users list filtered by suspended
	reqUsers := httptest.NewRequest(http.MethodGet, "/api/v1/admin/users?status=suspended", nil)
	reqUsers.AddCookie(adminCookie)
	recUsers := httptest.NewRecorder()
	router.ServeHTTP(recUsers, reqUsers)
	if recUsers.Code != http.StatusOK {
		t.Fatalf("users expected 200, got %d", recUsers.Code)
	}
	var usersResp admin.AdminUsersResponse
	_ = json.Unmarshal(recUsers.Body.Bytes(), &usersResp)
	if len(usersResp.Items) != 1 || usersResp.Items[0].Email != "raka@mail.id" {
		t.Fatalf("expected suspended user raka@mail.id, got %+v", usersResp.Items)
	}

	// 3. Audit logs filtered by severity=blocked
	reqAudit := httptest.NewRequest(http.MethodGet, "/api/v1/admin/audit-logs?severity=blocked", nil)
	reqAudit.AddCookie(adminCookie)
	recAudit := httptest.NewRecorder()
	router.ServeHTTP(recAudit, reqAudit)
	if recAudit.Code != http.StatusOK {
		t.Fatalf("audit-logs expected 200, got %d", recAudit.Code)
	}
	var auditResp admin.AdminAuditLogsResponse
	_ = json.Unmarshal(recAudit.Body.Bytes(), &auditResp)
	if len(auditResp.Items) != 1 || auditResp.SeverityCounts.Blocked != 1 || auditResp.SeverityCounts.All < 4 {
		t.Fatalf("unexpected audit logs response: %+v", auditResp)
	}
}

func TestAdminSuspendUserRevokesSessionsAndOwnerCannotAccessAdmin(t *testing.T) {
	pool, router := setupAdminTestEnv(t)

	// 1. Owner cannot access /api/v1/admin/*
	dinaCookie, _, dinaID := loginAs(t, router, "dina@mail.id", "DemoOwner#2026")
	reqOwnerAdmin := httptest.NewRequest(http.MethodGet, "/api/v1/admin/stats", nil)
	reqOwnerAdmin.AddCookie(dinaCookie)
	recOwnerAdmin := httptest.NewRecorder()
	router.ServeHTTP(recOwnerAdmin, reqOwnerAdmin)
	if recOwnerAdmin.Code != http.StatusForbidden {
		t.Fatalf("owner on /admin/stats expected 403, got %d", recOwnerAdmin.Code)
	}

	var crossRoleCount int
	_ = pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs WHERE action = 'cross_role_access_blocked'
	`).Scan(&crossRoleCount)
	if crossRoleCount != 1 {
		t.Fatalf("expected 1 cross_role_access_blocked log, got %d", crossRoleCount)
	}

	// 2. Admin cannot self-suspend
	adminCookie, adminCSRF, adminID := loginAs(t, router, "admin@tandajaga.demo", "DemoAdmin#2026")
	reqSelf := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/users/"+adminID+"/status", bytes.NewBufferString(`{"is_suspended":true}`))
	reqSelf.Header.Set("Content-Type", "application/json")
	reqSelf.AddCookie(adminCookie)
	reqSelf.Header.Set(middleware.CSRFHeaderName, adminCSRF)
	recSelf := httptest.NewRecorder()
	router.ServeHTTP(recSelf, reqSelf)
	if recSelf.Code != http.StatusBadRequest {
		t.Fatalf("self-suspend expected 400, got %d", recSelf.Code)
	}

	// 3. Admin suspends Dina -> revokes active session immediately
	reqSuspend := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/users/"+dinaID+"/status", bytes.NewBufferString(`{"is_suspended":true}`))
	reqSuspend.Header.Set("Content-Type", "application/json")
	reqSuspend.AddCookie(adminCookie)
	reqSuspend.Header.Set(middleware.CSRFHeaderName, adminCSRF)
	recSuspend := httptest.NewRecorder()
	router.ServeHTTP(recSuspend, reqSuspend)
	if recSuspend.Code != http.StatusOK {
		t.Fatalf("suspend dina expected 200, got %d (%s)", recSuspend.Code, recSuspend.Body.String())
	}
	var suspResp admin.UpdateUserStatusResponse
	_ = json.Unmarshal(recSuspend.Body.Bytes(), &suspResp)
	if !suspResp.User.IsSuspended || suspResp.SessionsRevoked < 1 {
		t.Fatalf("expected Dina suspended with >=1 session revoked, got %+v", suspResp)
	}

	// 4. Dina's existing cookie is rejected on /auth/me
	reqDinaMe := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	reqDinaMe.AddCookie(dinaCookie)
	recDinaMe := httptest.NewRecorder()
	router.ServeHTTP(recDinaMe, reqDinaMe)
	if recDinaMe.Code != http.StatusUnauthorized && recDinaMe.Code != http.StatusForbidden {
		t.Fatalf("suspended Dina /auth/me expected 401/403, got %d", recDinaMe.Code)
	}

	// 5. Admin reactivates Dina
	reqReact := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/users/"+dinaID+"/status", bytes.NewBufferString(`{"is_suspended":false}`))
	reqReact.Header.Set("Content-Type", "application/json")
	reqReact.AddCookie(adminCookie)
	reqReact.Header.Set(middleware.CSRFHeaderName, adminCSRF)
	recReact := httptest.NewRecorder()
	router.ServeHTTP(recReact, reqReact)
	if recReact.Code != http.StatusOK {
		t.Fatalf("reactivate dina expected 200, got %d", recReact.Code)
	}
}

