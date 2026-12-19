package auth

import (
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"

	firebase "firebase.google.com/go/v4"
	firebaseauth "firebase.google.com/go/v4/auth"
	"google.golang.org/api/option"
)

// FirebaseTokenVerifier verifies Firebase ID tokens via the Firebase Admin Go SDK.
type FirebaseTokenVerifier struct {
	client *firebaseauth.Client
}

// NewFirebaseTokenVerifier constructs a stateless Firebase ID token verifier for projectID.
// When FIREBASE_AUTH_EMULATOR_HOST is set, it initializes without Application Default Credentials.
func NewFirebaseTokenVerifier(ctx context.Context, projectID string) (*FirebaseTokenVerifier, error) {
	projectID = strings.TrimSpace(projectID)
	if projectID == "" {
		return nil, errors.New("auth.NewFirebaseTokenVerifier: projectID is required")
	}

	var opts []option.ClientOption
	if os.Getenv("FIREBASE_AUTH_EMULATOR_HOST") != "" {
		opts = append(opts, option.WithoutAuthentication())
	}

	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, opts...)
	if err != nil {
		return nil, fmt.Errorf("auth.NewFirebaseTokenVerifier: new app: %w", err)
	}
	client, err := app.Auth(ctx)
	if err != nil {
		return nil, fmt.Errorf("auth.NewFirebaseTokenVerifier: auth client: %w", err)
	}

	return &FirebaseTokenVerifier{client: client}, nil
}

// VerifyIDToken verifies the signature, issuer, audience, and timestamps of idToken
// without performing a per-request revocation RPC.
func (v *FirebaseTokenVerifier) VerifyIDToken(ctx context.Context, idToken string) (Principal, error) {
	if v == nil || v.client == nil {
		return Principal{}, errors.New("auth.FirebaseTokenVerifier.VerifyIDToken: verifier is not initialized")
	}
	if strings.TrimSpace(idToken) == "" {
		return Principal{}, fmt.Errorf("auth.FirebaseTokenVerifier.VerifyIDToken: %w: empty token", ErrInvalidToken)
	}

	token, err := v.client.VerifyIDToken(ctx, idToken)
	if err != nil {
		if firebaseauth.IsIDTokenInvalid(err) {
			return Principal{}, fmt.Errorf("auth.FirebaseTokenVerifier.VerifyIDToken: %w: %w", ErrInvalidToken, err)
		}
		return Principal{}, fmt.Errorf("auth.FirebaseTokenVerifier.VerifyIDToken: %w", err)
	}

	principal, err := principalFromFirebaseToken(token)
	if err != nil {
		return Principal{}, fmt.Errorf("auth.FirebaseTokenVerifier.VerifyIDToken: %w", err)
	}
	return principal, nil
}

func principalFromFirebaseToken(token *firebaseauth.Token) (Principal, error) {
	if token == nil {
		return Principal{}, fmt.Errorf("%w: nil token", ErrInvalidToken)
	}
	if err := ValidateUserID(token.UID); err != nil {
		return Principal{}, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}

	return Principal{
		UID:           token.UID,
		Email:         optionalStringClaim(token.Claims, "email"),
		EmailVerified: boolClaim(token.Claims, "email_verified"),
		DisplayName:   optionalStringClaim(token.Claims, "name"),
		AvatarURL:     optionalStringClaim(token.Claims, "picture"),
		AuthProviders: extractProviders(token.Firebase),
	}, nil
}

func extractProviders(info firebaseauth.FirebaseInfo) []string {
	seen := make(map[string]struct{}, 1+len(info.Identities))
	if p := strings.TrimSpace(info.SignInProvider); p != "" {
		seen[p] = struct{}{}
	}
	for provider := range info.Identities {
		if p := strings.TrimSpace(provider); p != "" {
			seen[p] = struct{}{}
		}
	}
	if len(seen) == 0 {
		return []string{}
	}

	providers := make([]string, 0, len(seen))
	for provider := range seen {
		providers = append(providers, provider)
	}
	slices.Sort(providers)
	return providers
}

func optionalStringClaim(claims map[string]any, key string) *string {
	if claims == nil {
		return nil
	}
	raw, ok := claims[key]
	if !ok || raw == nil {
		return nil
	}
	str, ok := raw.(string)
	if !ok {
		return nil
	}
	trimmed := strings.TrimSpace(str)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func boolClaim(claims map[string]any, key string) bool {
	if claims == nil {
		return false
	}
	val, ok := claims[key].(bool)
	return ok && val
}
