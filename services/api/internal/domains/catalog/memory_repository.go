package catalog

import (
	"context"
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

// ListModules returns stored modules filtered by visibility.
func (r *MemoryRepository) ListModules(_ context.Context, visibility string) ([]Module, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	modules := make([]Module, 0, len(r.modules))
	for _, module := range r.modules {
		if visibility != "" && module.Visibility != Visibility(visibility) {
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

	module, ok := r.modules[moduleID]
	if !ok {
		return Module{}, ErrRecordNotFound
	}
	return cloneModule(module), nil
}

// ListResources returns stored resources filtered by the non-empty arguments.
func (r *MemoryRepository) ListResources(_ context.Context, visibility, resourceType string) ([]Resource, error) {
	r.mu.Lock()
	defer r.mu.Unlock()

	resources := make([]Resource, 0, len(r.resources))
	for _, resource := range r.resources {
		if visibility != "" && resource.Visibility != Visibility(visibility) {
			continue
		}
		if resourceType != "" && resource.ResourceType != ResourceType(resourceType) {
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

	resource, ok := r.resources[resourceID]
	if !ok {
		return Resource{}, ErrRecordNotFound
	}
	return cloneResource(resource), nil
}

// UpsertModule stores module by id.
func (r *MemoryRepository) UpsertModule(_ context.Context, module Module) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.modules[module.ID] = cloneModule(module)
	return nil
}

// UpsertResource stores resource by id.
func (r *MemoryRepository) UpsertResource(_ context.Context, resource Resource) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.resources[resource.ID] = cloneResource(resource)
	return nil
}

// DeleteModule removes one module.
func (r *MemoryRepository) DeleteModule(_ context.Context, moduleID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.modules[moduleID]; !ok {
		return ErrRecordNotFound
	}
	delete(r.modules, moduleID)
	return nil
}

// DeleteResource removes one learning resource.
func (r *MemoryRepository) DeleteResource(_ context.Context, resourceID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.resources[resourceID]; !ok {
		return ErrRecordNotFound
	}
	delete(r.resources, resourceID)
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
