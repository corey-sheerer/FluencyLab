package httperr

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestProblemHelpers(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name        string
		invoke      func(w http.ResponseWriter)
		wantStatus  int
		wantCode    string
		wantTitle   string
		wantDetail  string
		wantErrors  map[string]string
		wantWWWAuth string
	}{
		{
			name: "WriteProblem with nil fields omits errors",
			invoke: func(w http.ResponseWriter) {
				WriteProblem(w, http.StatusConflict, "edit_conflict", "Conflict", "Resource was modified concurrently.", nil)
			},
			wantStatus: http.StatusConflict,
			wantCode:   "edit_conflict",
			wantTitle:  "Conflict",
			wantDetail: "Resource was modified concurrently.",
			wantErrors: nil,
		},
		{
			name: "WriteProblem with non-nil fields includes errors",
			invoke: func(w http.ResponseWriter) {
				WriteProblem(
					w,
					http.StatusBadRequest,
					"custom_validation",
					"Bad Request",
					"Custom validation failed.",
					map[string]string{"limit": "must be positive", "cursor": "is malformed"},
				)
			},
			wantStatus: http.StatusBadRequest,
			wantCode:   "custom_validation",
			wantTitle:  "Bad Request",
			wantDetail: "Custom validation failed.",
			wantErrors: map[string]string{"limit": "must be positive", "cursor": "is malformed"},
		},
		{
			name: "BadRequest returns 400 without errors",
			invoke: func(w http.ResponseWriter) {
				BadRequest(w, "unknown query parameter \"sort\"")
			},
			wantStatus: http.StatusBadRequest,
			wantCode:   "bad_request",
			wantTitle:  "Bad Request",
			wantDetail: "unknown query parameter \"sort\"",
			wantErrors: nil,
		},
		{
			name: "Unauthorized returns 401 with Bearer challenge",
			invoke: func(w http.ResponseWriter) {
				Unauthorized(w, "unauthorized", "Authentication is required.")
			},
			wantStatus:  http.StatusUnauthorized,
			wantCode:    "unauthorized",
			wantTitle:   "Unauthorized",
			wantDetail:  "Authentication is required.",
			wantErrors:  nil,
			wantWWWAuth: `Bearer realm="fluencylab"`,
		},
		{
			name: "UnauthorizedInvalidToken returns 401 with invalid_token challenge",
			invoke: func(w http.ResponseWriter) {
				UnauthorizedInvalidToken(w, "invalid_token", "The provided bearer token is invalid or expired.")
			},
			wantStatus:  http.StatusUnauthorized,
			wantCode:    "invalid_token",
			wantTitle:   "Unauthorized",
			wantDetail:  "The provided bearer token is invalid or expired.",
			wantErrors:  nil,
			wantWWWAuth: `Bearer realm="fluencylab", error="invalid_token"`,
		},
		{
			name: "Forbidden returns 403 without errors",
			invoke: func(w http.ResponseWriter) {
				Forbidden(w, "forbidden", "You do not have permission to access this resource.")
			},
			wantStatus: http.StatusForbidden,
			wantCode:   "forbidden",
			wantTitle:  "Forbidden",
			wantDetail: "You do not have permission to access this resource.",
			wantErrors: nil,
		},
		{
			name: "Validation returns 400 with field errors",
			invoke: func(w http.ResponseWriter) {
				Validation(w, map[string]string{"cefr_level": "must be one of A1, A2, B1, B2, C1, C2"})
			},
			wantStatus: http.StatusBadRequest,
			wantCode:   "validation_error",
			wantTitle:  "Bad Request",
			wantDetail: "One or more fields failed validation.",
			wantErrors: map[string]string{"cefr_level": "must be one of A1, A2, B1, B2, C1, C2"},
		},
		{
			name: "NotFound returns 404 without errors",
			invoke: func(w http.ResponseWriter) {
				NotFound(w, "resource RES-1234567890ABCDEF was not found")
			},
			wantStatus: http.StatusNotFound,
			wantCode:   "not_found",
			wantTitle:  "Not Found",
			wantDetail: "resource RES-1234567890ABCDEF was not found",
			wantErrors: nil,
		},
		{
			name: "PayloadTooLarge returns 413 without errors",
			invoke: func(w http.ResponseWriter) {
				PayloadTooLarge(w, "request body exceeds the size limit")
			},
			wantStatus: http.StatusRequestEntityTooLarge,
			wantCode:   "payload_too_large",
			wantTitle:  "Payload Too Large",
			wantDetail: "request body exceeds the size limit",
			wantErrors: nil,
		},
		{
			name: "FailedValidation returns 422 with field errors",
			invoke: func(w http.ResponseWriter) {
				FailedValidation(w, map[string]string{
					"title":       "must be provided",
					"target_lang": "must be a valid BCP-47 tag",
				})
			},
			wantStatus: http.StatusUnprocessableEntity,
			wantCode:   "validation_error",
			wantTitle:  "Unprocessable Entity",
			wantDetail: "One or more fields failed validation.",
			wantErrors: map[string]string{
				"title":       "must be provided",
				"target_lang": "must be a valid BCP-47 tag",
			},
		},
		{
			name: "Unavailable returns 503 with custom error_code",
			invoke: func(w http.ResponseWriter) {
				Unavailable(w, "speech_provider_unavailable", "Speech synthesis service is temporarily unavailable.")
			},
			wantStatus: http.StatusServiceUnavailable,
			wantCode:   "speech_provider_unavailable",
			wantTitle:  "Service Unavailable",
			wantDetail: "Speech synthesis service is temporarily unavailable.",
			wantErrors: nil,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			rec := httptest.NewRecorder()
			tt.invoke(rec)

			if got := rec.Header().Get("WWW-Authenticate"); got != tt.wantWWWAuth {
				t.Fatalf("WWW-Authenticate = %q, want %q", got, tt.wantWWWAuth)
			}
			assertProblemResponse(t, rec, tt.wantStatus, tt.wantCode, tt.wantTitle, tt.wantDetail, tt.wantErrors)
		})
	}
}

func TestServerError(t *testing.T) {
	tests := []struct {
		name           string
		method         string
		uri            string
		err            error
		secretFragment string
	}{
		{
			name:           "GET request wraps internal database error",
			method:         http.MethodGet,
			uri:            "/v1/modules/MOD-123?include=resources",
			err:            fmt.Errorf("catalog.Service.GetModule: %w", errors.New("firestore grpc deadline exceeded on project-secret-123")),
			secretFragment: "project-secret-123",
		},
		{
			name:           "POST request wraps provider error",
			method:         http.MethodPost,
			uri:            "/v1/speech/transcribe",
			err:            fmt.Errorf("speech.Provider.Transcribe: %w", errors.New("invalid vertex credentials token")),
			secretFragment: "vertex credentials token",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			origLogger := slog.Default()
			t.Cleanup(func() { slog.SetDefault(origLogger) })

			var logBuf bytes.Buffer
			slog.SetDefault(slog.New(slog.NewJSONHandler(&logBuf, nil)))

			req := httptest.NewRequest(tt.method, tt.uri, nil)
			rec := httptest.NewRecorder()

			ServerError(rec, req, tt.err)

			if strings.Contains(rec.Body.String(), tt.secretFragment) || strings.Contains(rec.Body.String(), tt.err.Error()) {
				t.Fatalf("response body leaked internal error: %s", rec.Body.String())
			}

			assertProblemResponse(
				t,
				rec,
				http.StatusInternalServerError,
				"internal_error",
				"Internal Server Error",
				"The server encountered an unexpected error.",
				nil,
			)

			var logEntry map[string]any
			if err := json.Unmarshal(logBuf.Bytes(), &logEntry); err != nil {
				t.Fatalf("unmarshal log entry: %v (raw=%q)", err, logBuf.String())
			}
			if logEntry["level"] != "ERROR" {
				t.Fatalf("log level = %v, want ERROR", logEntry["level"])
			}
			if logEntry["msg"] != "internal error" {
				t.Fatalf("log msg = %v, want %q", logEntry["msg"], "internal error")
			}
			if logEntry["error"] != tt.err.Error() {
				t.Fatalf("log error = %v, want %q", logEntry["error"], tt.err.Error())
			}
			if logEntry["method"] != tt.method {
				t.Fatalf("log method = %v, want %q", logEntry["method"], tt.method)
			}
			if logEntry["uri"] != tt.uri {
				t.Fatalf("log uri = %v, want %q", logEntry["uri"], tt.uri)
			}
		})
	}
}

func assertProblemResponse(
	t *testing.T,
	rec *httptest.ResponseRecorder,
	wantStatus int,
	wantCode string,
	wantTitle string,
	wantDetail string,
	wantErrors map[string]string,
) {
	t.Helper()

	if rec.Code != wantStatus {
		t.Fatalf("status = %d, want %d", rec.Code, wantStatus)
	}
	if got := rec.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, want %q", got, "application/json; charset=utf-8")
	}

	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("unmarshal ProblemDetail: %v (body=%q)", err, rec.Body.String())
	}

	wantBase := map[string]any{
		"type":       "about:blank",
		"title":      wantTitle,
		"status":     float64(wantStatus),
		"detail":     wantDetail,
		"error_code": wantCode,
	}
	for k, want := range wantBase {
		if raw[k] != want {
			t.Fatalf("raw[%q] = %v, want %v", k, raw[k], want)
		}
	}

	rawErrors, hasErrors := raw["errors"]
	if wantErrors == nil {
		if hasErrors {
			t.Fatalf("expected errors key to be omitted, got %v", rawErrors)
		}
		if len(raw) != len(wantBase) {
			t.Fatalf("field count = %d, want %d (%v)", len(raw), len(wantBase), raw)
		}
		return
	}

	if !hasErrors {
		t.Fatalf("expected errors key to be present, got %v", raw)
	}
	if len(raw) != len(wantBase)+1 {
		t.Fatalf("field count = %d, want %d (%v)", len(raw), len(wantBase)+1, raw)
	}

	decodedMap, ok := rawErrors.(map[string]any)
	if !ok {
		t.Fatalf("errors type = %T, want map[string]any", rawErrors)
	}
	gotErrors := make(map[string]string, len(decodedMap))
	for k, v := range decodedMap {
		str, ok := v.(string)
		if !ok {
			t.Fatalf("errors[%q] type = %T, want string", k, v)
		}
		gotErrors[k] = str
	}
	if !maps.Equal(gotErrors, wantErrors) {
		t.Fatalf("errors = %v, want %v", gotErrors, wantErrors)
	}
}
