package catalog

import (
	"errors"
	"testing"
	"time"
)

func TestPartitionPaths(t *testing.T) {
	t.Parallel()

	if got := userModulesPath("user-1"); got != "users/user-1/modules" {
		t.Fatalf("user modules path = %s", got)
	}
	if got := userResourcesPath("user-1"); got != "users/user-1/resources" {
		t.Fatalf("user resources path = %s", got)
	}

	global := sampleModule()
	path, err := moduleDocPath(global)
	if err != nil {
		t.Fatal(err)
	}
	if path != "modules/MOD-A17C4E90B2D86F31" {
		t.Fatalf("global path = %s", path)
	}

	owner := "user-1"
	personal := global
	personal.Visibility = VisibilityPersonal
	personal.OwnerUserID = &owner
	path, err = moduleDocPath(personal)
	if err != nil {
		t.Fatal(err)
	}
	if path != "users/user-1/modules/MOD-A17C4E90B2D86F31" {
		t.Fatalf("personal path = %s", path)
	}

	personal.OwnerUserID = nil
	if _, err := moduleDocPath(personal); err == nil {
		t.Fatal("expected owner error")
	}
}

func TestMemoryRepositoryLanguageAndTypeFilters(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	cooking := sampleModule()
	travel := sampleModule()
	travel.ID = "MOD-BBBBBBBBBBBBBBBB"
	travel.Language = "fr"
	travel.Title = "Travel"
	travel.UpdatedAt = cooking.UpdatedAt.Add(time.Hour)
	owner := "user-1"
	personal := sampleModule()
	personal.ID = "MOD-CCCCCCCCCCCCCCCC"
	personal.Visibility = VisibilityPersonal
	personal.OwnerUserID = &owner
	personal.CurationStatus = CurationPrivate

	for _, module := range []Module{cooking, travel, personal} {
		if err := repo.UpsertModule(ctx, module); err != nil {
			t.Fatal(err)
		}
	}

	spanish, err := repo.ListModules(ctx, "", "es")
	if err != nil {
		t.Fatal(err)
	}
	if len(spanish) != 1 || spanish[0].ID != cooking.ID {
		t.Fatalf("spanish modules = %#v", idsOfModules(spanish))
	}

	ordered, err := repo.ListModules(ctx, "global", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(ordered) != 2 || ordered[0].ID != travel.ID || ordered[1].ID != cooking.ID {
		t.Fatalf("ordered modules = %#v", idsOfModules(ordered))
	}

	personalListed, err := repo.ListModules(ctx, "personal", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(personalListed) != 0 {
		t.Fatalf("top-level personal modules = %#v", idsOfModules(personalListed))
	}
	if _, err := repo.GetModule(ctx, personal.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("GetModule(personal) error = %v", err)
	}

	vocabulary := sampleResource()
	song := sampleResource()
	song.ID = "SONG-DDDDDDDDDDDDDDDD"
	song.ResourceType = ResourceTypeSong
	song.Language = "es"
	song.UpdatedAt = vocabulary.UpdatedAt.Add(-time.Hour)
	french := sampleResource()
	french.ID = "VOCAB-EEEEEEEEEEEEEEEE"
	french.Language = "fr"
	if err := repo.UpsertResource(ctx, vocabulary); err != nil {
		t.Fatal(err)
	}
	if err := repo.UpsertResource(ctx, song); err != nil {
		t.Fatal(err)
	}
	if err := repo.UpsertResource(ctx, french); err != nil {
		t.Fatal(err)
	}

	songs, err := repo.ListResources(ctx, "global", string(ResourceTypeSong), "es")
	if err != nil {
		t.Fatal(err)
	}
	if len(songs) != 1 || songs[0].ID != song.ID {
		t.Fatalf("songs = %#v", idsOfResources(songs))
	}
	spanishResources, err := repo.ListResources(ctx, "", "", "es")
	if err != nil {
		t.Fatal(err)
	}
	if len(spanishResources) != 2 || spanishResources[0].ID != vocabulary.ID {
		t.Fatalf("spanish resources = %#v", idsOfResources(spanishResources))
	}
}

func TestMemoryRepositoryListResourcesByOwner(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	owner := "user-1"
	other := "user-2"

	global := sampleResource()
	global.OwnerUserID = &owner
	global.UpdatedAt = time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)

	personal := sampleResource()
	personal.ID = "SONG-AAAAAAAAAAAAAAAA"
	personal.ResourceType = ResourceTypeSong
	personal.Visibility = VisibilityPersonal
	personal.OwnerUserID = &owner
	personal.CurationStatus = CurationPrivate
	personal.Language = "es"
	personal.UpdatedAt = global.UpdatedAt.Add(2 * time.Hour)

	frenchPersonal := sampleResource()
	frenchPersonal.ID = "VOCAB-BBBBBBBBBBBBBBBB"
	frenchPersonal.Visibility = VisibilityPersonal
	frenchPersonal.OwnerUserID = &owner
	frenchPersonal.Language = "fr"
	frenchPersonal.UpdatedAt = global.UpdatedAt.Add(time.Hour)

	someoneElse := sampleResource()
	someoneElse.ID = "VOCAB-CCCCCCCCCCCCCCCC"
	someoneElse.Visibility = VisibilityPersonal
	someoneElse.OwnerUserID = &other

	unassigned := sampleResource()
	unassigned.ID = "VOCAB-DDDDDDDDDDDDDDDD"

	for _, resource := range []Resource{global, personal, frenchPersonal, someoneElse, unassigned} {
		if err := repo.UpsertResource(ctx, resource); err != nil {
			t.Fatal(err)
		}
	}

	owned, err := repo.ListResourcesByOwner(ctx, owner, ResourceOwnerFilter{})
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(owned); len(ids) != 3 || ids[0] != personal.ID || ids[1] != frenchPersonal.ID || ids[2] != global.ID {
		t.Fatalf("owned = %#v", ids)
	}

	songs, err := repo.ListResourcesByOwner(ctx, owner, ResourceOwnerFilter{
		Language:     "es",
		ResourceType: string(ResourceTypeSong),
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(songs) != 1 || songs[0].ID != personal.ID {
		t.Fatalf("songs = %#v", idsOfResources(songs))
	}

	if _, err := repo.ListResourcesByOwner(ctx, "", ResourceOwnerFilter{}); err == nil {
		t.Fatal("expected owner error")
	}

	topLevel, err := repo.ListResources(ctx, "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(topLevel); len(ids) != 2 {
		t.Fatalf("top-level resources = %#v", ids)
	}
}

func idsOfModules(modules []Module) []string {
	ids := make([]string, len(modules))
	for i, module := range modules {
		ids[i] = module.ID
	}
	return ids
}

func idsOfResources(resources []Resource) []string {
	ids := make([]string, len(resources))
	for i, resource := range resources {
		ids[i] = resource.ID
	}
	return ids
}
