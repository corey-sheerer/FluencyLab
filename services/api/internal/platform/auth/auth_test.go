package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"testing"

	firebaseauth "firebase.google.com/go/v4/auth"
)

func strPtr(s string) *string {
	return &s
}

func TestValidateUserID(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name    string
		id      string
		wantErr bool
	}{
		{name: "valid firebase uid", id: "abc123XYZ_user-01", wantErr: false},
		{name: "valid max length 128", id: strings.Repeat("a", 128), wantErr: false},
		{name: "valid contains dot inside", id: "user.name", wantErr: false},
		{name: "empty", id: "", wantErr: true},
		{name: "whitespace only", id: "   ", wantErr: true},
		{name: "leading space", id: " user1", wantErr: true},
		{name: "trailing space", id: "user1 ", wantErr: true},
		{name: "trailing newline", id: "user1\n", wantErr: true},
		{name: "exceeds 128 bytes", id: strings.Repeat("a", 129), wantErr: true},
		{name: "contains slash", id: "users/123", wantErr: true},
		{name: "single dot", id: ".", wantErr: true},
		{name: "double dot", id: "..", wantErr: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			err := ValidateUserID(tt.id)
			if (err != nil) != tt.wantErr {
				t.Fatalf("ValidateUserID(%q) error = %v, wantErr=%v", tt.id, err, tt.wantErr)
			}
		})
	}
}

func TestPrincipalContextRoundTrip(t *testing.T) {
	t.Parallel()

	if _, ok := PrincipalFromContext(context.Background()); ok {
		t.Fatal("expected no principal in background context")
	}

	// Verify nil context does not panic.
	if _, ok := PrincipalFromContext(nil); ok { //nolint:staticcheck // explicitly verifying nil-context guard
		t.Fatal("expected no principal in nil context")
	}

	want := Principal{
		UID:           "user-123",
		Email:         strPtr("learner@example.com"),
		EmailVerified: true,
		DisplayName:   strPtr("Ada"),
		AvatarURL:     strPtr("https://example.com/avatar.png"),
		AuthProviders: []string{"google.com"},
	}

	ctx := WithPrincipal(context.Background(), want)
	// Mutating original slice/pointer after WithPrincipal must not mutate stored principal.
	want.AuthProviders[0] = "mutated"
	*want.Email = "mutated@example.com"

	got, ok := PrincipalFromContext(ctx)
	if !ok {
		t.Fatal("expected principal in context")
	}
	if got.AuthProviders[0] != "google.com" || *got.Email != "learner@example.com" {
		t.Fatalf("PrincipalFromContext() mutated via original = %#v", got)
	}

	// Mutating retrieved slice must not mutate stored principal on subsequent reads.
	got.AuthProviders[0] = "mutated-again"
	got2, ok := PrincipalFromContext(ctx)
	if !ok || got2.AuthProviders[0] != "google.com" {
		t.Fatalf("PrincipalFromContext() mutated across reads = (%v, %#v)", ok, got2)
	}
}

func TestExtractProvidersAndNormalizeFirebaseToken(t *testing.T) {
	t.Parallel()

	t.Run("extractProviders deduplicates sorts and normalizes empty", func(t *testing.T) {
		t.Parallel()

		tests := []struct {
			name string
			info firebaseauth.FirebaseInfo
			want []string
		}{
			{
				name: "empty info returns non-nil empty slice",
				info: firebaseauth.FirebaseInfo{},
				want: []string{},
			},
			{
				name: "deduplicates sign_in_provider and identities and sorts",
				info: firebaseauth.FirebaseInfo{
					SignInProvider: "google.com",
					Identities: map[string]any{
						"google.com": []any{"123"},
						"email":      []any{"a@example.com"},
						"apple.com":  []any{"456"},
						"  ":         []any{"ignored"},
					},
				},
				want: []string{"apple.com", "email", "google.com"},
			},
		}

		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()

				got := extractProviders(tt.info)
				if got == nil {
					t.Fatal("extractProviders() returned nil slice, want non-nil")
				}
				if !reflect.DeepEqual(got, tt.want) {
					t.Fatalf("extractProviders() = %#v, want %#v", got, tt.want)
				}
			})
		}
	})

	t.Run("principalFromFirebaseToken normalizes claims and validates UID", func(t *testing.T) {
		t.Parallel()

		tests := []struct {
			name    string
			token   *firebaseauth.Token
			want    Principal
			wantErr error
		}{
			{
				name:    "nil token returns ErrInvalidToken",
				token:   nil,
				wantErr: ErrInvalidToken,
			},
			{
				name: "invalid UID returns ErrInvalidToken",
				token: &firebaseauth.Token{
					UID: "bad/uid",
				},
				wantErr: ErrInvalidToken,
			},
			{
				name: "full claims trimmed and normalized",
				token: &firebaseauth.Token{
					UID: "uid-42",
					Firebase: firebaseauth.FirebaseInfo{
						SignInProvider: "google.com",
						Identities: map[string]any{
							"google.com": []any{"111"},
							"password":   []any{"a@b.com"},
						},
					},
					Claims: map[string]any{
						"email":          "  ada@example.com ",
						"email_verified": true,
						"name":           "  Ada Lovelace  ",
						"picture":        " https://example.com/ada.jpg ",
					},
				},
				want: Principal{
					UID:           "uid-42",
					Email:         strPtr("ada@example.com"),
					EmailVerified: true,
					DisplayName:   strPtr("Ada Lovelace"),
					AvatarURL:     strPtr("https://example.com/ada.jpg"),
					AuthProviders: []string{"google.com", "password"},
				},
			},
			{
				name: "blank or wrong-typed optional claims become nil",
				token: &firebaseauth.Token{
					UID: "uid-99",
					Claims: map[string]any{
						"email":          "   ",
						"email_verified": "true",
						"name":           123,
						"picture":        "",
					},
				},
				want: Principal{
					UID:           "uid-99",
					Email:         nil,
					EmailVerified: false,
					DisplayName:   nil,
					AvatarURL:     nil,
					AuthProviders: []string{},
				},
			},
		}

		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()

				got, err := principalFromFirebaseToken(tt.token)
				if tt.wantErr != nil {
					if !errors.Is(err, tt.wantErr) {
						t.Fatalf("err = %v, want errors.Is(%v)", err, tt.wantErr)
					}
					return
				}
				if err != nil {
					t.Fatalf("unexpected error = %v", err)
				}
				if !reflect.DeepEqual(got, tt.want) {
					t.Fatalf("principal = %#v, want %#v", got, tt.want)
				}
			})
		}
	})
}

func TestNewFirebaseTokenVerifierEmulatorInit(t *testing.T) {
	t.Run("requires non-empty projectID", func(t *testing.T) {
		if _, err := NewFirebaseTokenVerifier(context.Background(), "  "); err == nil {
			t.Fatal("expected error for empty projectID")
		}
	})

	t.Run("initializes cleanly with emulator host and no ADC credentials", func(t *testing.T) {
		t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
		t.Setenv("GOOGLE_APPLICATION_CREDENTIALS", "")

		v, err := NewFirebaseTokenVerifier(context.Background(), "demo-fluencylab")
		if err != nil {
			t.Fatalf("NewFirebaseTokenVerifier() error = %v", err)
		}
		if v == nil || v.client == nil {
			t.Fatal("expected initialized FirebaseTokenVerifier")
		}

		if _, err := v.VerifyIDToken(context.Background(), "   "); !errors.Is(err, ErrInvalidToken) {
			t.Fatalf("VerifyIDToken(blank) err = %v, want ErrInvalidToken", err)
		}

		const malformedToken = "not-a-jwt"
		_, verifyErr := v.VerifyIDToken(context.Background(), malformedToken)
		if !errors.Is(verifyErr, ErrInvalidToken) {
			t.Fatalf("VerifyIDToken(%q) err = %v, want ErrInvalidToken", malformedToken, verifyErr)
		}
		if strings.Contains(verifyErr.Error(), malformedToken) {
			t.Fatalf("VerifyIDToken error leaked raw token %q: %v", malformedToken, verifyErr)
		}
	})
}

func TestMemoryTokenVerifier(t *testing.T) {
	t.Parallel()

	p1 := Principal{
		UID:           "uid-1",
		Email:         strPtr("one@example.com"),
		EmailVerified: true,
		AuthProviders: []string{"google.com"},
	}

	v := NewMemoryTokenVerifier(map[string]Principal{"tok-1": p1})

	// Mutating original slice after seeding must not affect stored principal.
	p1.AuthProviders[0] = "mutated"
	got, err := v.VerifyIDToken(context.Background(), "tok-1")
	if err != nil {
		t.Fatalf("VerifyIDToken(tok-1) error = %v", err)
	}
	if got.AuthProviders[0] != "google.com" {
		t.Fatalf("AuthProviders = %v, want [google.com]", got.AuthProviders)
	}

	if _, err := v.VerifyIDToken(context.Background(), "missing"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("VerifyIDToken(missing) err = %v, want ErrInvalidToken", err)
	}

	v.Set("tok-2", Principal{UID: "uid-2"})
	got2, err := v.VerifyIDToken(context.Background(), "tok-2")
	if err != nil {
		t.Fatalf("VerifyIDToken(tok-2) error = %v", err)
	}
	if got2.AuthProviders == nil || len(got2.AuthProviders) != 0 {
		t.Fatalf("AuthProviders = %#v, want empty non-nil slice", got2.AuthProviders)
	}

	v.Delete("tok-2")
	if _, err := v.VerifyIDToken(context.Background(), "tok-2"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("VerifyIDToken(deleted tok-2) err = %v, want ErrInvalidToken", err)
	}

	var nilVerifier *MemoryTokenVerifier
	if _, err := nilVerifier.VerifyIDToken(context.Background(), "tok-1"); err == nil {
		t.Fatal("expected error for nil MemoryTokenVerifier receiver")
	}

	canceledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := v.VerifyIDToken(canceledCtx, "tok-1"); !errors.Is(err, context.Canceled) {
		t.Fatalf("VerifyIDToken(canceled) err = %v, want context.Canceled", err)
	}

	// Concurrent Set / VerifyIDToken race check.
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			tok := "tok-concurrent"
			if i%2 == 0 {
				v.Set(tok, Principal{UID: "uid-c", AuthProviders: []string{"google.com"}})
			} else {
				_, _ = v.VerifyIDToken(context.Background(), tok)
			}
		}(i)
	}
	wg.Wait()
}

type stubVerifier struct {
	fn func(ctx context.Context, idToken string) (Principal, error)
}

func (s stubVerifier) VerifyIDToken(ctx context.Context, idToken string) (Principal, error) {
	return s.fn(ctx, idToken)
}

func TestRequireAuthAndOptionalAuth(t *testing.T) {
	t.Parallel()

	const validToken = "secret.jwt.valid-token-value"
	const invalidToken = "secret.jwt.invalid-token-value"
	validPrincipal := Principal{
		UID:           "user-abc",
		Email:         strPtr("user@example.com"),
		EmailVerified: true,
		AuthProviders: []string{"google.com"},
	}

	verifier := NewMemoryTokenVerifier(map[string]Principal{
		validToken: validPrincipal,
	})

	tests := []struct {
		name           string
		required       bool
		authHeaders    []string
		verifier       TokenVerifier
		wantStatus     int
		wantNextCalled bool
		wantUID        string
		wantErrorCode  string
		wantWWWAuth    string
		secretToRedact string
	}{
		{
			name:           "RequireAuth rejects missing Authorization header",
			required:       true,
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
		},
		{
			name:           "RequireAuth rejects empty Authorization header",
			required:       true,
			authHeaders:    []string{""},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
		},
		{
			name:           "RequireAuth rejects non-Bearer scheme",
			required:       true,
			authHeaders:    []string{"Basic dXNlcjpwYXNz"},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
			secretToRedact: "dXNlcjpwYXNz",
		},
		{
			name:           "RequireAuth rejects Bearer with empty token",
			required:       true,
			authHeaders:    []string{"Bearer   "},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
		},
		{
			name:           "RequireAuth rejects Bearer with extra whitespace segment",
			required:       true,
			authHeaders:    []string{"Bearer " + validToken + " extra"},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
			secretToRedact: validToken,
		},
		{
			name:           "RequireAuth rejects multiple Authorization headers",
			required:       true,
			authHeaders:    []string{"Bearer " + validToken, "Bearer " + validToken},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
			secretToRedact: validToken,
		},
		{
			name:           "RequireAuth rejects invalid token with invalid_token challenge",
			required:       true,
			authHeaders:    []string{"Bearer " + invalidToken},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "invalid_token",
			wantWWWAuth:    `Bearer realm="fluencylab", error="invalid_token"`,
			secretToRedact: invalidToken,
		},
		{
			name:           "RequireAuth fails closed with 500 when verifier is nil and no header",
			required:       true,
			verifier:       nil,
			wantStatus:     http.StatusInternalServerError,
			wantNextCalled: false,
			wantErrorCode:  "internal_error",
		},
		{
			name:           "RequireAuth fails closed with 500 when verifier is nil and Bearer token present",
			required:       true,
			authHeaders:    []string{"Bearer " + validToken},
			verifier:       nil,
			wantStatus:     http.StatusInternalServerError,
			wantNextCalled: false,
			wantErrorCode:  "internal_error",
			secretToRedact: validToken,
		},
		{
			name:           "OptionalAuth fails closed with 500 when verifier is nil and Bearer token present",
			required:       false,
			authHeaders:    []string{"Bearer " + validToken},
			verifier:       nil,
			wantStatus:     http.StatusInternalServerError,
			wantNextCalled: false,
			wantErrorCode:  "internal_error",
			secretToRedact: validToken,
		},
		{
			name:           "RequireAuth accepts valid Bearer token",
			required:       true,
			authHeaders:    []string{"Bearer " + validToken},
			verifier:       verifier,
			wantStatus:     http.StatusOK,
			wantNextCalled: true,
			wantUID:        "user-abc",
			secretToRedact: validToken,
		},
		{
			name:           "RequireAuth accepts case-insensitive bearer scheme",
			required:       true,
			authHeaders:    []string{"bearer " + validToken},
			verifier:       verifier,
			wantStatus:     http.StatusOK,
			wantNextCalled: true,
			wantUID:        "user-abc",
			secretToRedact: validToken,
		},
		{
			name:     "RequireAuth returns 500 on unexpected verifier error",
			required: true,
			authHeaders: []string{
				"Bearer " + validToken,
			},
			verifier: stubVerifier{fn: func(context.Context, string) (Principal, error) {
				return Principal{}, errors.New("jwks endpoint unreachable")
			}},
			wantStatus:     http.StatusInternalServerError,
			wantNextCalled: false,
			wantErrorCode:  "internal_error",
			secretToRedact: validToken,
		},
		{
			name:           "OptionalAuth passes through absent Authorization header as anonymous",
			required:       false,
			verifier:       verifier,
			wantStatus:     http.StatusOK,
			wantNextCalled: true,
			wantUID:        "",
		},
		{
			name:           "OptionalAuth attaches principal for valid Bearer token",
			required:       false,
			authHeaders:    []string{"Bearer " + validToken},
			verifier:       verifier,
			wantStatus:     http.StatusOK,
			wantNextCalled: true,
			wantUID:        "user-abc",
			secretToRedact: validToken,
		},
		{
			name:           "OptionalAuth rejects malformed Authorization header with 401",
			required:       false,
			authHeaders:    []string{"Basic dXNlcjpwYXNz"},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "unauthorized",
			wantWWWAuth:    `Bearer realm="fluencylab"`,
			secretToRedact: "dXNlcjpwYXNz",
		},
		{
			name:           "OptionalAuth rejects invalid Bearer token with 401 instead of anonymous fallback",
			required:       false,
			authHeaders:    []string{"Bearer " + invalidToken},
			verifier:       verifier,
			wantStatus:     http.StatusUnauthorized,
			wantNextCalled: false,
			wantErrorCode:  "invalid_token",
			wantWWWAuth:    `Bearer realm="fluencylab", error="invalid_token"`,
			secretToRedact: invalidToken,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			var logBuf bytes.Buffer
			logger := slog.New(slog.NewJSONHandler(&logBuf, nil))

			nextCalled := false
			var gotUID string
			var hasPrincipal bool

			next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				nextCalled = true
				p, ok := PrincipalFromContext(r.Context())
				hasPrincipal = ok
				gotUID = p.UID
				w.WriteHeader(http.StatusOK)
			})

			mw := OptionalAuth(tt.verifier, logger)
			if tt.required {
				mw = RequireAuth(tt.verifier, logger)
			}

			req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
			for _, h := range tt.authHeaders {
				req.Header.Add("Authorization", h)
			}
			rec := httptest.NewRecorder()
			mw(next).ServeHTTP(rec, req)

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d (body=%s)", rec.Code, tt.wantStatus, rec.Body.String())
			}
			if nextCalled != tt.wantNextCalled {
				t.Fatalf("nextCalled = %v, want %v", nextCalled, tt.wantNextCalled)
			}
			if tt.wantNextCalled {
				if tt.wantUID == "" && hasPrincipal {
					t.Fatalf("expected anonymous request, got principal UID=%q", gotUID)
				}
				if tt.wantUID != "" && (!hasPrincipal || gotUID != tt.wantUID) {
					t.Fatalf("principal = (%v, %q), want (true, %q)", hasPrincipal, gotUID, tt.wantUID)
				}
			}
			if tt.wantErrorCode != "" {
				var problem struct {
					Status    int    `json:"status"`
					ErrorCode string `json:"error_code"`
				}
				if err := json.Unmarshal(rec.Body.Bytes(), &problem); err != nil {
					t.Fatalf("unmarshal ProblemDetail: %v (body=%s)", err, rec.Body.String())
				}
				if problem.Status != tt.wantStatus || problem.ErrorCode != tt.wantErrorCode {
					t.Fatalf("problem = %+v, want status=%d error_code=%q", problem, tt.wantStatus, tt.wantErrorCode)
				}
			}
			if gotWWWAuth := rec.Header().Get("WWW-Authenticate"); gotWWWAuth != tt.wantWWWAuth {
				t.Fatalf("WWW-Authenticate = %q, want %q", gotWWWAuth, tt.wantWWWAuth)
			}
			if tt.secretToRedact != "" {
				if strings.Contains(logBuf.String(), tt.secretToRedact) {
					t.Fatalf("logs leaked raw token/credential: %s", logBuf.String())
				}
				if strings.Contains(rec.Body.String(), tt.secretToRedact) {
					t.Fatalf("response body leaked raw token/credential: %s", rec.Body.String())
				}
			}
			if strings.Contains(strings.ToLower(logBuf.String()), "bearer ") {
				t.Fatalf("logs leaked Authorization header value: %s", logBuf.String())
			}
		})
	}
}
