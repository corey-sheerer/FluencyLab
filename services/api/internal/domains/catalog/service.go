package catalog

import (
	"context"
	"errors"
	"fmt"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

// ResourceOwnerFilter narrows a collection-group listing of one owner's resources.
// Empty fields are unrestricted.
type ResourceOwnerFilter struct {
	Language     string
	ResourceType string
}

// Repository is the persistence port owned by the catalog service.
// Reads serve GET. Upsert serves future create and update of the same document.
// Delete serves future removal of a top-level catalog id.
type Repository interface {
	ListModules(ctx context.Context, visibility, language string) ([]Module, error)
	GetModule(ctx context.Context, moduleID string) (Module, error)
	ListPersonalModules(ctx context.Context, ownerUserID string, language string) ([]Module, error)
	GetPersonalModule(ctx context.Context, ownerUserID string, moduleID string) (Module, error)
	UpsertModule(ctx context.Context, module Module) error
	DeleteModule(ctx context.Context, moduleID string) error
	ListResources(ctx context.Context, visibility, resourceType, language string) ([]Resource, error)
	GetResource(ctx context.Context, resourceID string) (Resource, error)
	ListPersonalResources(ctx context.Context, ownerUserID string, resourceType ResourceType, language string) ([]Resource, error)
	GetPersonalResource(ctx context.Context, ownerUserID string, resourceID string) (Resource, error)
	UpsertResource(ctx context.Context, resource Resource) error
	DeleteResource(ctx context.Context, resourceID string) error
	ListResourcesByOwner(ctx context.Context, ownerUserID string, filter ResourceOwnerFilter) ([]Resource, error)
}

// Service applies catalog rules and delegates persistence.
type Service struct {
	repo Repository
}

// NewService returns a catalog service.
func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

// ListModules returns global modules by default or personal modules for an authenticated caller.
func (s *Service) ListModules(ctx context.Context, callerUserID, visibility, language string) ([]Module, error) {
	if visibility != "" && !Visibility(visibility).Valid() {
		return nil, &ValidationError{Fields: map[string]string{"visibility": "must be global or personal"}}
	}
	if visibility == string(VisibilityPersonal) {
		if callerUserID == "" {
			return nil, fmt.Errorf("catalog.Service.ListModules: %w", ErrUnauthorized)
		}
		if err := auth.ValidateUserID(callerUserID); err != nil {
			return nil, fmt.Errorf("catalog.Service.ListModules: %w", ErrUnauthorized)
		}
		modules, err := s.repo.ListPersonalModules(ctx, callerUserID, language)
		if err != nil {
			return nil, fmt.Errorf("catalog.Service.ListModules: %w", err)
		}
		owned := make([]Module, 0, len(modules))
		for _, module := range modules {
			if module.OwnerUserID != nil && *module.OwnerUserID == callerUserID {
				owned = append(owned, module)
			}
		}
		return owned, nil
	}

	modules, err := s.repo.ListModules(ctx, string(VisibilityGlobal), language)
	if err != nil {
		return nil, fmt.Errorf("catalog.Service.ListModules: %w", err)
	}
	if modules == nil {
		modules = []Module{}
	}
	return modules, nil
}

// GetModule returns one global module or, for an authenticated caller, their personal module.
func (s *Service) GetModule(ctx context.Context, callerUserID, moduleID string) (Module, error) {
	module, err := s.repo.GetModule(ctx, moduleID)
	if err == nil {
		if module.Visibility == VisibilityPersonal && (callerUserID == "" || module.OwnerUserID == nil || *module.OwnerUserID != callerUserID) {
			return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", ErrRecordNotFound)
		}
		return module, nil
	}
	if !errors.Is(err, ErrRecordNotFound) {
		return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", err)
	}
	if callerUserID == "" {
		return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", ErrRecordNotFound)
	}
	if err := auth.ValidateUserID(callerUserID); err != nil {
		return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", ErrUnauthorized)
	}

	personal, err := s.repo.GetPersonalModule(ctx, callerUserID, moduleID)
	if err != nil {
		return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", err)
	}
	if personal.OwnerUserID == nil || *personal.OwnerUserID != callerUserID {
		return Module{}, fmt.Errorf("catalog.Service.GetModule: %w", ErrRecordNotFound)
	}
	return personal, nil
}

// ListResources returns global or personal resources for an authenticated caller.
func (s *Service) ListResources(ctx context.Context, callerUserID, visibility, resourceType, language string) ([]Resource, error) {
	if callerUserID == "" {
		return nil, fmt.Errorf("catalog.Service.ListResources: %w", ErrUnauthorized)
	}
	if err := auth.ValidateUserID(callerUserID); err != nil {
		return nil, fmt.Errorf("catalog.Service.ListResources: %w", ErrUnauthorized)
	}
	if visibility != "" && !Visibility(visibility).Valid() {
		return nil, &ValidationError{Fields: map[string]string{"visibility": "must be global or personal"}}
	}
	if resourceType != "" && !ResourceType(resourceType).Valid() {
		return nil, &ValidationError{Fields: map[string]string{"resource_type": "must be a known resource type"}}
	}

	if visibility == string(VisibilityPersonal) {
		resources, err := s.repo.ListPersonalResources(ctx, callerUserID, ResourceType(resourceType), language)
		if err != nil {
			return nil, fmt.Errorf("catalog.Service.ListResources: %w", err)
		}
		owned := make([]Resource, 0, len(resources))
		for _, resource := range resources {
			if resource.OwnerUserID != nil && *resource.OwnerUserID == callerUserID {
				owned = append(owned, resource)
			}
		}
		return owned, nil
	}

	resources, err := s.repo.ListResources(ctx, string(VisibilityGlobal), resourceType, language)
	if err != nil {
		return nil, fmt.Errorf("catalog.Service.ListResources: %w", err)
	}
	if resources == nil {
		resources = []Resource{}
	}
	return resources, nil
}

// ListResourcesByOwner returns personal and global resources created by ownerUserID.
func (s *Service) ListResourcesByOwner(ctx context.Context, ownerUserID string, filter ResourceOwnerFilter) ([]Resource, error) {
	resources, err := s.repo.ListResourcesByOwner(ctx, ownerUserID, filter)
	if err != nil {
		return nil, fmt.Errorf("catalog.Service.ListResourcesByOwner: %w", err)
	}
	if resources == nil {
		resources = []Resource{}
	}
	return resources, nil
}

// GetResource returns one global or owned personal resource for an authenticated caller.
func (s *Service) GetResource(ctx context.Context, callerUserID, resourceID string) (Resource, error) {
	if callerUserID == "" {
		return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", ErrUnauthorized)
	}
	if err := auth.ValidateUserID(callerUserID); err != nil {
		return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", ErrUnauthorized)
	}

	resource, err := s.repo.GetResource(ctx, resourceID)
	if err == nil {
		if resource.Visibility == VisibilityPersonal && (resource.OwnerUserID == nil || *resource.OwnerUserID != callerUserID) {
			return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", ErrRecordNotFound)
		}
		return resource, nil
	}
	if !errors.Is(err, ErrRecordNotFound) {
		return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", err)
	}

	personal, err := s.repo.GetPersonalResource(ctx, callerUserID, resourceID)
	if err != nil {
		return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", err)
	}
	if personal.OwnerUserID == nil || *personal.OwnerUserID != callerUserID {
		return Resource{}, fmt.Errorf("catalog.Service.GetResource: %w", ErrRecordNotFound)
	}
	return personal, nil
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
