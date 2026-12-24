package crypto

import (
	"bytes"
	"regexp"
	"testing"
)

func TestEncryptAndDecryptEnvelope(t *testing.T) {
	masterKEK := bytes.Repeat([]byte{0x42}, AES256KeySize)
	wrongKEK := bytes.Repeat([]byte{0x99}, AES256KeySize)
	secret := []byte("sensitive-ektp-clean-jpeg-bytes")

	env, err := EncryptEnvelope(masterKEK, secret)
	if err != nil {
		t.Fatalf("EncryptEnvelope failed: %v", err)
	}
	if bytes.Equal(env.Ciphertext, secret) {
		t.Fatal("ciphertext must not equal plaintext")
	}

	plain, err := DecryptEnvelope(masterKEK, env.WrappedDEK, env.DEKNonce, env.ContentNonce, env.Ciphertext)
	if err != nil {
		t.Fatalf("DecryptEnvelope failed: %v", err)
	}
	if !bytes.Equal(plain, secret) {
		t.Fatalf("expected %q, got %q", secret, plain)
	}

	if _, err := DecryptEnvelope(wrongKEK, env.WrappedDEK, env.DEKNonce, env.ContentNonce, env.Ciphertext); err == nil {
		t.Fatal("expected error when decrypting with wrong master KEK")
	}

	tampered := append([]byte(nil), env.Ciphertext...)
	tampered[0] ^= 0xff
	if _, err := DecryptEnvelope(masterKEK, env.WrappedDEK, env.DEKNonce, env.ContentNonce, tampered); err == nil {
		t.Fatal("expected error when ciphertext is tampered")
	}
}

func TestGenerateTrackingIDAndSHA256Hex(t *testing.T) {
	pattern := regexp.MustCompile(`^TJ-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$`)
	id1, err := GenerateTrackingID()
	if err != nil {
		t.Fatalf("GenerateTrackingID: %v", err)
	}
	id2, err := GenerateTrackingID()
	if err != nil {
		t.Fatalf("GenerateTrackingID: %v", err)
	}
	if !pattern.MatchString(id1) || !pattern.MatchString(id2) {
		t.Fatalf("invalid tracking id format: %q / %q", id1, id2)
	}
	if id1 == id2 {
		t.Fatalf("expected distinct tracking ids, got duplicate %q", id1)
	}

	got := SHA256Hex([]byte("abc"))
	want := "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
	if got != want {
		t.Fatalf("SHA256Hex mismatch: got %s, want %s", got, want)
	}
}
