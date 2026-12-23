package crypto_test

import (
	"strings"
	"testing"

	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

func TestHashAndVerifyPasswordMatchesCorrectInput(t *testing.T) {
	hash, err := crypto.HashPassword("DemoOwner#2026")
	if err != nil {
		t.Fatalf("HashPassword failed: %v", err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$") {
		t.Fatalf("expected PHC argon2id prefix, got %q", hash)
	}

	ok, err := crypto.VerifyPassword("DemoOwner#2026", hash)
	if err != nil {
		t.Fatalf("VerifyPassword returned error: %v", err)
	}
	if !ok {
		t.Fatal("expected correct password to verify true")
	}
}

func TestVerifyPasswordRejectsWrongInput(t *testing.T) {
	hash, err := crypto.HashPassword("DemoOwner#2026")
	if err != nil {
		t.Fatalf("HashPassword failed: %v", err)
	}

	ok, err := crypto.VerifyPassword("WrongPassword#2026", hash)
	if err != nil {
		t.Fatalf("VerifyPassword returned unexpected error: %v", err)
	}
	if ok {
		t.Fatal("expected wrong password to verify false")
	}
}

func TestVerifyPasswordRejectsMalformedHash(t *testing.T) {
	ok, err := crypto.VerifyPassword("DemoOwner#2026", "not-a-valid-phc-string")
	if err == nil {
		t.Fatal("expected error for malformed hash string")
	}
	if ok {
		t.Fatal("expected ok == false on malformed hash")
	}
}
