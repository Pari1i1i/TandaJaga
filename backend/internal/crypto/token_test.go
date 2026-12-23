package crypto_test

import (
	"testing"

	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

func TestGenerateRandomTokenAndSHA256Hash(t *testing.T) {
	t1, err := crypto.GenerateRandomToken(32)
	if err != nil {
		t.Fatalf("GenerateRandomToken failed: %v", err)
	}
	t2, err := crypto.GenerateRandomToken(32)
	if err != nil {
		t.Fatalf("second GenerateRandomToken failed: %v", err)
	}
	if len(t1) != 64 {
		t.Fatalf("expected 64 hex chars for 32 bytes, got %d", len(t1))
	}
	if t1 == t2 {
		t.Fatal("expected two random tokens to differ")
	}

	h1 := crypto.HashTokenSHA256(t1)
	h2 := crypto.HashTokenSHA256(t1)
	if len(h1) != 64 {
		t.Fatalf("expected 64-char SHA-256 hex digest, got %d", len(h1))
	}
	if h1 != h2 {
		t.Fatal("expected deterministic SHA-256 hash")
	}
	if h1 == t1 {
		t.Fatal("hash must not equal raw token")
	}
}

func TestMaskIPPreservesPrivacyAcrossFormats(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"182.1.24.44:51234", "182.1.xxx.44"},
		{"192.168.10.5", "192.168.xxx.5"},
		{"[::1]:8080", "::1"},
		{"2001:db8:85a3::8a2e:370:7334", "2001:db8::xxxx"},
		{"", "unknown"},
	}
	for _, tc := range cases {
		got := crypto.MaskIP(tc.in)
		if got != tc.want {
			t.Errorf("MaskIP(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}
