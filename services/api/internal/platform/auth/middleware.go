package auth

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
)

// RequireAuth enforces a valid Bearer ID token on every request and attaches
// the verified Principal to the request context.
func RequireAuth(verifier TokenVerifier, logger *slog.Logger) func(http.Handler) http.Handler {
	return authMiddleware(verifier, logger, true)
}

// OptionalAuth allows requests with no Authorization header to proceed anonymously,
// while validating any presented Authorization header and rejecting invalid ones with 401.
func OptionalAuth(verifier TokenVerifier, logger *slog.Logger) func(http.Handler) http.Handler {
	return authMiddleware(verifier, logger, false)
}

func authMiddleware(verifier TokenVerifier, logger *slog.Logger, required bool) func(http.Handler) http.Handler {
	if logger == nil {
		logger = slog.Default()
	}

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if required && verifier == nil {
				writeInternalAuthError(w, r, logger, "auth verifier is nil", nil)
				return
			}

			token, present, reason, detail := extractBearerToken(r)
			if !present {
				if !required {
					next.ServeHTTP(w, r)
					return
				}
				logger.Warn("authentication rejected",
					"reason", reason,
					"method", r.Method,
					"uri", r.URL.RequestURI(),
				)
				httperr.Unauthorized(w, "unauthorized", detail)
				return
			}

			if reason != "" {
				logger.Warn("authentication rejected",
					"reason", reason,
					"method", r.Method,
					"uri", r.URL.RequestURI(),
				)
				httperr.Unauthorized(w, "unauthorized", detail)
				return
			}

			if verifier == nil {
				writeInternalAuthError(w, r, logger, "auth verifier is nil", nil)
				return
			}

			principal, err := verifier.VerifyIDToken(r.Context(), token)
			if err != nil {
				if errors.Is(err, ErrInvalidToken) {
					logger.Warn("authentication rejected",
						"reason", "invalid_token",
						"method", r.Method,
						"uri", r.URL.RequestURI(),
					)
					httperr.UnauthorizedInvalidToken(
						w,
						"invalid_token",
						"The provided bearer token is invalid or expired.",
					)
					return
				}

				writeInternalAuthError(w, r, logger, "auth token verification error", err)
				return
			}

			next.ServeHTTP(w, r.WithContext(WithPrincipal(r.Context(), principal)))
		})
	}
}

func writeInternalAuthError(w http.ResponseWriter, r *http.Request, logger *slog.Logger, msg string, err error) {
	if err != nil {
		logger.Error(msg,
			"error", err,
			"method", r.Method,
			"uri", r.URL.RequestURI(),
		)
	} else {
		logger.Error(msg,
			"method", r.Method,
			"uri", r.URL.RequestURI(),
		)
	}
	httperr.WriteProblem(
		w,
		http.StatusInternalServerError,
		"internal_error",
		"Internal Server Error",
		"The server encountered an unexpected error.",
		nil,
	)
}

func extractBearerToken(r *http.Request) (token string, present bool, reason string, detail string) {
	values := r.Header.Values("Authorization")
	if len(values) == 0 {
		return "", false, "missing_authorization", "Authentication is required."
	}
	if len(values) > 1 {
		return "", true, "multiple_authorization_headers", "Multiple Authorization headers are not allowed."
	}

	trimmed := strings.TrimSpace(values[0])
	if trimmed == "" {
		return "", true, "empty_authorization", "Authorization header must not be empty."
	}

	scheme, rest, ok := strings.Cut(trimmed, " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") {
		return "", true, "malformed_authorization", "Authorization header must use Bearer scheme."
	}

	token = strings.TrimSpace(rest)
	if token == "" || strings.ContainsAny(token, " \t\r\n") {
		return "", true, "malformed_bearer_token", "Authorization header must contain a single Bearer token."
	}
	return token, true, "", ""
}
