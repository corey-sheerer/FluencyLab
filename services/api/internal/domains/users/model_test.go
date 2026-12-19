package users

import (
	"encoding/json"
	"errors"
	"slices"
	"testing"
	"time"
)

func strPtr(s string) *string {
	return &s
}

func TestUserStatusValid(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name   string
		status UserStatus
		want   bool
	}{
		{name: "active", status: UserStatusActive, want: true},
		{name: "disabled", status: UserStatusDisabled, want: true},
		{name: "deleted", status: UserStatusDeleted, want: true},
		{name: "empty", status: UserStatus(""), want: false},
		{name: "uppercase", status: UserStatus("ACTIVE"), want: false},
		{name: "unknown", status: UserStatus("suspended"), want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := tt.status.Valid(); got != tt.want {
				t.Fatalf("UserStatus(%q).Valid() = %v, want %v", tt.status, got, tt.want)
			}
		})
	}
}

func TestUserJSONContract(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 19, 15, 0, 0, 0, time.UTC)
	user := User{
		ID:            "user-123",
		Email:         nil,
		EmailVerified: false,
		DisplayName:   nil,
		AvatarURL:     nil,
		AuthProviders: []string{},
		Status:        UserStatusActive,
		CreatedAt:     now,
		UpdatedAt:     now,
		LastSeenAt:    now,
	}

	encoded, err := json.Marshal(user)
	if err != nil {
		t.Fatalf("json.Marshal() error = %v", err)
	}

	var decoded map[string]any
	if err := json.Unmarshal(encoded, &decoded); err != nil {
		t.Fatalf("json.Unmarshal() error = %v", err)
	}

	expectedKeys := []string{
		"id",
		"email",
		"email_verified",
		"display_name",
		"avatar_url",
		"auth_providers",
		"status",
		"created_at",
		"updated_at",
		"last_seen_at",
	}
	if len(decoded) != len(expectedKeys) {
		t.Fatalf("key count = %d, want %d; body = %s", len(decoded), len(expectedKeys), encoded)
	}
	for _, key := range expectedKeys {
		if _, ok := decoded[key]; !ok {
			t.Fatalf("missing key %q in %s", key, encoded)
		}
	}

	if decoded["email"] != nil || decoded["display_name"] != nil || decoded["avatar_url"] != nil {
		t.Fatalf("expected nullable strings to encode as null, got %s", encoded)
	}
	providers, ok := decoded["auth_providers"].([]any)
	if !ok || len(providers) != 0 {
		t.Fatalf("auth_providers = %#v, want empty array []", decoded["auth_providers"])
	}
}

func TestApplyIdentityUpsert_Create(t *testing.T) {
	t.Parallel()

	loc := time.FixedZone("UTC-5", -5*3600)
	now := time.Date(2026, 12, 19, 10, 30, 0, 0, loc)

	user, changed, err := applyIdentityUpsert(nil, IdentityInput{
		UID:           "uid-abc",
		Email:         strPtr("  learner@example.com  "),
		EmailVerified: true,
		DisplayName:   strPtr("   "),
		AvatarURL:     strPtr(" https://example.com/a.png "),
		AuthProviders: []string{"password", " google.com ", "", "password", "google.com"},
	}, now)
	if err != nil {
		t.Fatalf("applyIdentityUpsert() error = %v", err)
	}
	if !changed {
		t.Fatal("changed = false, want true")
	}
	if user.ID != "uid-abc" {
		t.Fatalf("ID = %q, want %q", user.ID, "uid-abc")
	}
	if user.Status != UserStatusActive {
		t.Fatalf("Status = %q, want %q", user.Status, UserStatusActive)
	}
	if user.Email == nil || *user.Email != "learner@example.com" {
		t.Fatalf("Email = %v, want trimmed email", user.Email)
	}
	if user.DisplayName != nil {
		t.Fatalf("DisplayName = %q, want nil for whitespace-only input", *user.DisplayName)
	}
	if user.AvatarURL == nil || *user.AvatarURL != "https://example.com/a.png" {
		t.Fatalf("AvatarURL = %v, want trimmed URL", user.AvatarURL)
	}
	if !slices.Equal(user.AuthProviders, []string{"google.com", "password"}) {
		t.Fatalf("AuthProviders = %#v, want [google.com password]", user.AuthProviders)
	}
	wantUTC := now.UTC()
	if !user.CreatedAt.Equal(wantUTC) || user.CreatedAt.Location() != time.UTC {
		t.Fatalf("CreatedAt = %v, want UTC %v", user.CreatedAt, wantUTC)
	}
	if !user.UpdatedAt.Equal(wantUTC) || !user.LastSeenAt.Equal(wantUTC) {
		t.Fatalf("UpdatedAt=%v LastSeenAt=%v, want %v", user.UpdatedAt, user.LastSeenAt, wantUTC)
	}
}

func TestApplyIdentityUpsert_EmptyProvidersNormalized(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 19, 15, 0, 0, 0, time.UTC)
	user, changed, err := applyIdentityUpsert(nil, IdentityInput{
		UID:           "uid-no-providers",
		AuthProviders: nil,
	}, now)
	if err != nil {
		t.Fatalf("applyIdentityUpsert() error = %v", err)
	}
	if !changed {
		t.Fatal("changed = false, want true")
	}
	if user.AuthProviders == nil || len(user.AuthProviders) != 0 {
		t.Fatalf("AuthProviders = %#v, want non-nil empty slice", user.AuthProviders)
	}
}

func TestApplyIdentityUpsert_InvalidUID(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 19, 15, 0, 0, 0, time.UTC)
	for _, uid := range []string{"", " ", "user/1", "..", "."} {
		_, changed, err := applyIdentityUpsert(nil, IdentityInput{UID: uid}, now)
		if !errors.Is(err, ErrInvalidIdentity) {
			t.Fatalf("uid %q: error = %v, want ErrInvalidIdentity", uid, err)
		}
		if changed {
			t.Fatalf("uid %q: changed = true, want false", uid)
		}
	}
}

func TestApplyIdentityUpsert_ExistingTransitions(t *testing.T) {
	t.Parallel()

	createdAt := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	baseUser := User{
		ID:            "uid-1",
		Email:         strPtr("ada@example.com"),
		EmailVerified: true,
		DisplayName:   strPtr("Ada"),
		AvatarURL:     strPtr("https://example.com/ada.png"),
		AuthProviders: []string{"google.com"},
		Status:        UserStatusActive,
		CreatedAt:     createdAt,
		UpdatedAt:     createdAt,
		LastSeenAt:    createdAt,
	}
	baseInput := IdentityInput{
		UID:           "uid-1",
		Email:         strPtr("ada@example.com"),
		EmailVerified: true,
		DisplayName:   strPtr("Ada"),
		AvatarURL:     strPtr("https://example.com/ada.png"),
		AuthProviders: []string{"google.com"},
	}

	t.Run("under_1h_no_profile_change_is_noop", func(t *testing.T) {
		t.Parallel()
		existing := cloneUser(baseUser)
		now := createdAt.Add(59*time.Minute + 59*time.Second)

		got, changed, err := applyIdentityUpsert(&existing, baseInput, now)
		if err != nil {
			t.Fatalf("error = %v", err)
		}
		if changed {
			t.Fatal("changed = true, want false at 59m59s")
		}
		if !got.UpdatedAt.Equal(createdAt) || !got.LastSeenAt.Equal(createdAt) {
			t.Fatalf("timestamps mutated: updated=%v last_seen=%v", got.UpdatedAt, got.LastSeenAt)
		}
	})

	t.Run("at_60m00s_updates_last_seen_without_bumping_updated_at", func(t *testing.T) {
		t.Parallel()
		existing := cloneUser(baseUser)
		now := createdAt.Add(time.Hour)

		got, changed, err := applyIdentityUpsert(&existing, baseInput, now)
		if err != nil {
			t.Fatalf("error = %v", err)
		}
		if !changed {
			t.Fatal("changed = false, want true at 60m00s")
		}
		if !got.LastSeenAt.Equal(now) {
			t.Fatalf("LastSeenAt = %v, want %v", got.LastSeenAt, now)
		}
		if !got.UpdatedAt.Equal(createdAt) {
			t.Fatalf("UpdatedAt = %v, want unchanged %v", got.UpdatedAt, createdAt)
		}
		if !got.CreatedAt.Equal(createdAt) || got.ID != "uid-1" || got.Status != UserStatusActive {
			t.Fatalf("immutable fields changed: %+v", got)
		}
	})

	t.Run("profile_change_bumps_updated_at_and_preserves_immutables", func(t *testing.T) {
		t.Parallel()
		existing := cloneUser(baseUser)
		now := createdAt.Add(5 * time.Minute)
		input := baseInput
		input.DisplayName = strPtr("Ada Lovelace")
		input.AvatarURL = strPtr("")

		got, changed, err := applyIdentityUpsert(&existing, input, now)
		if err != nil {
			t.Fatalf("error = %v", err)
		}
		if !changed {
			t.Fatal("changed = false, want true")
		}
		if got.DisplayName == nil || *got.DisplayName != "Ada Lovelace" {
			t.Fatalf("DisplayName = %v, want Ada Lovelace", got.DisplayName)
		}
		if got.AvatarURL != nil {
			t.Fatalf("AvatarURL = %q, want nil", *got.AvatarURL)
		}
		if !got.UpdatedAt.Equal(now) {
			t.Fatalf("UpdatedAt = %v, want %v", got.UpdatedAt, now)
		}
		if !got.LastSeenAt.Equal(createdAt) {
			t.Fatalf("LastSeenAt = %v, want unchanged %v", got.LastSeenAt, createdAt)
		}
		if !got.CreatedAt.Equal(createdAt) || got.ID != "uid-1" || got.Status != UserStatusActive {
			t.Fatalf("immutable fields changed: %+v", got)
		}
	})

	t.Run("providers_are_unioned_and_preserved", func(t *testing.T) {
		t.Parallel()
		existing := cloneUser(baseUser)
		existing.AuthProviders = []string{"password"}
		now := createdAt.Add(10 * time.Minute)
		input := baseInput
		input.AuthProviders = []string{"google.com"}

		got, changed, err := applyIdentityUpsert(&existing, input, now)
		if err != nil {
			t.Fatalf("error = %v", err)
		}
		if !changed {
			t.Fatal("changed = false, want true when provider added")
		}
		if !slices.Equal(got.AuthProviders, []string{"google.com", "password"}) {
			t.Fatalf("AuthProviders = %#v, want [google.com password]", got.AuthProviders)
		}

		// Subsequent call with only google.com still preserves password with changed=false.
		got2, changed2, err := applyIdentityUpsert(&got, input, now.Add(time.Minute))
		if err != nil {
			t.Fatalf("second error = %v", err)
		}
		if changed2 {
			t.Fatal("changed2 = true, want false")
		}
		if !slices.Equal(got2.AuthProviders, []string{"google.com", "password"}) {
			t.Fatalf("got2.AuthProviders = %#v, want [google.com password]", got2.AuthProviders)
		}
	})

	t.Run("disabled_and_deleted_accounts_reject_without_mutation", func(t *testing.T) {
		t.Parallel()
		for _, status := range []UserStatus{UserStatusDisabled, UserStatusDeleted} {
			existing := cloneUser(baseUser)
			existing.Status = status
			now := createdAt.Add(2 * time.Hour)
			input := baseInput
			input.DisplayName = strPtr("Changed Name")

			_, changed, err := applyIdentityUpsert(&existing, input, now)
			if !errors.Is(err, ErrAccountDisabled) {
				t.Fatalf("status %q: error = %v, want ErrAccountDisabled", status, err)
			}
			if changed {
				t.Fatalf("status %q: changed = true, want false", status)
			}
			if *existing.DisplayName != "Ada" || !existing.LastSeenAt.Equal(createdAt) {
				t.Fatalf("status %q: existing user mutated: %+v", status, existing)
			}
		}
	})
}
