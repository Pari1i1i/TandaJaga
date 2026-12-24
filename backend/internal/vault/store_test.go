package vault

import (
	"bytes"
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestVaultStoreWriteReadDeleteAndPathGuard(t *testing.T) {
	store, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}

	docID := uuid.New()
	payload := []byte("encrypted-ciphertext-payload")

	relPath, err := store.WriteCiphertext(docID, payload)
	if err != nil {
		t.Fatalf("WriteCiphertext: %v", err)
	}

	got, err := store.ReadCiphertext(relPath)
	if err != nil {
		t.Fatalf("ReadCiphertext: %v", err)
	}
	if !bytes.Equal(got, payload) {
		t.Fatalf("vault payload mismatch: got %q, want %q", got, payload)
	}

	if err := store.DeleteCiphertext(relPath); err != nil {
		t.Fatalf("DeleteCiphertext: %v", err)
	}
	if _, err := store.ReadCiphertext(relPath); err == nil {
		t.Fatal("expected error reading deleted ciphertext")
	}

	if _, err := store.ReadCiphertext("../secret.enc"); !errors.Is(err, ErrInvalidVaultPath) {
		t.Fatalf("expected ErrInvalidVaultPath, got %v", err)
	}
}

