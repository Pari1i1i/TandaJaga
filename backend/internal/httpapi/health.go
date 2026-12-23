package httpapi

import (
	"context"
	"net/http"
	"time"
)

type DBPinger interface {
	Ping(ctx context.Context) error
}

type HealthResponse struct {
	Status   string `json:"status" example:"ok"`
	Database string `json:"database" example:"up"`
	Service  string `json:"service" example:"tandajaga-api"`
}

// handleHealth godoc
// @Summary Cek status server dan database
// @Description Memeriksa kesiapan layanan API TandaJaga dan konektivitas PostgreSQL.
// @Tags Health
// @Produce json
// @Success 200 {object} HealthResponse
// @Failure 503 {object} HealthResponse
// @Router /health [get]
func handleHealth(db DBPinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		if db == nil || db.Ping(ctx) != nil {
			WriteJSON(w, http.StatusServiceUnavailable, HealthResponse{
				Status:   "degraded",
				Database: "down",
				Service:  "tandajaga-api",
			})
			return
		}

		WriteJSON(w, http.StatusOK, HealthResponse{
			Status:   "ok",
			Database: "up",
			Service:  "tandajaga-api",
		})
	}
}
