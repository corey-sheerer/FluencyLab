package catalog

import (
	"context"
	"fmt"
	"sync"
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

// ListResources returns top-level resources filtered by the non-empty arguments.
func (r *MemoryRepository) ListResources(_ context.Context, visibility, resourceType, language string) ([]Resource, error) {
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
	module.Resources = append([]ResourceRef(nil), module.Resources...)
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
