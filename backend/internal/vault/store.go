package vault

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
)

var ErrInvalidVaultPath = errors.New("path vault tidak valid")

type Store struct {
	dir string
}

func NewStore(dir string) (*Store, error) {
	cleanDir := filepath.Clean(strings.TrimSpace(dir))
	if cleanDir == "" || cleanDir == "." {
		return nil, fmt.Errorf("vault directory tidak boleh kosong")
	}
	if err := os.MkdirAll(cleanDir, 0o700); err != nil {
		return nil, fmt.Errorf("create vault dir: %w", err)
	}
	return &Store{dir: cleanDir}, nil
}

func (s *Store) WriteCiphertext(docID uuid.UUID, ciphertext []byte) (string, error) {
	if docID == uuid.Nil {
		return "", fmt.Errorf("document id tidak valid")
	}
	relName := docID.String() + ".enc"
	fullPath, err := s.resolveSafePath(relName)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(fullPath, ciphertext, 0o600); err != nil {
		return "", fmt.Errorf("write vault ciphertext: %w", err)
	}
	return relName, nil
}

func (s *Store) ReadCiphertext(relName string) ([]byte, error) {
	fullPath, err := s.resolveSafePath(relName)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(fullPath)
	if err != nil {
		return nil, fmt.Errorf("read vault ciphertext: %w", err)
	}
	return data, nil
}

func (s *Store) DeleteCiphertext(relName string) error {
	fullPath, err := s.resolveSafePath(relName)
	if err != nil {
		return err
	}
	if err := os.Remove(fullPath); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("delete vault ciphertext: %w", err)
	}
	return nil
}

func (s *Store) resolveSafePath(relName string) (string, error) {
	trimmed := strings.TrimSpace(relName)
	if trimmed == "" || strings.Contains(trimmed, "..") || filepath.Base(trimmed) != trimmed {
		return "", ErrInvalidVaultPath
	}
	return filepath.Join(s.dir, trimmed), nil
}

