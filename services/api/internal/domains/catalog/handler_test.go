package catalog

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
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

func TestCreateModuleHandler(t *testing.T) {
	t.Parallel()

	fixedNow := time.Date(2026, 12, 20, 15, 30, 0, 0, time.UTC)
	newHandler := func(t *testing.T) (http.Handler, *MemoryRepository) {
		t.Helper()
		repo := NewMemoryRepository()
		if err := repo.UpsertModule(t.Context(), sampleModule()); err != nil {
			t.Fatal(err)
		}
		if err := repo.UpsertResource(t.Context(), sampleResource()); err != nil {
			t.Fatal(err)
		}
		if err := repo.UpsertResource(t.Context(), personalResourceFor("user-1", "VOCAB-1111111111111111", "es", fixedNow)); err != nil {
			t.Fatal(err)
		}
		if err := repo.UpsertResource(t.Context(), personalResourceFor("user-2", "VOCAB-2222222222222222", "es", fixedNow)); err != nil {
			t.Fatal(err)
		}
		svc := NewService(
			repo,
			WithClock(func() time.Time { return fixedNow }),
			WithIDGenerator(func() (string, error) { return "MOD-AABBCCDDEEFF0011", nil }),
		)
		mux := http.NewServeMux()
		NewHandler(svc).Register(mux)
		return mux, repo
	}

	t.Run("happy path with defaults and empty resources array", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", `{"title":"Comida de Oaxaca — ¡Qué rico!","description":"Regional dishes and market phrases."}`)
		if resp.Code != http.StatusCreated {
			t.Fatalf("status = %d, want 201, body = %s", resp.Code, resp.Body.String())
		}
		if got := resp.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
			t.Fatalf("Content-Type = %q", got)
		}
		if got := resp.Header().Get("Location"); got != "/v1/modules/MOD-AABBCCDDEEFF0011" {
			t.Fatalf("Location = %q", got)
		}

		var raw map[string]any
		if err := json.Unmarshal(resp.Body.Bytes(), &raw); err != nil {
			t.Fatal(err)
		}
		resourcesField, hasResources := raw["resources"]
		resourcesSlice, isSlice := resourcesField.([]any)
		if !hasResources || !isSlice || len(resourcesSlice) != 0 {
			t.Fatalf("raw resources = %#v, want non-null empty JSON array []", resourcesField)
		}

		var mod Module
		if err := json.Unmarshal(resp.Body.Bytes(), &mod); err != nil {
			t.Fatal(err)
		}
		if mod.SchemaVersion != SchemaVersionV1 ||
			mod.ID != "MOD-AABBCCDDEEFF0011" ||
			mod.Visibility != VisibilityPersonal ||
			mod.OwnerUserID == nil || *mod.OwnerUserID != "user-1" ||
			mod.CurationStatus != CurationPrivate ||
			mod.Language != "es" ||
			mod.VisualIcon != IconSlug("lucide:book-open") ||
			mod.Slug != "comida-de-oaxaca-que-rico" ||
			!mod.UpdatedAt.Equal(fixedNow) {
			t.Fatalf("created module = %#v", mod)
		}
	})

	t.Run("happy path with explicit fields and mixed global/owned resources", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		body := `{"title":"Kitchen Prep","description":"Verbs and tools","language":"es-419","cefr_level":"B1","visual_icon":"tabler:chef-hat","resource_ids":["VOCAB-8DFE31A04C92B7E1","VOCAB-1111111111111111"]}`
		resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", body)
		if resp.Code != http.StatusCreated {
			t.Fatalf("status = %d, body = %s", resp.Code, resp.Body.String())
		}
		var mod Module
		if err := json.Unmarshal(resp.Body.Bytes(), &mod); err != nil {
			t.Fatal(err)
		}
		if mod.Language != "es-419" || mod.CEFRLevel == nil || *mod.CEFRLevel != "B1" || mod.VisualIcon != "tabler:chef-hat" || len(mod.Resources) != 2 {
			t.Fatalf("created module = %#v", mod)
		}
	})

	t.Run("unauthenticated returns 401 with WWW-Authenticate", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSON(mux, http.MethodPost, "/v1/modules", `{"title":"A","description":"B"}`)
		assertProblem(t, resp, http.StatusUnauthorized, "unauthorized")
		if resp.Header().Get("WWW-Authenticate") == "" {
			t.Fatal("missing WWW-Authenticate header")
		}
	})

	t.Run("bad request cases return 400", func(t *testing.T) {
		t.Parallel()
		tests := []struct {
			name string
			body string
		}{
			{name: "unknown visibility field", body: `{"title":"A","description":"B","visibility":"global"}`},
			{name: "unknown slug field", body: `{"title":"A","description":"B","slug":"custom"}`},
			{name: "wrong json type", body: `{"title":123,"description":"B"}`},
			{name: "malformed json", body: `{"title":`},
			{name: "trailing json value", body: `{"title":"A","description":"B"}{}`},
			{name: "empty body", body: ``},
		}
		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()
				mux, _ := newHandler(t)
				resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", tt.body)
				assertProblem(t, resp, http.StatusBadRequest, "bad_request")
			})
		}
	})

	t.Run("oversized body returns 413", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		oversized := `{"title":"A","description":"` + strings.Repeat("a", int(maxModuleWriteBytes)+128) + `"}`
		resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", oversized)
		assertProblem(t, resp, http.StatusRequestEntityTooLarge, "payload_too_large")
	})

	t.Run("validation failures return 422 with field error map", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		body := `{"title":"   ","description":"` + strings.Repeat("x", 281) + `","visual_icon":"twemoji:pot","cefr_level":"Z9","resource_ids":["bad-id"]}`
		resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", body)
		assertProblem(t, resp, http.StatusUnprocessableEntity, "validation_error")

		var problem struct {
			Errors map[string]string `json:"errors"`
		}
		if err := json.Unmarshal(resp.Body.Bytes(), &problem); err != nil {
			t.Fatal(err)
		}
		for _, key := range []string{"title", "description", "visual_icon", "cefr_level", "resource_ids[0]"} {
			if problem.Errors[key] == "" {
				t.Fatalf("missing validation error for %q in %#v", key, problem.Errors)
			}
		}
	})

	t.Run("inaccessible resource_ids returns 422 with field error", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		body := `{"title":"My Module","description":"Valid description","resource_ids":["VOCAB-2222222222222222"]}`
		resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", body)
		assertProblem(t, resp, http.StatusUnprocessableEntity, "validation_error")

		var problem struct {
			Errors map[string]string `json:"errors"`
		}
		if err := json.Unmarshal(resp.Body.Bytes(), &problem); err != nil {
			t.Fatal(err)
		}
		if problem.Errors["resource_ids[0]"] == "" {
			t.Fatalf("missing validation error for resource_ids[0] in %#v", problem.Errors)
		}
	})

	t.Run("unexpected conflict error maps to generic 500", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		if err := repo.UpsertModule(t.Context(), personalModuleFor("user-1", "MOD-1111111111111111", "es", fixedNow)); err != nil {
			t.Fatal(err)
		}
		svc := NewService(
			repo,
			WithClock(func() time.Time { return fixedNow }),
			WithIDGenerator(func() (string, error) { return "MOD-1111111111111111", nil }),
		)
		mux := http.NewServeMux()
		NewHandler(svc).Register(mux)

		resp := serveJSONAs(mux, http.MethodPost, "/v1/modules", "user-1", `{"title":"New","description":"Desc"}`)
		assertProblem(t, resp, http.StatusInternalServerError, "internal_error")
		if strings.Contains(resp.Body.String(), "already exists") {
			t.Fatalf("500 response leaked internal error: %s", resp.Body.String())
		}
	})
}

func TestUpdateModuleHandler(t *testing.T) {
	t.Parallel()

	initialNow := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	updateNow := time.Date(2026, 12, 20, 16, 0, 0, 0, time.UTC)

	newHandler := func(t *testing.T) (http.Handler, *MemoryRepository) {
		t.Helper()
		repo := NewMemoryRepository()
		if err := repo.UpsertModule(t.Context(), sampleModule()); err != nil {
			t.Fatal(err)
		}
		mod1 := personalModuleFor("user-1", "MOD-1111111111111111", "es", initialNow)
		b1 := CEFRLevel("B1")
		mod1.CEFRLevel = &b1
		mod1.Resources = []ResourceRef{{
			ID:           "VOCAB-8DFE31A04C92B7E1",
			ResourceType: ResourceTypeVocabulary,
			Title:        "Cooking & Kitchen Vocabulary",
		}}
		if err := repo.UpsertModule(t.Context(), mod1); err != nil {
			t.Fatal(err)
		}
		mod2 := personalModuleFor("user-2", "MOD-2222222222222222", "es", initialNow)
		if err := repo.UpsertModule(t.Context(), mod2); err != nil {
			t.Fatal(err)
		}
		if err := repo.UpsertResource(t.Context(), sampleResource()); err != nil {
			t.Fatal(err)
		}
		if err := repo.UpsertResource(t.Context(), personalResourceFor("user-1", "VOCAB-1111111111111111", "es", initialNow)); err != nil {
			t.Fatal(err)
		}
		svc := NewService(repo, WithClock(func() time.Time { return updateNow }))
		mux := http.NewServeMux()
		NewHandler(svc).Register(mux)
		return mux, repo
	}

	t.Run("happy path preserves omitted cefr_level and keeps slug immutable", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", "user-1", `{"title":"Updated Title","visual_icon":"tabler:flame"}`)
		if resp.Code != http.StatusOK {
			t.Fatalf("status = %d, body = %s", resp.Code, resp.Body.String())
		}
		var mod Module
		if err := json.Unmarshal(resp.Body.Bytes(), &mod); err != nil {
			t.Fatal(err)
		}
		if mod.Title != "Updated Title" ||
			mod.VisualIcon != "tabler:flame" ||
			mod.Slug != "spanish-cooking" ||
			mod.CEFRLevel == nil || *mod.CEFRLevel != "B1" ||
			len(mod.Resources) != 1 ||
			!mod.UpdatedAt.Equal(updateNow) {
			t.Fatalf("updated module = %#v", mod)
		}
	})

	t.Run("cefr_level null clears and resource_ids empty array clears", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", "user-1", `{"cefr_level":null,"resource_ids":[]}`)
		if resp.Code != http.StatusOK {
			t.Fatalf("status = %d, body = %s", resp.Code, resp.Body.String())
		}
		var raw map[string]any
		if err := json.Unmarshal(resp.Body.Bytes(), &raw); err != nil {
			t.Fatal(err)
		}
		resourcesField, isSlice := raw["resources"].([]any)
		if !isSlice || len(resourcesField) != 0 {
			t.Fatalf("resources = %#v, want empty JSON array []", raw["resources"])
		}
		if raw["cefr_level"] != nil {
			t.Fatalf("cefr_level = %#v, want null", raw["cefr_level"])
		}
	})

	t.Run("empty object returns 422", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", "user-1", `{}`)
		assertProblem(t, resp, http.StatusUnprocessableEntity, "validation_error")
	})

	t.Run("explicit null on non-nullable fields returns 422", func(t *testing.T) {
		t.Parallel()
		tests := []struct {
			name  string
			body  string
			field string
		}{
			{name: "title null", body: `{"title":null}`, field: "title"},
			{name: "description null", body: `{"description":null}`, field: "description"},
			{name: "visual_icon null", body: `{"visual_icon":null}`, field: "visual_icon"},
			{name: "resource_ids null", body: `{"resource_ids":null}`, field: "resource_ids"},
		}
		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()
				mux, _ := newHandler(t)
				resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", "user-1", tt.body)
				assertProblem(t, resp, http.StatusUnprocessableEntity, "validation_error")
				var problem struct {
					Errors map[string]string `json:"errors"`
				}
				if err := json.Unmarshal(resp.Body.Bytes(), &problem); err != nil {
					t.Fatal(err)
				}
				if problem.Errors[tt.field] == "" {
					t.Fatalf("errors = %#v, want key %q", problem.Errors, tt.field)
				}
			})
		}
	})

	t.Run("unknown fields return 400", func(t *testing.T) {
		t.Parallel()
		for _, body := range []string{
			`{"slug":"new-slug"}`,
			`{"language":"fr"}`,
			`{"visibility":"global"}`,
		} {
			mux, _ := newHandler(t)
			resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", "user-1", body)
			assertProblem(t, resp, http.StatusBadRequest, "bad_request")
		}
	})

	t.Run("oversized body returns 413", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		oversized := `{"description":"` + strings.Repeat("a", int(maxModuleWriteBytes)+128) + `"}`
		resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", "user-1", oversized)
		assertProblem(t, resp, http.StatusRequestEntityTooLarge, "payload_too_large")
	})

	t.Run("global module returns 403", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/MOD-A17C4E90B2D86F31", "user-1", `{"title":"Attempt"}`)
		assertProblem(t, resp, http.StatusForbidden, "forbidden")
	})

	t.Run("missing or other users personal module returns 404", func(t *testing.T) {
		t.Parallel()
		for _, id := range []string{"MOD-9999999999999999", "MOD-2222222222222222"} {
			mux, _ := newHandler(t)
			resp := serveJSONAs(mux, http.MethodPatch, "/v1/modules/"+id, "user-1", `{"title":"Attempt"}`)
			assertProblem(t, resp, http.StatusNotFound, "not_found")
		}
	})

	t.Run("unauthenticated returns 401 with WWW-Authenticate", func(t *testing.T) {
		t.Parallel()
		mux, _ := newHandler(t)
		resp := serveJSON(mux, http.MethodPatch, "/v1/modules/MOD-1111111111111111", `{"title":"Attempt"}`)
		assertProblem(t, resp, http.StatusUnauthorized, "unauthorized")
		if resp.Header().Get("WWW-Authenticate") == "" {
			t.Fatal("missing WWW-Authenticate header")
		}
	})
}

func TestGetAndListModulesNormalizeNilResources(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	personalMod := personalModuleFor("user-1", "MOD-1111111111111111", "es", now)
	personalMod.Resources = nil

	globalMod := sampleModule()
	globalMod.Resources = nil

	repo := NewMemoryRepository()
	if err := repo.UpsertModule(t.Context(), personalMod); err != nil {
		t.Fatal(err)
	}
	if err := repo.UpsertModule(t.Context(), globalMod); err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	NewHandler(NewService(repo)).Register(mux)

	listResp := serveAs(mux, http.MethodGet, "/v1/modules?visibility=personal", "user-1")
	if listResp.Code != http.StatusOK {
		t.Fatalf("GET /v1/modules?visibility=personal status = %d, body = %s", listResp.Code, listResp.Body.String())
	}
	if strings.Contains(listResp.Body.String(), `"resources":null`) {
		t.Fatalf("list response serialized nil resources as null: %s", listResp.Body.String())
	}
	var listed []map[string]any
	if err := json.Unmarshal(listResp.Body.Bytes(), &listed); err != nil {
		t.Fatal(err)
	}
	if len(listed) != 1 {
		t.Fatalf("listed len = %d, want 1", len(listed))
	}
	listedResources, ok := listed[0]["resources"].([]any)
	if !ok || len(listedResources) != 0 {
		t.Fatalf("listed[0].resources = %#v, want empty JSON array []", listed[0]["resources"])
	}

	getResp := serveAs(mux, http.MethodGet, "/v1/modules/"+personalMod.ID, "user-1")
	if getResp.Code != http.StatusOK {
		t.Fatalf("GET /v1/modules/{id} status = %d, body = %s", getResp.Code, getResp.Body.String())
	}
	if strings.Contains(getResp.Body.String(), `"resources":null`) {
		t.Fatalf("get response serialized nil resources as null: %s", getResp.Body.String())
	}
	var got map[string]any
	if err := json.Unmarshal(getResp.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	gotResources, ok := got["resources"].([]any)
	if !ok || len(gotResources) != 0 {
		t.Fatalf("got.resources = %#v, want empty JSON array []", got["resources"])
	}

	globalListResp := serve(mux, http.MethodGet, "/v1/modules?visibility=global")
	if globalListResp.Code != http.StatusOK {
		t.Fatalf("GET /v1/modules?visibility=global status = %d, body = %s", globalListResp.Code, globalListResp.Body.String())
	}
	if strings.Contains(globalListResp.Body.String(), `"resources":null`) {
		t.Fatalf("global list response serialized nil resources as null: %s", globalListResp.Body.String())
	}

	globalGetResp := serve(mux, http.MethodGet, "/v1/modules/"+globalMod.ID)
	if globalGetResp.Code != http.StatusOK {
		t.Fatalf("GET /v1/modules/{global_id} status = %d, body = %s", globalGetResp.Code, globalGetResp.Body.String())
	}
	if strings.Contains(globalGetResp.Body.String(), `"resources":null`) {
		t.Fatalf("global get response serialized nil resources as null: %s", globalGetResp.Body.String())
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

func serveJSON(handler http.Handler, method, target, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, target, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func serveJSONAs(handler http.Handler, method, target, userID, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, target, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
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
