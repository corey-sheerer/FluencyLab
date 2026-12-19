package catalog

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

func TestModuleValidate(t *testing.T) {
	t.Parallel()

	module := sampleModule()
	if err := module.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}

	module.VisualIcon = "twemoji:pot"
	err := module.Validate()
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("Validate() error = %v, want ValidationError", err)
	}
	if validation.Fields["visual_icon"] == "" {
		t.Fatalf("fields = %#v", validation.Fields)
	}
}

func TestVocabularyResourceValidate(t *testing.T) {
	t.Parallel()

	resource := sampleResource()
	if err := resource.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}

	resource.Body = []byte(`{"items":[]}`)
	err := resource.Validate()
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("Validate() error = %v, want ValidationError", err)
	}
	if validation.Fields["body.items"] == "" {
		t.Fatalf("fields = %#v", validation.Fields)
	}
}

func TestCookingVocabularyFixture(t *testing.T) {
	t.Parallel()

	data, err := os.ReadFile("../../../fixtures/sample_cooking/res_cooking_vocab_01.json")
	if err != nil {
		t.Fatal(err)
	}
	resource, err := DecodeResource(data)
	if err != nil {
		t.Fatal(err)
	}
	if err := resource.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}
	var body VocabularyBody
	if err := json.Unmarshal(resource.Body, &body); err != nil {
		t.Fatal(err)
	}
	items := body.Items
	if resource.ID != "VOCAB-8DFE31A04C92B7E1" || len(items) != 58 {
		t.Fatalf("id = %s, items = %d", resource.ID, len(items))
	}
	picar := items[4]
	if picar.Term != "picar" || picar.LexemeID != "LEX-4B81C902F3A188D0" {
		t.Fatalf("picar = %#v", picar)
	}
	if picar.Senses[0].SenseID != "SENSE-7E12D4F910B8C3E5" {
		t.Fatalf("sense = %#v", picar.Senses[0])
	}
	if len(body.Subtopics) != 3 {
		t.Fatalf("subtopics = %d, want 3", len(body.Subtopics))
	}
	if body.Subtopics[0].Title != "Food & Ingredients" || len(body.Subtopics[0].SenseIDs) != 20 {
		t.Fatalf("subtopic[0] = %#v", body.Subtopics[0])
	}
	if body.Subtopics[1].Title != "Kitchenware" || len(body.Subtopics[1].SenseIDs) != 17 {
		t.Fatalf("subtopic[1] = %#v", body.Subtopics[1])
	}
	if body.Subtopics[2].Title != "Cooking & Prep" || len(body.Subtopics[2].SenseIDs) != 17 {
		t.Fatalf("subtopic[2] = %#v", body.Subtopics[2])
	}
}

func TestResourceEnvelopeAndVaryingItems(t *testing.T) {
	t.Parallel()

	encoded, err := json.Marshal(sampleResource())
	if err != nil {
		t.Fatal(err)
	}
	var body map[string]any
	if err := json.Unmarshal(encoded, &body); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{
		"schema_version", "id", "language", "resource_type", "visibility",
		"owner_user_id", "curation_status", "cefr_level", "title", "visual_icon",
		"body", "updated_at",
	} {
		if _, ok := body[key]; !ok {
			t.Fatalf("missing %s in %s", key, encoded)
		}
	}
	if _, ok := body["items"]; ok {
		t.Fatalf("items belong inside body: %s", encoded)
	}
	if body["owner_user_id"] != nil || body["cefr_level"] != nil {
		t.Fatalf("null fields = %#v", body)
	}

	song := sampleResource()
	song.ID = "SONG-8DFE31A04C92B7E1"
	song.ResourceType = ResourceTypeSong
	song.Title = "A song"
	song.Body = []byte(`{"lines":["Voy a bailar"]}`)
	err = song.Validate()
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("song Validate() error = %v, want ValidationError", err)
	}
	if validation.Fields["resource_type"] == "" {
		t.Fatalf("fields = %#v", validation.Fields)
	}
}

func TestDeleteResource(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	service := NewService(repo)
	resource := sampleResource()
	if err := service.SaveResource(t.Context(), resource); err != nil {
		t.Fatal(err)
	}
	if err := service.DeleteResource(t.Context(), resource.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := service.GetResource(t.Context(), "user-1", resource.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("GetResource() error = %v", err)
	}
}

func TestDecodeModuleRejectsUnknownField(t *testing.T) {
	t.Parallel()

	_, err := DecodeModule([]byte(`{"schema_version":"1.0","extra":true}`))
	if err == nil {
		t.Fatal("DecodeModule() error = nil, want unknown field")
	}
}

func TestListModules(t *testing.T) {
	t.Parallel()

	handler := newTestHandler(t)
	response := serve(handler, http.MethodGet, "/v1/modules?visibility=global")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}

	var modules []Module
	if err := json.Unmarshal(response.Body.Bytes(), &modules); err != nil {
		t.Fatal(err)
	}
	if len(modules) != 1 || modules[0].ID != "MOD-A17C4E90B2D86F31" {
		t.Fatalf("modules = %#v", modules)
	}
	if response.Header().Get("Content-Type") != "application/json; charset=utf-8" {
		t.Fatalf("content-type = %q", response.Header().Get("Content-Type"))
	}
}

func TestGetModuleNotFound(t *testing.T) {
	t.Parallel()

	response := serve(newTestHandler(t), http.MethodGet, "/v1/modules/missing_module")
	assertProblem(t, response, http.StatusNotFound, "not_found")
}

func TestListModulesLanguageFilter(t *testing.T) {
	t.Parallel()

	handler := newTestHandler(t)
	response := serve(handler, http.MethodGet, "/v1/modules?visibility=global&language=es")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var modules []Module
	if err := json.Unmarshal(response.Body.Bytes(), &modules); err != nil {
		t.Fatal(err)
	}
	if len(modules) != 1 {
		t.Fatalf("modules = %#v", modules)
	}

	empty := serve(handler, http.MethodGet, "/v1/modules?language=fr")
	if empty.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", empty.Code, empty.Body.String())
	}
	var none []Module
	if err := json.Unmarshal(empty.Body.Bytes(), &none); err != nil {
		t.Fatal(err)
	}
	if len(none) != 0 {
		t.Fatalf("modules = %#v", none)
	}
}

func TestListModulesRejectsInvalidLanguage(t *testing.T) {
	t.Parallel()

	response := serve(newTestHandler(t), http.MethodGet, "/v1/modules?language=ES")
	assertProblem(t, response, http.StatusUnprocessableEntity, "validation_error")
}

func TestListResourcesRejectsInvalidLanguage(t *testing.T) {
	t.Parallel()

	response := serveAs(newTestHandler(t), http.MethodGet, "/v1/resources?language=e", "user-1")
	assertProblem(t, response, http.StatusUnprocessableEntity, "validation_error")
}

func TestListResourcesLanguageFilter(t *testing.T) {
	t.Parallel()

	response := serveAs(newTestHandler(t), http.MethodGet, "/v1/resources?language=es-419", "user-1")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var resources []Resource
	if err := json.Unmarshal(response.Body.Bytes(), &resources); err != nil {
		t.Fatal(err)
	}
	if len(resources) != 0 {
		t.Fatalf("len = %d", len(resources))
	}
}

func TestListModulesUnknownQuery(t *testing.T) {
	t.Parallel()

	response := serve(newTestHandler(t), http.MethodGet, "/v1/modules?limit=1")
	assertProblem(t, response, http.StatusBadRequest, "bad_request")
}

func TestListResourcesValidation(t *testing.T) {
	t.Parallel()

	response := serveAs(newTestHandler(t), http.MethodGet, "/v1/resources?visibility=secret", "user-1")
	assertProblem(t, response, http.StatusUnprocessableEntity, "validation_error")
	var problem struct {
		Errors map[string]string `json:"errors"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &problem); err != nil {
		t.Fatal(err)
	}
	if problem.Errors["visibility"] == "" {
		t.Fatalf("errors = %#v", problem.Errors)
	}
}

func TestGetResource(t *testing.T) {
	t.Parallel()

	response := serveAs(newTestHandler(t), http.MethodGet, "/v1/resources/VOCAB-8DFE31A04C92B7E1", "user-1")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var resource Resource
	if err := json.Unmarshal(response.Body.Bytes(), &resource); err != nil {
		t.Fatal(err)
	}
	if resource.ResourceType != ResourceTypeVocabulary || len(resource.Body) == 0 {
		t.Fatalf("resource = %#v", resource)
	}
}

func TestListResourcesFilter(t *testing.T) {
	t.Parallel()

	response := serveAs(newTestHandler(t), http.MethodGet, "/v1/resources?visibility=global&resource_type=vocabulary", "user-1")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var resources []Resource
	if err := json.Unmarshal(response.Body.Bytes(), &resources); err != nil {
		t.Fatal(err)
	}
	if len(resources) != 1 {
		t.Fatalf("len = %d", len(resources))
	}
}

func TestCatalogHandlerAuthAndPersonalIsolation(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	service := NewService(repo)
	if err := service.SaveModule(t.Context(), sampleModule()); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveModule(t.Context(), personalModuleFor("user-1", "MOD-1111111111111111", "es", time.Now().UTC())); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveModule(t.Context(), personalModuleFor("user-2", "MOD-2222222222222222", "es", time.Now().UTC())); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveResource(t.Context(), sampleResource()); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveResource(t.Context(), personalResourceFor("user-1", "VOCAB-1111111111111111", "es", time.Now().UTC())); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveResource(t.Context(), personalResourceFor("user-2", "VOCAB-2222222222222222", "es", time.Now().UTC())); err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	NewHandler(service).Register(mux)

	// Unauthenticated modules with omitted visibility returns global only.
	anonModsResp := serve(mux, http.MethodGet, "/v1/modules")
	if anonModsResp.Code != http.StatusOK {
		t.Fatalf("anon GET /v1/modules status = %d, body = %s", anonModsResp.Code, anonModsResp.Body.String())
	}
	var anonMods []Module
	if err := json.Unmarshal(anonModsResp.Body.Bytes(), &anonMods); err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(anonMods); len(ids) != 1 || ids[0] != "MOD-A17C4E90B2D86F31" {
		t.Fatalf("anon GET /v1/modules = %#v", ids)
	}

	// Unauthenticated modules?visibility=personal -> 401.
	anonPersonalMods := serve(mux, http.MethodGet, "/v1/modules?visibility=personal")
	assertProblem(t, anonPersonalMods, http.StatusUnauthorized, "unauthorized")
	if anonPersonalMods.Header().Get("WWW-Authenticate") == "" {
		t.Fatal("missing WWW-Authenticate header on 401")
	}

	// Authenticated personal modules returns only caller's own.
	user1ModsResp := serveAs(mux, http.MethodGet, "/v1/modules?visibility=personal", "user-1")
	if user1ModsResp.Code != http.StatusOK {
		t.Fatalf("user1 GET /v1/modules?visibility=personal status = %d", user1ModsResp.Code)
	}
	var user1Mods []Module
	if err := json.Unmarshal(user1ModsResp.Body.Bytes(), &user1Mods); err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(user1Mods); len(ids) != 1 || ids[0] != "MOD-1111111111111111" {
		t.Fatalf("user1 personal modules = %#v", ids)
	}

	// Cross-user personal module GET -> 404.
	crossMod := serveAs(mux, http.MethodGet, "/v1/modules/MOD-2222222222222222", "user-1")
	assertProblem(t, crossMod, http.StatusNotFound, "not_found")
	// Owner personal module GET -> 200.
	ownMod := serveAs(mux, http.MethodGet, "/v1/modules/MOD-1111111111111111", "user-1")
	if ownMod.Code != http.StatusOK {
		t.Fatalf("owner GET personal module status = %d", ownMod.Code)
	}

	// Unauthenticated resources list & get -> 401.
	assertProblem(t, serve(mux, http.MethodGet, "/v1/resources"), http.StatusUnauthorized, "unauthorized")
	assertProblem(t, serve(mux, http.MethodGet, "/v1/resources/VOCAB-8DFE31A04C92B7E1"), http.StatusUnauthorized, "unauthorized")

	// Authenticated personal resources returns only caller's own.
	user1ResResp := serveAs(mux, http.MethodGet, "/v1/resources?visibility=personal", "user-1")
	if user1ResResp.Code != http.StatusOK {
		t.Fatalf("user1 GET /v1/resources?visibility=personal status = %d", user1ResResp.Code)
	}
	var user1Res []Resource
	if err := json.Unmarshal(user1ResResp.Body.Bytes(), &user1Res); err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(user1Res); len(ids) != 1 || ids[0] != "VOCAB-1111111111111111" {
		t.Fatalf("user1 personal resources = %#v", ids)
	}

	// Cross-user personal resource GET -> 404; owner -> 200.
	assertProblem(t, serveAs(mux, http.MethodGet, "/v1/resources/VOCAB-2222222222222222", "user-1"), http.StatusNotFound, "not_found")
	if ownRes := serveAs(mux, http.MethodGet, "/v1/resources/VOCAB-1111111111111111", "user-1"); ownRes.Code != http.StatusOK {
		t.Fatalf("owner GET personal resource status = %d", ownRes.Code)
	}
}

func newTestHandler(t *testing.T) http.Handler {
	t.Helper()
	repo := NewMemoryRepository()
	service := NewService(repo)
	if err := service.SaveModule(t.Context(), sampleModule()); err != nil {
		t.Fatal(err)
	}
	if err := service.SaveResource(t.Context(), sampleResource()); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	NewHandler(service).Register(mux)
	return mux
}

func serve(handler http.Handler, method, target string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, target, nil)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func serveAs(handler http.Handler, method, target, userID string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, target, nil)
	request = request.WithContext(auth.WithPrincipal(request.Context(), auth.Principal{UID: userID}))
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func assertProblem(t *testing.T, response *httptest.ResponseRecorder, status int, errorCode string) {
	t.Helper()
	if response.Code != status {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var problem struct {
		Status    int    `json:"status"`
		Detail    string `json:"detail"`
		ErrorCode string `json:"error_code"`
		Title     string `json:"title"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &problem); err != nil {
		t.Fatal(err)
	}
	if problem.Status != status || problem.ErrorCode != errorCode || problem.Detail == "" || problem.Title == "" {
		t.Fatalf("problem = %#v", problem)
	}
}

func sampleModule() Module {
	return Module{
		Envelope: Envelope{
			SchemaVersion:  SchemaVersionV1,
			ID:             "MOD-A17C4E90B2D86F31",
			Language:       "es",
			Visibility:     VisibilityGlobal,
			CurationStatus: CurationApproved,
			Title:          "Cooking & Kitchen",
			VisualIcon:     "fluent-emoji-flat:shallow-pan-of-food",
			UpdatedAt:      time.Date(2026, 11, 28, 17, 41, 0, 0, time.UTC),
		},
		Slug:        "spanish-cooking",
		Description: "Kitchen Spanish: the vocabulary list now, and recipes or lessons for the same topic later.",
		Resources: []ResourceRef{{
			ID:           "VOCAB-8DFE31A04C92B7E1",
			ResourceType: ResourceTypeVocabulary,
			Title:        "Cooking & Kitchen Vocabulary",
		}},
	}
}

func sampleResource() Resource {
	return Resource{
		Envelope: Envelope{
			SchemaVersion:  SchemaVersionV1,
			ID:             "VOCAB-8DFE31A04C92B7E1",
			Language:       "es",
			Visibility:     VisibilityGlobal,
			CurationStatus: CurationApproved,
			Title:          "Cooking & Kitchen Vocabulary",
			VisualIcon:     "tabler:vocabulary",
			UpdatedAt:      time.Date(2026, 11, 28, 17, 41, 0, 0, time.UTC),
		},
		ResourceType: ResourceTypeVocabulary,
		Body: []byte(`{"items":[{
			"lexeme_id": "LEX-4B81C902F3A188D0",
			"term": "picar",
			"part_of_speech": "verb",
			"senses": [{
				"sense_id": "SENSE-7E12D4F910B8C3E5",
				"context_tag": "food_prep",
				"translation": "to chop / to mince",
				"definition": "To cut food into very small, fine pieces using a knife.",
				"frequency": "common",
				"visual_icon": "fluent-emoji-flat:kitchen-knife",
				"seed_examples": [{"target": "Pica la cebolla y el ajo en trozos finos.", "english": "Chop the onion and garlic into fine pieces."}]
			}]
		}]}`),
	}
}
