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
func (m mismatchedOwnerRepo) UpsertModule(context.Context, Module) error { return nil }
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
func (m mismatchedOwnerRepo) UpsertResource(context.Context, Resource) error { return nil }
func (m mismatchedOwnerRepo) DeleteResource(context.Context, string) error   { return nil }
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
