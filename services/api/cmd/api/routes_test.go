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
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/speech"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/users"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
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
			Post struct {
				OperationID string `json:"operationId"`
			} `json:"post"`
			Patch struct {
				OperationID string `json:"operationId"`
			} `json:"patch"`
		} `json:"paths"`
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	requiredGet := map[string]string{
		"/health":                     "getHealth",
		"/v1/modules":                 "listModules",
		"/v1/modules/{module_id}":     "getModule",
		"/v1/resources":               "listResources",
		"/v1/resources/{resource_id}": "getResource",
	}
	for path, operationID := range requiredGet {
		got := spec.Paths[path].Get.OperationID
		if got != operationID {
			t.Fatalf("GET %s operationId = %q, want %q", path, got, operationID)
		}
	}
	if got := spec.Paths["/v1/modules"].Post.OperationID; got != "createModule" {
		t.Fatalf("POST /v1/modules operationId = %q, want createModule", got)
	}
	if got := spec.Paths["/v1/modules/{module_id}"].Patch.OperationID; got != "updateModule" {
		t.Fatalf("PATCH /v1/modules/{module_id} operationId = %q, want updateModule", got)
	}
	if got := spec.Paths["/v1/resources"].Post.OperationID; got != "createResource" {
		t.Fatalf("POST /v1/resources operationId = %q, want createResource", got)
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
			Get   *operationSpec `json:"get"`
			Post  *operationSpec `json:"post"`
			Patch *operationSpec `json:"patch"`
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
			name:             "createModule requires bearerAuth",
			method:           http.MethodPost,
			path:             "/v1/modules",
			wantOperationID:  "createModule",
			wantSecurityMode: "required",
			wantStatuses:     []string{"201", "400", "401", "413", "422", "500"},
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
			name:             "updateModule requires bearerAuth",
			method:           http.MethodPatch,
			path:             "/v1/modules/{module_id}",
			wantOperationID:  "updateModule",
			wantSecurityMode: "required",
			wantStatuses:     []string{"200", "400", "401", "403", "404", "413", "422", "500"},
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
			name:             "createResource requires bearerAuth",
			method:           http.MethodPost,
			path:             "/v1/resources",
			wantOperationID:  "createResource",
			wantSecurityMode: "required",
			wantStatuses:     []string{"201", "400", "401", "413", "422", "500"},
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
			case http.MethodPatch:
				op = pathItem.Patch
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
	t.Parallel()

	env := newTestRoutesEnv(t)
	body := `{"audio_base64":"` + base64.StdEncoding.EncodeToString([]byte("clip")) + `","mime_type":"audio/webm","language":"es-419"}`
	for i := 0; i < speechRatePerMinute; i++ {
		recorder := postSpeech(env.handler, body, "token-user-1", "203.0.113.10")
		if recorder.Code != http.StatusOK {
			t.Fatalf("request %d status = %d body = %s", i, recorder.Code, recorder.Body.String())
		}
	}
	limited := postSpeech(env.handler, body, "token-user-1", "203.0.113.10")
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

	// Distinct user behind the SAME IP has an independent speech rate-limit bucket.
	otherUser := postSpeech(env.handler, body, "token-user-2", "203.0.113.10")
	if otherUser.Code != http.StatusOK {
		t.Fatalf("distinct user from same IP status = %d, body = %s", otherUser.Code, otherUser.Body.String())
	}
}

func TestRouteCORSPreflightWithAuthorization(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)
	tests := []struct {
		name          string
		path          string
		requestMethod string
	}{
		{name: "/v1/me", path: "/v1/me"},
		{name: "/v1/modules", path: "/v1/modules"},
		{name: "PATCH /v1/modules/{module_id}", path: "/v1/modules/MOD-1111111111111111", requestMethod: http.MethodPatch},
		{name: "/v1/resources", path: "/v1/resources"},
		{name: "POST /v1/resources", path: "/v1/resources", requestMethod: http.MethodPost},
		{name: "/v1/speech/transcribe", path: "/v1/speech/transcribe"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			req := httptest.NewRequest(http.MethodOptions, tc.path, nil)
			req.Header.Set("Origin", "http://localhost:5173")
			req.Header.Set("Authorization", "Bearer invalid-should-not-block-preflight")
			req.Header.Set("Access-Control-Request-Headers", "Authorization, Content-Type")
			if tc.requestMethod != "" {
				req.Header.Set("Access-Control-Request-Method", tc.requestMethod)
			}
			rec := httptest.NewRecorder()
			env.handler.ServeHTTP(rec, req)

			if rec.Code != http.StatusNoContent {
				t.Fatalf("OPTIONS %s status = %d, want 204", tc.path, rec.Code)
			}
			if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
				t.Fatalf("Access-Control-Allow-Origin = %q", got)
			}
			if tc.requestMethod != "" && !strings.Contains(rec.Header().Get("Access-Control-Allow-Methods"), tc.requestMethod) {
				t.Fatalf("Access-Control-Allow-Methods = %q, want %s", rec.Header().Get("Access-Control-Allow-Methods"), tc.requestMethod)
			}
			if !strings.Contains(rec.Header().Get("Access-Control-Allow-Headers"), "Authorization") {
				t.Fatalf("Access-Control-Allow-Headers = %q, want Authorization", rec.Header().Get("Access-Control-Allow-Headers"))
			}
		})
	}
}

func TestRouteUnauthenticatedResponses(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)
	speechBody := `{"audio_base64":"` + base64.StdEncoding.EncodeToString([]byte("clip")) + `","mime_type":"audio/webm","language":"es-419"}`

	tests := []struct {
		name   string
		method string
		path   string
		body   string
	}{
		{name: "getMe", method: http.MethodGet, path: "/v1/me"},
		{name: "listResources", method: http.MethodGet, path: "/v1/resources"},
		{name: "createResource", method: http.MethodPost, path: "/v1/resources", body: `{"resource_type":"vocabulary","title":"Kitchen","body":{"items":[{"term":"olla","part_of_speech":"noun","senses":[{"translation":"pot","definition":"A cooking vessel."}]}]}}`},
		{name: "getResource", method: http.MethodGet, path: "/v1/resources/VOCAB-8DFE31A04C92B7E1"},
		{name: "transcribeSpeech", method: http.MethodPost, path: "/v1/speech/transcribe", body: speechBody},
		{name: "listPersonalModules", method: http.MethodGet, path: "/v1/modules?visibility=personal"},
		{name: "createModule", method: http.MethodPost, path: "/v1/modules", body: `{"title":"Travel","description":"Airport and hotel basics"}`},
		{name: "updateModule", method: http.MethodPatch, path: "/v1/modules/MOD-1111111111111111", body: `{"title":"Updated"}`},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			var bodyReader io.Reader
			if tt.body != "" {
				bodyReader = strings.NewReader(tt.body)
			}
			req := httptest.NewRequest(tt.method, tt.path, bodyReader)
			req.Header.Set("Origin", "http://localhost:5173")
			if tt.body != "" {
				req.Header.Set("Content-Type", "application/json")
			}
			rec := httptest.NewRecorder()
			env.handler.ServeHTTP(rec, req)

			assertUnauthorizedProblem(t, rec, "unauthorized")
			if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
				t.Fatalf("Access-Control-Allow-Origin = %q, want http://localhost:5173", got)
			}
		})
	}
}

func TestRouteInvalidBearerOnOptionalAuthModules(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)

	for _, tc := range []struct {
		name      string
		authValue string
		wantCode  string
	}{
		{name: "invalid token", authValue: "Bearer unknown-token", wantCode: "invalid_token"},
		{name: "malformed scheme", authValue: "Basic abc", wantCode: "unauthorized"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			req := httptest.NewRequest(http.MethodGet, "/v1/modules", nil)
			req.Header.Set("Origin", "http://localhost:5173")
			req.Header.Set("Authorization", tc.authValue)
			rec := httptest.NewRecorder()
			env.handler.ServeHTTP(rec, req)

			assertUnauthorizedProblem(t, rec, tc.wantCode)
			if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
				t.Fatalf("Access-Control-Allow-Origin = %q", got)
			}
		})
	}
}

func TestRouteGetMeCreatesAndRespectsDisabledStatus(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)

	req := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	req.Header.Set("Authorization", "Bearer token-user-1")
	rec := httptest.NewRecorder()
	env.handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /v1/me status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var user users.User
	if err := json.Unmarshal(rec.Body.Bytes(), &user); err != nil {
		t.Fatal(err)
	}
	if user.ID != "user-1" || user.Status != users.UserStatusActive {
		t.Fatalf("user = %#v", user)
	}

	disabledReq := httptest.NewRequest(http.MethodGet, "/v1/me", nil)
	disabledReq.Header.Set("Authorization", "Bearer token-disabled")
	disabledRec := httptest.NewRecorder()
	env.handler.ServeHTTP(disabledRec, disabledReq)
	if disabledRec.Code != http.StatusForbidden {
		t.Fatalf("disabled GET /v1/me status = %d, body = %s", disabledRec.Code, disabledRec.Body.String())
	}
	var problem httperr.ProblemDetail
	if err := json.Unmarshal(disabledRec.Body.Bytes(), &problem); err != nil {
		t.Fatal(err)
	}
	if problem.ErrorCode != "account_disabled" {
		t.Fatalf("problem = %#v, want account_disabled", problem)
	}
}

func TestRouteCrossUserPersonalCatalogReturns404(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)

	owner1 := "user-1"
	owner2 := "user-2"
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)

	mod1 := sampleRouteModule("MOD-1111111111111111", catalog.VisibilityPersonal, &owner1, now)
	mod2 := sampleRouteModule("MOD-2222222222222222", catalog.VisibilityPersonal, &owner2, now)
	res1 := sampleRouteResource("VOCAB-1111111111111111", catalog.VisibilityPersonal, &owner1, now)
	res2 := sampleRouteResource("VOCAB-2222222222222222", catalog.VisibilityPersonal, &owner2, now)

	for _, mod := range []catalog.Module{mod1, mod2} {
		if err := env.catalogRepo.UpsertModule(t.Context(), mod); err != nil {
			t.Fatal(err)
		}
	}
	for _, res := range []catalog.Resource{res1, res2} {
		if err := env.catalogRepo.UpsertResource(t.Context(), res); err != nil {
			t.Fatal(err)
		}
	}

	// Owner can read own personal module and resource.
	for _, path := range []string{"/v1/modules/" + mod1.ID, "/v1/resources/" + res1.ID} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer token-user-1")
		rec := httptest.NewRecorder()
		env.handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("owner GET %s status = %d, body = %s", path, rec.Code, rec.Body.String())
		}
	}

	// User-1 cannot read User-2's personal module or resource (404, no existence leak).
	for _, path := range []string{"/v1/modules/" + mod2.ID, "/v1/resources/" + res2.ID} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer token-user-1")
		rec := httptest.NewRecorder()
		env.handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("cross-user GET %s status = %d, body = %s", path, rec.Code, rec.Body.String())
		}
	}
}

func TestRoutePersonalModuleWriteIsolation(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)
	now := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	globalMod := sampleRouteModule("MOD-GLOBAL1111111111", catalog.VisibilityGlobal, nil, now)
	if err := env.catalogRepo.UpsertModule(t.Context(), globalMod); err != nil {
		t.Fatal(err)
	}

	// Owner creates a personal module via POST /v1/modules with CORS origin.
	createReq := httptest.NewRequest(http.MethodPost, "/v1/modules", strings.NewReader(`{"title":"Viajes","description":"Travel phrases"}`))
	createReq.Header.Set("Origin", "http://localhost:5173")
	createReq.Header.Set("Authorization", "Bearer token-user-1")
	createReq.Header.Set("Content-Type", "application/json")
	createRec := httptest.NewRecorder()
	env.handler.ServeHTTP(createRec, createReq)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("POST /v1/modules status = %d, want 201, body = %s", createRec.Code, createRec.Body.String())
	}
	if got := createRec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want http://localhost:5173", got)
	}
	var created catalog.Module
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.ID == "" || created.Visibility != catalog.VisibilityPersonal || created.OwnerUserID == nil || *created.OwnerUserID != "user-1" {
		t.Fatalf("created module = %#v", created)
	}

	// Owner can PATCH their own personal module.
	patchOwnReq := httptest.NewRequest(http.MethodPatch, "/v1/modules/"+created.ID, strings.NewReader(`{"title":"Viajes en España"}`))
	patchOwnReq.Header.Set("Origin", "http://localhost:5173")
	patchOwnReq.Header.Set("Authorization", "Bearer token-user-1")
	patchOwnReq.Header.Set("Content-Type", "application/json")
	patchOwnRec := httptest.NewRecorder()
	env.handler.ServeHTTP(patchOwnRec, patchOwnReq)
	if patchOwnRec.Code != http.StatusOK {
		t.Fatalf("owner PATCH status = %d, want 200, body = %s", patchOwnRec.Code, patchOwnRec.Body.String())
	}
	if got := patchOwnRec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want http://localhost:5173", got)
	}

	// Another authenticated user gets 404 on PATCH to user-1's personal module.
	patchOtherReq := httptest.NewRequest(http.MethodPatch, "/v1/modules/"+created.ID, strings.NewReader(`{"title":"Hijack"}`))
	patchOtherReq.Header.Set("Authorization", "Bearer token-user-2")
	patchOtherReq.Header.Set("Content-Type", "application/json")
	patchOtherRec := httptest.NewRecorder()
	env.handler.ServeHTTP(patchOtherRec, patchOtherReq)
	if patchOtherRec.Code != http.StatusNotFound {
		t.Fatalf("cross-user PATCH status = %d, want 404, body = %s", patchOtherRec.Code, patchOtherRec.Body.String())
	}

	// Authenticated user gets 403 on PATCH to a global module.
	patchGlobalReq := httptest.NewRequest(http.MethodPatch, "/v1/modules/"+globalMod.ID, strings.NewReader(`{"title":"Mutate Global"}`))
	patchGlobalReq.Header.Set("Authorization", "Bearer token-user-1")
	patchGlobalReq.Header.Set("Content-Type", "application/json")
	patchGlobalRec := httptest.NewRecorder()
	env.handler.ServeHTTP(patchGlobalRec, patchGlobalReq)
	if patchGlobalRec.Code != http.StatusForbidden {
		t.Fatalf("global PATCH status = %d, want 403, body = %s", patchGlobalRec.Code, patchGlobalRec.Body.String())
	}
}

func TestRouteCreatePersonalResourceIsolation(t *testing.T) {
	t.Parallel()

	env := newTestRoutesEnv(t)
	payload := `{"resource_type":"vocabulary","title":"Oaxaca Market","body":{"items":[{"term":"el puesto","part_of_speech":"noun","senses":[{"translation":"stall","definition":"A small market booth."}]}]}}`

	// User A creates a personal resource -> 201.
	createReq := httptest.NewRequest(http.MethodPost, "/v1/resources", strings.NewReader(payload))
	createReq.Header.Set("Origin", "http://localhost:5173")
	createReq.Header.Set("Authorization", "Bearer token-user-1")
	createReq.Header.Set("Content-Type", "application/json")
	createRec := httptest.NewRecorder()
	env.handler.ServeHTTP(createRec, createReq)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("POST /v1/resources status = %d, want 201, body = %s", createRec.Code, createRec.Body.String())
	}
	if got := createRec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost:5173" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want http://localhost:5173", got)
	}
	var created catalog.Resource
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.ID == "" || created.Visibility != catalog.VisibilityPersonal || created.OwnerUserID == nil || *created.OwnerUserID != "user-1" {
		t.Fatalf("created resource = %#v", created)
	}
	if got := createRec.Header().Get("Location"); got != "/v1/resources/"+created.ID {
		t.Fatalf("Location = %q, want /v1/resources/%s", got, created.ID)
	}

	// User A can GET /v1/resources/{id} -> 200.
	getOwnReq := httptest.NewRequest(http.MethodGet, "/v1/resources/"+created.ID, nil)
	getOwnReq.Header.Set("Authorization", "Bearer token-user-1")
	getOwnRec := httptest.NewRecorder()
	env.handler.ServeHTTP(getOwnRec, getOwnReq)
	if getOwnRec.Code != http.StatusOK {
		t.Fatalf("owner GET /v1/resources/{id} status = %d, want 200, body = %s", getOwnRec.Code, getOwnRec.Body.String())
	}

	// User A GET /v1/resources?visibility=personal includes the created resource.
	listOwnReq := httptest.NewRequest(http.MethodGet, "/v1/resources?visibility=personal", nil)
	listOwnReq.Header.Set("Authorization", "Bearer token-user-1")
	listOwnRec := httptest.NewRecorder()
	env.handler.ServeHTTP(listOwnRec, listOwnReq)
	if listOwnRec.Code != http.StatusOK {
		t.Fatalf("owner GET /v1/resources?visibility=personal status = %d, want 200, body = %s", listOwnRec.Code, listOwnRec.Body.String())
	}
	var personalList []catalog.Resource
	if err := json.Unmarshal(listOwnRec.Body.Bytes(), &personalList); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, r := range personalList {
		if r.ID == created.ID {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("created resource %s not found in personal list: %#v", created.ID, personalList)
	}

	// User B GET /v1/resources/{id} -> 404.
	getOtherReq := httptest.NewRequest(http.MethodGet, "/v1/resources/"+created.ID, nil)
	getOtherReq.Header.Set("Authorization", "Bearer token-user-2")
	getOtherRec := httptest.NewRecorder()
	env.handler.ServeHTTP(getOtherRec, getOtherReq)
	if getOtherRec.Code != http.StatusNotFound {
		t.Fatalf("cross-user GET /v1/resources/{id} status = %d, want 404, body = %s", getOtherRec.Code, getOtherRec.Body.String())
	}
}

type testRoutesEnv struct {
	handler     http.Handler
	catalogRepo *catalog.MemoryRepository
	usersRepo   *users.MemoryRepository
	verifier    *auth.MemoryTokenVerifier
}

func newTestRoutesEnv(t *testing.T) testRoutesEnv {
	t.Helper()

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	email1 := "user1@example.com"
	emailDisabled := "disabled@example.com"

	verifier := auth.NewMemoryTokenVerifier(map[string]auth.Principal{
		"token-user-1": {
			UID:           "user-1",
			Email:         &email1,
			EmailVerified: true,
			AuthProviders: []string{"google.com"},
		},
		"token-user-2": {
			UID:           "user-2",
			EmailVerified: true,
			AuthProviders: []string{"google.com"},
		},
		"token-disabled": {
			UID:           "user-disabled",
			Email:         &emailDisabled,
			EmailVerified: true,
			AuthProviders: []string{"google.com"},
		},
	})

	usersRepo := users.NewMemoryRepository()
	usersRepo.Seed(users.User{
		ID:            "user-disabled",
		Email:         &emailDisabled,
		EmailVerified: true,
		AuthProviders: []string{"google.com"},
		Status:        users.UserStatusDisabled,
		CreatedAt:     time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
		UpdatedAt:     time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
		LastSeenAt:    time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC),
	})

	catalogRepo := catalog.NewMemoryRepository()
	memorySpeech := &speech.MemoryTranscriber{Response: speech.TranscribeResponse{Transcript: "olla", Alternatives: []string{"olla"}}}

	app := &application{
		config:       config.Config{CORSOrigins: []string{"http://localhost:5173"}},
		logger:       logger,
		verifier:     verifier,
		catalog:      catalog.NewHandler(catalog.NewService(catalogRepo)),
		usersHandler: users.NewHandler(users.NewService(usersRepo, nil), logger),
		speech:       speech.NewHandler(speech.NewService(memorySpeech)),
	}
	return testRoutesEnv{
		handler:     app.routes(),
		catalogRepo: catalogRepo,
		usersRepo:   usersRepo,
		verifier:    verifier,
	}
}

func assertUnauthorizedProblem(t *testing.T, rec *httptest.ResponseRecorder, wantErrorCode string) {
	t.Helper()
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401, body = %s", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("WWW-Authenticate") == "" {
		t.Fatal("missing WWW-Authenticate header on 401")
	}
	var problem httperr.ProblemDetail
	if err := json.Unmarshal(rec.Body.Bytes(), &problem); err != nil {
		t.Fatalf("unmarshal ProblemDetail: %v", err)
	}
	if problem.Status != http.StatusUnauthorized || problem.ErrorCode != wantErrorCode {
		t.Fatalf("problem = %#v, want status=401 error_code=%q", problem, wantErrorCode)
	}
}

func postSpeech(handler http.Handler, body, token, forwardedFor string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(http.MethodPost, "/v1/speech/transcribe", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	if forwardedFor != "" {
		request.Header.Set("X-Forwarded-For", forwardedFor)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func sampleRouteModule(id string, visibility catalog.Visibility, owner *string, updatedAt time.Time) catalog.Module {
	curation := catalog.CurationApproved
	if visibility == catalog.VisibilityPersonal {
		curation = catalog.CurationPrivate
	}
	return catalog.Module{
		Envelope: catalog.Envelope{
			SchemaVersion:  catalog.SchemaVersionV1,
			ID:             id,
			Language:       "es",
			Visibility:     visibility,
			OwnerUserID:    owner,
			CurationStatus: curation,
			Title:          "Test Module",
			VisualIcon:     "tabler:book",
			UpdatedAt:      updatedAt,
		},
		Slug:        "test-module",
		Description: "Test module description",
		Resources:   []catalog.ResourceRef{},
	}
}

func sampleRouteResource(id string, visibility catalog.Visibility, owner *string, updatedAt time.Time) catalog.Resource {
	curation := catalog.CurationApproved
	if visibility == catalog.VisibilityPersonal {
		curation = catalog.CurationPrivate
	}
	return catalog.Resource{
		Envelope: catalog.Envelope{
			SchemaVersion:  catalog.SchemaVersionV1,
			ID:             id,
			Language:       "es",
			Visibility:     visibility,
			OwnerUserID:    owner,
			CurationStatus: curation,
			Title:          "Test Resource",
			VisualIcon:     "tabler:vocabulary",
			UpdatedAt:      updatedAt,
		},
		ResourceType: catalog.ResourceTypeVocabulary,
		Body: []byte(`{"items":[{
			"lexeme_id": "LEX-4B81C902F3A188D0",
			"term": "picar",
			"part_of_speech": "verb",
			"senses": [{
				"sense_id": "SENSE-7E12D4F910B8C3E5",
				"context_tag": "food_prep",
				"translation": "to chop",
				"definition": "To cut food into fine pieces.",
				"frequency": "common",
				"visual_icon": "fluent-emoji-flat:kitchen-knife",
				"seed_examples": [{"target": "Pica la cebolla.", "english": "Chop the onion."}]
			}]
		}]}`),
	}
}
