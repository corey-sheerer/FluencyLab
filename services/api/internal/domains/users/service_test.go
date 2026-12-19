package users

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

type failingRepo struct {
	err error
}

func (f failingRepo) UpsertFromIdentity(_ context.Context, _ IdentityInput, _ time.Time) (User, error) {
	return User{}, f.err
}

func TestServiceConcurrentFirstLoginIdempotency(t *testing.T) {
	t.Parallel()

	fixedNow := time.Date(2026, 12, 19, 16, 0, 0, 0, time.UTC)
	repo := NewMemoryRepository()
	service := NewService(repo, func() time.Time { return fixedNow })

	principal := auth.Principal{
		UID:           "concurrent-user-1",
		Email:         strPtr("concurrent@example.com"),
		EmailVerified: true,
		DisplayName:   strPtr("Concurrent User"),
		AvatarURL:     strPtr("https://example.com/avatar.png"),
		AuthProviders: []string{"google.com"},
	}

	const workers = 16
	results := make([]User, workers)
	errs := make([]error, workers)

	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := range workers {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-start
			results[idx], errs[idx] = service.GetOrCreateCurrentUser(t.Context(), principal)
		}(i)
	}
	close(start)
	wg.Wait()

	for i := range workers {
		if errs[i] != nil {
			t.Fatalf("worker %d error = %v", i, errs[i])
		}
		if results[i].ID != principal.UID || results[i].Status != UserStatusActive {
			t.Fatalf("worker %d user = %+v", i, results[i])
		}
		if !results[i].CreatedAt.Equal(fixedNow) {
			t.Fatalf("worker %d CreatedAt = %v, want %v", i, results[i].CreatedAt, fixedNow)
		}
	}

	stored, ok := repo.Get(principal.UID)
	if !ok {
		t.Fatal("stored user not found")
	}
	if !stored.CreatedAt.Equal(fixedNow) || !stored.UpdatedAt.Equal(fixedNow) {
		t.Fatalf("stored timestamps = %+v", stored)
	}
}

func TestServiceClockAndThrottle(t *testing.T) {
	t.Parallel()

	current := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	repo := NewMemoryRepository()
	service := NewService(repo, func() time.Time { return current })

	principal := auth.Principal{
		UID:           "user-clock",
		Email:         strPtr("clock@example.com"),
		EmailVerified: true,
		DisplayName:   strPtr("Initial Name"),
		AuthProviders: []string{"google.com"},
	}

	// First login.
	u1, err := service.GetOrCreateCurrentUser(t.Context(), principal)
	if err != nil {
		t.Fatalf("first login error = %v", err)
	}
	initialTime := current

	// 59m59s later: no change.
	current = initialTime.Add(59*time.Minute + 59*time.Second)
	u2, err := service.GetOrCreateCurrentUser(t.Context(), principal)
	if err != nil {
		t.Fatalf("59m59s login error = %v", err)
	}
	if !u2.LastSeenAt.Equal(initialTime) || !u2.UpdatedAt.Equal(initialTime) {
		t.Fatalf("expected no timestamp change at 59m59s, got %+v", u2)
	}

	// 60m00s later: last_seen_at updates, updated_at stays at initialTime.
	current = initialTime.Add(time.Hour)
	u3, err := service.GetOrCreateCurrentUser(t.Context(), principal)
	if err != nil {
		t.Fatalf("60m00s login error = %v", err)
	}
	if !u3.LastSeenAt.Equal(current) {
		t.Fatalf("LastSeenAt = %v, want %v", u3.LastSeenAt, current)
	}
	if !u3.UpdatedAt.Equal(initialTime) {
		t.Fatalf("UpdatedAt = %v, want unchanged %v", u3.UpdatedAt, initialTime)
	}

	// Profile change 5m later: updated_at bumps, created_at stays at initialTime.
	prevLastSeen := current
	current = current.Add(5 * time.Minute)
	principal.DisplayName = strPtr("Updated Name")
	u4, err := service.GetOrCreateCurrentUser(t.Context(), principal)
	if err != nil {
		t.Fatalf("profile update login error = %v", err)
	}
	if !u4.UpdatedAt.Equal(current) {
		t.Fatalf("UpdatedAt = %v, want %v", u4.UpdatedAt, current)
	}
	if !u4.LastSeenAt.Equal(prevLastSeen) {
		t.Fatalf("LastSeenAt = %v, want unchanged %v", u4.LastSeenAt, prevLastSeen)
	}
	if !u4.CreatedAt.Equal(u1.CreatedAt) {
		t.Fatalf("CreatedAt = %v, want %v", u4.CreatedAt, u1.CreatedAt)
	}
}

func TestServiceDisabledAndDeletedAccountsNotMutated(t *testing.T) {
	t.Parallel()

	createdAt := time.Date(2026, 12, 19, 8, 0, 0, 0, time.UTC)
	now := createdAt.Add(2 * time.Hour)

	for _, status := range []UserStatus{UserStatusDisabled, UserStatusDeleted} {
		repo := NewMemoryRepository()
		seeded := User{
			ID:            "user-" + string(status),
			Email:         strPtr("seeded@example.com"),
			EmailVerified: true,
			DisplayName:   strPtr("Seeded User"),
			AvatarURL:     strPtr("https://example.com/seeded.png"),
			AuthProviders: []string{"google.com"},
			Status:        status,
			CreatedAt:     createdAt,
			UpdatedAt:     createdAt,
			LastSeenAt:    createdAt,
		}
		repo.Seed(seeded)

		service := NewService(repo, func() time.Time { return now })
		_, err := service.GetOrCreateCurrentUser(t.Context(), auth.Principal{
			UID:           seeded.ID,
			Email:         strPtr("new@example.com"),
			EmailVerified: false,
			DisplayName:   strPtr("New Name"),
			AuthProviders: []string{"password"},
		})
		if !errors.Is(err, ErrAccountDisabled) {
			t.Fatalf("status %q: error = %v, want ErrAccountDisabled", status, err)
		}

		stored, ok := repo.Get(seeded.ID)
		if !ok {
			t.Fatalf("status %q: seeded user disappeared", status)
		}
		if *stored.Email != *seeded.Email || *stored.DisplayName != *seeded.DisplayName ||
			!stored.UpdatedAt.Equal(createdAt) || !stored.LastSeenAt.Equal(createdAt) ||
			stored.Status != status {
			t.Fatalf("status %q: stored user was mutated: %+v", status, stored)
		}
	}
}

func TestServiceInvalidUIDAndRepoError(t *testing.T) {
	t.Parallel()

	service := NewService(NewMemoryRepository(), nil)
	_, err := service.GetOrCreateCurrentUser(t.Context(), auth.Principal{UID: "bad/uid"})
	if !errors.Is(err, ErrInvalidIdentity) {
		t.Fatalf("error = %v, want ErrInvalidIdentity", err)
	}

	sentinel := errors.New("firestore unavailable")
	errService := NewService(failingRepo{err: sentinel}, nil)
	_, err = errService.GetOrCreateCurrentUser(t.Context(), auth.Principal{UID: "valid-uid"})
	if !errors.Is(err, sentinel) {
		t.Fatalf("error = %v, want wrapped %v", err, sentinel)
	}
}
