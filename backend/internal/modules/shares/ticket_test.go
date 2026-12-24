package shares

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestViewTicketStoreOneTimeConsumeAndExpiry(t *testing.T) {
	store := NewViewTicketStore(80 * time.Millisecond)
	distID := uuid.New()
	tokenHash := "hash-share-a"

	ticket, exp, err := store.Issue(tokenHash, distID)
	if err != nil || ticket == "" || exp.IsZero() {
		t.Fatalf("Issue failed: ticket=%q exp=%v err=%v", ticket, exp, err)
	}

	// Wrong share hash consumes and rejects
	ticketWrong, _, _ := store.Issue(tokenHash, distID)
	if _, ok := store.Consume(ticketWrong, "hash-share-b"); ok {
		t.Fatal("expected wrong tokenHash to fail consume")
	}

	// Valid 1x consume succeeds
	entry, ok := store.Consume(ticket, tokenHash)
	if !ok || entry.DistributionID != distID {
		t.Fatalf("expected valid consume, got ok=%v entry=%+v", ok, entry)
	}

	// Replay fails
	if _, ok := store.Consume(ticket, tokenHash); ok {
		t.Fatal("expected replayed ticket to be rejected")
	}

	// Expired ticket fails
	ticketExp, _, _ := store.Issue(tokenHash, distID)
	time.Sleep(100 * time.Millisecond)
	if _, ok := store.Consume(ticketExp, tokenHash); ok {
		t.Fatal("expected expired ticket to be rejected")
	}
}

