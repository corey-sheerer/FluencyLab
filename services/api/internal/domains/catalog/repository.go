package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
)

const (
	modulesCollection   = "modules"
	resourcesCollection = "resources"
	usersCollection     = "users"
	queryTimeout        = 3 * time.Second
)

// FirestoreRepository stores modules and resources in Cloud Firestore.
// The SDK uses the emulator when FIRESTORE_EMULATOR_HOST is set.
type FirestoreRepository struct {
	client *firestore.Client
}

// NewFirestoreRepository returns a repository bound to client.
func NewFirestoreRepository(client *firestore.Client) *FirestoreRepository {
	return &FirestoreRepository{client: client}
}

type resourceRecord struct {
	Envelope
	ResourceType ResourceType   `firestore:"resource_type"`
	Body         map[string]any `firestore:"body"`
}

// ListModules returns top-level modules filtered by the non-empty arguments.
// Firestore orders by updated_at descending.
func (r *FirestoreRepository) ListModules(ctx context.Context, visibility, language string) ([]Module, error) {
	if visibility == string(VisibilityPersonal) {
		return []Module{}, nil
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.Collection(modulesCollection).Query
	if visibility != "" {
		query = query.Where("visibility", "==", visibility)
	}
	if language != "" {
		query = query.Where("language", "==", language)
	}
	query = query.OrderBy("updated_at", firestore.Desc)
	return r.queryModules(ctx, query, "catalog.FirestoreRepository.ListModules")
}

// ListPersonalModules returns personal modules owned by ownerUserID, optionally filtered by language.
// Firestore orders by updated_at descending.
func (r *FirestoreRepository) ListPersonalModules(ctx context.Context, ownerUserID string, language string) ([]Module, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return nil, fmt.Errorf("catalog.FirestoreRepository.ListPersonalModules: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.Collection(userModulesPath(ownerUserID)).Query
	if language != "" {
		query = query.Where("language", "==", language)
	}
	query = query.OrderBy("updated_at", firestore.Desc)
	return r.queryModules(ctx, query, "catalog.FirestoreRepository.ListPersonalModules")
}

func (r *FirestoreRepository) queryModules(ctx context.Context, query firestore.Query, op string) ([]Module, error) {
	docs, err := query.Documents(ctx).GetAll()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	modules := make([]Module, 0, len(docs))
	for _, doc := range docs {
		var module Module
		if err := doc.DataTo(&module); err != nil {
			return nil, fmt.Errorf("%s: %w", op, err)
		}
		if module.Resources == nil {
			module.Resources = []ResourceRef{}
		}
		modules = append(modules, module)
	}
	return modules, nil
}

// GetModule loads one module document.
func (r *FirestoreRepository) GetModule(ctx context.Context, moduleID string) (Module, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if moduleID == "" || strings.Contains(moduleID, "/") {
		return Module{}, ErrRecordNotFound
	}
	return r.getModuleByPath(ctx, globalDocPath(modulesCollection, moduleID), "catalog.FirestoreRepository.GetModule")
}

// GetPersonalModule loads one personal module document for ownerUserID.
func (r *FirestoreRepository) GetPersonalModule(ctx context.Context, ownerUserID string, moduleID string) (Module, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return Module{}, fmt.Errorf("catalog.FirestoreRepository.GetPersonalModule: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if moduleID == "" || strings.Contains(moduleID, "/") {
		return Module{}, ErrRecordNotFound
	}
	return r.getModuleByPath(ctx, userModulesPath(ownerUserID)+"/"+moduleID, "catalog.FirestoreRepository.GetPersonalModule")
}

func (r *FirestoreRepository) getModuleByPath(ctx context.Context, path, op string) (Module, error) {
	doc, err := r.client.Doc(path).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return Module{}, ErrRecordNotFound
		}
		return Module{}, fmt.Errorf("%s: %w", op, err)
	}
	var module Module
	if err := doc.DataTo(&module); err != nil {
		return Module{}, fmt.Errorf("%s: %w", op, err)
	}
	if module.Resources == nil {
		module.Resources = []ResourceRef{}
	}
	return module, nil
}

// ListResources returns top-level resources filtered by the non-empty arguments.
// Firestore orders by updated_at descending.
func (r *FirestoreRepository) ListResources(ctx context.Context, visibility, resourceType, language string) ([]Resource, error) {
	if visibility == string(VisibilityPersonal) {
		return []Resource{}, nil
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.Collection(resourcesCollection).Query
	if visibility != "" {
		query = query.Where("visibility", "==", visibility)
	}
	if resourceType != "" {
		query = query.Where("resource_type", "==", resourceType)
	}
	if language != "" {
		query = query.Where("language", "==", language)
	}
	query = query.OrderBy("updated_at", firestore.Desc)
	return r.queryResources(ctx, query, "catalog.FirestoreRepository.ListResources")
}

// ListPersonalResources returns personal resources owned by ownerUserID, optionally filtered by type and language.
// Firestore orders by updated_at descending.
func (r *FirestoreRepository) ListPersonalResources(ctx context.Context, ownerUserID string, resourceType ResourceType, language string) ([]Resource, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return nil, fmt.Errorf("catalog.FirestoreRepository.ListPersonalResources: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.Collection(userResourcesPath(ownerUserID)).Query
	if resourceType != "" {
		query = query.Where("resource_type", "==", string(resourceType))
	}
	if language != "" {
		query = query.Where("language", "==", language)
	}
	query = query.OrderBy("updated_at", firestore.Desc)
	return r.queryResources(ctx, query, "catalog.FirestoreRepository.ListPersonalResources")
}

// ListResourcesByOwner returns every resource owned by ownerUserID across the
// global catalog and per-user workspaces. Firestore orders by updated_at descending.
func (r *FirestoreRepository) ListResourcesByOwner(ctx context.Context, ownerUserID string, filter ResourceOwnerFilter) ([]Resource, error) {
	if ownerUserID == "" {
		return nil, fmt.Errorf("catalog.FirestoreRepository.ListResourcesByOwner: owner user id is required")
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.CollectionGroup(resourcesCollection).Query
	query = query.Where("owner_user_id", "==", ownerUserID)
	if filter.Language != "" {
		query = query.Where("language", "==", filter.Language)
	}
	if filter.ResourceType != "" {
		query = query.Where("resource_type", "==", filter.ResourceType)
	}
	query = query.OrderBy("updated_at", firestore.Desc)
	return r.queryResources(ctx, query, "catalog.FirestoreRepository.ListResourcesByOwner")
}

func (r *FirestoreRepository) queryResources(ctx context.Context, query firestore.Query, op string) ([]Resource, error) {
	docs, err := query.Documents(ctx).GetAll()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	resources := make([]Resource, 0, len(docs))
	for _, doc := range docs {
		var record resourceRecord
		if err := doc.DataTo(&record); err != nil {
			return nil, fmt.Errorf("%s: %w", op, err)
		}
		resource, err := resourceFromRecord(record)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", op, err)
		}
		resources = append(resources, resource)
	}
	return resources, nil
}

// GetResource loads one resource document.
func (r *FirestoreRepository) GetResource(ctx context.Context, resourceID string) (Resource, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if resourceID == "" || strings.Contains(resourceID, "/") {
		return Resource{}, ErrRecordNotFound
	}
	return r.getResourceByPath(ctx, globalDocPath(resourcesCollection, resourceID), "catalog.FirestoreRepository.GetResource")
}

// GetPersonalResource loads one personal resource document for ownerUserID.
func (r *FirestoreRepository) GetPersonalResource(ctx context.Context, ownerUserID string, resourceID string) (Resource, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return Resource{}, fmt.Errorf("catalog.FirestoreRepository.GetPersonalResource: %w", err)
	}
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if resourceID == "" || strings.Contains(resourceID, "/") {
		return Resource{}, ErrRecordNotFound
	}
	return r.getResourceByPath(ctx, userResourcesPath(ownerUserID)+"/"+resourceID, "catalog.FirestoreRepository.GetPersonalResource")
}

func (r *FirestoreRepository) getResourceByPath(ctx context.Context, path, op string) (Resource, error) {
	doc, err := r.client.Doc(path).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return Resource{}, ErrRecordNotFound
		}
		return Resource{}, fmt.Errorf("%s: %w", op, err)
	}
	var record resourceRecord
	if err := doc.DataTo(&record); err != nil {
		return Resource{}, fmt.Errorf("%s: %w", op, err)
	}
	resource, err := resourceFromRecord(record)
	if err != nil {
		return Resource{}, fmt.Errorf("%s: %w", op, err)
	}
	return resource, nil
}

// UpsertModule replaces the module document identified by module.ID.
func (r *FirestoreRepository) UpsertModule(ctx context.Context, module Module) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	path, err := moduleDocPath(module)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.UpsertModule: %w", err)
	}
	_, err = r.client.Doc(path).Set(ctx, module)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.UpsertModule: %w", err)
	}
	return nil
}

// CreatePersonalModule creates a new personal module document, returning ErrConflict if it already exists.
func (r *FirestoreRepository) CreatePersonalModule(ctx context.Context, module Module) error {
	if module.Visibility != VisibilityPersonal {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalModule: personal module must have personal visibility")
	}
	if !validCatalogDocID(module.ID) {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalModule: invalid module id")
	}
	path, err := moduleDocPath(module)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalModule: %w", err)
	}
	if module.Resources == nil {
		module.Resources = []ResourceRef{}
	}

	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if _, err := r.client.Doc(path).Create(ctx, module); err != nil {
		if status.Code(err) == codes.AlreadyExists {
			return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalModule: %w", ErrConflict)
		}
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalModule: %w", err)
	}
	return nil
}

// UpdatePersonalModule atomically reads, transforms, and persists one personal module owned by ownerUserID.
func (r *FirestoreRepository) UpdatePersonalModule(
	ctx context.Context,
	ownerUserID string,
	moduleID string,
	update func(Module) (Module, error),
) (Module, error) {
	if err := auth.ValidateUserID(ownerUserID); err != nil {
		return Module{}, fmt.Errorf("catalog.FirestoreRepository.UpdatePersonalModule: %w", err)
	}
	if !validCatalogDocID(moduleID) {
		return Module{}, ErrRecordNotFound
	}
	if update == nil {
		return Module{}, fmt.Errorf("catalog.FirestoreRepository.UpdatePersonalModule: update callback is required")
	}

	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	personalRef := r.client.Doc(userModulesPath(ownerUserID) + "/" + moduleID)
	globalRef := r.client.Doc(globalDocPath(modulesCollection, moduleID))

	var updated Module
	err := r.client.RunTransaction(ctx, func(_ context.Context, tx *firestore.Transaction) error {
		doc, err := tx.Get(personalRef)
		if err != nil {
			if status.Code(err) != codes.NotFound {
				return err
			}
			globalDoc, gErr := tx.Get(globalRef)
			if gErr == nil {
				var globalMod Module
				if decodeErr := globalDoc.DataTo(&globalMod); decodeErr != nil {
					return decodeErr
				}
				if globalMod.Visibility == VisibilityGlobal {
					return ErrForbidden
				}
				return ErrRecordNotFound
			}
			if status.Code(gErr) == codes.NotFound {
				return ErrRecordNotFound
			}
			return gErr
		}

		var existing Module
		if err := doc.DataTo(&existing); err != nil {
			return err
		}
		if existing.Visibility != VisibilityPersonal || existing.OwnerUserID == nil || *existing.OwnerUserID != ownerUserID {
			return ErrRecordNotFound
		}
		if existing.Resources == nil {
			existing.Resources = []ResourceRef{}
		}

		next, err := update(existing)
		if err != nil {
			return err
		}
		if next.ID != moduleID || next.Visibility != VisibilityPersonal || next.OwnerUserID == nil || *next.OwnerUserID != ownerUserID {
			return fmt.Errorf("update mutated module identity or ownership")
		}
		if next.Resources == nil {
			next.Resources = []ResourceRef{}
		}
		if err := tx.Set(personalRef, next); err != nil {
			return err
		}
		updated = next
		return nil
	})
	if err != nil {
		return Module{}, fmt.Errorf("catalog.FirestoreRepository.UpdatePersonalModule: %w", err)
	}
	return updated, nil
}

// DeleteModule removes one module document.
func (r *FirestoreRepository) DeleteModule(ctx context.Context, moduleID string) error {
	return r.deleteDoc(ctx, modulesCollection, moduleID, "catalog.FirestoreRepository.DeleteModule")
}

// DeleteResource removes one learning resource document.
func (r *FirestoreRepository) DeleteResource(ctx context.Context, resourceID string) error {
	return r.deleteDoc(ctx, resourcesCollection, resourceID, "catalog.FirestoreRepository.DeleteResource")
}

func (r *FirestoreRepository) deleteDoc(ctx context.Context, collection, id, op string) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	if id == "" || strings.Contains(id, "/") {
		return ErrRecordNotFound
	}
	ref := r.client.Doc(globalDocPath(collection, id))
	_, err := ref.Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return ErrRecordNotFound
		}
		return fmt.Errorf("%s: %w", op, err)
	}
	if _, err := ref.Delete(ctx); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// UpsertResource replaces the resource document identified by resource.ID.
func (r *FirestoreRepository) UpsertResource(ctx context.Context, resource Resource) error {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	record, err := resourceToRecord(resource)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.UpsertResource: %w", err)
	}
	path, pathErr := resourceDocPath(resource)
	if pathErr != nil {
		return fmt.Errorf("catalog.FirestoreRepository.UpsertResource: %w", pathErr)
	}
	_, err = r.client.Doc(path).Set(ctx, record)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.UpsertResource: %w", err)
	}
	return nil
}

// CreatePersonalResource creates a new personal resource document, returning ErrConflict if it already exists.
func (r *FirestoreRepository) CreatePersonalResource(ctx context.Context, res Resource) error {
	if res.Visibility != VisibilityPersonal {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalResource: personal resource must have personal visibility")
	}
	if !validCatalogDocID(res.ID) {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalResource: invalid resource id")
	}
	path, err := resourceDocPath(res)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalResource: %w", err)
	}
	record, err := resourceToRecord(res)
	if err != nil {
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalResource: %w", err)
	}

	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if _, err := r.client.Doc(path).Create(ctx, record); err != nil {
		if status.Code(err) == codes.AlreadyExists {
			return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalResource: %w", ErrConflict)
		}
		return fmt.Errorf("catalog.FirestoreRepository.CreatePersonalResource: %w", err)
	}
	return nil
}

func resourceToRecord(resource Resource) (resourceRecord, error) {
	body, err := bodyToValue(resource.Body)
	if err != nil {
		return resourceRecord{}, err
	}
	if body == nil {
		body = map[string]any{}
	}
	return resourceRecord{
		Envelope:     resource.Envelope,
		ResourceType: resource.ResourceType,
		Body:         body,
	}, nil
}

func resourceFromRecord(record resourceRecord) (Resource, error) {
	body := record.Body
	if body == nil {
		body = map[string]any{}
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		return Resource{}, err
	}
	return Resource{
		Envelope:     record.Envelope,
		ResourceType: record.ResourceType,
		Body:         encoded,
	}, nil
}

func bodyToValue(raw json.RawMessage) (map[string]any, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var body map[string]any
	if err := json.Unmarshal(raw, &body); err != nil {
		return nil, fmt.Errorf("body must be a JSON object: %w", err)
	}
	return body, nil
}

func userModulesPath(userID string) string {
	return userCollectionPath(userID, modulesCollection)
}

func userResourcesPath(userID string) string {
	return userCollectionPath(userID, resourcesCollection)
}

func userCollectionPath(userID, collection string) string {
	return usersCollection + "/" + userID + "/" + collection
}

func globalDocPath(collection, id string) string {
	return collection + "/" + id
}

func moduleDocPath(module Module) (string, error) {
	return aggregateDocPath(modulesCollection, module.Visibility, module.OwnerUserID, module.ID)
}

func resourceDocPath(resource Resource) (string, error) {
	return aggregateDocPath(resourcesCollection, resource.Visibility, resource.OwnerUserID, resource.ID)
}

func aggregateDocPath(collection string, visibility Visibility, owner *string, id string) (string, error) {
	if id == "" || strings.Contains(id, "/") {
		return "", fmt.Errorf("id is required")
	}
	if visibility == VisibilityPersonal {
		if owner == nil || strings.TrimSpace(*owner) == "" {
			return "", fmt.Errorf("personal documents require owner_user_id")
		}
		if err := auth.ValidateUserID(*owner); err != nil {
			return "", fmt.Errorf("invalid owner_user_id: %w", err)
		}
		return userCollectionPath(*owner, collection) + "/" + id, nil
	}
	return globalDocPath(collection, id), nil
}

func isTopLevelDoc(collection, path string) bool {
	prefix := collection + "/"
	if !strings.HasPrefix(path, prefix) {
		return false
	}
	rest := strings.TrimPrefix(path, prefix)
	return rest != "" && !strings.Contains(rest, "/")
}

func sortModules(modules []Module) {
	sort.Slice(modules, func(i, j int) bool {
		if modules[i].UpdatedAt.Equal(modules[j].UpdatedAt) {
			return modules[i].ID < modules[j].ID
		}
		return modules[i].UpdatedAt.After(modules[j].UpdatedAt)
	})
}

func sortResources(resources []Resource) {
	sort.Slice(resources, func(i, j int) bool {
		if resources[i].UpdatedAt.Equal(resources[j].UpdatedAt) {
			return resources[i].ID < resources[j].ID
		}
		return resources[i].UpdatedAt.After(resources[j].UpdatedAt)
	})
}
