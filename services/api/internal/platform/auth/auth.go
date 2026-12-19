// Package auth verifies bearer ID tokens and attaches authenticated principals to request contexts.
package auth

import (
	"context"
	"errors"
	"slices"
	"strings"
)

// ErrInvalidToken indicates that a presented bearer token is malformed, expired, or invalid.
var ErrInvalidToken = errors.New("invalid auth token")

// Principal is the authenticated caller identity extracted from a verified ID token.
type Principal struct {
	UID           string
	Email         *string
	EmailVerified bool
	DisplayName   *string
	AvatarURL     *string
	AuthProviders []string
}

// TokenVerifier validates a raw bearer ID token and returns the normalized Principal.
type TokenVerifier interface {
	VerifyIDToken(ctx context.Context, idToken string) (Principal, error)
}

type principalContextKey struct{}

// WithPrincipal returns a child context carrying a defensive copy of p.
func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalContextKey{}, clonePrincipal(p))
}

// PrincipalFromContext extracts a defensive copy of the authenticated Principal from ctx, if present.
func PrincipalFromContext(ctx context.Context) (Principal, bool) {
	if ctx == nil {
		return Principal{}, false
	}
	p, ok := ctx.Value(principalContextKey{}).(Principal)
	if !ok {
		return Principal{}, false
	}
	return clonePrincipal(p), true
}

func clonePrincipal(p Principal) Principal {
	out := Principal{
		UID:           p.UID,
		EmailVerified: p.EmailVerified,
	}
	if p.Email != nil {
		v := *p.Email
		out.Email = &v
	}
	if p.DisplayName != nil {
		v := *p.DisplayName
		out.DisplayName = &v
	}
	if p.AvatarURL != nil {
		v := *p.AvatarURL
		out.AvatarURL = &v
	}
	if p.AuthProviders != nil {
		out.AuthProviders = slices.Clone(p.AuthProviders)
	} else {
		out.AuthProviders = []string{}
	}
	return out
}

// ValidateUserID enforces safe canonical user ID invariants for storage paths and claims.
func ValidateUserID(id string) error {
	if id == "" {
		return errors.New("user id must not be empty")
	}
	if strings.TrimSpace(id) != id {
		return errors.New("user id must not have leading or trailing whitespace")
	}
	if len(id) > 128 {
		return errors.New("user id must not exceed 128 bytes")
	}
	if strings.Contains(id, "/") {
		return errors.New("user id must not contain '/'")
	}
	if id == "." || id == ".." {
		return errors.New("user id must not be '.' or '..'")
	}
	return nil
}
