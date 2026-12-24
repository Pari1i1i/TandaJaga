package shares

import (
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

type TicketEntry struct {
	TokenHash      string
	DistributionID uuid.UUID
	IssuedAt       time.Time
	ExpiresAt      time.Time
}

type ViewTicketStore struct {
	mu      sync.Mutex
	ttl     time.Duration
	entries map[string]TicketEntry
}

func NewViewTicketStore(ttl time.Duration) *ViewTicketStore {
	if ttl <= 0 {
		ttl = 60 * time.Second
	}
	return &ViewTicketStore{
		ttl:     ttl,
		entries: make(map[string]TicketEntry),
	}
}

func (s *ViewTicketStore) TTLSeconds() int {
	return int(s.ttl.Seconds())
}

func (s *ViewTicketStore) Issue(tokenHash string, distID uuid.UUID) (string, time.Time, error) {
	ticket, err := crypto.GenerateRandomToken(32)
	if err != nil {
		return "", time.Time{}, err
	}

	now := time.Now().UTC()
	exp := now.Add(s.ttl)

	s.mu.Lock()
	s.purgeExpiredLocked(now)
	s.entries[ticket] = TicketEntry{
		TokenHash:      tokenHash,
		DistributionID: distID,
		IssuedAt:       now,
		ExpiresAt:      exp,
	}
	s.mu.Unlock()

	return ticket, exp, nil
}

// Consume atomically validates and deletes a one-time view ticket.
func (s *ViewTicketStore) Consume(ticket, expectedTokenHash string) (TicketEntry, bool) {
	if ticket == "" || expectedTokenHash == "" {
		return TicketEntry{}, false
	}

	now := time.Now().UTC()
	s.mu.Lock()
	defer s.mu.Unlock()

	s.purgeExpiredLocked(now)

	entry, ok := s.entries[ticket]
	if !ok {
		return TicketEntry{}, false
	}
	delete(s.entries, ticket)

	if now.After(entry.ExpiresAt) || entry.TokenHash != expectedTokenHash {
		return TicketEntry{}, false
	}
	return entry, true
}

func (s *ViewTicketStore) purgeExpiredLocked(now time.Time) {
	for k, v := range s.entries {
		if now.After(v.ExpiresAt) {
			delete(s.entries, k)
		}
	}
}

