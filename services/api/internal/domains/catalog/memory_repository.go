package catalog

import (
	"context"
	"fmt"
	"strings"
	"sync"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

// MemoryRepository is an in-memory Repository for tests and local fakes.
type MemoryRepository struct {
	mu        sync.Mutex
	modules   map[string]Module
	resources map[string]Resource
}

// NewMemoryRepository returns an empty repository.
func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{
		modules:   map[string]Module{},
		resources: map[string]Resource{},
	}
}

// ListModules returns top-level modules filtered by the non-empty arguments.
func (r *MemoryRepository) ListModules(_ context.Context, visibility, language string) ([]Module, error) {
	if visibility == string(VisibilityPersonal) {
		return []Module{}, nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	modules := make([]Module, 0, len(r.modules))
	for path, module := range r.modules {
		if !isTopLevelDoc(modulesCollection, path) {
			continue
		}
		if visibility != "" && module.Visibility != Visibility(visibility) {
			continue
		}
		if language != "" && module.Language != language {
			continue
		}
		modules = append(modules, cloneModule(module))
	}
	sortModules(modules)
	return modules, nil
}

// GetModule returns one module.
func (r *MemoryRepository) GetModule(_ context.Context, moduleID string) (Module, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	module, ok := r.modules[globalDocPath(modulesCollection, moduleID)]
	if !ok {
		return Module{}, ErrRecordNotFound
	}
	return cloneModule(module), nil
}

// ListPersonalModules returns personal modules owned by ownerUserID, optionally filtered by language.
func (r *MemoryRepository) ListPersonalModules(ctx context.Context, ownerUserID string, language string) ([]Module, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return nil, fmt.Errorf("catalog.MemoryRepository.ListPersonalModules: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("catalog.MemoryRepository.ListPersonalModules: %w", err)
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	prefix := userModulesPath(ownerUserID) + "/"
	modules := make([]Module, 0)
	for path, module := range r.modules {
		if !strings.HasPrefix(path, prefix) {
			continue
		}
		if module.OwnerUserID == nil || *module.OwnerUserID != ownerUserID {
			continue
		}
		if language != "" && module.Language != language {
			continue
		}
		modules = append(modules, cloneModule(module))
	}
	sortModules(modules)
	return modules, nil
}

// GetPersonalModule returns one personal module owned by ownerUserID.
func (r *MemoryRepository) GetPersonalModule(ctx context.Context, ownerUserID string, moduleID string) (Module, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.GetPersonalModule: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.GetPersonalModule: %w", err)
	}
	if moduleID == "" || strings.Contains(moduleID, "/") {
		return Module{}, ErrRecordNotFound
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	module, ok := r.modules[userModulesPath(ownerUserID)+"/"+moduleID]
	if !ok || module.OwnerUserID == nil || *module.OwnerUserID != ownerUserID {
		return Module{}, ErrRecordNotFound
	}
	return cloneModule(module), nil
}

// ListResources returns top-level resources filtered by the non-empty arguments.
func (r *MemoryRepository) ListResources(_ context.Context, visibility, resourceType, language string) ([]Resource, error) {
	if visibility == string(VisibilityPersonal) {
		return []Resource{}, nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	resources := make([]Resource, 0, len(r.resources))
	for path, resource := range r.resources {
		if !isTopLevelDoc(resourcesCollection, path) {
			continue
		}
		if visibility != "" && resource.Visibility != Visibility(visibility) {
			continue
		}
		if resourceType != "" && resource.ResourceType != ResourceType(resourceType) {
			continue
		}
		if language != "" && resource.Language != language {
			continue
		}
		resources = append(resources, cloneResource(resource))
	}
	sortResources(resources)
	return resources, nil
}

// ListPersonalResources returns personal resources owned by ownerUserID, optionally filtered by type and language.
func (r *MemoryRepository) ListPersonalResources(ctx context.Context, ownerUserID string, resourceType ResourceType, language string) ([]Resource, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return nil, fmt.Errorf("catalog.MemoryRepository.ListPersonalResources: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("catalog.MemoryRepository.ListPersonalResources: %w", err)
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	prefix := userResourcesPath(ownerUserID) + "/"
	resources := make([]Resource, 0)
	for path, resource := range r.resources {
		if !strings.HasPrefix(path, prefix) {
			continue
		}
		if resource.OwnerUserID == nil || *resource.OwnerUserID != ownerUserID {
			continue
		}
		if resourceType != "" && resource.ResourceType != resourceType {
			continue
		}
		if language != "" && resource.Language != language {
			continue
		}
		resources = append(resources, cloneResource(resource))
	}
	sortResources(resources)
	return resources, nil
}

// GetPersonalResource returns one personal resource owned by ownerUserID.
func (r *MemoryRepository) GetPersonalResource(ctx context.Context, ownerUserID string, resourceID string) (Resource, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return Resource{}, fmt.Errorf("catalog.MemoryRepository.GetPersonalResource: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return Resource{}, fmt.Errorf("catalog.MemoryRepository.GetPersonalResource: %w", err)
	}
	if resourceID == "" || strings.Contains(resourceID, "/") {
		return Resource{}, ErrRecordNotFound
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	resource, ok := r.resources[userResourcesPath(ownerUserID)+"/"+resourceID]
	if !ok || resource.OwnerUserID == nil || *resource.OwnerUserID != ownerUserID {
		return Resource{}, ErrRecordNotFound
	}
	return cloneResource(resource), nil
}

// ListResourcesByOwner returns personal and global resources with the given owner.
func (r *MemoryRepository) ListResourcesByOwner(_ context.Context, ownerUserID string, filter ResourceOwnerFilter) ([]Resource, error) {
	if ownerUserID == "" {
		return nil, fmt.Errorf("catalog.MemoryRepository.ListResourcesByOwner: owner user id is required")
	}
	r.mu.Lock()
	defer r.mu.Unlock()

	resources := make([]Resource, 0, len(r.resources))
	for _, resource := range r.resources {
		if resource.OwnerUserID == nil || *resource.OwnerUserID != ownerUserID {
			continue
		}
		if filter.Language != "" && resource.Language != filter.Language {
			continue
		}
		if filter.ResourceType != "" && resource.ResourceType != ResourceType(filter.ResourceType) {
			continue
		}
		resources = append(resources, cloneResource(resource))
	}
	sortResources(resources)
	return resources, nil
}

// GetResource returns one resource.
func (r *MemoryRepository) GetResource(_ context.Context, resourceID string) (Resource, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	resource, ok := r.resources[globalDocPath(resourcesCollection, resourceID)]
	if !ok {
		return Resource{}, ErrRecordNotFound
	}
	return cloneResource(resource), nil
}

// UpsertModule stores module by id.
func (r *MemoryRepository) UpsertModule(_ context.Context, module Module) error {
	path, err := moduleDocPath(module)
	if err != nil {
		return fmt.Errorf("catalog.MemoryRepository.UpsertModule: %w", err)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.modules[path] = cloneModule(module)
	return nil
}

// CreatePersonalModule creates a new personal module document, returning ErrConflict if it already exists.
func (r *MemoryRepository) CreatePersonalModule(ctx context.Context, module Module) error {
	if module.Visibility != VisibilityPersonal {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalModule: personal module must have personal visibility")
	}
	if !validCatalogDocID(module.ID) {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalModule: invalid module id")
	}
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalModule: %w", err)
	}
	path, err := moduleDocPath(module)
	if err != nil {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalModule: %w", err)
	}
	if module.Resources == nil {
		module.Resources = []ResourceRef{}
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.modules[path]; exists {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalModule: %w", ErrConflict)
	}
	r.modules[path] = cloneModule(module)
	return nil
}

// UpdatePersonalModule atomically reads, transforms, and persists one personal module owned by ownerUserID.
func (r *MemoryRepository) UpdatePersonalModule(
	ctx context.Context,
	ownerUserID string,
	moduleID string,
	update func(Module) (Module, error),
) (Module, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.UpdatePersonalModule: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.UpdatePersonalModule: %w", err)
	}
	if !validCatalogDocID(moduleID) {
		return Module{}, ErrRecordNotFound
	}
	if update == nil {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.UpdatePersonalModule: update callback is required")
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	personalPath := userModulesPath(ownerUserID) + "/" + moduleID
	existing, ok := r.modules[personalPath]
	if !ok {
		global, gOk := r.modules[globalDocPath(modulesCollection, moduleID)]
		if gOk && global.Visibility == VisibilityGlobal {
			return Module{}, ErrForbidden
		}
		return Module{}, ErrRecordNotFound
	}
	if existing.Visibility != VisibilityPersonal || existing.OwnerUserID == nil || *existing.OwnerUserID != ownerUserID {
		return Module{}, ErrRecordNotFound
	}

	seed := cloneModule(existing)
	if seed.Resources == nil {
		seed.Resources = []ResourceRef{}
	}
	updated, err := update(seed)
	if err != nil {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.UpdatePersonalModule: %w", err)
	}
	if updated.ID != moduleID || updated.Visibility != VisibilityPersonal || updated.OwnerUserID == nil || *updated.OwnerUserID != ownerUserID {
		return Module{}, fmt.Errorf("catalog.MemoryRepository.UpdatePersonalModule: update mutated module identity or ownership")
	}
	if updated.Resources == nil {
		updated.Resources = []ResourceRef{}
	}
	r.modules[personalPath] = cloneModule(updated)
	return cloneModule(updated), nil
}

// UpsertResource stores resource by id.
func (r *MemoryRepository) UpsertResource(_ context.Context, resource Resource) error {
	path, err := resourceDocPath(resource)
	if err != nil {
		return fmt.Errorf("catalog.MemoryRepository.UpsertResource: %w", err)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.resources[path] = cloneResource(resource)
	return nil
}

// CreatePersonalResource creates a new personal resource document, returning ErrConflict if it already exists.
func (r *MemoryRepository) CreatePersonalResource(ctx context.Context, res Resource) error {
	if res.Visibility != VisibilityPersonal {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalResource: personal resource must have personal visibility")
	}
	if !validCatalogDocID(res.ID) {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalResource: invalid resource id")
	}
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalResource: %w", err)
	}
	path, err := resourceDocPath(res)
	if err != nil {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalResource: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.resources[path]; exists {
		return fmt.Errorf("catalog.MemoryRepository.CreatePersonalResource: %w", ErrConflict)
	}
	r.resources[path] = cloneResource(res)
	return nil
}

// DeleteModule removes one module.
func (r *MemoryRepository) DeleteModule(_ context.Context, moduleID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	path := globalDocPath(modulesCollection, moduleID)
	if _, ok := r.modules[path]; !ok {
		return ErrRecordNotFound
	}
	delete(r.modules, path)
	return nil
}

// DeleteResource removes one learning resource.
func (r *MemoryRepository) DeleteResource(_ context.Context, resourceID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	path := globalDocPath(resourcesCollection, resourceID)
	if _, ok := r.resources[path]; !ok {
		return ErrRecordNotFound
	}
	delete(r.resources, path)
	return nil
}

func cloneModule(module Module) Module {
	if module.Resources != nil {
		cloned := make([]ResourceRef, len(module.Resources))
		copy(cloned, module.Resources)
		module.Resources = cloned
	}
	if module.OwnerUserID != nil {
		owner := *module.OwnerUserID
		module.OwnerUserID = &owner
	}
	if module.CEFRLevel != nil {
		level := *module.CEFRLevel
		module.CEFRLevel = &level
	}
	return module
}

func cloneResource(resource Resource) Resource {
	resource.Body = append([]byte(nil), resource.Body...)
	if resource.OwnerUserID != nil {
		owner := *resource.OwnerUserID
		resource.OwnerUserID = &owner
	}
	if resource.CEFRLevel != nil {
		level := *resource.CEFRLevel
		resource.CEFRLevel = &level
	}
	return resource
}
