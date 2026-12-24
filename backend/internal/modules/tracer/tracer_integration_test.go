package tracer_test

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
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
	"github.com/stellaray/tandajaga/backend/internal/modules/studio"
	"github.com/stellaray/tandajaga/backend/internal/modules/tracer"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

func setupTracerTestEnv(t *testing.T) (*pgxpool.Pool, http.Handler) {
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

	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, false)

	studioRepo := studio.NewRepository(pool)
	studioSvc := studio.NewService(studioRepo, vaultStore, kek, "http://localhost:5173")
	studioHandler := studio.NewHandler(studioSvc)

	distRepo := distributions.NewRepository(pool)
	tracerRepo := tracer.NewRepository(pool, distRepo)
	tracerSvc := tracer.NewService(tracerRepo)
	tracerHandler := tracer.NewHandler(tracerSvc)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:            pool,
		AuthHandler:   authHandler,
		StudioHandler: studioHandler,
		TracerHandler: tracerHandler,
		SessionStore:  authRepo,
		Auditor:       authRepo,
	})
	return pool, router
}

func loginAs(t *testing.T, router http.Handler, email, password string) (*http.Cookie, string) {
	t.Helper()
	payload, _ := json.Marshal(map[string]string{"email": email, "password": password})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("login %s failed (%d)", email, rec.Code)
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

func TestLeakTracerByTrackingIDAndSHA256AndOwnerIsolation(t *testing.T) {
	pool, router := setupTracerTestEnv(t)
	ownerCookie, ownerCSRF := loginAs(t, router, "owner@tandajaga.demo", "DemoOwner#2026")

	// 1. Create a Protected Export JPEG so we have exact file bytes + Tracking ID + SHA-256
	img := image.NewRGBA(image.Rect(0, 0, 400, 260))
	for y := 0; y < 260; y++ {
		for x := 0; x < 400; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 220, G: 235, B: 250, A: 255})
		}
	}
	var rawBuf bytes.Buffer
	_ = jpeg.Encode(&rawBuf, img, &jpeg.Options{Quality: 85})

	var expBody bytes.Buffer
	mw := multipart.NewWriter(&expBody)
	_ = mw.WriteField("recipient_name", "Vendor Event XYZ")
	_ = mw.WriteField("purpose", "Verifikasi Panitia")
	_ = mw.WriteField("output_format", "image_jpeg")
	part, _ := mw.CreateFormFile("files", "ektp.jpg")
	_, _ = part.Write(rawBuf.Bytes())
	_ = mw.Close()

	reqExp := httptest.NewRequest(http.MethodPost, "/api/v1/studio/export", &expBody)
	reqExp.Header.Set("Content-Type", mw.FormDataContentType())
	reqExp.AddCookie(ownerCookie)
	reqExp.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recExp := httptest.NewRecorder()
	router.ServeHTTP(recExp, reqExp)
	if recExp.Code != http.StatusOK {
		t.Fatalf("export expected 200, got %d", recExp.Code)
	}

	trackingID := recExp.Header().Get("X-Tracking-Id")
	sha256Hash := recExp.Header().Get("X-File-Sha256")
	exportedBytes := recExp.Body.Bytes()

	// 2. Search by Tracking ID (JSON)
	reqByID := httptest.NewRequest(http.MethodPost, "/api/v1/leak-tracer/search", bytes.NewBufferString(`{"tracking_id":"`+trackingID+`"}`))
	reqByID.Header.Set("Content-Type", "application/json")
	reqByID.AddCookie(ownerCookie)
	reqByID.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recByID := httptest.NewRecorder()
	router.ServeHTTP(recByID, reqByID)
	if recByID.Code != http.StatusOK {
		t.Fatalf("search by ID expected 200, got %d (%s)", recByID.Code, recByID.Body.String())
	}
	var resID tracer.SearchResponse
	_ = json.Unmarshal(recByID.Body.Bytes(), &resID)
	if !resID.Matched || resID.MatchMethod != "tracking_id" || resID.Result == nil || resID.Result.RecipientName != "Vendor Event XYZ" {
		t.Fatalf("unexpected tracking_id match: %+v", resID)
	}

	// 3. Search by leaked file upload (SHA-256 in RAM)
	var fileBody bytes.Buffer
	fw := multipart.NewWriter(&fileBody)
	fpart, _ := fw.CreateFormFile("file", "bocor.jpg")
	_, _ = fpart.Write(exportedBytes)
	_ = fw.Close()

	reqByFile := httptest.NewRequest(http.MethodPost, "/api/v1/leak-tracer/search", &fileBody)
	reqByFile.Header.Set("Content-Type", fw.FormDataContentType())
	reqByFile.AddCookie(ownerCookie)
	reqByFile.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recByFile := httptest.NewRecorder()
	router.ServeHTTP(recByFile, reqByFile)
	if recByFile.Code != http.StatusOK {
		t.Fatalf("search by file expected 200, got %d", recByFile.Code)
	}
	var resFile tracer.SearchResponse
	_ = json.Unmarshal(recByFile.Body.Bytes(), &resFile)
	if !resFile.Matched || resFile.MatchMethod != "sha256" || resFile.ComputedSHA256 != sha256Hash || resFile.Result == nil {
		t.Fatalf("unexpected sha256 match: %+v", resFile)
	}

	// 4. Cross-owner isolation: Dina cannot trace Fachri's Tracking ID
	dinaCookie, dinaCSRF := loginAs(t, router, "dina@mail.id", "DemoOwner#2026")
	reqCross := httptest.NewRequest(http.MethodPost, "/api/v1/leak-tracer/search", bytes.NewBufferString(`{"tracking_id":"`+trackingID+`"}`))
	reqCross.Header.Set("Content-Type", "application/json")
	reqCross.AddCookie(dinaCookie)
	reqCross.Header.Set(middleware.CSRFHeaderName, dinaCSRF)
	recCross := httptest.NewRecorder()
	router.ServeHTTP(recCross, reqCross)
	var resCross tracer.SearchResponse
	_ = json.Unmarshal(recCross.Body.Bytes(), &resCross)
	if resCross.Matched || resCross.Result != nil {
		t.Fatalf("cross-owner trace must not match, got %+v", resCross)
	}

	// 5. Blind Admin blocked 403 + logged
	adminCookie, adminCSRF := loginAs(t, router, "admin@tandajaga.demo", "DemoAdmin#2026")
	reqAdmin := httptest.NewRequest(http.MethodPost, "/api/v1/leak-tracer/search", bytes.NewBufferString(`{"tracking_id":"`+trackingID+`"}`))
	reqAdmin.Header.Set("Content-Type", "application/json")
	reqAdmin.AddCookie(adminCookie)
	reqAdmin.Header.Set(middleware.CSRFHeaderName, adminCSRF)
	recAdmin := httptest.NewRecorder()
	router.ServeHTTP(recAdmin, reqAdmin)
	if recAdmin.Code != http.StatusForbidden {
		t.Fatalf("Blind Admin on leak-tracer expected 403, got %d", recAdmin.Code)
	}

	var blockedCount int
	_ = pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs
		WHERE action = 'admin_doc_access_blocked' AND target_id = '/api/v1/leak-tracer/search'
	`).Scan(&blockedCount)
	if blockedCount != 1 {
		t.Fatalf("expected 1 blocked audit log for Blind Admin on leak-tracer, got %d", blockedCount)
	}
}

