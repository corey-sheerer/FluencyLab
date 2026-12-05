package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const (
	modulesCollection   = "modules"
	resourcesCollection = "resources"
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

// ListModules returns modules filtered by visibility when that value is non-empty.
func (r *FirestoreRepository) ListModules(ctx context.Context, visibility string) ([]Module, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.Collection(modulesCollection).Query
	if visibility != "" {
		query = query.Where("visibility", "==", visibility)
	}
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
	sortModules(modules)
	return modules, nil
}

// GetModule loads one module document.
func (r *FirestoreRepository) GetModule(ctx context.Context, moduleID string) (Module, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if moduleID == "" {
		return Module{}, ErrRecordNotFound
	}
	doc, err := r.client.Collection(modulesCollection).Doc(moduleID).Get(ctx)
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

// ListResources returns resources filtered by the non-empty arguments.
func (r *FirestoreRepository) ListResources(ctx context.Context, visibility, resourceType string) ([]Resource, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	query := r.client.Collection(resourcesCollection).Query
	if visibility != "" {
		query = query.Where("visibility", "==", visibility)
	}
	if resourceType != "" {
		query = query.Where("resource_type", "==", resourceType)
	}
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
	sortResources(resources)
	return resources, nil
}

// GetResource loads one resource document.
func (r *FirestoreRepository) GetResource(ctx context.Context, resourceID string) (Resource, error) {
	ctx, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	if resourceID == "" {
		return Resource{}, ErrRecordNotFound
	}
	doc, err := r.client.Collection(resourcesCollection).Doc(resourceID).Get(ctx)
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

	_, err := r.client.Collection(modulesCollection).Doc(module.ID).Set(ctx, module)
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
	if id == "" {
		return ErrRecordNotFound
	}
	ref := r.client.Collection(collection).Doc(id)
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
	_, err = r.client.Collection(resourcesCollection).Doc(resource.ID).Set(ctx, record)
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
