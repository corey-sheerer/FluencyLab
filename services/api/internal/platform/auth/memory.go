package auth

import (
	"context"
	"errors"
	"sync"
)

// MemoryTokenVerifier is a thread-safe in-memory TokenVerifier for unit and HTTP tests.
type MemoryTokenVerifier struct {
	mu     sync.RWMutex
	tokens map[string]Principal
}

// NewMemoryTokenVerifier creates a MemoryTokenVerifier optionally seeded with token mappings.
func NewMemoryTokenVerifier(seed map[string]Principal) *MemoryTokenVerifier {
	tokens := make(map[string]Principal, len(seed))
	for token, principal := range seed {
		tokens[token] = clonePrincipal(principal)
	}
	return &MemoryTokenVerifier{tokens: tokens}
}

// Set registers or replaces the Principal returned for token.
func (m *MemoryTokenVerifier) Set(token string, principal Principal) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.tokens == nil {
		m.tokens = make(map[string]Principal)
	}
	m.tokens[token] = clonePrincipal(principal)
}

// Delete removes token from the verifier.
func (m *MemoryTokenVerifier) Delete(token string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.tokens, token)
}

// VerifyIDToken looks up idToken in memory and returns ErrInvalidToken if absent.
func (m *MemoryTokenVerifier) VerifyIDToken(ctx context.Context, idToken string) (Principal, error) {
	if m == nil {
		return Principal{}, errors.New("auth.MemoryTokenVerifier.VerifyIDToken: verifier is not initialized")
	}
	if err := ctx.Err(); err != nil {
		return Principal{}, err
	}

	m.mu.RLock()
	principal, ok := m.tokens[idToken]
	m.mu.RUnlock()
	if !ok {
		return Principal{}, ErrInvalidToken
	}
	return clonePrincipal(principal), nil
}
