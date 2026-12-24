package distributions_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
	"github.com/stellaray/tandajaga/backend/internal/modules/studio"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

type distTestEnv struct {
	pool     *pgxpool.Pool
	router   http.Handler
	vaultDir string
	broker   *sse.Broker
}

func setupDistTestEnv(t *testing.T) distTestEnv {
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

	vaultDir := t.TempDir()
	vaultStore, err := vault.NewStore(vaultDir)
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}

	broker := sse.NewBroker()
	sseHandler := sse.NewHandler(broker, 50*time.Millisecond)

	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, false)

	studioRepo := studio.NewRepository(pool)
	studioSvc := studio.NewService(studioRepo, vaultStore, kek, "http://localhost:5173")
	studioSvc.SetEventBroker(broker)
	studioHandler := studio.NewHandler(studioSvc)

	distRepo := distributions.NewRepository(pool)
	distSvc := distributions.NewService(distRepo, vaultStore, broker, kek, "http://localhost:5173")
	distHandler := distributions.NewHandler(distSvc)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:                   pool,
		AuthHandler:          authHandler,
		StudioHandler:        studioHandler,
		DistributionsHandler: distHandler,
		SSEHandler:           sseHandler,
		SessionStore:         authRepo,
		Auditor:              authRepo,
	})

	return distTestEnv{
		pool:     pool,
		router:   router,
		vaultDir: vaultDir,
		broker:   broker,
	}
}

func loginAs(t *testing.T, router http.Handler, email, password string) (*http.Cookie, string) {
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
	if cookie == nil {
		t.Fatalf("missing session cookie for %s", email)
	}

	var resp auth.AuthResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal login response: %v", err)
	}
	return cookie, resp.CSRFToken
}

func makeSampleJPEG(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 400, 260))
	for y := 0; y < 260; y++ {
		for x := 0; x < 400; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 210, G: 230, B: 248, A: 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 85}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	return buf.Bytes()
}

func TestDistributionsListFilterAndDetail(t *testing.T) {
	env := setupDistTestEnv(t)
	ownerCookie, _ := loginAs(t, env.router, "owner@tandajaga.demo", "DemoOwner#2026")

	// 1. List with include_summary=true
	req := httptest.NewRequest(http.MethodGet, "/api/v1/distributions?include_summary=true", nil)
	req.AddCookie(ownerCookie)
	rec := httptest.NewRecorder()
	env.router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("list expected 200, got %d (%s)", rec.Code, rec.Body.String())
	}

	var listResp distributions.ListDistributionsResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &listResp); err != nil {
		t.Fatalf("unmarshal list: %v", err)
	}
	if len(listResp.Items) != 4 || listResp.Pagination.Total != 4 {
		t.Fatalf("expected 4 seeded distributions, got %d (total=%d)", len(listResp.Items), listResp.Pagination.Total)
	}
	if listResp.Summary == nil || listResp.Summary.ActiveLinks != 1 || listResp.Summary.ProtectedExports != 1 || listResp.Summary.AlertCount != 1 {
		t.Fatalf("unexpected dashboard summary: %+v", listResp.Summary)
	}
	if len(listResp.RecentEvents) < 4 {
		t.Fatalf("expected recent_events >= 4, got %d", len(listResp.RecentEvents))
	}

	// 2. Filter by mode, status, and query
	reqFilter := httptest.NewRequest(http.MethodGet, "/api/v1/distributions?mode=controlled_link&status=active&q=Nusantara", nil)
	reqFilter.AddCookie(ownerCookie)
	recFilter := httptest.NewRecorder()
	env.router.ServeHTTP(recFilter, reqFilter)

	var filtered distributions.ListDistributionsResponse
	if err := json.Unmarshal(recFilter.Body.Bytes(), &filtered); err != nil {
		t.Fatalf("unmarshal filtered: %v", err)
	}
	if len(filtered.Items) != 1 || filtered.Items[0].TrackingID != "TJ-8K2M-9P1Q" {
		t.Fatalf("expected single active HRD distribution TJ-8K2M-9P1Q, got %+v", filtered.Items)
	}

	hrdID := filtered.Items[0].ID

	// 3. Detail endpoint returns decrypted share_url, QR code, and access_logs
	reqDetail := httptest.NewRequest(http.MethodGet, "/api/v1/distributions/"+hrdID, nil)
	reqDetail.AddCookie(ownerCookie)
	recDetail := httptest.NewRecorder()
	env.router.ServeHTTP(recDetail, reqDetail)

	if recDetail.Code != http.StatusOK {
		t.Fatalf("detail expected 200, got %d (%s)", recDetail.Code, recDetail.Body.String())
	}
	var detail distributions.DistributionDetailResponse
	if err := json.Unmarshal(recDetail.Body.Bytes(), &detail); err != nil {
		t.Fatalf("unmarshal detail: %v", err)
	}
	if !strings.Contains(detail.ShareURL, "/s/demo-hrd-nusantara-token") {
		t.Fatalf("unexpected share_url: %q", detail.ShareURL)
	}
	if !strings.HasPrefix(detail.QRCodeDataURL, "data:image/png;base64,") {
		t.Fatalf("expected valid QR PNG data URL, got %q", detail.QRCodeDataURL[:min(30, len(detail.QRCodeDataURL))])
	}
	if len(detail.AccessLogs) < 2 {
		t.Fatalf("expected access logs for HRD link, got %d", len(detail.AccessLogs))
	}

	// 4. Cross-owner isolation: Dina cannot view Fachri's distribution
	dinaCookie, _ := loginAs(t, env.router, "dina@mail.id", "DemoOwner#2026")
	reqCross := httptest.NewRequest(http.MethodGet, "/api/v1/distributions/"+hrdID, nil)
	reqCross.AddCookie(dinaCookie)
	recCross := httptest.NewRecorder()
	env.router.ServeHTTP(recCross, reqCross)
	if recCross.Code != http.StatusNotFound {
		t.Fatalf("cross-owner detail expected 404, got %d", recCross.Code)
	}

	reqDinaList := httptest.NewRequest(http.MethodGet, "/api/v1/distributions", nil)
	reqDinaList.AddCookie(dinaCookie)
	recDinaList := httptest.NewRecorder()
	env.router.ServeHTTP(recDinaList, reqDinaList)
	var dinaList distributions.ListDistributionsResponse
	_ = json.Unmarshal(recDinaList.Body.Bytes(), &dinaList)
	if len(dinaList.Items) != 0 {
		t.Fatalf("expected 0 distributions for dina, got %d", len(dinaList.Items))
	}
}

func TestKillSwitchRevokePurgesVaultAndEmitsSSE(t *testing.T) {
	env := setupDistTestEnv(t)
	ownerCookie, ownerCSRF := loginAs(t, env.router, "owner@tandajaga.demo", "DemoOwner#2026")

	// 1. Create a real Controlled Link so ciphertext is stored in vaultDir
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("recipient_name", "HRD PT Sinar")
	_ = mw.WriteField("purpose", "Rekrutmen")
	part, _ := mw.CreateFormFile("file", "ektp.jpg")
	_, _ = part.Write(makeSampleJPEG(t))
	_ = mw.Close()

	reqCreate := httptest.NewRequest(http.MethodPost, "/api/v1/studio/controlled-link", &body)
	reqCreate.Header.Set("Content-Type", mw.FormDataContentType())
	reqCreate.AddCookie(ownerCookie)
	reqCreate.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recCreate := httptest.NewRecorder()
	env.router.ServeHTTP(recCreate, reqCreate)
	if recCreate.Code != http.StatusCreated {
		t.Fatalf("create controlled link expected 201, got %d (%s)", recCreate.Code, recCreate.Body.String())
	}

	var created studio.ControlledLinkResponse
	_ = json.Unmarshal(recCreate.Body.Bytes(), &created)

	entriesBefore, _ := os.ReadDir(env.vaultDir)
	if len(entriesBefore) != 1 {
		t.Fatalf("expected 1 ciphertext file in vault before revoke, got %d", len(entriesBefore))
	}

	// 2. Connect real HTTP SSE stream via httptest.Server
	srv := httptest.NewServer(env.router)
	defer srv.Close()

	sseCtx, cancelSSE := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelSSE()

	sseReq, _ := http.NewRequestWithContext(sseCtx, http.MethodGet, srv.URL+"/api/v1/events/stream", nil)
	sseReq.AddCookie(ownerCookie)
	sseResp, err := http.DefaultClient.Do(sseReq)
	if err != nil {
		t.Fatalf("connect SSE stream: %v", err)
	}
	defer func() { _ = sseResp.Body.Close() }()

	if sseResp.StatusCode != http.StatusOK {
		t.Fatalf("SSE stream expected 200, got %d", sseResp.StatusCode)
	}
	reader := bufio.NewReader(sseResp.Body)
	firstLine, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(firstLine, "event: connected") {
		t.Fatalf("expected SSE connected event, got %q (err=%v)", firstLine, err)
	}

	// 3. Trigger Kill Switch (POST /api/v1/distributions/{id}/revoke)
	reqRevoke := httptest.NewRequest(http.MethodPost, "/api/v1/distributions/"+created.DistributionID+"/revoke", nil)
	reqRevoke.AddCookie(ownerCookie)
	reqRevoke.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recRevoke := httptest.NewRecorder()
	env.router.ServeHTTP(recRevoke, reqRevoke)

	if recRevoke.Code != http.StatusOK {
		t.Fatalf("revoke expected 200, got %d (%s)", recRevoke.Code, recRevoke.Body.String())
	}
	var revResp distributions.RevokeResponse
	_ = json.Unmarshal(recRevoke.Body.Bytes(), &revResp)
	if revResp.Status != "revoked" || !revResp.VaultPurged || revResp.AlreadyRevoked {
		t.Fatalf("unexpected revoke response: %+v", revResp)
	}

	// Verify ciphertext file purged from disk & document_vaults deleted
	entriesAfter, _ := os.ReadDir(env.vaultDir)
	if len(entriesAfter) != 0 {
		t.Fatalf("expected 0 ciphertext files after kill switch, got %d", len(entriesAfter))
	}
	var vaultRows int
	_ = env.pool.QueryRow(context.Background(), `SELECT COUNT(*) FROM document_vaults`).Scan(&vaultRows)
	if vaultRows != 0 {
		t.Fatalf("expected 0 document_vaults rows after revoke, got %d", vaultRows)
	}

	// Verify SSE stream received revoked event
	gotRevokedSSE := false
	for i := 0; i < 20; i++ {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("read SSE after revoke: %v", err)
		}
		if strings.Contains(line, `"event_type":"revoked"`) && strings.Contains(line, created.TrackingID) {
			gotRevokedSSE = true
			break
		}
	}
	if !gotRevokedSSE {
		t.Fatalf("did not receive revoked SSE event for %s", created.TrackingID)
	}

	// 4. Second revoke is idempotent
	reqRevoke2 := httptest.NewRequest(http.MethodPost, "/api/v1/distributions/"+created.DistributionID+"/revoke", nil)
	reqRevoke2.AddCookie(ownerCookie)
	reqRevoke2.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recRevoke2 := httptest.NewRecorder()
	env.router.ServeHTTP(recRevoke2, reqRevoke2)
	var revResp2 distributions.RevokeResponse
	_ = json.Unmarshal(recRevoke2.Body.Bytes(), &revResp2)
	if recRevoke2.Code != http.StatusOK || !revResp2.AlreadyRevoked {
		t.Fatalf("expected idempotent 200 already_revoked=true, got %d %+v", recRevoke2.Code, revResp2)
	}

	// 5. Revoking a protected_export returns 400
	var exportID string
	_ = env.pool.QueryRow(context.Background(), `SELECT id FROM distributions WHERE mode = 'protected_export' LIMIT 1`).Scan(&exportID)
	reqExpRevoke := httptest.NewRequest(http.MethodPost, "/api/v1/distributions/"+exportID+"/revoke", nil)
	reqExpRevoke.AddCookie(ownerCookie)
	reqExpRevoke.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recExpRevoke := httptest.NewRecorder()
	env.router.ServeHTTP(recExpRevoke, reqExpRevoke)
	if recExpRevoke.Code != http.StatusBadRequest {
		t.Fatalf("revoking protected_export expected 400, got %d", recExpRevoke.Code)
	}
}

func TestBlindAdminBlockedOnDistributionsAndSSE(t *testing.T) {
	env := setupDistTestEnv(t)
	adminCookie, _ := loginAs(t, env.router, "admin@tandajaga.demo", "DemoAdmin#2026")

	for _, path := range []string{"/api/v1/distributions", "/api/v1/events/stream"} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.AddCookie(adminCookie)
		rec := httptest.NewRecorder()
		env.router.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("Blind Admin on %s expected 403, got %d", path, rec.Code)
		}
	}

	var blockedCount int
	_ = env.pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs
		WHERE action = 'admin_doc_access_blocked'
		  AND target_id IN ('/api/v1/distributions', '/api/v1/events/stream')
		  AND severity = 'blocked'
	`).Scan(&blockedCount)
	if blockedCount != 2 {
		t.Fatalf("expected 2 blocked audit logs for Blind Admin on distributions & SSE, got %d", blockedCount)
	}
}

