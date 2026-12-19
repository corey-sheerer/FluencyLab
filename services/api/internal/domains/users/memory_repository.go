package users

import (
	"context"
	"fmt"
	"sync"
	"time"
)

// MemoryRepository is a thread-safe in-memory Repository for unit and HTTP tests.
type MemoryRepository struct {
	mu    sync.Mutex
	users map[string]User
}

// NewMemoryRepository returns an empty MemoryRepository.
func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{
		users: make(map[string]User),
	}
}

// Seed inserts or replaces a cloned user record for test setup.
func (r *MemoryRepository) Seed(user User) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.users[user.ID] = cloneUser(user)
}

// Get returns a defensive clone of a stored user by ID, if present.
func (r *MemoryRepository) Get(userID string) (User, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	user, ok := r.users[userID]
	if !ok {
		return User{}, false
	}
	return cloneUser(user), true
}

// UpsertFromIdentity mirrors FirestoreRepository transaction semantics under a mutex.
func (r *MemoryRepository) UpsertFromIdentity(ctx context.Context, input IdentityInput, now time.Time) (User, error) {
	if err := ctx.Err(); err != nil {
		return User{}, fmt.Errorf("users.MemoryRepository.UpsertFromIdentity: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	var existingPtr *User
	if existing, ok := r.users[input.UID]; ok {
		cloned := cloneUser(existing)
		existingPtr = &cloned
	}

	updated, changed, err := applyIdentityUpsert(existingPtr, input, now)
	if err != nil {
		return User{}, fmt.Errorf("users.MemoryRepository.UpsertFromIdentity: %w", err)
	}
	if changed {
		r.users[updated.ID] = cloneUser(updated)
	}
	return cloneUser(updated), nil
}
