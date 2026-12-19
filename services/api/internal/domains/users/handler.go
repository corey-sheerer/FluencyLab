package users

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/jsonutil"
)

// Handler serves authenticated user endpoints.
type Handler struct {
	service *Service
	logger  *slog.Logger
}

// NewHandler returns a users HTTP handler. When logger is nil, slog.Default() is used.
func NewHandler(service *Service, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.Default()
	}
	return &Handler{
		service: service,
		logger:  logger,
	}
}

// Register attaches user routes to mux.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/me", h.GetMe)
}

// GetMe handles GET /v1/me by returning the authenticated user's profile.
func (h *Handler) GetMe(w http.ResponseWriter, r *http.Request) {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		httperr.Unauthorized(w, "unauthorized", "authentication required")
		return
	}

	user, err := h.service.GetOrCreateCurrentUser(r.Context(), principal)
	if err != nil {
		switch {
		case errors.Is(err, ErrAccountDisabled):
			httperr.Forbidden(w, "account_disabled", "this account is not active")
		case errors.Is(err, ErrInvalidIdentity):
			httperr.UnauthorizedInvalidToken(w, "invalid_token", "invalid user identity")
		default:
			h.logger.Error("users.Handler.GetMe",
				"error", err,
				"method", r.Method,
				"uri", r.URL.RequestURI(),
			)
			httperr.WriteProblem(
				w,
				http.StatusInternalServerError,
				"internal_error",
				"Internal Server Error",
				"The server encountered an unexpected error.",
				nil,
			)
		}
		return
	}

	if err := jsonutil.WriteJSON(w, http.StatusOK, user); err != nil {
		h.logger.Error("users.Handler.GetMe: write response",
			"error", err,
			"method", r.Method,
			"uri", r.URL.RequestURI(),
		)
	}
}
