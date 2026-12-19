// Package httperr writes RFC 7807 problem details for API errors.
package httperr

import (
	"log/slog"
	"net/http"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/jsonutil"
)

// ProblemDetail is the error document returned for every non-2xx response.
type ProblemDetail struct {
	Type      string            `json:"type"`
	Title     string            `json:"title"`
	Status    int               `json:"status"`
	Detail    string            `json:"detail"`
	ErrorCode string            `json:"error_code"`
	Errors    map[string]string `json:"errors,omitempty"`
}

// WriteProblem sends a problem document. Encoding failures are logged.
func WriteProblem(w http.ResponseWriter, status int, errorCode, title, detail string, fields map[string]string) {
	problem := ProblemDetail{
		Type:      "about:blank",
		Title:     title,
		Status:    status,
		Detail:    detail,
		ErrorCode: errorCode,
		Errors:    fields,
	}
	if err := jsonutil.WriteJSON(w, status, problem); err != nil {
		slog.Error("httperr.WriteProblem", "error", err)
	}
}

// BadRequest responds with 400.
func BadRequest(w http.ResponseWriter, detail string) {
	WriteProblem(w, http.StatusBadRequest, "bad_request", "Bad Request", detail, nil)
}

// Unauthorized responds with 401 and sets the Bearer WWW-Authenticate challenge.
func Unauthorized(w http.ResponseWriter, errorCode, detail string) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="fluencylab"`)
	WriteProblem(w, http.StatusUnauthorized, errorCode, "Unauthorized", detail, nil)
}

// UnauthorizedInvalidToken responds with 401 and sets the Bearer invalid_token challenge.
func UnauthorizedInvalidToken(w http.ResponseWriter, errorCode, detail string) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="fluencylab", error="invalid_token"`)
	WriteProblem(w, http.StatusUnauthorized, errorCode, "Unauthorized", detail, nil)
}

// Forbidden responds with 403.
func Forbidden(w http.ResponseWriter, errorCode, detail string) {
	WriteProblem(w, http.StatusForbidden, errorCode, "Forbidden", detail, nil)
}

// Validation responds with 400 and a field error map.
func Validation(w http.ResponseWriter, fields map[string]string) {
	WriteProblem(
		w,
		http.StatusBadRequest,
		"validation_error",
		"Bad Request",
		"One or more fields failed validation.",
		fields,
	)
}

// PayloadTooLarge responds with 413.
func PayloadTooLarge(w http.ResponseWriter, detail string) {
	WriteProblem(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Payload Too Large", detail, nil)
}

// Unavailable responds with 503.
func Unavailable(w http.ResponseWriter, errorCode, detail string) {
	WriteProblem(w, http.StatusServiceUnavailable, errorCode, "Service Unavailable", detail, nil)
}

// NotFound responds with 404.
func NotFound(w http.ResponseWriter, detail string) {
	WriteProblem(w, http.StatusNotFound, "not_found", "Not Found", detail, nil)
}

// FailedValidation responds with 422 and a field error map.
func FailedValidation(w http.ResponseWriter, fields map[string]string) {
	WriteProblem(
		w,
		http.StatusUnprocessableEntity,
		"validation_error",
		"Unprocessable Entity",
		"One or more fields failed validation.",
		fields,
	)
}

// ServerError logs the wrapped error and responds with a generic 500.
func ServerError(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("internal error", "error", err, "method", r.Method, "uri", r.URL.RequestURI())
	WriteProblem(
		w,
		http.StatusInternalServerError,
		"internal_error",
		"Internal Server Error",
		"The server encountered an unexpected error.",
		nil,
	)
}
