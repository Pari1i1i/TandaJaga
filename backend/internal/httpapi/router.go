package httpapi

import (
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/admin"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
	"github.com/stellaray/tandajaga/backend/internal/modules/shares"
	"github.com/stellaray/tandajaga/backend/internal/modules/studio"
	"github.com/stellaray/tandajaga/backend/internal/modules/tracer"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	httpSwagger "github.com/swaggo/http-swagger/v2"
)

type Dependencies struct {
	DB                   DBPinger
	FrontendOrigin       string
	AuthHandler          *auth.Handler
	StudioHandler        *studio.Handler
	DistributionsHandler *distributions.Handler
	SharesHandler        *shares.Handler
	TracerHandler        *tracer.Handler
	AdminHandler         *admin.Handler
	SSEHandler           *sse.Handler
	SessionStore         middleware.SessionLookup
	Auditor              middleware.AuditWriter
	AuthRateLimit        *middleware.RateLimiter
	PublicRateLimit      *middleware.RateLimiter
}

func NewRouter(deps Dependencies) http.Handler {
	r := chi.NewRouter()

	r.Use(chiMiddleware.RequestID)
	r.Use(chiMiddleware.RealIP)
	r.Use(chiMiddleware.Recoverer)

	var allowedOrigins []string
	for _, part := range strings.Split(deps.FrontendOrigin, ",") {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			allowedOrigins = append(allowedOrigins, trimmed)
		}
	}
	if len(allowedOrigins) == 0 {
		allowedOrigins = []string{"http://localhost:5173"}
	}
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Content-Type", "X-CSRF-Token"},
		ExposedHeaders:   []string{"X-Tracking-Id", "X-File-Sha256", "Content-Disposition"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Get("/swagger/*", httpSwagger.Handler(
		httpSwagger.URL("/swagger/doc.json"),
	))

	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/health", handleHealth(deps.DB))

		if deps.AuthHandler != nil {
			api.Route("/auth", func(ar chi.Router) {
				ar.Group(func(pub chi.Router) {
					if deps.AuthRateLimit != nil {
						pub.Use(deps.AuthRateLimit.Middleware)
					}
					pub.Post("/register", deps.AuthHandler.HandleRegister)
					pub.Post("/login", deps.AuthHandler.HandleLogin)
				})

				if deps.SessionStore != nil {
					ar.Group(func(prot chi.Router) {
						prot.Use(middleware.RequireAuth(deps.SessionStore))
						prot.Get("/me", deps.AuthHandler.HandleMe)
						prot.Post("/logout", deps.AuthHandler.HandleLogout)
					})
				}
			})
		}

		if deps.StudioHandler != nil && deps.SessionStore != nil {
			api.Route("/studio", func(sr chi.Router) {
				sr.Use(middleware.RequireAuth(deps.SessionStore))
				sr.Use(middleware.RequireRole("owner", deps.Auditor))
				sr.Post("/inspect", deps.StudioHandler.HandleInspect)
				sr.Post("/export", deps.StudioHandler.HandleExport)
				sr.Post("/controlled-link", deps.StudioHandler.HandleControlledLink)
			})
		}

		if deps.DistributionsHandler != nil && deps.SessionStore != nil {
			api.Route("/distributions", func(dr chi.Router) {
				dr.Use(middleware.RequireAuth(deps.SessionStore))
				dr.Use(middleware.RequireRole("owner", deps.Auditor))
				dr.Get("/", deps.DistributionsHandler.HandleList)
				dr.Get("/{id}", deps.DistributionsHandler.HandleDetail)
				dr.Post("/{id}/revoke", deps.DistributionsHandler.HandleRevoke)
			})
		}

		if deps.SSEHandler != nil && deps.SessionStore != nil {
			api.Route("/events", func(er chi.Router) {
				er.Use(middleware.RequireAuth(deps.SessionStore))
				er.Use(middleware.RequireRole("owner", deps.Auditor))
				er.Get("/stream", deps.SSEHandler.HandleStream)
			})
		}

		if deps.TracerHandler != nil && deps.SessionStore != nil {
			api.Route("/leak-tracer", func(tr chi.Router) {
				tr.Use(middleware.RequireAuth(deps.SessionStore))
				tr.Use(middleware.RequireRole("owner", deps.Auditor))
				tr.Post("/search", deps.TracerHandler.HandleSearch)
			})
		}

		if deps.SharesHandler != nil {
			api.Route("/public/shares/{token}", func(pr chi.Router) {
				pr.Get("/meta", deps.SharesHandler.HandleMeta)
				pr.Group(func(ur chi.Router) {
					if deps.PublicRateLimit != nil {
						ur.Use(deps.PublicRateLimit.Middleware)
					}
					ur.Post("/unlock", deps.SharesHandler.HandleUnlock)
				})
				pr.Get("/view", deps.SharesHandler.HandleView)
			})
		}

		if deps.AdminHandler != nil && deps.SessionStore != nil {
			api.Route("/admin", func(ar chi.Router) {
				ar.Use(middleware.RequireAuth(deps.SessionStore))
				ar.Use(middleware.RequireRole("security_admin", deps.Auditor))
				ar.Get("/stats", deps.AdminHandler.HandleStats)
				ar.Get("/users", deps.AdminHandler.HandleListUsers)
				ar.Patch("/users/{id}/status", deps.AdminHandler.HandleUpdateUserStatus)
				ar.Get("/audit-logs", deps.AdminHandler.HandleListAuditLogs)
			})
		}
	})

	return r
}
