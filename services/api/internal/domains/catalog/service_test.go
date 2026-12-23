package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"
)

func TestSaveResourceRoundTripsVisualAsset(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	resource := withVisualAsset(t, sampleResource(), &asset)
	repo := NewMemoryRepository()
	service := NewService(repo)
	if err := service.SaveResource(t.Context(), resource); err != nil {
		t.Fatal(err)
	}

	got, err := service.GetResource(t.Context(), "user-1", resource.ID)
	if err != nil {
		t.Fatal(err)
	}
	var body VocabularyBody
	if err := json.Unmarshal(got.Body, &body); err != nil {
		t.Fatal(err)
	}
	decoded := body.Items[0].Senses[0].VisualAsset
	if decoded == nil || *decoded != asset {
		t.Fatalf("visual asset = %#v", decoded)
	}
}

func TestSaveResourceRejectsInvalidVisualAsset(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	asset.Path = "https://storage.googleapis.com/bucket/senses/editorial-v1/noun-fork-9c41e8a2.webp"
	asset.ConceptKey = "Fork"
	asset.Alt = ""
	resource := withVisualAsset(t, sampleResource(), &asset)
	service := NewService(NewMemoryRepository())
	err := service.SaveResource(t.Context(), resource)
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("SaveResource() error = %v, want ValidationError", err)
	}
	if validation.Fields["body.items[0].senses[0].visual_asset.path"] == "" {
		t.Fatalf("fields = %#v", validation.Fields)
	}
	if _, err := service.GetResource(t.Context(), "user-1", resource.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("GetResource() error = %v, want ErrRecordNotFound", err)
	}
}

func TestServicePersonalCatalogAuthAndIsolation(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	service := NewService(repo)
	ctx := t.Context()

	user1 := "user-1"
	user2 := "user-2"

	globalMod := sampleModule()
	personalMod1 := personalModuleFor(user1, "MOD-1111111111111111", "es", globalMod.UpdatedAt.Add(time.Hour))
	personalMod2 := personalModuleFor(user2, "MOD-2222222222222222", "es", globalMod.UpdatedAt.Add(2*time.Hour))

	for _, mod := range []Module{globalMod, personalMod1, personalMod2} {
		if err := service.SaveModule(ctx, mod); err != nil {
			t.Fatal(err)
		}
	}

	globalRes := sampleResource()
	personalRes1 := personalResourceFor(user1, "VOCAB-1111111111111111", "es", globalRes.UpdatedAt.Add(time.Hour))
	personalRes2 := personalResourceFor(user2, "VOCAB-2222222222222222", "es", globalRes.UpdatedAt.Add(2*time.Hour))

	for _, res := range []Resource{globalRes, personalRes1, personalRes2} {
		if err := service.SaveResource(ctx, res); err != nil {
			t.Fatal(err)
		}
	}

	// ListModules
	if _, err := service.ListModules(ctx, "", string(VisibilityPersonal), ""); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("unauthenticated personal ListModules err = %v, want ErrUnauthorized", err)
	}
	anonMods, err := service.ListModules(ctx, "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(anonMods); len(ids) != 1 || ids[0] != globalMod.ID {
		t.Fatalf("unauthenticated ListModules = %#v, want [%s]", ids, globalMod.ID)
	}
	user1PersonalMods, err := service.ListModules(ctx, user1, string(VisibilityPersonal), "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(user1PersonalMods); len(ids) != 1 || ids[0] != personalMod1.ID {
		t.Fatalf("user1 personal ListModules = %#v, want [%s]", ids, personalMod1.ID)
	}
	user1GlobalMods, err := service.ListModules(ctx, user1, "", "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(user1GlobalMods); len(ids) != 1 || ids[0] != globalMod.ID {
		t.Fatalf("user1 default ListModules = %#v, want [%s]", ids, globalMod.ID)
	}

	// GetModule
	if got, err := service.GetModule(ctx, "", globalMod.ID); err != nil || got.ID != globalMod.ID {
		t.Fatalf("unauthenticated global GetModule = (%v, %v)", got.ID, err)
	}
	if _, err := service.GetModule(ctx, "", personalMod1.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("unauthenticated personal GetModule err = %v, want ErrRecordNotFound", err)
	}
	if got, err := service.GetModule(ctx, user1, personalMod1.ID); err != nil || got.ID != personalMod1.ID {
		t.Fatalf("owner GetModule = (%v, %v)", got.ID, err)
	}
	if _, err := service.GetModule(ctx, user1, personalMod2.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("cross-user GetModule err = %v, want ErrRecordNotFound", err)
	}

	// ListResources
	if _, err := service.ListResources(ctx, "", "", "", ""); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("unauthenticated ListResources err = %v, want ErrUnauthorized", err)
	}
	user1GlobalRes, err := service.ListResources(ctx, user1, string(VisibilityGlobal), "", "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(user1GlobalRes); len(ids) != 1 || ids[0] != globalRes.ID {
		t.Fatalf("user1 global ListResources = %#v, want [%s]", ids, globalRes.ID)
	}
	user1PersonalRes, err := service.ListResources(ctx, user1, string(VisibilityPersonal), string(ResourceTypeVocabulary), "es")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(user1PersonalRes); len(ids) != 1 || ids[0] != personalRes1.ID {
		t.Fatalf("user1 personal ListResources = %#v, want [%s]", ids, personalRes1.ID)
	}

	// GetResource
	if _, err := service.GetResource(ctx, "", globalRes.ID); !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("unauthenticated GetResource err = %v, want ErrUnauthorized", err)
	}
	if got, err := service.GetResource(ctx, user1, globalRes.ID); err != nil || got.ID != globalRes.ID {
		t.Fatalf("authenticated global GetResource = (%v, %v)", got.ID, err)
	}
	if got, err := service.GetResource(ctx, user1, personalRes1.ID); err != nil || got.ID != personalRes1.ID {
		t.Fatalf("owner GetResource = (%v, %v)", got.ID, err)
	}
	if _, err := service.GetResource(ctx, user1, personalRes2.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("cross-user GetResource err = %v, want ErrRecordNotFound", err)
	}
}

func TestServiceRejectsMismatchedOwnerFromRepo(t *testing.T) {
	t.Parallel()

	other := "user-2"
	mismatchedMod := personalModuleFor(other, "MOD-3333333333333333", "es", time.Now().UTC())
	mismatchedRes := personalResourceFor(other, "VOCAB-3333333333333333", "es", time.Now().UTC())

	service := NewService(mismatchedOwnerRepo{
		mod: mismatchedMod,
		res: mismatchedRes,
	})
	if _, err := service.GetModule(t.Context(), "user-1", mismatchedMod.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("GetModule mismatched owner err = %v, want ErrRecordNotFound", err)
	}
	if _, err := service.GetResource(t.Context(), "user-1", mismatchedRes.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("GetResource mismatched owner err = %v, want ErrRecordNotFound", err)
	}
}

type mismatchedOwnerRepo struct {
	mod Module
	res Resource
}

func (m mismatchedOwnerRepo) ListModules(context.Context, string, string) ([]Module, error) {
	return nil, nil
}
func (m mismatchedOwnerRepo) GetModule(context.Context, string) (Module, error) {
	return Module{}, ErrRecordNotFound
}
func (m mismatchedOwnerRepo) ListPersonalModules(context.Context, string, string) ([]Module, error) {
	return []Module{m.mod}, nil
}
func (m mismatchedOwnerRepo) GetPersonalModule(context.Context, string, string) (Module, error) {
	return m.mod, nil
}
func (m mismatchedOwnerRepo) CreatePersonalModule(context.Context, Module) error { return nil }
func (m mismatchedOwnerRepo) UpsertModule(context.Context, Module) error         { return nil }
func (m mismatchedOwnerRepo) UpdatePersonalModule(context.Context, string, string, func(Module) (Module, error)) (Module, error) {
	return m.mod, nil
}
func (m mismatchedOwnerRepo) DeleteModule(context.Context, string) error { return nil }
func (m mismatchedOwnerRepo) ListResources(context.Context, string, string, string) ([]Resource, error) {
	return nil, nil
}
func (m mismatchedOwnerRepo) GetResource(context.Context, string) (Resource, error) {
	return Resource{}, ErrRecordNotFound
}
func (m mismatchedOwnerRepo) ListPersonalResources(context.Context, string, ResourceType, string) ([]Resource, error) {
	return []Resource{m.res}, nil
}
func (m mismatchedOwnerRepo) GetPersonalResource(context.Context, string, string) (Resource, error) {
	return m.res, nil
}
func (m mismatchedOwnerRepo) CreatePersonalResource(context.Context, Resource) error { return nil }
func (m mismatchedOwnerRepo) UpsertResource(context.Context, Resource) error         { return nil }
func (m mismatchedOwnerRepo) DeleteResource(context.Context, string) error           { return nil }
func (m mismatchedOwnerRepo) ListResourcesByOwner(context.Context, string, ResourceOwnerFilter) ([]Resource, error) {
	return nil, nil
}

func personalModuleFor(ownerID, id, language string, updatedAt time.Time) Module {
	mod := sampleModule()
	mod.ID = id
	mod.Language = language
	mod.Visibility = VisibilityPersonal
	mod.OwnerUserID = &ownerID
	mod.CurationStatus = CurationPrivate
	mod.UpdatedAt = updatedAt
	return mod
}

func personalResourceFor(ownerID, id, language string, updatedAt time.Time) Resource {
	res := sampleResource()
	res.ID = id
	res.Language = language
	res.Visibility = VisibilityPersonal
	res.OwnerUserID = &ownerID
	res.CurationStatus = CurationPrivate
	res.UpdatedAt = updatedAt
	return res
}

func TestResourceRecordRoundTripsVisualAsset(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	resource := withVisualAsset(t, sampleResource(), &asset)
	record, err := resourceToRecord(resource)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := resourceFromRecord(record)
	if err != nil {
		t.Fatal(err)
	}
	var body VocabularyBody
	if err := json.Unmarshal(restored.Body, &body); err != nil {
		t.Fatal(err)
	}
	decoded := body.Items[0].Senses[0].VisualAsset
	if decoded == nil || *decoded != asset {
		t.Fatalf("visual asset = %#v", decoded)
	}

	without, err := resourceToRecord(sampleResource())
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(without.Body)
	if err != nil {
		t.Fatal(err)
	}
	if jsonContainsKey(encoded, "visual_asset") {
		t.Fatalf("absent visual asset was stored: %s", encoded)
	}
}

func jsonContainsKey(encoded []byte, key string) bool {
	var body any
	if err := json.Unmarshal(encoded, &body); err != nil {
		return true
	}
	var walk func(any) bool
	walk = func(node any) bool {
		switch value := node.(type) {
		case map[string]any:
			if _, ok := value[key]; ok {
				return true
			}
			for _, child := range value {
				if walk(child) {
					return true
				}
			}
		case []any:
			for _, child := range value {
				if walk(child) {
					return true
				}
			}
		}
		return false
	}
	return walk(body)
}

func TestServiceCreatePersonalModule(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	repo := NewMemoryRepository()
	fixedNow := time.Date(2026, 12, 21, 15, 30, 0, 0, time.UTC)
	fixedID := "MOD-CAFEBABE12345678"

	user1 := "user-1"
	user2 := "user-2"

	globalRes := sampleResource()
	globalRes.ID = "VOCAB-1111111111111111"
	globalRes.Title = "Global Fork Vocab"
	personalRes := personalResourceFor(user1, "SONG-2222222222222222", "es", fixedNow)
	personalRes.ResourceType = ResourceTypeSong
	personalRes.Title = "Personal Oaxaca Song"
	otherRes := personalResourceFor(user2, "VOCAB-3333333333333333", "es", fixedNow)
	otherRes.Title = "Secret Other User Resource"

	for _, res := range []Resource{globalRes, personalRes, otherRes} {
		if err := repo.UpsertResource(ctx, res); err != nil {
			t.Fatal(err)
		}
	}

	service := NewService(
		repo,
		WithClock(func() time.Time { return fixedNow }),
		WithIDGenerator(func() (string, error) { return fixedID, nil }),
	)

	t.Run("unauthorized caller rejected", func(t *testing.T) {
		t.Parallel()
		for _, badUser := range []string{"", "../bad"} {
			if _, err := service.CreatePersonalModule(ctx, badUser, CreateModuleRequest{
				Title:       Optional[string]{Set: true, Value: "Test"},
				Description: Optional[string]{Set: true, Value: "Desc"},
			}); !errors.Is(err, ErrUnauthorized) {
				t.Fatalf("caller=%q CreatePersonalModule err = %v, want ErrUnauthorized", badUser, err)
			}
		}
	})

	t.Run("defaults and server-enforced fields", func(t *testing.T) {
		t.Parallel()
		localRepo := NewMemoryRepository()
		localSvc := NewService(
			localRepo,
			WithClock(func() time.Time { return fixedNow }),
			WithIDGenerator(func() (string, error) { return fixedID, nil }),
		)
		mod, err := localSvc.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "  Comida de Oaxaca — ¡Qué rico!  "},
			Description: Optional[string]{Set: true, Value: "  Aprende comida tradicional.  "},
		})
		if err != nil {
			t.Fatalf("CreatePersonalModule() error = %v", err)
		}
		if mod.ID != fixedID {
			t.Fatalf("ID = %q, want %q", mod.ID, fixedID)
		}
		if mod.Slug != "comida-de-oaxaca-que-rico" {
			t.Fatalf("Slug = %q, want comida-de-oaxaca-que-rico", mod.Slug)
		}
		if mod.Language != "es" || mod.VisualIcon != IconSlug("lucide:book-open") {
			t.Fatalf("defaults = (%q, %q)", mod.Language, mod.VisualIcon)
		}
		if mod.SchemaVersion != SchemaVersionV1 || mod.Visibility != VisibilityPersonal || mod.CurationStatus != CurationPrivate {
			t.Fatalf("enforced metadata = %#v", mod.Envelope)
		}
		if mod.OwnerUserID == nil || *mod.OwnerUserID != user1 || mod.CEFRLevel != nil || !mod.UpdatedAt.Equal(fixedNow) {
			t.Fatalf("owner/level/time = %#v", mod.Envelope)
		}
		if mod.Resources == nil || len(mod.Resources) != 0 {
			t.Fatalf("Resources = %#v, want non-nil empty slice", mod.Resources)
		}
		stored, err := localSvc.GetModule(ctx, user1, fixedID)
		if err != nil || stored.ID != fixedID {
			t.Fatalf("GetModule() = (%v, %v)", stored.ID, err)
		}
	})

	t.Run("attaches global and caller personal resources in requested order", func(t *testing.T) {
		t.Parallel()
		mod, err := service.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "My Custom Mix"},
			Description: Optional[string]{Set: true, Value: "Mixed resources"},
			Language:    Optional[string]{Set: true, Value: "es-MX"},
			CEFRLevel:   Optional[string]{Set: true, Value: "B1"},
			VisualIcon:  Optional[string]{Set: true, Value: "lucide:utensils"},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{personalRes.ID, globalRes.ID}},
		})
		if err != nil {
			t.Fatalf("CreatePersonalModule() error = %v", err)
		}
		if mod.CEFRLevel == nil || *mod.CEFRLevel != CEFRLevel("B1") {
			t.Fatalf("CEFRLevel = %v, want B1", mod.CEFRLevel)
		}
		if len(mod.Resources) != 2 {
			t.Fatalf("len(Resources) = %d, want 2", len(mod.Resources))
		}
		if mod.Resources[0] != (ResourceRef{ID: personalRes.ID, ResourceType: ResourceTypeSong, Title: personalRes.Title}) {
			t.Fatalf("Resources[0] = %#v", mod.Resources[0])
		}
		if mod.Resources[1] != (ResourceRef{ID: globalRes.ID, ResourceType: ResourceTypeVocabulary, Title: globalRes.Title}) {
			t.Fatalf("Resources[1] = %#v", mod.Resources[1])
		}
	})

	t.Run("missing and cross-user resource produce identical validation error", func(t *testing.T) {
		t.Parallel()
		missingID := "VOCAB-9999999999999999"

		_, errMissing := service.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Test"},
			Description: Optional[string]{Set: true, Value: "Test"},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{missingID}},
		})
		_, errOther := service.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Test"},
			Description: Optional[string]{Set: true, Value: "Test"},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{otherRes.ID}},
		})

		var vMissing, vOther *ValidationError
		if !errors.As(errMissing, &vMissing) || !errors.As(errOther, &vOther) {
			t.Fatalf("errors = (%v, %v), want *ValidationError", errMissing, errOther)
		}
		if vMissing.Fields["resource_ids[0]"] == "" || vMissing.Fields["resource_ids[0]"] != vOther.Fields["resource_ids[0]"] {
			t.Fatalf("existence leak: missing=%#v other=%#v", vMissing.Fields, vOther.Fields)
		}
	})

	t.Run("combines field errors and inaccessible resource errors in one pass", func(t *testing.T) {
		t.Parallel()
		_, err := service.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: ""},
			Description: Optional[string]{Set: true, Value: "Valid desc"},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{otherRes.ID}},
		})
		var vErr *ValidationError
		if !errors.As(err, &vErr) {
			t.Fatalf("err = %v, want *ValidationError", err)
		}
		if vErr.Fields["title"] == "" || vErr.Fields["resource_ids[0]"] == "" {
			t.Fatalf("expected combined fields, got %#v", vErr.Fields)
		}
	})

	t.Run("colliding id returns ErrConflict and leaves existing module intact", func(t *testing.T) {
		t.Parallel()
		localRepo := NewMemoryRepository()
		localSvc := NewService(
			localRepo,
			WithClock(func() time.Time { return fixedNow }),
			WithIDGenerator(func() (string, error) { return fixedID, nil }),
		)
		first, err := localSvc.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Original Module"},
			Description: Optional[string]{Set: true, Value: "Original description"},
		})
		if err != nil {
			t.Fatalf("first CreatePersonalModule() error = %v", err)
		}

		_, err = localSvc.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Colliding Module"},
			Description: Optional[string]{Set: true, Value: "Should fail"},
		})
		if !errors.Is(err, ErrConflict) {
			t.Fatalf("colliding CreatePersonalModule() err = %v, want ErrConflict", err)
		}
		stored, err := localSvc.GetModule(ctx, user1, first.ID)
		if err != nil || stored.Title != "Original Module" {
			t.Fatalf("stored after conflict = (%#v, %v)", stored.Title, err)
		}
	})

	t.Run("id generator error propagates", func(t *testing.T) {
		t.Parallel()
		genErr := errors.New("entropy exhausted")
		localSvc := NewService(
			NewMemoryRepository(),
			WithIDGenerator(func() (string, error) { return "", genErr }),
		)
		_, err := localSvc.CreatePersonalModule(ctx, user1, CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Test"},
			Description: Optional[string]{Set: true, Value: "Desc"},
		})
		if !errors.Is(err, genErr) {
			t.Fatalf("CreatePersonalModule() err = %v, want genErr", err)
		}
	})
}

func TestServiceUpdatePersonalModule(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	repo := NewMemoryRepository()
	createdAt := time.Date(2026, 12, 20, 10, 0, 0, 0, time.UTC)
	updatedAt := time.Date(2026, 12, 21, 18, 0, 0, 0, time.UTC)

	user1 := "user-1"
	user2 := "user-2"

	globalMod := sampleModule()
	globalRes := sampleResource()
	globalRes.ID = "VOCAB-1111111111111111"
	globalRes.Title = "Global Dining"
	personalRes := personalResourceFor(user1, "SONG-2222222222222222", "es", createdAt)
	personalRes.ResourceType = ResourceTypeSong
	personalRes.Title = "My Song"
	otherRes := personalResourceFor(user2, "VOCAB-3333333333333333", "es", createdAt)

	for _, res := range []Resource{globalRes, personalRes, otherRes} {
		if err := repo.UpsertResource(ctx, res); err != nil {
			t.Fatal(err)
		}
	}

	b1 := CEFRLevel("B1")
	personalMod := personalModuleFor(user1, "MOD-1111111111111111", "fr", createdAt)
	personalMod.Slug = "initial-slug"
	personalMod.Title = "Initial Title"
	personalMod.Description = "Initial Description"
	personalMod.CEFRLevel = &b1
	personalMod.VisualIcon = IconSlug("lucide:book-open")
	personalMod.Resources = []ResourceRef{{ID: globalRes.ID, ResourceType: globalRes.ResourceType, Title: globalRes.Title}}

	otherMod := personalModuleFor(user2, "MOD-2222222222222222", "es", createdAt)

	for _, mod := range []Module{globalMod, personalMod, otherMod} {
		if err := repo.UpsertModule(ctx, mod); err != nil {
			t.Fatal(err)
		}
	}

	currentTime := updatedAt
	service := NewService(
		repo,
		WithClock(func() time.Time { return currentTime }),
	)

	t.Run("partial update preserves slug and immutable fields", func(t *testing.T) {
		got, err := service.UpdatePersonalModule(ctx, user1, personalMod.ID, UpdateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Renamed French Pack"},
			VisualIcon:  Optional[string]{Set: true, Value: "lucide:sparkles"},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{personalRes.ID, globalRes.ID}},
		})
		if err != nil {
			t.Fatalf("UpdatePersonalModule() error = %v", err)
		}
		if got.Title != "Renamed French Pack" {
			t.Fatalf("Title = %q", got.Title)
		}
		if got.Slug != "initial-slug" {
			t.Fatalf("Slug mutated = %q, want initial-slug", got.Slug)
		}
		if got.Language != "fr" || got.SchemaVersion != SchemaVersionV1 || got.Visibility != VisibilityPersonal || got.CurationStatus != CurationPrivate {
			t.Fatalf("immutable metadata mutated = %#v", got.Envelope)
		}
		if got.Description != "Initial Description" {
			t.Fatalf("omitted description changed = %q", got.Description)
		}
		if got.CEFRLevel == nil || *got.CEFRLevel != b1 {
			t.Fatalf("omitted CEFRLevel changed = %v", got.CEFRLevel)
		}
		if !got.UpdatedAt.Equal(updatedAt) {
			t.Fatalf("UpdatedAt = %v, want %v", got.UpdatedAt, updatedAt)
		}
		if len(got.Resources) != 2 || got.Resources[0].ID != personalRes.ID || got.Resources[1].ID != globalRes.ID {
			t.Fatalf("Resources = %#v", got.Resources)
		}
	})

	t.Run("cefr_level explicit null clears level and empty resource_ids clears refs", func(t *testing.T) {
		got, err := service.UpdatePersonalModule(ctx, user1, personalMod.ID, UpdateModuleRequest{
			CEFRLevel:   Optional[string]{Set: true, Null: true},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{}},
		})
		if err != nil {
			t.Fatalf("UpdatePersonalModule() error = %v", err)
		}
		if got.CEFRLevel != nil {
			t.Fatalf("CEFRLevel = %v, want nil", got.CEFRLevel)
		}
		if got.Resources == nil || len(got.Resources) != 0 {
			t.Fatalf("Resources = %#v, want non-nil empty slice", got.Resources)
		}
	})

	t.Run("empty body rejected with validation error", func(t *testing.T) {
		_, err := service.UpdatePersonalModule(ctx, user1, personalMod.ID, UpdateModuleRequest{})
		var vErr *ValidationError
		if !errors.As(err, &vErr) || vErr.Fields["body"] == "" {
			t.Fatalf("err = %v, want ValidationError on body", err)
		}
	})

	t.Run("global module returns ErrForbidden without probing resources", func(t *testing.T) {
		_, err := service.UpdatePersonalModule(ctx, user1, globalMod.ID, UpdateModuleRequest{
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{otherRes.ID}},
		})
		if !errors.Is(err, ErrForbidden) {
			t.Fatalf("global update err = %v, want ErrForbidden", err)
		}
	})

	t.Run("cross-user missing and path traversal return ErrRecordNotFound", func(t *testing.T) {
		for _, id := range []string{otherMod.ID, "MOD-9999999999999999", "../bad", ".", "..", ""} {
			if _, err := service.UpdatePersonalModule(ctx, user1, id, UpdateModuleRequest{
				Title: Optional[string]{Set: true, Value: "Nope"},
			}); !errors.Is(err, ErrRecordNotFound) {
				t.Fatalf("id=%q UpdatePersonalModule err = %v, want ErrRecordNotFound", id, err)
			}
		}
	})

	t.Run("inaccessible resource_id fails validation without mutating stored record", func(t *testing.T) {
		before, err := service.GetModule(ctx, user1, personalMod.ID)
		if err != nil {
			t.Fatal(err)
		}
		_, err = service.UpdatePersonalModule(ctx, user1, personalMod.ID, UpdateModuleRequest{
			Title:       Optional[string]{Set: true, Value: "Should Not Apply"},
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{otherRes.ID}},
		})
		var vErr *ValidationError
		if !errors.As(err, &vErr) || vErr.Fields["resource_ids[0]"] == "" {
			t.Fatalf("err = %v, want ValidationError on resource_ids[0]", err)
		}
		after, err := service.GetModule(ctx, user1, personalMod.ID)
		if err != nil {
			t.Fatal(err)
		}
		if after.Title != before.Title || len(after.Resources) != len(before.Resources) {
			t.Fatalf("stored module mutated on validation failure: before=%#v after=%#v", before, after)
		}
	})

	t.Run("unauthorized caller rejected", func(t *testing.T) {
		for _, badUser := range []string{"", "../bad"} {
			if _, err := service.UpdatePersonalModule(ctx, badUser, personalMod.ID, UpdateModuleRequest{
				Title: Optional[string]{Set: true, Value: "Nope"},
			}); !errors.Is(err, ErrUnauthorized) {
				t.Fatalf("caller=%q UpdatePersonalModule err = %v, want ErrUnauthorized", badUser, err)
			}
		}
	})

	t.Run("mismatched owner from repo rejected", func(t *testing.T) {
		other := "user-2"
		mismatched := NewService(mismatchedOwnerRepo{
			mod: personalModuleFor(other, "MOD-3333333333333333", "es", createdAt),
		})
		if _, err := mismatched.UpdatePersonalModule(ctx, user1, "MOD-3333333333333333", UpdateModuleRequest{
			Title: Optional[string]{Set: true, Value: "Nope"},
		}); !errors.Is(err, ErrRecordNotFound) {
			t.Fatalf("mismatched owner err = %v, want ErrRecordNotFound", err)
		}
	})
}

func TestServiceNormalizesNilModuleResourcesFromRepo(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	now := time.Date(2026, 12, 22, 12, 0, 0, 0, time.UTC)
	globalMod := sampleModule()
	globalMod.Resources = nil
	personalMod := personalModuleFor("user-1", "MOD-4444444444444444", "es", now)
	personalMod.Resources = nil

	repo := NewMemoryRepository()
	if err := repo.UpsertModule(ctx, globalMod); err != nil {
		t.Fatal(err)
	}
	if err := repo.UpsertModule(ctx, personalMod); err != nil {
		t.Fatal(err)
	}
	service := NewService(repo)

	globalList, err := service.ListModules(ctx, "", string(VisibilityGlobal), "")
	if err != nil {
		t.Fatalf("ListModules(global) error = %v", err)
	}
	if len(globalList) != 1 || globalList[0].Resources == nil || len(globalList[0].Resources) != 0 {
		t.Fatalf("globalList[0].Resources = %#v, want non-nil empty slice", globalList)
	}

	personalList, err := service.ListModules(ctx, "user-1", string(VisibilityPersonal), "")
	if err != nil {
		t.Fatalf("ListModules(personal) error = %v", err)
	}
	if len(personalList) != 1 || personalList[0].Resources == nil || len(personalList[0].Resources) != 0 {
		t.Fatalf("personalList[0].Resources = %#v, want non-nil empty slice", personalList)
	}

	gotGlobal, err := service.GetModule(ctx, "", globalMod.ID)
	if err != nil {
		t.Fatalf("GetModule(global) error = %v", err)
	}
	if gotGlobal.Resources == nil || len(gotGlobal.Resources) != 0 {
		t.Fatalf("gotGlobal.Resources = %#v, want non-nil empty slice", gotGlobal.Resources)
	}

	gotPersonal, err := service.GetModule(ctx, "user-1", personalMod.ID)
	if err != nil {
		t.Fatalf("GetModule(personal) error = %v", err)
	}
	if gotPersonal.Resources == nil || len(gotPersonal.Resources) != 0 {
		t.Fatalf("gotPersonal.Resources = %#v, want non-nil empty slice", gotPersonal.Resources)
	}
}
