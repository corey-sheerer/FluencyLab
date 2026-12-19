// Package users manages learner account profiles and identity upserts.
package users

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

const lastSeenUpdateInterval = time.Hour

// ErrAccountDisabled indicates that an authenticated user exists in a non-active state.
var ErrAccountDisabled = errors.New("account is not active")

// ErrInvalidIdentity indicates that the caller identity failed validation.
var ErrInvalidIdentity = errors.New("invalid user identity")

// UserStatus is the lifecycle state of a user account.
type UserStatus string

const (
	UserStatusActive   UserStatus = "active"
	UserStatusDisabled UserStatus = "disabled"
	UserStatusDeleted  UserStatus = "deleted"
)

// Valid reports whether s is a known UserStatus value.
func (s UserStatus) Valid() bool {
	switch s {
	case UserStatusActive, UserStatusDisabled, UserStatusDeleted:
		return true
	default:
		return false
	}
}

// User is the canonical learner account document matching OpenAPI's User schema.
type User struct {
	ID            string     `json:"id" firestore:"id"`
	Email         *string    `json:"email" firestore:"email"`
	EmailVerified bool       `json:"email_verified" firestore:"email_verified"`
	DisplayName   *string    `json:"display_name" firestore:"display_name"`
	AvatarURL     *string    `json:"avatar_url" firestore:"avatar_url"`
	AuthProviders []string   `json:"auth_providers" firestore:"auth_providers"`
	Status        UserStatus `json:"status" firestore:"status"`
	CreatedAt     time.Time  `json:"created_at" firestore:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at" firestore:"updated_at"`
	LastSeenAt    time.Time  `json:"last_seen_at" firestore:"last_seen_at"`
}

// IdentityInput carries verified identity claims used to create or update a User.
type IdentityInput struct {
	UID           string
	Email         *string
	EmailVerified bool
	DisplayName   *string
	AvatarURL     *string
	AuthProviders []string
}

// applyIdentityUpsert computes the deterministic state transition for creating or updating
// a User from verified identity claims. When existing is non-nil and unchanged, changed is false.
func applyIdentityUpsert(existing *User, input IdentityInput, now time.Time) (User, bool, error) {
	now = now.UTC()

	if err := auth.ValidateUserID(input.UID); err != nil {
		return User{}, false, fmt.Errorf("%w: %w", ErrInvalidIdentity, err)
	}

	email := normalizeOptionalString(input.Email)
	displayName := normalizeOptionalString(input.DisplayName)
	avatarURL := normalizeOptionalString(input.AvatarURL)
	inputProviders := normalizeProviders(input.AuthProviders)

	if existing == nil {
		return User{
			ID:            input.UID,
			Email:         email,
			EmailVerified: input.EmailVerified,
			DisplayName:   displayName,
			AvatarURL:     avatarURL,
			AuthProviders: inputProviders,
			Status:        UserStatusActive,
			CreatedAt:     now,
			UpdatedAt:     now,
			LastSeenAt:    now,
		}, true, nil
	}

	if existing.Status != UserStatusActive {
		return User{}, false, ErrAccountDisabled
	}

	user := cloneUser(*existing)
	mergedProviders := mergeProviders(existing.AuthProviders, inputProviders)

	profileChanged := !equalStringPtr(existing.Email, email) ||
		existing.EmailVerified != input.EmailVerified ||
		!equalStringPtr(existing.DisplayName, displayName) ||
		!equalStringPtr(existing.AvatarURL, avatarURL) ||
		!slices.Equal(existing.AuthProviders, mergedProviders)

	user.AuthProviders = mergedProviders

	var changed bool
	if profileChanged {
		user.Email = email
		user.EmailVerified = input.EmailVerified
		user.DisplayName = displayName
		user.AvatarURL = avatarURL
		user.UpdatedAt = now
		changed = true
	}

	if now.Sub(existing.LastSeenAt) >= lastSeenUpdateInterval {
		user.LastSeenAt = now
		changed = true
	}

	return user, changed, nil
}

func cloneUser(u User) User {
	out := User{
		ID:            u.ID,
		Email:         cloneStringPtr(u.Email),
		EmailVerified: u.EmailVerified,
		DisplayName:   cloneStringPtr(u.DisplayName),
		AvatarURL:     cloneStringPtr(u.AvatarURL),
		Status:        u.Status,
		CreatedAt:     u.CreatedAt,
		UpdatedAt:     u.UpdatedAt,
		LastSeenAt:    u.LastSeenAt,
	}
	if u.AuthProviders != nil {
		out.AuthProviders = slices.Clone(u.AuthProviders)
	} else {
		out.AuthProviders = []string{}
	}
	return out
}

func normalizeOptionalString(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func cloneStringPtr(value *string) *string {
	if value == nil {
		return nil
	}
	copied := *value
	return &copied
}

func equalStringPtr(a, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func normalizeProviders(providers []string) []string {
	return mergeProviders(nil, providers)
}

func mergeProviders(existing, incoming []string) []string {
	seen := make(map[string]struct{}, len(existing)+len(incoming))
	for _, provider := range existing {
		if trimmed := strings.TrimSpace(provider); trimmed != "" {
			seen[trimmed] = struct{}{}
		}
	}
	for _, provider := range incoming {
		if trimmed := strings.TrimSpace(provider); trimmed != "" {
			seen[trimmed] = struct{}{}
		}
	}
	if len(seen) == 0 {
		return []string{}
	}
	out := make([]string, 0, len(seen))
	for provider := range seen {
		out = append(out, provider)
	}
	slices.Sort(out)
	return out
}
