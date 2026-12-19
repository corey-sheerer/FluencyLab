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
