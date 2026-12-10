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
	docs, err := query.Documents(ctx).GetAll()
	if err != nil {
		return nil, fmt.Errorf("catalog.FirestoreRepository.ListModules: %w", err)
	}
	modules := make([]Module, 0, len(docs))
	for _, doc := range docs {
		var module Module
		if err := doc.DataTo(&module); err != nil {
			return nil, fmt.Errorf("catalog.FirestoreRepository.ListModules: %w", err)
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
	doc, err := r.client.Doc(globalDocPath(modulesCollection, moduleID)).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return Module{}, ErrRecordNotFound
		}
		return Module{}, fmt.Errorf("catalog.FirestoreRepository.GetModule: %w", err)
	}
	var module Module
	if err := doc.DataTo(&module); err != nil {
		return Module{}, fmt.Errorf("catalog.FirestoreRepository.GetModule: %w", err)
	}
	return module, nil
}

// ListResources returns top-level resources filtered by the non-empty arguments.
// Firestore orders by updated_at descending.
func (r *FirestoreRepository) ListResources(ctx context.Context, visibility, resourceType, language string) ([]Resource, error) {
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
	docs, err := query.Documents(ctx).GetAll()
	if err != nil {
		return nil, fmt.Errorf("catalog.FirestoreRepository.ListResources: %w", err)
	}
	resources := make([]Resource, 0, len(docs))
	for _, doc := range docs {
		var record resourceRecord
		if err := doc.DataTo(&record); err != nil {
			return nil, fmt.Errorf("catalog.FirestoreRepository.ListResources: %w", err)
		}
		resource, err := resourceFromRecord(record)
		if err != nil {
			return nil, fmt.Errorf("catalog.FirestoreRepository.ListResources: %w", err)
		}
		resources = append(resources, resource)
	}
	return resources, nil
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
	docs, err := query.Documents(ctx).GetAll()
	if err != nil {
		return nil, fmt.Errorf("catalog.FirestoreRepository.ListResourcesByOwner: %w", err)
	}
	resources := make([]Resource, 0, len(docs))
	for _, doc := range docs {
		var record resourceRecord
		if err := doc.DataTo(&record); err != nil {
			return nil, fmt.Errorf("catalog.FirestoreRepository.ListResourcesByOwner: %w", err)
		}
		resource, err := resourceFromRecord(record)
		if err != nil {
			return nil, fmt.Errorf("catalog.FirestoreRepository.ListResourcesByOwner: %w", err)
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
	doc, err := r.client.Doc(globalDocPath(resourcesCollection, resourceID)).Get(ctx)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return Resource{}, ErrRecordNotFound
		}
		return Resource{}, fmt.Errorf("catalog.FirestoreRepository.GetResource: %w", err)
	}
	var record resourceRecord
	if err := doc.DataTo(&record); err != nil {
		return Resource{}, fmt.Errorf("catalog.FirestoreRepository.GetResource: %w", err)
	}
	resource, err := resourceFromRecord(record)
	if err != nil {
		return Resource{}, fmt.Errorf("catalog.FirestoreRepository.GetResource: %w", err)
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
		if strings.Contains(*owner, "/") {
			return "", fmt.Errorf("owner_user_id must not contain '/'")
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
