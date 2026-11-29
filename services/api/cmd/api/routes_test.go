package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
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
