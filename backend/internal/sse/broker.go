package sse

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

type Event struct {
	ID             string    `json:"id"`
	EventType      string    `json:"event_type"`
	DistributionID string    `json:"distribution_id"`
	TrackingID     string    `json:"tracking_id"`
	RecipientName  string    `json:"recipient_name"`
	DeviceLabel    string    `json:"device_label"`
	Message        string    `json:"message"`
	CreatedAt      time.Time `json:"created_at"`
}

type Broker struct {
	mu   sync.RWMutex
	subs map[uuid.UUID]map[chan Event]struct{}
}

func NewBroker() *Broker {
	return &Broker{
		subs: make(map[uuid.UUID]map[chan Event]struct{}),
	}
}

func (b *Broker) Subscribe(ownerID uuid.UUID) (<-chan Event, func()) {
	ch := make(chan Event, 16)

	b.mu.Lock()
	if b.subs[ownerID] == nil {
		b.subs[ownerID] = make(map[chan Event]struct{})
	}
	b.subs[ownerID][ch] = struct{}{}
	b.mu.Unlock()

	var once sync.Once
	unsub := func() {
		once.Do(func() {
			b.mu.Lock()
			if set, ok := b.subs[ownerID]; ok {
				delete(set, ch)
				if len(set) == 0 {
					delete(b.subs, ownerID)
				}
			}
			b.mu.Unlock()
			close(ch)
		})
	}

	return ch, unsub
}

func (b *Broker) Publish(ownerID uuid.UUID, ev Event) {
	if b == nil {
		return
	}
	if ev.ID == "" {
		ev.ID = uuid.NewString()
	}
	if ev.CreatedAt.IsZero() {
		ev.CreatedAt = time.Now().UTC()
	}

	b.mu.RLock()
	defer b.mu.RUnlock()

	set := b.subs[ownerID]
	for ch := range set {
		select {
		case ch <- ev:
		default:
			// Drop if subscriber buffer is full so slow clients never block publishers
		}
	}
}

func (b *Broker) SubscriberCount(ownerID uuid.UUID) int {
	b.mu.RLock()
	defer b.mu.RUnlock()
	return len(b.subs[ownerID])
}

type Handler struct {
	broker            *Broker
	heartbeatInterval time.Duration
}

func NewHandler(broker *Broker, heartbeatInterval time.Duration) *Handler {
	if heartbeatInterval <= 0 {
		heartbeatInterval = 25 * time.Second
	}
	return &Handler{
		broker:            broker,
		heartbeatInterval: heartbeatInterval,
	}
}

// HandleStream godoc
// @Summary Stream SSE notifikasi akses dan keamanan real-time
// @Description Membuka koneksi Server-Sent Events (text/event-stream) bagi Owner untuk menerima notifikasi langsung saat tautan dibuat, dibuka penerima, gagal PIN, terkunci otomatis, atau dicabut.
// @Tags Events
// @Produce text/event-stream
// @Security CookieAuth
// @Success 200 {string} string "Event stream (text/event-stream)"
// @Failure 401 {object} map[string]any
// @Failure 403 {object} map[string]any
// @Router /events/stream [get]
func (h *Handler) HandleStream(w http.ResponseWriter, r *http.Request) {
	user := middleware.UserFromContext(r.Context())
	if user == nil {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error": map[string]string{
				"code":    "UNAUTHORIZED",
				"message": "Sesi tidak ditemukan.",
			},
		})
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache, no-transform")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	rc := http.NewResponseController(w)
	_ = rc.SetWriteDeadline(time.Time{})

	evCh, unsub := h.broker.Subscribe(user.ID)
	defer unsub()

	_, _ = fmt.Fprint(w, "event: connected\ndata: {\"status\":\"connected\"}\n\n")
	_ = rc.Flush()

	ticker := time.NewTicker(h.heartbeatInterval)
	defer ticker.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case ev, ok := <-evCh:
			if !ok {
				return
			}
			payload, err := json.Marshal(ev)
			if err != nil {
				continue
			}
			_, _ = fmt.Fprintf(w, "id: %s\nevent: access_event\ndata: %s\n\n", ev.ID, payload)
			_ = rc.Flush()
		case <-ticker.C:
			_, _ = fmt.Fprint(w, ": ping\n\n")
			_ = rc.Flush()
		}
	}
}

