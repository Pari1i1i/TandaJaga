package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
)

const (
	AES256KeySize    = 32
	trackingAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
)

var (
	ErrInvalidKeySize   = errors.New("kunci AES-256 harus tepat 32 byte")
	ErrInvalidNonceSize = errors.New("ukuran nonce AES-GCM tidak valid")
)

type EnvelopeResult struct {
	Ciphertext   []byte
	WrappedDEK   []byte
	DEKNonce     []byte
	ContentNonce []byte
}

func SealAESGCM(key, plaintext []byte) (ciphertext, nonce []byte, err error) {
	if len(key) != AES256KeySize {
		return nil, nil, ErrInvalidKeySize
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, nil, fmt.Errorf("create aes cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, nil, fmt.Errorf("create gcm: %w", err)
	}

	nonce = make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, nil, fmt.Errorf("generate gcm nonce: %w", err)
	}

	ciphertext = gcm.Seal(nil, nonce, plaintext, nil)
	return ciphertext, nonce, nil
}

func OpenAESGCM(key, nonce, ciphertext []byte) ([]byte, error) {
	if len(key) != AES256KeySize {
		return nil, ErrInvalidKeySize
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, fmt.Errorf("create aes cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, fmt.Errorf("create gcm: %w", err)
	}
	if len(nonce) != gcm.NonceSize() {
		return nil, ErrInvalidNonceSize
	}

	plaintext, err := gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return nil, fmt.Errorf("decrypt aes-gcm: %w", err)
	}
	return plaintext, nil
}

// EncryptEnvelope generates a random 32-byte DEK, encrypts plaintext with it,
// wraps the DEK using masterKEK, and zeroes the plaintext DEK from RAM.
func EncryptEnvelope(masterKEK, plaintext []byte) (EnvelopeResult, error) {
	if len(masterKEK) != AES256KeySize {
		return EnvelopeResult{}, ErrInvalidKeySize
	}

	dek := make([]byte, AES256KeySize)
	if _, err := rand.Read(dek); err != nil {
		return EnvelopeResult{}, fmt.Errorf("generate dek: %w", err)
	}
	defer clear(dek)

	ciphertext, contentNonce, err := SealAESGCM(dek, plaintext)
	if err != nil {
		return EnvelopeResult{}, fmt.Errorf("seal content: %w", err)
	}

	wrappedDEK, dekNonce, err := SealAESGCM(masterKEK, dek)
	if err != nil {
		return EnvelopeResult{}, fmt.Errorf("wrap dek: %w", err)
	}

	return EnvelopeResult{
		Ciphertext:   ciphertext,
		WrappedDEK:   wrappedDEK,
		DEKNonce:     dekNonce,
		ContentNonce: contentNonce,
	}, nil
}

// DecryptEnvelope unwraps the DEK with masterKEK, decrypts ciphertext in RAM,
// and zeroes the plaintext DEK before returning.
func DecryptEnvelope(masterKEK, wrappedDEK, dekNonce, contentNonce, ciphertext []byte) ([]byte, error) {
	if len(masterKEK) != AES256KeySize {
		return nil, ErrInvalidKeySize
	}

	dek, err := OpenAESGCM(masterKEK, dekNonce, wrappedDEK)
	if err != nil {
		return nil, fmt.Errorf("unwrap dek: %w", err)
	}
	defer clear(dek)

	plaintext, err := OpenAESGCM(dek, contentNonce, ciphertext)
	if err != nil {
		return nil, fmt.Errorf("open content: %w", err)
	}
	return plaintext, nil
}

// GenerateTrackingID returns an unambiguous readable tracking code formatted as TJ-XXXX-XXXX.
func GenerateTrackingID() (string, error) {
	buf := make([]byte, 8)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("generate tracking id bytes: %w", err)
	}

	out := make([]byte, 8)
	alphaLen := byte(len(trackingAlphabet))
	for i, b := range buf {
		out[i] = trackingAlphabet[b%alphaLen]
	}
	return fmt.Sprintf("TJ-%s-%s", string(out[:4]), string(out[4:])), nil
}

func SHA256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

