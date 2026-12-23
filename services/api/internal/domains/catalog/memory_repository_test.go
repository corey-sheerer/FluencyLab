package catalog

import (
	"context"
	"errors"
	"fmt"
	"sync"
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

func TestMemoryRepositoryPersonalModulesAndResources(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	user1 := "user-1"
	user2 := "user-2"

	globalMod := sampleModule()
	mod1 := personalModuleFor(user1, "MOD-1111111111111111", "es", globalMod.UpdatedAt.Add(time.Hour))
	mod2 := personalModuleFor(user1, "MOD-2222222222222222", "fr", globalMod.UpdatedAt.Add(2*time.Hour))
	otherMod := personalModuleFor(user2, "MOD-3333333333333333", "es", globalMod.UpdatedAt.Add(3*time.Hour))

	for _, mod := range []Module{globalMod, mod1, mod2, otherMod} {
		if err := repo.UpsertModule(ctx, mod); err != nil {
			t.Fatal(err)
		}
	}

	user1Mods, err := repo.ListPersonalModules(ctx, user1, "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(user1Mods); len(ids) != 2 || ids[0] != mod2.ID || ids[1] != mod1.ID {
		t.Fatalf("ListPersonalModules(user1) = %#v", ids)
	}
	user1EsMods, err := repo.ListPersonalModules(ctx, user1, "es")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfModules(user1EsMods); len(ids) != 1 || ids[0] != mod1.ID {
		t.Fatalf("ListPersonalModules(user1, es) = %#v", ids)
	}
	if got, err := repo.GetPersonalModule(ctx, user1, mod1.ID); err != nil || got.ID != mod1.ID {
		t.Fatalf("GetPersonalModule(user1, mod1) = (%v, %v)", got.ID, err)
	}
	if _, err := repo.GetPersonalModule(ctx, user1, otherMod.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("cross-user GetPersonalModule err = %v, want ErrRecordNotFound", err)
	}
	if _, err := repo.GetPersonalModule(ctx, user1, globalMod.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("global via GetPersonalModule err = %v, want ErrRecordNotFound", err)
	}

	globalRes := sampleResource()
	res1 := personalResourceFor(user1, "VOCAB-1111111111111111", "es", globalRes.UpdatedAt.Add(time.Hour))
	res2 := personalResourceFor(user1, "SONG-2222222222222222", "fr", globalRes.UpdatedAt.Add(2*time.Hour))
	res2.ResourceType = ResourceTypeSong
	otherRes := personalResourceFor(user2, "VOCAB-3333333333333333", "es", globalRes.UpdatedAt.Add(3*time.Hour))

	for _, res := range []Resource{globalRes, res1, res2, otherRes} {
		if err := repo.UpsertResource(ctx, res); err != nil {
			t.Fatal(err)
		}
	}

	user1Res, err := repo.ListPersonalResources(ctx, user1, "", "")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(user1Res); len(ids) != 2 || ids[0] != res2.ID || ids[1] != res1.ID {
		t.Fatalf("ListPersonalResources(user1) = %#v", ids)
	}
	user1Songs, err := repo.ListPersonalResources(ctx, user1, ResourceTypeSong, "fr")
	if err != nil {
		t.Fatal(err)
	}
	if ids := idsOfResources(user1Songs); len(ids) != 1 || ids[0] != res2.ID {
		t.Fatalf("ListPersonalResources(user1, song, fr) = %#v", ids)
	}
	if got, err := repo.GetPersonalResource(ctx, user1, res1.ID); err != nil || got.ID != res1.ID {
		t.Fatalf("GetPersonalResource(user1, res1) = (%v, %v)", got.ID, err)
	}
	if _, err := repo.GetPersonalResource(ctx, user1, otherRes.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("cross-user GetPersonalResource err = %v, want ErrRecordNotFound", err)
	}
	if _, err := repo.ListPersonalModules(ctx, "../bad", ""); err == nil {
		t.Fatal("expected invalid ownerUserID error for ListPersonalModules")
	}
	if _, err := repo.ListPersonalResources(ctx, "", "", ""); err == nil {
		t.Fatal("expected invalid ownerUserID error for ListPersonalResources")
	}
}

func TestMemoryRepositoryUpdatePersonalModule(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	user1 := "user-1"
	user2 := "user-2"

	globalMod := sampleModule()
	personalMod := personalModuleFor(user1, "MOD-1111111111111111", "es", globalMod.UpdatedAt)
	personalMod.Resources = []ResourceRef{}
	otherMod := personalModuleFor(user2, "MOD-2222222222222222", "es", globalMod.UpdatedAt)

	for _, mod := range []Module{globalMod, personalMod, otherMod} {
		if err := repo.UpsertModule(ctx, mod); err != nil {
			t.Fatal(err)
		}
	}

	// Success + empty non-nil Resources + clone isolation
	updated, err := repo.UpdatePersonalModule(ctx, user1, personalMod.ID, func(m Module) (Module, error) {
		if m.Resources == nil {
			t.Fatal("expected non-nil empty Resources inside update callback")
		}
		m.Title = "Updated Title"
		return m, nil
	})
	if err != nil {
		t.Fatalf("UpdatePersonalModule() error = %v", err)
	}
	if updated.Title != "Updated Title" || updated.Resources == nil {
		t.Fatalf("updated = %#v", updated)
	}
	// Mutating returned slice/pointer must not mutate stored module
	updated.Resources = append(updated.Resources, ResourceRef{ID: "VOCAB-1111111111111111", ResourceType: ResourceTypeVocabulary, Title: "Mutated"})
	*updated.OwnerUserID = "tampered"
	stored, err := repo.GetPersonalModule(ctx, user1, personalMod.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(stored.Resources) != 0 || *stored.OwnerUserID != user1 {
		t.Fatalf("clone isolation broken: stored = %#v", stored)
	}

	// Global -> ErrForbidden
	if _, err := repo.UpdatePersonalModule(ctx, user1, globalMod.ID, func(m Module) (Module, error) {
		return m, nil
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("global UpdatePersonalModule err = %v, want ErrForbidden", err)
	}

	// Missing / other user / path traversal -> ErrRecordNotFound
	for _, id := range []string{"MOD-9999999999999999", otherMod.ID, "../foo", ".", "..", ""} {
		if _, err := repo.UpdatePersonalModule(ctx, user1, id, func(m Module) (Module, error) {
			return m, nil
		}); !errors.Is(err, ErrRecordNotFound) {
			t.Fatalf("id=%q UpdatePersonalModule err = %v, want ErrRecordNotFound", id, err)
		}
	}

	// Callback returning error leaves stored record unchanged
	sentinelErr := errors.New("callback failed")
	if _, err := repo.UpdatePersonalModule(ctx, user1, personalMod.ID, func(m Module) (Module, error) {
		m.Title = "Should Not Persist"
		return m, sentinelErr
	}); !errors.Is(err, sentinelErr) {
		t.Fatalf("callback error = %v, want sentinelErr", err)
	}
	afterErr, err := repo.GetPersonalModule(ctx, user1, personalMod.ID)
	if err != nil || afterErr.Title != "Updated Title" {
		t.Fatalf("stored after callback error = (%#v, %v)", afterErr.Title, err)
	}

	// Callback mutating ID or OwnerUserID fails and leaves stored record unchanged
	if _, err := repo.UpdatePersonalModule(ctx, user1, personalMod.ID, func(m Module) (Module, error) {
		m.ID = "MOD-0000000000000000"
		return m, nil
	}); err == nil {
		t.Fatal("expected error when callback mutates ID")
	}
	if _, err := repo.UpdatePersonalModule(ctx, user1, personalMod.ID, func(m Module) (Module, error) {
		otherOwner := user2
		m.OwnerUserID = &otherOwner
		return m, nil
	}); err == nil {
		t.Fatal("expected error when callback mutates OwnerUserID")
	}
	afterMutate, err := repo.GetPersonalModule(ctx, user1, personalMod.ID)
	if err != nil || afterMutate.ID != personalMod.ID || *afterMutate.OwnerUserID != user1 || afterMutate.Title != "Updated Title" {
		t.Fatalf("stored after identity mutation = (%#v, %v)", afterMutate, err)
	}

	// Invalid owner -> error
	if _, err := repo.UpdatePersonalModule(ctx, "../bad", personalMod.ID, func(m Module) (Module, error) {
		return m, nil
	}); err == nil {
		t.Fatal("expected invalid owner error")
	}
}

func TestMemoryRepositoryCreatePersonalModule(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	user1 := "user-1"
	now := time.Date(2026, 12, 21, 16, 0, 0, 0, time.UTC)

	mod := personalModuleFor(user1, "MOD-1111111111111111", "es", now)
	mod.Title = "Original Title"
	mod.Resources = nil

	if err := repo.CreatePersonalModule(ctx, mod); err != nil {
		t.Fatalf("CreatePersonalModule() error = %v", err)
	}

	got, err := repo.GetPersonalModule(ctx, user1, mod.ID)
	if err != nil {
		t.Fatalf("GetPersonalModule() error = %v", err)
	}
	if got.Resources == nil || len(got.Resources) != 0 {
		t.Fatalf("Resources = %#v, want non-nil empty slice", got.Resources)
	}

	// Duplicate ID returns ErrConflict and preserves original module
	dup := mod
	dup.Title = "Overwrite Attempt"
	if err := repo.CreatePersonalModule(ctx, dup); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate CreatePersonalModule err = %v, want ErrConflict", err)
	}
	stored, err := repo.GetPersonalModule(ctx, user1, mod.ID)
	if err != nil || stored.Title != "Original Title" {
		t.Fatalf("existing module mutated on conflict: (%#v, %v)", stored.Title, err)
	}

	// Preconditions: visibility, owner, invalid id, canceled ctx
	global := sampleModule()
	if err := repo.CreatePersonalModule(ctx, global); err == nil {
		t.Fatal("expected error for global visibility")
	}
	noOwner := mod
	noOwner.ID = "MOD-2222222222222222"
	noOwner.OwnerUserID = nil
	if err := repo.CreatePersonalModule(ctx, noOwner); err == nil {
		t.Fatal("expected error for nil owner")
	}
	for _, badID := range []string{"", ".", "..", "a/b"} {
		bad := mod
		bad.ID = badID
		if err := repo.CreatePersonalModule(ctx, bad); err == nil {
			t.Fatalf("expected error for bad id %q", badID)
		}
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	fresh := personalModuleFor(user1, "MOD-3333333333333333", "es", now)
	if err := repo.CreatePersonalModule(canceled, fresh); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled ctx err = %v, want context.Canceled", err)
	}
}

func TestMemoryRepositoryCreatePersonalResource(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	user1 := "user-1"
	now := time.Date(2026, 12, 22, 16, 0, 0, 0, time.UTC)
	level := CEFRLevel("A2")

	res := personalResourceFor(user1, "VOCAB-1111111111111111", "es", now)
	res.Title = "Original Resource"
	res.CEFRLevel = &level

	if err := repo.CreatePersonalResource(ctx, res); err != nil {
		t.Fatalf("CreatePersonalResource() error = %v", err)
	}

	// Mutating caller input after write must not mutate stored state
	res.Body[0] = 'X'
	*res.OwnerUserID = "tampered"
	*res.CEFRLevel = "C2"

	got, err := repo.GetPersonalResource(ctx, user1, res.ID)
	if err != nil {
		t.Fatalf("GetPersonalResource() error = %v", err)
	}
	if got.Title != "Original Resource" || *got.OwnerUserID != user1 || *got.CEFRLevel != CEFRLevel("A2") || got.Body[0] != '{' {
		t.Fatalf("clone isolation on write failed: %#v", got)
	}

	// Mutating returned value must not mutate stored state
	got.Body[0] = 'Y'
	*got.CEFRLevel = "B2"
	again, err := repo.GetPersonalResource(ctx, user1, res.ID)
	if err != nil {
		t.Fatal(err)
	}
	if again.Body[0] != '{' || *again.CEFRLevel != CEFRLevel("A2") {
		t.Fatalf("clone isolation on read failed: %#v", again)
	}

	// Duplicate ID returns ErrConflict and preserves original resource
	dup := personalResourceFor(user1, res.ID, "es", now)
	dup.Title = "Overwrite Attempt"
	if err := repo.CreatePersonalResource(ctx, dup); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate CreatePersonalResource err = %v, want ErrConflict", err)
	}
	stored, err := repo.GetPersonalResource(ctx, user1, res.ID)
	if err != nil || stored.Title != "Original Resource" {
		t.Fatalf("existing resource mutated on conflict: (%#v, %v)", stored.Title, err)
	}

	// Preconditions: visibility, owner, invalid id, canceled ctx
	global := sampleResource()
	if err := repo.CreatePersonalResource(ctx, global); err == nil {
		t.Fatal("expected error for global visibility")
	}
	noOwner := personalResourceFor(user1, "VOCAB-2222222222222222", "es", now)
	noOwner.OwnerUserID = nil
	if err := repo.CreatePersonalResource(ctx, noOwner); err == nil {
		t.Fatal("expected error for nil owner")
	}
	for _, badID := range []string{"", ".", "..", "a/b"} {
		bad := personalResourceFor(user1, badID, "es", now)
		if err := repo.CreatePersonalResource(ctx, bad); err == nil {
			t.Fatalf("expected error for bad id %q", badID)
		}
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	fresh := personalResourceFor(user1, "VOCAB-3333333333333333", "es", now)
	if err := repo.CreatePersonalResource(canceled, fresh); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled ctx err = %v, want context.Canceled", err)
	}
}

func TestMemoryRepositoryUpdatePersonalModuleConcurrency(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	ctx := t.Context()
	user1 := "user-1"
	mod := personalModuleFor(user1, "MOD-1111111111111111", "es", time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC))
	mod.Resources = []ResourceRef{}
	if err := repo.UpsertModule(ctx, mod); err != nil {
		t.Fatal(err)
	}

	const workers = 16
	var wg sync.WaitGroup
	errs := make(chan error, workers)
	for i := range workers {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			_, err := repo.UpdatePersonalModule(ctx, user1, mod.ID, func(m Module) (Module, error) {
				m.Resources = append(m.Resources, ResourceRef{
					ID:           fmt.Sprintf("VOCAB-%016X", n+1),
					ResourceType: ResourceTypeVocabulary,
					Title:        fmt.Sprintf("Item %d", n),
				})
				return m, nil
			})
			errs <- err
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatalf("concurrent UpdatePersonalModule error = %v", err)
		}
	}
	final, err := repo.GetPersonalModule(ctx, user1, mod.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(final.Resources) != workers {
		t.Fatalf("final resources len = %d, want %d", len(final.Resources), workers)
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
