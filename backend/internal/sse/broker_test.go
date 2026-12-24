package sse_test

import (
	"bufio"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
	"github.com/stellaray/tandajaga/backend/internal/sse"
)

func TestBrokerFanOutIsolationAndUnsubscribe(t *testing.T) {
	b := sse.NewBroker()
	ownerA := uuid.New()
	ownerB := uuid.New()

	chA1, unsubA1 := b.Subscribe(ownerA)
	chA2, unsubA2 := b.Subscribe(ownerA)
	chB, unsubB := b.Subscribe(ownerB)
	defer unsubA2()
	defer unsubB()

	if got := b.SubscriberCount(ownerA); got != 2 {
		t.Fatalf("expected 2 subscribers for ownerA, got %d", got)
	}

	b.Publish(ownerA, sse.Event{
		EventType:  "revoked",
		TrackingID: "TJ-8K2M-9P1Q",
		Message:    "Tautan dicabut",
	})

	for idx, ch := range []<-chan sse.Event{chA1, chA2} {
		select {
		case ev := <-ch:
			if ev.TrackingID != "TJ-8K2M-9P1Q" || ev.EventType != "revoked" {
				t.Fatalf("sub %d unexpected event: %+v", idx, ev)
			}
		case <-time.After(time.Second):
			t.Fatalf("sub %d timed out waiting for event", idx)
		}
	}

	select {
	case ev := <-chB:
		t.Fatalf("ownerB should not receive ownerA event, got %+v", ev)
	default:
	}

	// Idempotent unsubscribe
	unsubA1()
	unsubA1()
	if got := b.SubscriberCount(ownerA); got != 1 {
		t.Fatalf("expected 1 subscriber after unsubA1, got %d", got)
	}

	// Non-blocking publish when subscriber channel is full (capacity 16)
	for i := 0; i < 32; i++ {
		b.Publish(ownerA, sse.Event{EventType: "created", TrackingID: "TJ-FULL-0001"})
	}
}

func TestSSEHandlerStreamsConnectedAndAccessEvents(t *testing.T) {
	b := sse.NewBroker()
	h := sse.NewHandler(b, 50*time.Millisecond)
	ownerID := uuid.New()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := middleware.WithAuthUser(r.Context(), &middleware.AuthUser{
			ID:       ownerID,
			Email:    "owner@tandajaga.demo",
			FullName: "Fachri",
			Role:     "owner",
		})
		h.HandleStream(w, r.WithContext(ctx))
	}))
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL, nil)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("do SSE request: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Fatalf("expected text/event-stream, got %q", ct)
	}

	reader := bufio.NewReader(resp.Body)
	line1, err := reader.ReadString('\n')
	if err != nil {
		t.Fatalf("read connected event: %v", err)
	}
	if !strings.Contains(line1, "event: connected") {
		t.Fatalf("expected connected event, got %q", line1)
	}

	b.Publish(ownerID, sse.Event{
		EventType:     "unlocked",
		TrackingID:    "TJ-1A2B-3C4D",
		RecipientName: "HRD PT Nusantara",
		Message:       "HRD PT Nusantara membuka dokumen",
	})

	foundEvent := false
	for i := 0; i < 20; i++ {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("read stream line: %v", err)
		}
		if strings.Contains(line, `"tracking_id":"TJ-1A2B-3C4D"`) {
			foundEvent = true
			break
		}
	}
	if !foundEvent {
		t.Fatal("did not receive published SSE access_event")
	}

	cancel()
}
