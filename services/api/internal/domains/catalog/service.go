package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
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
	CreatePersonalModule(ctx context.Context, module Module) error
	UpsertModule(ctx context.Context, module Module) error
	UpdatePersonalModule(ctx context.Context, ownerUserID string, moduleID string, update func(Module) (Module, error)) (Module, error)
	DeleteModule(ctx context.Context, moduleID string) error
	ListResources(ctx context.Context, visibility, resourceType, language string) ([]Resource, error)
	GetResource(ctx context.Context, resourceID string) (Resource, error)
	ListPersonalResources(ctx context.Context, ownerUserID string, resourceType ResourceType, language string) ([]Resource, error)
	GetPersonalResource(ctx context.Context, ownerUserID string, resourceID string) (Resource, error)
	CreatePersonalResource(ctx context.Context, resource Resource) error
	UpsertResource(ctx context.Context, resource Resource) error
	DeleteResource(ctx context.Context, resourceID string) error
	ListResourcesByOwner(ctx context.Context, ownerUserID string, filter ResourceOwnerFilter) ([]Resource, error)
}

// Service applies catalog rules and delegates persistence.
type Service struct {
	repo          Repository
	now           func() time.Time
	idGen         func() (string, error)
	resourceIDGen func(prefix string) (string, error)
}

// NewService returns a catalog service.
func NewService(repo Repository, opts ...ServiceOption) *Service {
	s := &Service{
		repo:          repo,
		now:           time.Now,
		idGen:         newModuleID,
		resourceIDGen: newPrefixedID,
	}
	for _, opt := range opts {
		if opt != nil {
			opt(s)
		}
	}
	return s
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
				owned = append(owned, normalizeModule(module))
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
	for i := range modules {
		modules[i] = normalizeModule(modules[i])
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
		return normalizeModule(module), nil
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
	return normalizeModule(personal), nil
}

func normalizeModule(module Module) Module {
	if module.Resources == nil {
		module.Resources = []ResourceRef{}
	}
	return module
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

// CreatePersonalResource decodes, validates, normalizes, and persists a personal resource for callerUserID.
func (s *Service) CreatePersonalResource(ctx context.Context, callerUserID string, rawPayload []byte) (Resource, error) {
	if callerUserID == "" || auth.ValidateUserID(callerUserID) != nil {
		return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", ErrUnauthorized)
	}

	decoded, err := DecodeCreateResourceRequest(rawPayload)
	if err != nil {
		return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", err)
	}

	switch req := decoded.(type) {
	case CreateVocabularyResourceRequest:
		v := validator.New()
		parsed := validateCreateVocabularyRequest(v, req)
		if !v.Valid() {
			return Resource{}, &ValidationError{Fields: v.Errors}
		}

		resourceID, err := s.resourceIDGen("VOCAB")
		if err != nil {
			return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", err)
		}
		body, err := buildNormalizedVocabularyBody(parsed, s.resourceIDGen)
		if err != nil {
			return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", err)
		}
		bodyJSON, err := json.Marshal(body)
		if err != nil {
			return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", err)
		}

		owner := callerUserID
		res := Resource{
			Envelope: Envelope{
				SchemaVersion:  SchemaVersionV1,
				ID:             resourceID,
				Language:       parsed.language,
				Visibility:     VisibilityPersonal,
				OwnerUserID:    &owner,
				CurationStatus: CurationPrivate,
				CEFRLevel:      parsed.cefrLevel,
				Title:          parsed.title,
				VisualIcon:     parsed.visualIcon,
				UpdatedAt:      s.now().UTC(),
			},
			ResourceType: ResourceTypeVocabulary,
			Body:         bodyJSON,
		}
		if err := res.Validate(); err != nil {
			return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", err)
		}
		if err := s.repo.CreatePersonalResource(ctx, res); err != nil {
			return Resource{}, fmt.Errorf("catalog.Service.CreatePersonalResource: %w", err)
		}
		return res, nil
	default:
		return Resource{}, &ValidationError{Fields: map[string]string{"resource_type": "must be vocabulary"}}
	}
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

// CreatePersonalModule validates, resolves resource references, and creates a personal module for callerUserID.
func (s *Service) CreatePersonalModule(ctx context.Context, callerUserID string, req CreateModuleRequest) (Module, error) {
	if callerUserID == "" || auth.ValidateUserID(callerUserID) != nil {
		return Module{}, fmt.Errorf("catalog.Service.CreatePersonalModule: %w", ErrUnauthorized)
	}

	v := validator.New()
	parsed := validateCreateModuleRequest(v, req)

	refs := []ResourceRef{}
	if parsed.resourceIDsValid {
		resolved, err := s.resolveResourceRefs(ctx, callerUserID, req.ResourceIDs.Value, v)
		if err != nil {
			return Module{}, fmt.Errorf("catalog.Service.CreatePersonalModule: %w", err)
		}
		refs = resolved
	}
	if !v.Valid() {
		return Module{}, &ValidationError{Fields: v.Errors}
	}

	id, err := s.idGen()
	if err != nil {
		return Module{}, fmt.Errorf("catalog.Service.CreatePersonalModule: %w", err)
	}
	owner := callerUserID
	now := s.now().UTC()
	mod := Module{
		Envelope: Envelope{
			SchemaVersion:  SchemaVersionV1,
			ID:             id,
			Language:       parsed.language,
			Visibility:     VisibilityPersonal,
			OwnerUserID:    &owner,
			CurationStatus: CurationPrivate,
			CEFRLevel:      parsed.cefrLevel,
			Title:          parsed.title,
			VisualIcon:     parsed.visualIcon,
			UpdatedAt:      now,
		},
		Slug:        slugify(parsed.title),
		Description: parsed.description,
		Resources:   refs,
	}
	if err := mod.Validate(); err != nil {
		return Module{}, fmt.Errorf("catalog.Service.CreatePersonalModule: %w", err)
	}
	if err := s.repo.CreatePersonalModule(ctx, mod); err != nil {
		return Module{}, fmt.Errorf("catalog.Service.CreatePersonalModule: %w", err)
	}
	return mod, nil
}

// UpdatePersonalModule validates and atomically applies partial updates to a personal module owned by callerUserID.
func (s *Service) UpdatePersonalModule(ctx context.Context, callerUserID string, moduleID string, req UpdateModuleRequest) (Module, error) {
	if callerUserID == "" || auth.ValidateUserID(callerUserID) != nil {
		return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", ErrUnauthorized)
	}
	if !validCatalogDocID(moduleID) {
		return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", ErrRecordNotFound)
	}

	v := validator.New()
	parsed := validateUpdateModuleRequest(v, req)

	existing, err := s.repo.GetPersonalModule(ctx, callerUserID, moduleID)
	if err != nil {
		if !errors.Is(err, ErrRecordNotFound) {
			return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", err)
		}
		global, gErr := s.repo.GetModule(ctx, moduleID)
		if gErr == nil && global.Visibility == VisibilityGlobal {
			return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", ErrForbidden)
		}
		if gErr != nil && !errors.Is(gErr, ErrRecordNotFound) {
			return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", gErr)
		}
		return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", ErrRecordNotFound)
	}
	if existing.Visibility != VisibilityPersonal || existing.OwnerUserID == nil || *existing.OwnerUserID != callerUserID {
		return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", ErrRecordNotFound)
	}

	var refs []ResourceRef
	if parsed.resourceIDsValid {
		refs, err = s.resolveResourceRefs(ctx, callerUserID, req.ResourceIDs.Value, v)
		if err != nil {
			return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", err)
		}
	}
	if !v.Valid() {
		return Module{}, &ValidationError{Fields: v.Errors}
	}

	now := s.now().UTC()
	updated, err := s.repo.UpdatePersonalModule(ctx, callerUserID, moduleID, func(current Module) (Module, error) {
		if req.Title.Set {
			current.Title = parsed.title
		}
		if req.Description.Set {
			current.Description = parsed.description
		}
		if req.CEFRLevel.Set {
			if req.CEFRLevel.Null {
				current.CEFRLevel = nil
			} else {
				level := *parsed.cefrLevel
				current.CEFRLevel = &level
			}
		}
		if req.VisualIcon.Set {
			current.VisualIcon = parsed.visualIcon
		}
		if req.ResourceIDs.Set {
			current.Resources = refs
		}
		if current.Resources == nil {
			current.Resources = []ResourceRef{}
		}
		current.UpdatedAt = now
		if err := current.Validate(); err != nil {
			return Module{}, err
		}
		return current, nil
	})
	if err != nil {
		return Module{}, fmt.Errorf("catalog.Service.UpdatePersonalModule: %w", err)
	}
	if updated.Resources == nil {
		updated.Resources = []ResourceRef{}
	}
	return updated, nil
}

func (s *Service) resolveResourceRefs(ctx context.Context, callerUserID string, resourceIDs []string, v *validator.Validator) ([]ResourceRef, error) {
	refs := make([]ResourceRef, 0, len(resourceIDs))
	for i, id := range resourceIDs {
		personal, err := s.repo.GetPersonalResource(ctx, callerUserID, id)
		if err == nil && personal.Visibility == VisibilityPersonal && personal.OwnerUserID != nil && *personal.OwnerUserID == callerUserID {
			refs = append(refs, ResourceRef{
				ID:           personal.ID,
				ResourceType: personal.ResourceType,
				Title:        personal.Title,
			})
			continue
		}
		if err != nil && !errors.Is(err, ErrRecordNotFound) {
			return nil, err
		}

		global, err := s.repo.GetResource(ctx, id)
		if err == nil && (global.Visibility == VisibilityGlobal || (global.Visibility == VisibilityPersonal && global.OwnerUserID != nil && *global.OwnerUserID == callerUserID)) {
			refs = append(refs, ResourceRef{
				ID:           global.ID,
				ResourceType: global.ResourceType,
				Title:        global.Title,
			})
			continue
		}
		if err != nil && !errors.Is(err, ErrRecordNotFound) {
			return nil, err
		}

		v.AddError(indexed("resource_ids", i), "resource not found or not accessible")
	}
	return refs, nil
}
