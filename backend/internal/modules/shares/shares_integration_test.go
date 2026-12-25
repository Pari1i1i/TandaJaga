package shares_test

import (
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
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
	"github.com/stellaray/tandajaga/backend/internal/modules/shares"
	"github.com/stellaray/tandajaga/backend/internal/modules/studio"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

type sharesTestEnv struct {
	pool   *pgxpool.Pool
	router http.Handler
	broker *sse.Broker
}

func setupSharesTestEnv(t *testing.T) sharesTestEnv {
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

	vaultStore, err := vault.NewStore(t.TempDir())
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}

	broker := sse.NewBroker()
	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, false)

	studioRepo := studio.NewRepository(pool)
	studioSvc := studio.NewService(studioRepo, vaultStore, kek, "http://localhost:5173")
	studioHandler := studio.NewHandler(studioSvc)

	ticketStore := shares.NewViewTicketStore(60 * time.Second)
	sharesRepo := shares.NewRepository(pool)
	sharesSvc := shares.NewService(sharesRepo, vaultStore, ticketStore, broker, kek)
	sharesHandler := shares.NewHandler(sharesSvc, authRepo, authRepo)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:            pool,
		AuthHandler:   authHandler,
		StudioHandler: studioHandler,
		SharesHandler: sharesHandler,
		SessionStore:  authRepo,
		Auditor:       authRepo,
	})

	return sharesTestEnv{
		pool:   pool,
		router: router,
		broker: broker,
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
	var resp auth.AuthResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &resp)
	return cookie, resp.CSRFToken
}

func createControlledLinkForTest(t *testing.T, router http.Handler, cookie *http.Cookie, csrf, maxViews, pin string) (rawToken string, created studio.ControlledLinkResponse) {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 400, 260))
	for y := 0; y < 260; y++ {
		for x := 0; x < 400; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 205, G: 228, B: 248, A: 255})
		}
	}
	var imgBuf bytes.Buffer
	_ = jpeg.Encode(&imgBuf, img, &jpeg.Options{Quality: 85})

	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	_ = mw.WriteField("recipient_name", "HRD PT Sinar")
	_ = mw.WriteField("purpose", "Rekrutmen")
	_ = mw.WriteField("max_views", maxViews)
	if pin != "" {
		_ = mw.WriteField("pin", pin)
	}
	part, _ := mw.CreateFormFile("file", "ektp.jpg")
	_, _ = part.Write(imgBuf.Bytes())
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/v1/studio/controlled-link", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.AddCookie(cookie)
	req.Header.Set(middleware.CSRFHeaderName, csrf)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("create link expected 201, got %d (%s)", rec.Code, rec.Body.String())
	}

	_ = json.Unmarshal(rec.Body.Bytes(), &created)
	idx := strings.LastIndex(created.ShareURL, "/s/")
	if idx < 0 {
		t.Fatalf("unexpected share_url %q", created.ShareURL)
	}
	rawToken = created.ShareURL[idx+3:]
	return rawToken, created
}

func TestGuestMetaAntiBotAndAtomicUnlockViewLifecycle(t *testing.T) {
	env := setupSharesTestEnv(t)
	ownerCookie, ownerCSRF := loginAs(t, env.router, "owner@tandajaga.demo", "DemoOwner#2026")
	rawToken, _ := createControlledLinkForTest(t, env.router, ownerCookie, ownerCSRF, "1", "4821")

	// 1. Calling /meta multiple times never consumes quota (anti-bot gate)
	for i := 0; i < 3; i++ {
		reqMeta := httptest.NewRequest(http.MethodGet, "/api/v1/public/shares/"+rawToken+"/meta", nil)
		recMeta := httptest.NewRecorder()
		env.router.ServeHTTP(recMeta, reqMeta)
		if recMeta.Code != http.StatusOK {
			t.Fatalf("meta #%d expected 200, got %d", i, recMeta.Code)
		}
		var meta shares.ShareMetaResponse
		_ = json.Unmarshal(recMeta.Body.Bytes(), &meta)
		if meta.ViewsUsed != 0 || !meta.CanUnlock || !meta.RequiresPIN {
			t.Fatalf("unexpected meta #%d: %+v", i, meta)
		}
	}

	// 2. Unlock without human_confirmed fails 400
	reqBot := httptest.NewRequest(http.MethodPost, "/api/v1/public/shares/"+rawToken+"/unlock", bytes.NewBufferString(`{"pin":"4821","human_confirmed":false}`))
	reqBot.Header.Set("Content-Type", "application/json")
	recBot := httptest.NewRecorder()
	env.router.ServeHTTP(recBot, reqBot)
	if recBot.Code != http.StatusBadRequest {
		t.Fatalf("unconfirmed human expected 400, got %d", recBot.Code)
	}

	// 3. Wrong PIN returns 401 with remaining_attempts=2 and does NOT consume view quota
	reqWrong := httptest.NewRequest(http.MethodPost, "/api/v1/public/shares/"+rawToken+"/unlock", bytes.NewBufferString(`{"pin":"0000","human_confirmed":true}`))
	reqWrong.Header.Set("Content-Type", "application/json")
	recWrong := httptest.NewRecorder()
	env.router.ServeHTTP(recWrong, reqWrong)
	if recWrong.Code != http.StatusUnauthorized || !strings.Contains(recWrong.Body.String(), `"remaining_attempts":2`) {
		t.Fatalf("wrong PIN expected 401 remaining_attempts=2, got %d (%s)", recWrong.Code, recWrong.Body.String())
	}

	// 4. Valid PIN unlocks atomically, increments views_used=1, and issues 1x view_ticket
	reqOK := httptest.NewRequest(http.MethodPost, "/api/v1/public/shares/"+rawToken+"/unlock", bytes.NewBufferString(`{"pin":"4821","human_confirmed":true}`))
	reqOK.Header.Set("Content-Type", "application/json")
	recOK := httptest.NewRecorder()
	env.router.ServeHTTP(recOK, reqOK)
	if recOK.Code != http.StatusOK {
		t.Fatalf("valid unlock expected 200, got %d (%s)", recOK.Code, recOK.Body.String())
	}
	var unlocked shares.UnlockResponse
	_ = json.Unmarshal(recOK.Body.Bytes(), &unlocked)
	if unlocked.ViewsUsed != 1 || unlocked.RemainingViews != 0 || unlocked.ViewTicket == "" {
		t.Fatalf("unexpected unlock response: %+v", unlocked)
	}

	// 5. GET /view with valid 1x ticket returns dynamic watermarked JPEG with no-store headers
	reqView := httptest.NewRequest(http.MethodGet, unlocked.ViewURL, nil)
	recView := httptest.NewRecorder()
	env.router.ServeHTTP(recView, reqView)
	if recView.Code != http.StatusOK {
		t.Fatalf("view expected 200, got %d (%s)", recView.Code, recView.Body.String())
	}
	if ct := recView.Header().Get("Content-Type"); ct != "image/jpeg" {
		t.Fatalf("expected image/jpeg, got %q", ct)
	}
	if cc := recView.Header().Get("Cache-Control"); !strings.Contains(cc, "no-store") {
		t.Fatalf("expected Cache-Control no-store, got %q", cc)
	}
	if _, _, err := image.DecodeConfig(bytes.NewReader(recView.Body.Bytes())); err != nil {
		t.Fatalf("rendered view bytes not a valid image: %v", err)
	}

	// 6. Replaying same ticket fails 401 INVALID_TICKET
	reqReplay := httptest.NewRequest(http.MethodGet, unlocked.ViewURL, nil)
	recReplay := httptest.NewRecorder()
	env.router.ServeHTTP(recReplay, reqReplay)
	if recReplay.Code != http.StatusUnauthorized {
		t.Fatalf("replayed ticket expected 401, got %d", recReplay.Code)
	}

	// 7. Subsequent unlock after quota exhausted fails 403 LINK_EXHAUSTED
	reqExhaust := httptest.NewRequest(http.MethodPost, "/api/v1/public/shares/"+rawToken+"/unlock", bytes.NewBufferString(`{"pin":"4821","human_confirmed":true}`))
	reqExhaust.Header.Set("Content-Type", "application/json")
	recExhaust := httptest.NewRecorder()
	env.router.ServeHTTP(recExhaust, reqExhaust)
	if recExhaust.Code != http.StatusForbidden || !strings.Contains(recExhaust.Body.String(), "LINK_EXHAUSTED") {
		t.Fatalf("exhausted unlock expected 403 LINK_EXHAUSTED, got %d (%s)", recExhaust.Code, recExhaust.Body.String())
	}
}

func TestGuestPinAutoLockAfterThreeFailuresAndBlindAdminViewBlock(t *testing.T) {
	env := setupSharesTestEnv(t)
	ownerCookie, ownerCSRF := loginAs(t, env.router, "owner@tandajaga.demo", "DemoOwner#2026")
	rawToken, created := createControlledLinkForTest(t, env.router, ownerCookie, ownerCSRF, "2", "9988")

	for attempt := 1; attempt <= 3; attempt++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/public/shares/"+rawToken+"/unlock", bytes.NewBufferString(`{"pin":"1111","human_confirmed":true}`))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		env.router.ServeHTTP(rec, req)

		if attempt < 3 && rec.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d expected 401, got %d", attempt, rec.Code)
		}
		if attempt == 3 && (rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "LINK_LOCKED")) {
			t.Fatalf("attempt 3 expected 403 LINK_LOCKED, got %d (%s)", rec.Code, rec.Body.String())
		}
	}

	var auditCount int
	_ = env.pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs
		WHERE action = 'pin_auto_lock' AND target_id = $1 AND severity = 'critical'
	`, created.TrackingID).Scan(&auditCount)
	if auditCount != 1 {
		t.Fatalf("expected 1 critical pin_auto_lock audit log, got %d", auditCount)
	}

	// Blind Admin attempting /public/shares/{token}/view is blocked 403 + logged
	adminCookie, _ := loginAs(t, env.router, "admin@tandajaga.demo", "DemoAdmin#2026")
	reqAdmin := httptest.NewRequest(http.MethodGet, "/api/v1/public/shares/"+rawToken+"/view?ticket=fake", nil)
	reqAdmin.AddCookie(adminCookie)
	recAdmin := httptest.NewRecorder()
	env.router.ServeHTTP(recAdmin, reqAdmin)
	if recAdmin.Code != http.StatusForbidden {
		t.Fatalf("Blind Admin on /view expected 403, got %d", recAdmin.Code)
	}
}

func TestSharesPostgresVaultEndToEnd(t *testing.T) {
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

	broker := sse.NewBroker()
	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, false)

	// Pass nil vaultStore to exercise VAULT_STORAGE=postgres mode
	studioRepo := studio.NewRepository(pool)
	studioSvc := studio.NewService(studioRepo, nil, kek, "http://localhost:5173")
	studioHandler := studio.NewHandler(studioSvc)

	distRepo := distributions.NewRepository(pool)
	distSvc := distributions.NewService(distRepo, nil, broker, kek, "http://localhost:5173")
	distHandler := distributions.NewHandler(distSvc)

	ticketStore := shares.NewViewTicketStore(60 * time.Second)
	sharesRepo := shares.NewRepository(pool)
	sharesSvc := shares.NewService(sharesRepo, nil, ticketStore, broker, kek)
	sharesHandler := shares.NewHandler(sharesSvc, authRepo, authRepo)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:                   pool,
		AuthHandler:          authHandler,
		StudioHandler:        studioHandler,
		DistributionsHandler: distHandler,
		SharesHandler:        sharesHandler,
		SessionStore:         authRepo,
		Auditor:              authRepo,
	})

	ownerCookie, ownerCSRF := loginAs(t, router, "owner@tandajaga.demo", "DemoOwner#2026")
	rawToken, created := createControlledLinkForTest(t, router, ownerCookie, ownerCSRF, "2", "1234")

	// Verify encrypted_blob is stored in Postgres with db:// path
	var blobPath string
	var blobLen int
	err := pool.QueryRow(ctx, `
		SELECT dv.encrypted_blob_path, octet_length(dv.encrypted_blob)
		FROM document_vaults dv
		JOIN distributions d ON d.document_id = dv.document_id
		WHERE d.id = $1
	`, created.DistributionID).Scan(&blobPath, &blobLen)
	if err != nil {
		t.Fatalf("query postgres vault row: %v", err)
	}
	if !strings.HasPrefix(blobPath, "db://") || blobLen == 0 {
		t.Fatalf("expected db:// path with non-empty encrypted_blob, got path=%q len=%d", blobPath, blobLen)
	}

	// Unlock and render protected JPEG directly from Postgres vault
	reqUnlock := httptest.NewRequest(http.MethodPost, "/api/v1/public/shares/"+rawToken+"/unlock", bytes.NewBufferString(`{"pin":"1234","human_confirmed":true}`))
	reqUnlock.Header.Set("Content-Type", "application/json")
	recUnlock := httptest.NewRecorder()
	router.ServeHTTP(recUnlock, reqUnlock)
	if recUnlock.Code != http.StatusOK {
		t.Fatalf("unlock expected 200, got %d (%s)", recUnlock.Code, recUnlock.Body.String())
	}
	var unlocked shares.UnlockResponse
	if err := json.Unmarshal(recUnlock.Body.Bytes(), &unlocked); err != nil {
		t.Fatalf("unmarshal unlock: %v", err)
	}

	reqView := httptest.NewRequest(http.MethodGet, unlocked.ViewURL, nil)
	recView := httptest.NewRecorder()
	router.ServeHTTP(recView, reqView)
	if recView.Code != http.StatusOK {
		t.Fatalf("view expected 200, got %d (%s)", recView.Code, recView.Body.String())
	}
	if _, _, err := image.DecodeConfig(bytes.NewReader(recView.Body.Bytes())); err != nil {
		t.Fatalf("rendered view bytes not valid image: %v", err)
	}

	// Revoke link and verify document_vaults row is purged
	reqRevoke := httptest.NewRequest(http.MethodPost, "/api/v1/distributions/"+created.DistributionID+"/revoke", nil)
	reqRevoke.AddCookie(ownerCookie)
	reqRevoke.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recRevoke := httptest.NewRecorder()
	router.ServeHTTP(recRevoke, reqRevoke)
	if recRevoke.Code != http.StatusOK {
		t.Fatalf("revoke expected 200, got %d (%s)", recRevoke.Code, recRevoke.Body.String())
	}

	var remainingVaultRows int
	_ = pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM document_vaults dv
		JOIN distributions d ON d.document_id = dv.document_id
		WHERE d.id = $1
	`, created.DistributionID).Scan(&remainingVaultRows)
	if remainingVaultRows != 0 {
		t.Fatalf("expected 0 vault rows after revoke, got %d", remainingVaultRows)
	}
}

