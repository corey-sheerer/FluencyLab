package users

import (
	"bytes"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
)

func TestHandlerGetMe(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 19, 17, 0, 0, 0, time.UTC)

	t.Run("unauthenticated_returns_401", func(t *testing.T) {
		t.Parallel()

		mux := http.NewServeMux()
		h := NewHandler(NewService(NewMemoryRepository(), func() time.Time { return now }), nil)
		h.Register(mux)

		req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
		if got := rec.Header().Get("WWW-Authenticate"); got == "" {
			t.Fatal("missing WWW-Authenticate header")
		}
		var problem httperr.ProblemDetail
		if err := json.Unmarshal(rec.Body.Bytes(), &problem); err != nil {
			t.Fatalf("unmarshal problem: %v", err)
		}
		if problem.ErrorCode != "unauthorized" || problem.Status != http.StatusUnauthorized {
			t.Fatalf("problem = %+v", problem)
		}
	})

	t.Run("invalid_identity_returns_401_invalid_token", func(t *testing.T) {
		t.Parallel()

		mux := http.NewServeMux()
		h := NewHandler(NewService(NewMemoryRepository(), func() time.Time { return now }), nil)
		h.Register(mux)

		req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
		req = req.WithContext(auth.WithPrincipal(req.Context(), auth.Principal{UID: "invalid/uid"}))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
		if got := rec.Header().Get("WWW-Authenticate"); !strings.Contains(got, `error="invalid_token"`) {
			t.Fatalf("WWW-Authenticate = %q, want invalid_token", got)
		}
		var problem httperr.ProblemDetail
		if err := json.Unmarshal(rec.Body.Bytes(), &problem); err != nil {
			t.Fatalf("unmarshal problem: %v", err)
		}
		if problem.ErrorCode != "invalid_token" {
			t.Fatalf("problem = %+v", problem)
		}
	})

	t.Run("active_user_returns_200_matching_openapi", func(t *testing.T) {
		t.Parallel()

		mux := http.NewServeMux()
		h := NewHandler(NewService(NewMemoryRepository(), func() time.Time { return now }), nil)
		h.Register(mux)

		req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
		req = req.WithContext(auth.WithPrincipal(req.Context(), auth.Principal{
			UID:           "user-active-1",
			Email:         strPtr("learner@example.com"),
			EmailVerified: true,
			DisplayName:   strPtr("Learner"),
			AvatarURL:     nil,
			AuthProviders: nil,
		}))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
		}
		if ct := rec.Header().Get("Content-Type"); ct != "application/json; charset=utf-8" {
			t.Fatalf("Content-Type = %q", ct)
		}

		var body map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("unmarshal response: %v", err)
		}
		for _, key := range []string{
			"id", "email", "email_verified", "display_name", "avatar_url",
			"auth_providers", "status", "created_at", "updated_at", "last_seen_at",
		} {
			if _, ok := body[key]; !ok {
				t.Fatalf("missing key %q in %s", key, rec.Body.String())
			}
		}
		if body["id"] != "user-active-1" || body["status"] != "active" {
			t.Fatalf("unexpected user fields: %#v", body)
		}
		if providers, ok := body["auth_providers"].([]any); !ok || len(providers) != 0 {
			t.Fatalf("auth_providers = %#v, want empty array []", body["auth_providers"])
		}
		if body["avatar_url"] != nil {
			t.Fatalf("avatar_url = %#v, want nil", body["avatar_url"])
		}
	})

	t.Run("disabled_and_deleted_users_return_403", func(t *testing.T) {
		t.Parallel()

		for _, status := range []UserStatus{UserStatusDisabled, UserStatusDeleted} {
			repo := NewMemoryRepository()
			uid := "user-" + string(status)
			repo.Seed(User{
				ID:            uid,
				AuthProviders: []string{"google.com"},
				Status:        status,
				CreatedAt:     now.Add(-time.Hour),
				UpdatedAt:     now.Add(-time.Hour),
				LastSeenAt:    now.Add(-time.Hour),
			})

			mux := http.NewServeMux()
			h := NewHandler(NewService(repo, func() time.Time { return now }), nil)
			h.Register(mux)

			req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
			req = req.WithContext(auth.WithPrincipal(req.Context(), auth.Principal{UID: uid}))
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)

			if rec.Code != http.StatusForbidden {
				t.Fatalf("status %q: HTTP status = %d, want 403", status, rec.Code)
			}
			var problem httperr.ProblemDetail
			if err := json.Unmarshal(rec.Body.Bytes(), &problem); err != nil {
				t.Fatalf("unmarshal problem: %v", err)
			}
			if problem.ErrorCode != "account_disabled" || problem.Status != http.StatusForbidden {
				t.Fatalf("status %q: problem = %+v", status, problem)
			}
		}
	})

	t.Run("repository_error_returns_500_without_logging_pii_or_tokens", func(t *testing.T) {
		t.Parallel()

		var logBuf bytes.Buffer
		logger := slog.New(slog.NewJSONHandler(&logBuf, nil))

		mux := http.NewServeMux()
		h := NewHandler(NewService(failingRepo{err: errors.New("backend timeout")}, nil), logger)
		h.Register(mux)

		req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
		req.Header.Set("Authorization", "Bearer super-secret-jwt")
		req = req.WithContext(auth.WithPrincipal(req.Context(), auth.Principal{
			UID:         "uid-secret",
			Email:       strPtr("pii-email@example.com"),
			DisplayName: strPtr("PII Name"),
			AvatarURL:   strPtr("https://example.com/pii.png"),
		}))
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)

		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("status = %d, want 500", rec.Code)
		}
		var problem httperr.ProblemDetail
		if err := json.Unmarshal(rec.Body.Bytes(), &problem); err != nil {
			t.Fatalf("unmarshal problem: %v", err)
		}
		if problem.ErrorCode != "internal_error" || problem.Status != http.StatusInternalServerError {
			t.Fatalf("problem = %+v", problem)
		}

		logged := logBuf.String()
		if logged == "" {
			t.Fatal("expected error log entry, got empty log output")
		}
		for _, forbidden := range []string{"super-secret-jwt", "pii-email@example.com", "PII Name", "https://example.com/pii.png"} {
			if strings.Contains(logged, forbidden) {
				t.Fatalf("log output leaked sensitive value %q: %s", forbidden, logged)
			}
		}
	})
}
