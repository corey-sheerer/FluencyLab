package main

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/speech"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
)

func TestHealthReportsEmulatorMode(t *testing.T) {
	t.Parallel()
	app := &application{config: config.Config{FirestoreEmulatorHost: "127.0.0.1:8080"}}
	request := httptest.NewRequest(http.MethodGet, "/health", nil)
	recorder := httptest.NewRecorder()
	app.health(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d", recorder.Code)
	}
	var body struct {
		Status        string `json:"status"`
		FirestoreMode string `json:"firestore_mode"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Status != "ok" || body.FirestoreMode != "emulator" {
		t.Fatalf("body = %#v", body)
	}
}

func TestOpenAPIDocumentsCatalogRoutes(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("../../openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Paths map[string]struct {
			Get struct {
				OperationID string `json:"operationId"`
			} `json:"get"`
		} `json:"paths"`
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	required := map[string]string{
		"/health":                     "getHealth",
		"/v1/modules":                 "listModules",
		"/v1/modules/{module_id}":     "getModule",
		"/v1/resources":               "listResources",
		"/v1/resources/{resource_id}": "getResource",
	}
	for path, operationID := range required {
		got := spec.Paths[path].Get.OperationID
		if got != operationID {
			t.Fatalf("path %s operationId = %q, want %q", path, got, operationID)
		}
	}
}

func TestOpenAPIListsLanguageQuery(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("../../openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Paths map[string]struct {
			Get struct {
				Parameters []struct {
					Name string `json:"name"`
					In   string `json:"in"`
				} `json:"parameters"`
			} `json:"get"`
		} `json:"paths"`
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/v1/modules", "/v1/resources"} {
		found := false
		for _, parameter := range spec.Paths[path].Get.Parameters {
			if parameter.In == "query" && parameter.Name == "language" {
				found = true
			}
		}
		if !found {
			t.Fatalf("%s is missing the language query parameter", path)
		}
	}
}

func TestOpenAPIDocumentsSpeechRoute(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("../../openapi.json")
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Paths map[string]struct {
			Post struct {
				OperationID string `json:"operationId"`
				Responses   map[string]json.RawMessage
			} `json:"post"`
		} `json:"paths"`
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	route := spec.Paths["/v1/speech/transcribe"].Post
	if route.OperationID != "transcribeSpeech" {
		t.Fatalf("operationId = %q", route.OperationID)
	}
	for _, status := range []string{"200", "400", "413", "429", "503"} {
		if len(route.Responses[status]) == 0 {
			t.Fatalf("missing response %s", status)
		}
	}
}

func TestOpenAPIAuthSecurityContract(t *testing.T) {
	t.Parallel()
	data, err := os.ReadFile("../../openapi.json")
	if err != nil {
		t.Fatal(err)
	}

	type operationSpec struct {
		OperationID string                     `json:"operationId"`
		Security    []map[string][]string      `json:"security"`
		Responses   map[string]json.RawMessage `json:"responses"`
	}
	var spec struct {
		Paths map[string]struct {
			Get  *operationSpec `json:"get"`
			Post *operationSpec `json:"post"`
		} `json:"paths"`
		Components struct {
			SecuritySchemes map[string]struct {
				Type         string `json:"type"`
				Scheme       string `json:"scheme"`
				BearerFormat string `json:"bearerFormat"`
			} `json:"securitySchemes"`
			Schemas   map[string]json.RawMessage `json:"schemas"`
			Responses map[string]json.RawMessage `json:"responses"`
		} `json:"components"`
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}

	bearer, ok := spec.Components.SecuritySchemes["bearerAuth"]
	if !ok {
		t.Fatal("components.securitySchemes.bearerAuth is missing")
	}
	if bearer.Type != "http" || bearer.Scheme != "bearer" || bearer.BearerFormat != "JWT" {
		t.Fatalf("bearerAuth = %#v, want http/bearer/JWT", bearer)
	}

	for _, schemaName := range []string{"User", "UserStatus"} {
		if len(spec.Components.Schemas[schemaName]) == 0 {
			t.Fatalf("components.schemas.%s is missing", schemaName)
		}
	}
	for _, responseName := range []string{"Unauthorized", "Forbidden"} {
		if len(spec.Components.Responses[responseName]) == 0 {
			t.Fatalf("components.responses.%s is missing", responseName)
		}
	}

	tests := []struct {
		name             string
		method           string
		path             string
		wantOperationID  string
		wantSecurityMode string // "none", "required", "optional"
		wantStatuses     []string
	}{
		{
			name:             "health is public",
			method:           http.MethodGet,
			path:             "/health",
			wantOperationID:  "getHealth",
			wantSecurityMode: "none",
			wantStatuses:     []string{"200"},
		},
		{
			name:             "getMe requires bearerAuth",
			method:           http.MethodGet,
			path:             "/v1/me",
			wantOperationID:  "getMe",
			wantSecurityMode: "required",
			wantStatuses:     []string{"200", "401", "403", "500"},
		},
		{
			name:             "listModules has optional bearerAuth",
			method:           http.MethodGet,
			path:             "/v1/modules",
			wantOperationID:  "listModules",
			wantSecurityMode: "optional",
			wantStatuses:     []string{"200", "401"},
		},
		{
			name:             "getModule has optional bearerAuth",
			method:           http.MethodGet,
			path:             "/v1/modules/{module_id}",
			wantOperationID:  "getModule",
			wantSecurityMode: "optional",
			wantStatuses:     []string{"200", "401"},
		},
		{
			name:             "listResources requires bearerAuth",
			method:           http.MethodGet,
			path:             "/v1/resources",
			wantOperationID:  "listResources",
			wantSecurityMode: "required",
			wantStatuses:     []string{"200", "401"},
		},
		{
			name:             "getResource requires bearerAuth",
			method:           http.MethodGet,
			path:             "/v1/resources/{resource_id}",
			wantOperationID:  "getResource",
			wantSecurityMode: "required",
			wantStatuses:     []string{"200", "401"},
		},
		{
			name:             "transcribeSpeech requires bearerAuth",
			method:           http.MethodPost,
			path:             "/v1/speech/transcribe",
			wantOperationID:  "transcribeSpeech",
			wantSecurityMode: "required",
			wantStatuses:     []string{"200", "401"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			pathItem, ok := spec.Paths[tt.path]
			if !ok {
				t.Fatalf("path %s missing from openapi.json", tt.path)
			}
			var op *operationSpec
			switch tt.method {
			case http.MethodGet:
				op = pathItem.Get
			case http.MethodPost:
				op = pathItem.Post
			}
			if op == nil {
				t.Fatalf("%s %s missing from openapi.json", tt.method, tt.path)
			}
			if op.OperationID != tt.wantOperationID {
				t.Fatalf("operationId = %q, want %q", op.OperationID, tt.wantOperationID)
			}
			for _, status := range tt.wantStatuses {
				if len(op.Responses[status]) == 0 {
					t.Fatalf("%s %s missing response %s", tt.method, tt.path, status)
				}
			}
			assertSecurityMode(t, tt.method, tt.path, op.Security, tt.wantSecurityMode)
		})
	}
}

func assertSecurityMode(t *testing.T, method, path string, security []map[string][]string, wantMode string) {
	t.Helper()
	hasEmpty := false
	hasBearer := false
	for _, entry := range security {
		if len(entry) == 0 {
			hasEmpty = true
		}
		if _, ok := entry["bearerAuth"]; ok && len(entry) == 1 {
			hasBearer = true
		}
	}
	switch wantMode {
	case "none":
		if len(security) != 0 {
			t.Fatalf("%s %s security = %#v, want empty", method, path, security)
		}
	case "required":
		if len(security) != 1 || hasEmpty || !hasBearer {
			t.Fatalf("%s %s security = %#v, want required bearerAuth only", method, path, security)
		}
	case "optional":
		if len(security) != 2 || !hasEmpty || !hasBearer {
			t.Fatalf("%s %s security = %#v, want optional bearerAuth ([{}, {bearerAuth: []}])", method, path, security)
		}
	default:
		t.Fatalf("unknown security mode %q", wantMode)
	}
}

func TestSpeechRouteRateLimit(t *testing.T) {
	memory := &speech.MemoryTranscriber{Response: speech.TranscribeResponse{Transcript: "olla", Alternatives: []string{"olla"}}}
	app := &application{
		config:  config.Config{CORSOrigins: []string{"http://localhost:5173"}},
		logger:  slog.New(slog.NewTextHandler(io.Discard, nil)),
		catalog: catalog.NewHandler(catalog.NewService(catalog.NewMemoryRepository())),
		speech:  speech.NewHandler(speech.NewService(memory)),
	}
	handler := app.routes()
	body := `{"audio_base64":"` + base64.StdEncoding.EncodeToString([]byte("clip")) + `","mime_type":"audio/webm","language":"es-419"}`
	for i := 0; i < speechRatePerMinute; i++ {
		recorder := postSpeech(handler, body)
		if recorder.Code != http.StatusOK {
			t.Fatalf("request %d status = %d body = %s", i, recorder.Code, recorder.Body.String())
		}
	}
	limited := postSpeech(handler, body)
	if limited.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d body = %s", limited.Code, limited.Body.String())
	}
	retryAfter, err := strconv.ParseInt(limited.Header().Get("Retry-After"), 10, 64)
	if err != nil || retryAfter < 1 || retryAfter > 60 {
		t.Fatalf("Retry-After = %q (err=%v), want integer in [1, 60]", limited.Header().Get("Retry-After"), err)
	}
	if got := limited.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
		t.Fatalf("Content-Type = %q, want %q", got, "application/json; charset=utf-8")
	}
	var problem httperr.ProblemDetail
	if err := json.Unmarshal(limited.Body.Bytes(), &problem); err != nil {
		t.Fatalf("unmarshal ProblemDetail: %v", err)
	}
	if problem.Status != http.StatusTooManyRequests || problem.ErrorCode != "rate_limited" {
		t.Fatalf("problem = %#v, want status=429 error_code=rate_limited", problem)
	}
}

func postSpeech(handler http.Handler, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/v1/speech/transcribe", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}
