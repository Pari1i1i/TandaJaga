package database

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
)

func SeedDemoData(ctx context.Context, pool *pgxpool.Pool, masterKEK []byte) error {
	var exists bool
	if err := pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM users WHERE email = 'owner@tandajaga.demo')").Scan(&exists); err != nil {
		return fmt.Errorf("check existing demo owner: %w", err)
	}
	if exists {
		return nil
	}

	ownerHash, err := crypto.HashPassword("DemoOwner#2026")
	if err != nil {
		return err
	}
	adminHash, err := crypto.HashPassword("DemoAdmin#2026")
	if err != nil {
		return err
	}
	pinHash, err := crypto.HashPassword("123442")
	if err != nil {
		return err
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin seed tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	ownerID := uuid.New()
	adminID := uuid.New()
	dinaID := uuid.New()
	rakaID := uuid.New()
	now := time.Now().UTC()

	users := []struct {
		id        uuid.UUID
		email     string
		name      string
		hash      string
		role      string
		suspended bool
	}{
		{ownerID, "owner@tandajaga.demo", "Fachri Hidayat", ownerHash, "owner", false},
		{adminID, "admin@tandajaga.demo", "Super Admin", adminHash, "security_admin", false},
		{dinaID, "dina@mail.id", "Dina Kartika", ownerHash, "owner", false},
		{rakaID, "raka@mail.id", "Raka Pratama", ownerHash, "owner", true},
	}

	for _, u := range users {
		_, err := tx.Exec(ctx, `
			INSERT INTO users (id, email, full_name, password_hash, role, is_suspended, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, u.id, u.email, u.name, u.hash, u.role, u.suspended, now.Add(-14*24*time.Hour))
		if err != nil {
			return fmt.Errorf("insert user %s: %w", u.email, err)
		}
	}

	// 1. Active Controlled Link: HRD PT Nusantara (TJ-8K2M-9P1Q)
	distHRD := uuid.New()
	tokHRDHash, tokHRDEnc, tokHRDNonce, err := sealDemoToken("demo-hrd-nusantara-token", masterKEK)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO distributions (id, owner_id, mode, tracking_id, recipient_name, purpose, context_mode, output_format, created_at)
		VALUES ($1, $2, 'controlled_link', 'TJ-8K2M-9P1Q', 'HRD PT Nusantara', 'Lamaran Kerja Staf IT', 'formal', 'live_stream', $3)
	`, distHRD, ownerID, now.Add(-2*time.Hour))
	if err != nil {
		return fmt.Errorf("insert HRD distribution: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO share_links (distribution_id, share_token_hash, encrypted_share_token, token_nonce, pin_hash, max_views, views_used, max_pin_attempts, failed_pin_attempts, expires_at)
		VALUES ($1, $2, $3, $4, $5, 3, 1, 3, 0, $6)
	`, distHRD, tokHRDHash, tokHRDEnc, tokHRDNonce, pinHash, now.Add(22*time.Hour))
	if err != nil {
		return fmt.Errorf("insert HRD share_link: %w", err)
	}

	// 2. Zero-Retention Protected Export: Panitia Beasiswa (TJ-5N9P-4Q2K)
	distBea := uuid.New()
	beaHash := "9f4c81b04c2b7e1d5f88a90211c3d4e56789ab0123456789abcdef012345e21a"
	_, err = tx.Exec(ctx, `
		INSERT INTO distributions (id, owner_id, mode, tracking_id, recipient_name, purpose, context_mode, output_format, sha256_hash, created_at)
		VALUES ($1, $2, 'protected_export', 'TJ-5N9P-4Q2K', 'Panitia Beasiswa', 'Pendaftaran Beasiswa S1', 'formal', 'pdf_merged', $3, $4)
	`, distBea, ownerID, beaHash, now.Add(-3*time.Hour))
	if err != nil {
		return fmt.Errorf("insert Beasiswa distribution: %w", err)
	}
	for _, cat := range []string{"Lokasi GPS", "Kamera", "Waktu"} {
		if _, err := tx.Exec(ctx, `
			INSERT INTO distribution_stripped_exifs (id, distribution_id, tag_category)
			VALUES ($1, $2, $3)
		`, uuid.New(), distBea, cat); err != nil {
			return err
		}
	}

	// 3. Auto-Locked Controlled Link: Sewa Kamera Budi (TJ-4R7V-1N9K)
	distBudi := uuid.New()
	tokBudiHash, tokBudiEnc, tokBudiNonce, err := sealDemoToken("demo-sewa-kamera-budi-token", masterKEK)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO distributions (id, owner_id, mode, tracking_id, recipient_name, purpose, context_mode, output_format, created_at)
		VALUES ($1, $2, 'controlled_link', 'TJ-4R7V-1N9K', 'Sewa Kamera Budi', 'Jaminan Sewa Kamera', 'full_protection', 'live_stream', $3)
	`, distBudi, ownerID, now.Add(-4*time.Hour))
	if err != nil {
		return fmt.Errorf("insert Budi distribution: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO share_links (distribution_id, share_token_hash, encrypted_share_token, token_nonce, pin_hash, max_views, views_used, max_pin_attempts, failed_pin_attempts, expires_at)
		VALUES ($1, $2, $3, $4, $5, 1, 0, 3, 3, $6)
	`, distBudi, tokBudiHash, tokBudiEnc, tokBudiNonce, pinHash, now.Add(20*time.Hour))
	if err != nil {
		return fmt.Errorf("insert Budi share_link: %w", err)
	}

	// 4. Revoked Controlled Link: Pengelola Kos Melati (TJ-2D6H-7M3X)
	distKos := uuid.New()
	tokKosHash, tokKosEnc, tokKosNonce, err := sealDemoToken("demo-kos-melati-token", masterKEK)
	if err != nil {
		return err
	}
	revokedAt := now.Add(-1 * time.Hour)
	_, err = tx.Exec(ctx, `
		INSERT INTO distributions (id, owner_id, mode, tracking_id, recipient_name, purpose, context_mode, output_format, created_at)
		VALUES ($1, $2, 'controlled_link', 'TJ-2D6H-7M3X', 'Pengelola Kos Melati', 'Pendaftaran Kos Bulanan', 'full_protection', 'live_stream', $3)
	`, distKos, ownerID, now.Add(-26*time.Hour))
	if err != nil {
		return fmt.Errorf("insert Kos distribution: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO share_links (distribution_id, share_token_hash, encrypted_share_token, token_nonce, max_views, views_used, max_pin_attempts, failed_pin_attempts, expires_at, revoked_at)
		VALUES ($1, $2, $3, $4, 2, 1, 3, 0, $5, $6)
	`, distKos, tokKosHash, tokKosEnc, tokKosNonce, now.Add(22*time.Hour), revokedAt)
	if err != nil {
		return fmt.Errorf("insert Kos share_link: %w", err)
	}

	// Access logs for HRD & Budi
	accessRows := []struct {
		distID uuid.UUID
		evType string
		device string
		offset time.Duration
	}{
		{distHRD, "created", "Perangkat Laptop", -120 * time.Minute},
		{distHRD, "unlocked", "Dari perangkat HP", -15 * time.Minute},
		{distBudi, "created", "Perangkat Laptop", -240 * time.Minute},
		{distBudi, "pin_failed", "Dari perangkat HP", -20 * time.Minute},
		{distBudi, "pin_failed", "Dari perangkat HP", -19 * time.Minute},
		{distBudi, "auto_locked", "Dari perangkat HP", -18 * time.Minute},
	}
	for _, al := range accessRows {
		if _, err := tx.Exec(ctx, `
			INSERT INTO access_logs (id, distribution_id, event_type, device_label, ip_masked, user_agent, created_at)
			VALUES ($1, $2, $3, $4, '182.1.xxx.44', 'Mozilla/5.0 (Mobile)', $5)
		`, uuid.New(), al.distID, al.evType, al.device, now.Add(al.offset)); err != nil {
			return err
		}
	}

	// Security audit logs covering all 4 severities in Figma (blocked, critical, warning, info)
	auditRows := []struct {
		actor    *uuid.UUID
		role     string
		action   string
		tType    string
		tID      string
		severity string
		summary  string
		offset   time.Duration
	}{
		{&adminID, "security_admin", "admin_doc_access_blocked", "document", "vault", "blocked", "Akses berkas oleh Super Admin ditolak", -10 * time.Minute},
		{nil, "guest", "pin_auto_lock", "distribution", "TJ-4R7V-1N9K", "critical", "TJ-4R7V-1N9K dikunci (3x salah PIN)", -18 * time.Minute},
		{&rakaID, "owner", "login_failed", "user", "raka@mail.id", "warning", "2x gagal masuk · raka@mail.id", -45 * time.Minute},
		{&adminID, "security_admin", "user_suspended", "user", "raka@mail.id", "info", "Akun raka@mail.id ditangguhkan", -60 * time.Minute},
	}
	for _, ar := range auditRows {
		if _, err := tx.Exec(ctx, `
			INSERT INTO security_audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, severity, summary_text, ip_masked, created_at)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, '182.1.xxx.44', $9)
		`, uuid.New(), ar.actor, ar.role, ar.action, ar.tType, ar.tID, ar.severity, ar.summary, now.Add(ar.offset)); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func sealDemoToken(rawToken string, masterKEK []byte) (tokenHash string, ciphertext []byte, nonce []byte, err error) {
	sum := sha256.Sum256([]byte(rawToken))
	tokenHash = hex.EncodeToString(sum[:])

	block, err := aes.NewCipher(masterKEK)
	if err != nil {
		return "", nil, nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", nil, nil, err
	}
	nonce = make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", nil, nil, err
	}
	ciphertext = gcm.Seal(nil, nonce, []byte(rawToken), nil)
	return tokenHash, ciphertext, nonce, nil
}

// EnsureBootstrapAdmin creates an initial security_admin account when ADMIN_EMAIL and
// ADMIN_PASSWORD are provided. Safe to call on every startup (idempotent).
func EnsureBootstrapAdmin(ctx context.Context, pool *pgxpool.Pool, email, password string) error {
	cleanEmail := strings.ToLower(strings.TrimSpace(email))
	cleanPass := strings.TrimSpace(password)
	if cleanEmail == "" || cleanPass == "" {
		return nil
	}

	var exists bool
	if err := pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = $1)", cleanEmail).Scan(&exists); err != nil {
		return fmt.Errorf("check bootstrap admin: %w", err)
	}
	if exists {
		return nil
	}

	hash, err := crypto.HashPassword(cleanPass)
	if err != nil {
		return fmt.Errorf("hash bootstrap admin password: %w", err)
	}

	_, err = pool.Exec(ctx, `
		INSERT INTO users (id, email, full_name, password_hash, role, is_suspended)
		VALUES ($1, $2, 'Admin', $3, 'security_admin', FALSE)
	`, uuid.New(), cleanEmail, hash)
	if err != nil {
		return fmt.Errorf("insert bootstrap admin: %w", err)
	}
	return nil
}
