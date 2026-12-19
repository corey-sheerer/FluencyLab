package users

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

// Repository is the persistence port owned by the users domain.
type Repository interface {
	UpsertFromIdentity(ctx context.Context, input IdentityInput, now time.Time) (User, error)
}

// Service implements learner identity upsert and profile lifecycle rules.
type Service struct {
	repo Repository
	now  func() time.Time
}

// NewService constructs a users Service using repo and an optional clock function.
// When now is nil, it defaults to time.Now().UTC().
func NewService(repo Repository, now func() time.Time) *Service {
	if now == nil {
		now = func() time.Time {
			return time.Now().UTC()
		}
	}
	return &Service{
		repo: repo,
		now:  now,
	}
}

// GetOrCreateCurrentUser validates principal and returns the upserted User profile.
func (s *Service) GetOrCreateCurrentUser(ctx context.Context, principal auth.Principal) (User, error) {
	if s == nil || s.repo == nil {
		return User{}, errors.New("users.Service.GetOrCreateCurrentUser: service is not initialized")
	}
	if err := auth.ValidateUserID(principal.UID); err != nil {
		return User{}, fmt.Errorf("users.Service.GetOrCreateCurrentUser: %w: %w", ErrInvalidIdentity, err)
	}

	input := IdentityInput{
		UID:           principal.UID,
		Email:         principal.Email,
		EmailVerified: principal.EmailVerified,
		DisplayName:   principal.DisplayName,
		AvatarURL:     principal.AvatarURL,
		AuthProviders: principal.AuthProviders,
	}

	user, err := s.repo.UpsertFromIdentity(ctx, input, s.now())
	if err != nil {
		return User{}, fmt.Errorf("users.Service.GetOrCreateCurrentUser: %w", err)
	}
	if user.AuthProviders == nil {
		user.AuthProviders = []string{}
	}
	return user, nil
}
