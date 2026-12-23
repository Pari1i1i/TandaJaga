package httpapi_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	_ "github.com/stellaray/tandajaga/backend/docs"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
)

type stubPinger struct {
	err error
}

func (s stubPinger) Ping(_ context.Context) error {
	return s.err
}

func TestHealthEndpointReturnsOKWhenDatabaseUp(t *testing.T) {
	r := httpapi.NewRouter(httpapi.Dependencies{
		DB:             stubPinger{err: nil},
		FrontendOrigin: "http://localhost:5173",
	})

	req := httptest.NewRequest(http.MethodGet, "/api/v1/health", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d (%s)", rec.Code, rec.Body.String())
	}

	var body httpapi.HealthResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	if body.Status != "ok" || body.Database != "up" || body.Service != "tandajaga-api" {
		t.Fatalf("unexpected health body: %+v", body)
	}
}

func TestHealthEndpointReturns503WhenDatabaseDown(t *testing.T) {
	r := httpapi.NewRouter(httpapi.Dependencies{
		DB:             stubPinger{err: errors.New("connection refused")},
		FrontendOrigin: "http://localhost:5173",
	})

	req := httptest.NewRequest(http.MethodGet, "/api/v1/health", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", rec.Code)
	}
}

func TestWritePaginatedComputesTotalPagesAccurately(t *testing.T) {
	rec := httptest.NewRecorder()
	httpapi.WritePaginated(rec, http.StatusOK, []string{"item-1", "item-2"}, 2, 5, 14)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var payload struct {
		Data []string               `json:"data"`
		Meta httpapi.PaginationMeta `json:"meta"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil {
		t.Fatalf("unmarshal paginated response: %v", err)
	}
	if payload.Meta.Page != 2 || payload.Meta.Limit != 5 || payload.Meta.Total != 14 || payload.Meta.TotalPages != 3 {
		t.Fatalf("unexpected pagination meta: %+v", payload.Meta)
	}
}

func TestSwaggerUIAndSpecAreServedWithSecurityDefinitions(t *testing.T) {
	r := httpapi.NewRouter(httpapi.Dependencies{
		DB:             stubPinger{err: nil},
		FrontendOrigin: "http://localhost:5173",
	})

	uiReq := httptest.NewRequest(http.MethodGet, "/swagger/index.html", nil)
	uiRec := httptest.NewRecorder()
	r.ServeHTTP(uiRec, uiReq)
	if uiRec.Code != http.StatusOK {
		t.Fatalf("expected /swagger/index.html 200, got %d", uiRec.Code)
	}

	docReq := httptest.NewRequest(http.MethodGet, "/swagger/doc.json", nil)
	docRec := httptest.NewRecorder()
	r.ServeHTTP(docRec, docReq)
	if docRec.Code != http.StatusOK {
		t.Fatalf("expected /swagger/doc.json 200, got %d", docRec.Code)
	}

	raw := docRec.Body.String()
	for _, mustContain := range []string{
		`"/health"`,
		`"/auth/register"`,
		`"/auth/login"`,
		`"/auth/logout"`,
		`"/auth/me"`,
		`"CookieAuth"`,
		`"CSRFToken"`,
		`"X-CSRF-Token"`,
	} {
		if !strings.Contains(raw, mustContain) {
			t.Fatalf("expected swagger doc.json to contain %s, got: %s", mustContain, raw)
		}
	}
}
