package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/stellaray/tandajaga/backend/docs"
	"github.com/stellaray/tandajaga/backend/internal/config"
	"github.com/stellaray/tandajaga/backend/internal/database"
	"github.com/stellaray/tandajaga/backend/internal/httpapi"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/modules/admin"
	"github.com/stellaray/tandajaga/backend/internal/modules/auth"
	"github.com/stellaray/tandajaga/backend/internal/modules/distributions"
	"github.com/stellaray/tandajaga/backend/internal/modules/shares"
	"github.com/stellaray/tandajaga/backend/internal/modules/studio"
	"github.com/stellaray/tandajaga/backend/internal/modules/tracer"
	"github.com/stellaray/tandajaga/backend/internal/sse"
	"github.com/stellaray/tandajaga/backend/internal/vault"
)

// @title TandaJaga API
// @version 1.0
// @description REST API proteksi dokumen identitas TandaJaga (Dual-Mode, Zero-Retention, Blind Admin, Leak Tracer).
// @BasePath /api/v1
// @securityDefinitions.apikey CookieAuth
// @in header
// @name Cookie
// @description Session cookie HttpOnly (contoh: tandajaga_session=<token>)
// @securityDefinitions.apikey CSRFToken
// @in header
// @name X-CSRF-Token
// @description CSRF token pendamping sesi aktif untuk metode POST, PATCH, dan DELETE
func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatalf("load config: %v", err)
	}

	startupCtx, cancelStartup := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancelStartup()

	pool, err := database.Connect(startupCtx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("connect database: %v", err)
	}
	defer pool.Close()

	if err := database.RunMigrations(startupCtx, pool); err != nil {
		log.Fatalf("run migrations: %v", err)
	}
	if err := database.EnsureBootstrapAdmin(startupCtx, pool, cfg.AdminEmail, cfg.AdminPassword); err != nil {
		log.Fatalf("ensure bootstrap admin: %v", err)
	}
	if cfg.SeedDemo {
		if err := database.SeedDemoData(startupCtx, pool, cfg.MasterKEK); err != nil {
			log.Fatalf("seed demo data: %v", err)
		}
	}

	var vaultStore *vault.Store
	if cfg.VaultStorage == "local" {
		if err := os.MkdirAll(cfg.VaultDir, 0o700); err != nil {
			log.Fatalf("create vault dir: %v", err)
		}
		vaultStore, err = vault.NewStore(cfg.VaultDir)
		if err != nil {
			log.Fatalf("init vault store: %v", err)
		}
	} else {
		log.Printf("Vault storage mode: postgres (encrypted BYTEA)")
	}

	authRepo := auth.NewRepository(pool)
	authSvc := auth.NewService(authRepo)
	authHandler := auth.NewHandler(authSvc, cfg.CookieSecure)
	authLimiter := middleware.NewRateLimiter(20, time.Minute)

	sseBroker := sse.NewBroker()
	sseHandler := sse.NewHandler(sseBroker, 25*time.Second)

	studioRepo := studio.NewRepository(pool)
	studioSvc := studio.NewService(studioRepo, vaultStore, cfg.MasterKEK, cfg.PublicBaseURL)
	studioSvc.SetEventBroker(sseBroker)
	studioHandler := studio.NewHandler(studioSvc)

	distRepo := distributions.NewRepository(pool)
	distSvc := distributions.NewService(distRepo, vaultStore, sseBroker, cfg.MasterKEK, cfg.PublicBaseURL)
	distHandler := distributions.NewHandler(distSvc)

	ticketStore := shares.NewViewTicketStore(60 * time.Second)
	sharesRepo := shares.NewRepository(pool)
	sharesSvc := shares.NewService(sharesRepo, vaultStore, ticketStore, sseBroker, cfg.MasterKEK)
	sharesHandler := shares.NewHandler(sharesSvc, authRepo, authRepo)
	publicLimiter := middleware.NewRateLimiter(30, time.Minute)

	tracerRepo := tracer.NewRepository(pool, distRepo)
	tracerSvc := tracer.NewService(tracerRepo)
	tracerHandler := tracer.NewHandler(tracerSvc)

	adminRepo := admin.NewRepository(pool)
	adminSvc := admin.NewService(adminRepo)
	adminHandler := admin.NewHandler(adminSvc)

	router := httpapi.NewRouter(httpapi.Dependencies{
		DB:                   pool,
		FrontendOrigin:       cfg.FrontendOrigin,
		AuthHandler:          authHandler,
		StudioHandler:        studioHandler,
		DistributionsHandler: distHandler,
		SharesHandler:        sharesHandler,
		TracerHandler:        tracerHandler,
		AdminHandler:         adminHandler,
		SSEHandler:           sseHandler,
		SessionStore:         authRepo,
		Auditor:              authRepo,
		AuthRateLimit:        authLimiter,
		PublicRateLimit:      publicLimiter,
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("TandaJaga API listening on http://localhost:%s (Swagger: http://localhost:%s/swagger/index.html)", cfg.Port, cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-sigCh:
		log.Printf("received signal %s, shutting down...", sig)
	case err := <-errCh:
		log.Fatalf("server error: %v", err)
	}

	shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancelShutdown()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
}
