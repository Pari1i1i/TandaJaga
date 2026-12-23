package auth

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/stellaray/tandajaga/backend/internal/crypto"
	"github.com/stellaray/tandajaga/backend/internal/middleware"
)

const sessionDuration = 24 * time.Hour

var (
	ErrValidation         = errors.New("validation failed")
	ErrInvalidCredentials = errors.New("invalid email or password")
	ErrAccountSuspended   = errors.New("account suspended")
)

type AuthSessionResult struct {
	User         UserProfile
	RawToken     string
	CSRFToken    string
	SessionTTL   time.Duration
}

type Service struct {
	repo *Repository
}

func NewService(repo *Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) Register(ctx context.Context, fullName, email, password, remoteAddr, userAgent string) (AuthSessionResult, error) {
	cleanName := strings.TrimSpace(fullName)
	cleanEmail := strings.ToLower(strings.TrimSpace(email))

	if len(cleanName) < 2 || len(cleanName) > 150 {
		return AuthSessionResult{}, fmt.Errorf("%w: nama lengkap harus antara 2 sampai 150 karakter", ErrValidation)
	}
	if _, err := mail.ParseAddress(cleanEmail); err != nil || !strings.Contains(cleanEmail, ".") {
		return AuthSessionResult{}, fmt.Errorf("%w: format email tidak valid", ErrValidation)
	}
	if len(password) < 8 || len(password) > 128 {
		return AuthSessionResult{}, fmt.Errorf("%w: kata sandi minimal 8 karakter", ErrValidation)
	}

	hash, err := crypto.HashPassword(password)
	if err != nil {
		return AuthSessionResult{}, fmt.Errorf("hash password: %w", err)
	}

	created, err := s.repo.CreateUser(ctx, UserRecord{
		Email:        cleanEmail,
		FullName:     cleanName,
		PasswordHash: hash,
		Role:         "owner",
		IsSuspended:  false,
	})
	if err != nil {
		return AuthSessionResult{}, err
	}

	return s.issueSession(ctx, created, remoteAddr, userAgent)
}

func (s *Service) Login(ctx context.Context, email, password, remoteAddr, userAgent string) (AuthSessionResult, error) {
	cleanEmail := strings.ToLower(strings.TrimSpace(email))
	ipMasked := crypto.MaskIP(remoteAddr)

	if cleanEmail == "" || password == "" {
		return AuthSessionResult{}, ErrInvalidCredentials
	}

	user, err := s.repo.FindUserByEmail(ctx, cleanEmail)
	if errors.Is(err, ErrUserNotFound) {
		_ = s.repo.RecordSecurityEvent(ctx, middleware.SecurityEvent{
			ActorUserID: nil,
			ActorRole:   "guest",
			Action:      "login_failed",
			TargetType:  "user",
			TargetID:    cleanEmail,
			Severity:    "warning",
			SummaryText: fmt.Sprintf("Percobaan masuk gagal · %s", cleanEmail),
			IPMasked:    ipMasked,
		})
		return AuthSessionResult{}, ErrInvalidCredentials
	}
	if err != nil {
		return AuthSessionResult{}, err
	}

	ok, verifyErr := crypto.VerifyPassword(password, user.PasswordHash)
	if verifyErr != nil || !ok {
		actorID := user.ID
		_ = s.repo.RecordSecurityEvent(ctx, middleware.SecurityEvent{
			ActorUserID: &actorID,
			ActorRole:   user.Role,
			Action:      "login_failed",
			TargetType:  "user",
			TargetID:    cleanEmail,
			Severity:    "warning",
			SummaryText: fmt.Sprintf("Percobaan masuk gagal · %s", cleanEmail),
			IPMasked:    ipMasked,
		})
		return AuthSessionResult{}, ErrInvalidCredentials
	}

	if user.IsSuspended {
		return AuthSessionResult{}, ErrAccountSuspended
	}

	return s.issueSession(ctx, user, remoteAddr, userAgent)
}

func (s *Service) Logout(ctx context.Context, sessionID uuid.UUID) error {
	return s.repo.RevokeSession(ctx, sessionID)
}

func (s *Service) issueSession(ctx context.Context, user UserRecord, remoteAddr, userAgent string) (AuthSessionResult, error) {
	rawToken, err := crypto.GenerateRandomToken(32)
	if err != nil {
		return AuthSessionResult{}, err
	}
	csrfToken, err := crypto.GenerateRandomToken(24)
	if err != nil {
		return AuthSessionResult{}, err
	}

	err = s.repo.CreateSession(ctx, SessionRecord{
		UserID:    user.ID,
		TokenHash: crypto.HashTokenSHA256(rawToken),
		CSRFToken: csrfToken,
		IPMasked:  crypto.MaskIP(remoteAddr),
		UserAgent: userAgent,
		ExpiresAt: time.Now().UTC().Add(sessionDuration),
	})
	if err != nil {
		return AuthSessionResult{}, err
	}

	return AuthSessionResult{
		User: UserProfile{
			ID:        user.ID.String(),
			Email:     user.Email,
			FullName:  user.FullName,
			Role:      user.Role,
			CreatedAt: user.CreatedAt,
		},
		RawToken:   rawToken,
		CSRFToken:  csrfToken,
		SessionTTL: sessionDuration,
	}, nil
}
