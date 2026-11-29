package catalog

import (
	"context"
	"fmt"
)

// Repository is the persistence port owned by the catalog service.
// Reads serve GET. Upsert serves future create and update of the same document.
// Delete serves future removal by id.
type Repository interface {
	ListModules(ctx context.Context, visibility string) ([]Module, error)
	GetModule(ctx context.Context, moduleID string) (Module, error)
	UpsertModule(ctx context.Context, module Module) error
	DeleteModule(ctx context.Context, moduleID string) error
	ListResources(ctx context.Context, visibility, resourceType string) ([]Resource, error)
	GetResource(ctx context.Context, resourceID string) (Resource, error)
	UpsertResource(ctx context.Context, resource Resource) error
	DeleteResource(ctx context.Context, resourceID string) error
}

// Service applies catalog rules and delegates persistence.
type Service struct {
	repo Repository
}

// NewService returns a catalog service.
func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

// ListModules returns modules, optionally filtered by visibility.
func (s *Service) ListModules(ctx context.Context, visibility string) ([]Module, error) {
	modules, err := s.repo.ListModules(ctx, visibility)
	if err != nil {
		return nil, fmt.Errorf("catalog.Service.ListModules: %w", err)
	}
	if modules == nil {
		modules = []Module{}
	}
	return modules, nil
}

// GetModule returns one module or ErrRecordNotFound.
func (s *Service) GetModule(ctx context.Context, moduleID string) (Module, error) {
	module, err := s.repo.GetModule(ctx, moduleID)
	if err != nil {
		return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", err)
	}
	return module, nil
}

// ListResources returns resources filtered by visibility and resource type.
// Empty filters are unrestricted.
func (s *Service) ListResources(ctx context.Context, visibility, resourceType string) ([]Resource, error) {
	resources, err := s.repo.ListResources(ctx, visibility, resourceType)
	if err != nil {
		return nil, fmt.Errorf("catalog.Service.ListResources: %w", err)
	}
	if resources == nil {
		resources = []Resource{}
	}
	return resources, nil
}

// GetResource returns one resource or ErrRecordNotFound.
func (s *Service) GetResource(ctx context.Context, resourceID string) (Resource, error) {
	resource, err := s.repo.GetResource(ctx, resourceID)
	if err != nil {
		return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", err)
	}
	return resource, nil
}

// SaveModule validates and upserts a module fixture or write.
func (s *Service) SaveModule(ctx context.Context, module Module) error {
	if err := module.Validate(); err != nil {
		return fmt.Errorf("catalog.Service.SaveModule: %w", err)
	}
	if err := s.repo.UpsertModule(ctx, module); err != nil {
		return fmt.Errorf("catalog.Service.SaveModule: %w", err)
	}
	return nil
}

// SaveResource validates and upserts a resource. Create and update will both call this.
func (s *Service) SaveResource(ctx context.Context, resource Resource) error {
	if err := resource.Validate(); err != nil {
		return fmt.Errorf("catalog.Service.SaveResource: %w", err)
	}
	if err := s.repo.UpsertResource(ctx, resource); err != nil {
		return fmt.Errorf("catalog.Service.SaveResource: %w", err)
	}
	return nil
}

// DeleteResource removes one learning resource by id.
func (s *Service) DeleteResource(ctx context.Context, resourceID string) error {
	if err := s.repo.DeleteResource(ctx, resourceID); err != nil {
		return fmt.Errorf("catalog.Service.DeleteResource: %w", err)
	}
	return nil
}

// DeleteModule removes one module by id.
func (s *Service) DeleteModule(ctx context.Context, moduleID string) error {
	if err := s.repo.DeleteModule(ctx, moduleID); err != nil {
		return fmt.Errorf("catalog.Service.DeleteModule: %w", err)
	}
	return nil
}
