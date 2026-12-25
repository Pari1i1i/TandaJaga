package studio_test

import (
	"bytes"
	"context"
	"encoding/binary"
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
	"github.com/rwcarlsen/goexif/exif"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
	"github.com/stellaray/tandajaga/backend/internal/media"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
	"github.com/stellaray/tandajaga/backend/internal/modules/studio"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

type studioTestEnv struct {
	pool     *pgxpool.Pool
	router   http.Handler
	vaultDir string
	kek      []byte
}

func setupStudioTestEnv(t *testing.T) studioTestEnv {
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

	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, false)

	studioRepo := studio.NewRepository(pool)
	studioSvc := studio.NewService(studioRepo, vaultStore, kek, "http://localhost:5173")
	studioHandler := studio.NewHandler(studioSvc)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:            pool,
		AuthHandler:   authHandler,
		StudioHandler: studioHandler,
		SessionStore:  authRepo,
		Auditor:       authRepo,
	})

	return studioTestEnv{
		pool:     pool,
		router:   router,
		vaultDir: vaultDir,
		kek:      kek,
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

func makeTestJPEGWithExif(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetRGBA(x, y, color.RGBA{R: 215, G: 230, B: 248, A: 255})
		}
	}
	var rawBuf bytes.Buffer
	if err := jpeg.Encode(&rawBuf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	raw := rawBuf.Bytes()

	makeVal := append([]byte("PixelSim"), 0x00)
	var tiff bytes.Buffer
	tiff.Write([]byte{'I', 'I'})
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(42))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(8))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(1))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(0x010F))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(2))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(len(makeVal)))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(26))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(0))
	tiff.Write(makeVal)

	exifPayload := append([]byte("Exif\x00\x00"), tiff.Bytes()...)
	var out bytes.Buffer
	out.Write(raw[:2])
	out.Write([]byte{0xFF, 0xE1})
	_ = binary.Write(&out, binary.BigEndian, uint16(len(exifPayload)+2))
	out.Write(exifPayload)
	out.Write(raw[2:])
	return out.Bytes()
}

func buildMultipartReq(t *testing.T, method, target string, fields map[string]string, fileField string, files map[string][]byte) *http.Request {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)

	for k, v := range fields {
		if err := mw.WriteField(k, v); err != nil {
			t.Fatalf("write field %s: %v", k, err)
		}
	}
	for name, content := range files {
		part, err := mw.CreateFormFile(fileField, name)
		if err != nil {
			t.Fatalf("create form file %s: %v", name, err)
		}
		if _, err := part.Write(content); err != nil {
			t.Fatalf("write file %s: %v", name, err)
		}
	}
	if err := mw.Close(); err != nil {
		t.Fatalf("close multipart: %v", err)
	}

	req := httptest.NewRequest(method, target, &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	return req
}

func TestStudioInspectAndZeroRetentionExports(t *testing.T) {
	env := setupStudioTestEnv(t)
	ownerCookie, ownerCSRF := loginAs(t, env.router, "owner@tandajaga.demo", "DemoOwner#2026")
	sampleJPEG := makeTestJPEGWithExif(t, 800, 500)

	// 1. Inspect EXIF without persisting anything
	reqInspect := buildMultipartReq(t, http.MethodPost, "/api/v1/studio/inspect", nil, "file", map[string][]byte{
		"ektp.jpg": sampleJPEG,
	})
	reqInspect.AddCookie(ownerCookie)
	reqInspect.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recInspect := httptest.NewRecorder()
	env.router.ServeHTTP(recInspect, reqInspect)
	if recInspect.Code != http.StatusOK {
		t.Fatalf("inspect expected 200, got %d (%s)", recInspect.Code, recInspect.Body.String())
	}
	var inspectRes media.InspectResult
	if err := json.Unmarshal(recInspect.Body.Bytes(), &inspectRes); err != nil {
		t.Fatalf("unmarshal inspect: %v", err)
	}
	if !inspectRes.HasExif || inspectRes.Width != 800 || inspectRes.Height != 500 {
		t.Fatalf("unexpected inspect result: %+v", inspectRes)
	}

	// 2. Protected Export single JPEG (Zero-Retention)
	reqExp := buildMultipartReq(t, http.MethodPost, "/api/v1/studio/export", map[string]string{
		"recipient_name": "Panitia Beasiswa LPDP",
		"purpose":        "Verifikasi Identitas",
		"context_mode":   "formal",
		"output_format":  "image_jpeg",
		"redactions":     `[{"field_label":"Tanda Tangan","x":0.7,"y":0.7,"w":0.2,"h":0.2,"style":"solid"}]`,
	}, "files", map[string][]byte{"ektp.jpg": sampleJPEG})
	reqExp.AddCookie(ownerCookie)
	reqExp.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recExp := httptest.NewRecorder()
	env.router.ServeHTTP(recExp, reqExp)

	if recExp.Code != http.StatusOK {
		t.Fatalf("export jpeg expected 200, got %d (%s)", recExp.Code, recExp.Body.String())
	}
	trackingID := recExp.Header().Get("X-Tracking-Id")
	shaHeader := recExp.Header().Get("X-File-Sha256")
	if trackingID == "" || shaHeader != crypto.SHA256Hex(recExp.Body.Bytes()) {
		t.Fatalf("export headers mismatch: tracking=%q sha=%q", trackingID, shaHeader)
	}
	if _, err := exif.Decode(bytes.NewReader(recExp.Body.Bytes())); err == nil {
		t.Fatal("exported JPEG still contained EXIF metadata")
	}

	// Zero-Retention: vault dir must remain empty
	entries, _ := os.ReadDir(env.vaultDir)
	if len(entries) != 0 {
		t.Fatalf("zero-retention export must not write files to vault, found %d", len(entries))
	}

	// 3. Protected Export 2-file merged PDF with independent per-file redactions
	reqPDF := buildMultipartReq(t, http.MethodPost, "/api/v1/studio/export", map[string]string{
		"recipient_name": "HRD PT Maju",
		"purpose":        "Lamaran Kerja",
		"output_format":  "pdf_merged",
		"redactions":     `[{"field_label":"Sensor Doc 1","x":0.1,"y":0.1,"w":0.2,"h":0.2,"style":"solid","file_index":0},{"field_label":"Sensor Doc 2","x":0.5,"y":0.5,"w":0.2,"h":0.2,"style":"pixelate","file_index":1}]`,
	}, "files", map[string][]byte{
		"ektp.jpg": sampleJPEG,
		"npwp.jpg": sampleJPEG,
	})
	reqPDF.AddCookie(ownerCookie)
	reqPDF.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recPDF := httptest.NewRecorder()
	env.router.ServeHTTP(recPDF, reqPDF)

	if recPDF.Code != http.StatusOK {
		t.Fatalf("export merged pdf expected 200, got %d (%s)", recPDF.Code, recPDF.Body.String())
	}
	if !bytes.HasPrefix(recPDF.Body.Bytes(), []byte("%PDF-")) {
		t.Fatal("expected merged PDF output starting with %PDF-")
	}
	pdfTrackingID := recPDF.Header().Get("X-Tracking-Id")
	var pdfRedactionCount int
	_ = env.pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM distribution_redactions dr
		JOIN distributions d ON d.id = dr.distribution_id
		WHERE d.tracking_id = $1
	`, pdfTrackingID).Scan(&pdfRedactionCount)
	if pdfRedactionCount != 2 {
		t.Fatalf("expected 2 persisted redactions for 2-file merged PDF, got %d", pdfRedactionCount)
	}
}

func TestStudioControlledLinkEncryptionAndBlindAdminIsolation(t *testing.T) {
	env := setupStudioTestEnv(t)
	ownerCookie, ownerCSRF := loginAs(t, env.router, "owner@tandajaga.demo", "DemoOwner#2026")
	sampleJPEG := makeTestJPEGWithExif(t, 800, 500)

	// 1. Create Controlled Link with PIN & redaction
	reqLink := buildMultipartReq(t, http.MethodPost, "/api/v1/studio/controlled-link", map[string]string{
		"recipient_name":   "Pengelola Kos Anggrek",
		"purpose":          "Pendaftaran Kos",
		"context_mode":     "full_protection",
		"max_views":        "3",
		"expires_in_hours": "48",
		"pin":              "482190",
		"redactions":       `[{"field_label":"Alamat","x":0.1,"y":0.4,"w":0.35,"h":0.15,"style":"pixelate"}]`,
	}, "file", map[string][]byte{"ektp.jpg": sampleJPEG})
	reqLink.AddCookie(ownerCookie)
	reqLink.Header.Set(middleware.CSRFHeaderName, ownerCSRF)
	recLink := httptest.NewRecorder()
	env.router.ServeHTTP(recLink, reqLink)

	if recLink.Code != http.StatusCreated {
		t.Fatalf("controlled-link expected 201, got %d (%s)", recLink.Code, recLink.Body.String())
	}

	var linkResp studio.ControlledLinkResponse
	if err := json.Unmarshal(recLink.Body.Bytes(), &linkResp); err != nil {
		t.Fatalf("unmarshal controlled-link: %v", err)
	}
	if !linkResp.RequiresPIN || linkResp.MaxViews != 3 || !strings.Contains(linkResp.ShareURL, "/s/") || !strings.HasPrefix(linkResp.QRCodeDataURL, "data:image/png;base64,") {
		t.Fatalf("unexpected controlled-link response: %+v", linkResp)
	}

	// Verify encrypted vault blob exists and decrypts cleanly to valid JPEG
	var blobPath string
	var wrappedDEK, dekNonce, contentNonce []byte
	err := env.pool.QueryRow(context.Background(), `
		SELECT dv.encrypted_blob_path, dv.wrapped_dek, dv.dek_nonce, dv.content_nonce
		FROM document_vaults dv
		JOIN distributions d ON d.document_id = dv.document_id
		WHERE d.id = $1
	`, linkResp.DistributionID).Scan(&blobPath, &wrappedDEK, &dekNonce, &contentNonce)
	if err != nil {
		t.Fatalf("query document_vaults: %v", err)
	}

	vaultStore, _ := vault.NewStore(env.vaultDir)
	ciphertext, err := vaultStore.ReadCiphertext(blobPath)
	if err != nil {
		t.Fatalf("read vault ciphertext: %v", err)
	}
	decrypted, err := crypto.DecryptEnvelope(env.kek, wrappedDEK, dekNonce, contentNonce, ciphertext)
	if err != nil {
		t.Fatalf("DecryptEnvelope vault blob: %v", err)
	}
	if _, _, err := image.DecodeConfig(bytes.NewReader(decrypted)); err != nil {
		t.Fatalf("decrypted vault blob is not a valid image: %v", err)
	}

	// 2. Blind Admin is blocked (403) on /studio/* and logged in security_audit_logs
	adminCookie, adminCSRF := loginAs(t, env.router, "admin@tandajaga.demo", "DemoAdmin#2026")
	reqAdmin := buildMultipartReq(t, http.MethodPost, "/api/v1/studio/inspect", nil, "file", map[string][]byte{
		"ektp.jpg": sampleJPEG,
	})
	reqAdmin.AddCookie(adminCookie)
	reqAdmin.Header.Set(middleware.CSRFHeaderName, adminCSRF)
	recAdmin := httptest.NewRecorder()
	env.router.ServeHTTP(recAdmin, reqAdmin)
	if recAdmin.Code != http.StatusForbidden {
		t.Fatalf("Blind Admin on /studio/inspect expected 403, got %d", recAdmin.Code)
	}

	var blockedCount int
	_ = env.pool.QueryRow(context.Background(), `
		SELECT COUNT(*) FROM security_audit_logs
		WHERE action = 'admin_doc_access_blocked' AND target_id = '/api/v1/studio/inspect' AND severity = 'blocked'
	`).Scan(&blockedCount)
	if blockedCount != 1 {
		t.Fatalf("expected 1 blocked audit log for Blind Admin on /studio/inspect, got %d", blockedCount)
	}
}

