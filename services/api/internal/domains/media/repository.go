package media

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/iterator"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/visualasset"
)

const (
	// CollectionMediaAssets is the Firestore top-level collection storing shared visual MediaAsset documents.
	CollectionMediaAssets    = "media_assets"
	defaultFirestoreTimeout  = 3 * time.Second
	firestoreGetAllChunkSize = 100
	firestoreAliasChunkSize  = AliasQueryChunkSize
)

var _ Repository = (*FirestoreRepository)(nil)

// FirestoreRepository stores shared visual media concept records in Cloud Firestore.
type FirestoreRepository struct {
	client *firestore.Client
}

// NewFirestoreRepository returns a Firestore-backed media Repository.
func NewFirestoreRepository(client *firestore.Client) *FirestoreRepository {
	return &FirestoreRepository{client: client}
}

// GetManyByConceptKeys loads media assets for styleVersion matching conceptKeys, keyed by concept_key.
func (r *FirestoreRepository) GetManyByConceptKeys(ctx context.Context, styleVersion string, conceptKeys []string) (map[string]MediaAsset, error) {
	if err := r.checkClient("GetManyByConceptKeys", ctx); err != nil {
		return nil, err
	}
	if !visualasset.ValidStyleVersion(styleVersion) {
		v := validator.New()
		v.AddError("style_version", "must be a lowercase style version")
		return nil, fmt.Errorf("media.FirestoreRepository.GetManyByConceptKeys: %w", &ValidationError{Fields: v.Errors})
	}
	if len(conceptKeys) == 0 {
		return map[string]MediaAsset{}, nil
	}

	seen := make(map[string]struct{}, len(conceptKeys))
	docIDs := make([]string, 0, len(conceptKeys))
	for _, key := range conceptKeys {
		docID, err := DocID(styleVersion, key)
		if err != nil {
			return nil, fmt.Errorf("media.FirestoreRepository.GetManyByConceptKeys: %w", err)
		}
		if _, dup := seen[docID]; dup {
			continue
		}
		seen[docID] = struct{}{}
		docIDs = append(docIDs, docID)
	}

	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("media.FirestoreRepository.GetManyByConceptKeys: %w", err)
	}

	col := r.client.Collection(CollectionMediaAssets)
	refs := make([]*firestore.DocumentRef, 0, len(docIDs))
	for _, docID := range docIDs {
		refs = append(refs, col.Doc(docID))
	}

	out := make(map[string]MediaAsset, len(docIDs))
	for _, chunk := range chunkSlice(refs, firestoreGetAllChunkSize) {
		assets, err := r.getAllChunk(ctx, chunk)
		if err != nil {
			return nil, err
		}
		for _, asset := range assets {
			out[asset.ConceptKey] = asset
		}
	}
	return out, nil
}

func (r *FirestoreRepository) getAllChunk(ctx context.Context, chunk []*firestore.DocumentRef) ([]MediaAsset, error) {
	callCtx, cancel := context.WithTimeout(ctx, defaultFirestoreTimeout)
	defer cancel()

	docs, err := r.client.GetAll(callCtx, chunk)
	if err != nil {
		return nil, wrapRepositoryError("GetManyByConceptKeys", ctx, callCtx, err)
	}

	assets := make([]MediaAsset, 0, len(docs))
	for _, doc := range docs {
		if !doc.Exists() {
			continue
		}
		var asset MediaAsset
		if err := doc.DataTo(&asset); err != nil {
			return nil, fmt.Errorf("media.FirestoreRepository.GetManyByConceptKeys: %w", err)
		}
		normalizeLoadedAsset(&asset)
		assets = append(assets, asset)
	}
	return assets, nil
}

// FindReadyByAliases queries ready assets in styleVersion matching any normalized alias, sorted by ConceptKey ASC.
func (r *FirestoreRepository) FindReadyByAliases(ctx context.Context, styleVersion string, aliases []string) ([]MediaAsset, error) {
	if err := r.checkClient("FindReadyByAliases", ctx); err != nil {
		return nil, err
	}
	if !visualasset.ValidStyleVersion(styleVersion) {
		v := validator.New()
		v.AddError("style_version", "must be a lowercase style version")
		return nil, fmt.Errorf("media.FirestoreRepository.FindReadyByAliases: %w", &ValidationError{Fields: v.Errors})
	}

	normalized := NormalizeAliases(aliases)
	if len(normalized) == 0 {
		return []MediaAsset{}, nil
	}
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("media.FirestoreRepository.FindReadyByAliases: %w", err)
	}

	var all []MediaAsset
	for _, chunk := range chunkSlice(normalized, firestoreAliasChunkSize) {
		assets, err := r.findReadyByAliasChunk(ctx, styleVersion, chunk)
		if err != nil {
			return nil, err
		}
		all = append(all, assets...)
	}
	return dedupeAndSortAssets(all), nil
}

func (r *FirestoreRepository) findReadyByAliasChunk(ctx context.Context, styleVersion string, chunk []string) ([]MediaAsset, error) {
	callCtx, cancel := context.WithTimeout(ctx, defaultFirestoreTimeout)
	defer cancel()

	iter := r.client.Collection(CollectionMediaAssets).
		Where("style_version", "==", styleVersion).
		Where("status", "==", string(StatusReady)).
		Where("aliases", "array-contains-any", chunk).
		Documents(callCtx)
	defer iter.Stop()

	assets, err := decodeAssetIterator(iter)
	if err != nil {
		return nil, wrapRepositoryError("FindReadyByAliases", ctx, callCtx, err)
	}
	return assets, nil
}

// ListByStatus returns assets matching styleVersion and status ordered by updated_at descending.
func (r *FirestoreRepository) ListByStatus(ctx context.Context, styleVersion string, assetStatus Status, limit int) ([]MediaAsset, error) {
	if err := r.checkClient("ListByStatus", ctx); err != nil {
		return nil, err
	}

	v := validator.New()
	v.Check(visualasset.ValidStyleVersion(styleVersion), "style_version", "must be a lowercase style version")
	v.Check(assetStatus.Valid(), "status", "must be ready, generating, failed, or rejected")
	v.Check(limit > 0, "limit", "must be positive")
	if !v.Valid() {
		return nil, fmt.Errorf("media.FirestoreRepository.ListByStatus: %w", &ValidationError{Fields: v.Errors})
	}
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("media.FirestoreRepository.ListByStatus: %w", err)
	}

	callCtx, cancel := context.WithTimeout(ctx, defaultFirestoreTimeout)
	defer cancel()

	iter := r.client.Collection(CollectionMediaAssets).
		Where("style_version", "==", styleVersion).
		Where("status", "==", string(assetStatus)).
		OrderBy("updated_at", firestore.Desc).
		Limit(limit).
		Documents(callCtx)
	defer iter.Stop()

	assets, err := decodeAssetIterator(iter)
	if err != nil {
		return nil, wrapRepositoryError("ListByStatus", ctx, callCtx, err)
	}
	return assets, nil
}

// ClaimForGeneration atomically claims or inspects a generation lease in a Firestore transaction.
func (r *FirestoreRepository) ClaimForGeneration(
	ctx context.Context,
	styleVersion, conceptKey string,
	ownerUserID *string,
	leaseToken string,
	leaseDuration time.Duration,
	now time.Time,
) (ClaimResult, error) {
	if err := r.checkClient("ClaimForGeneration", ctx); err != nil {
		return ClaimResult{}, err
	}

	v := validator.New()
	addDocIDValidation(v, styleVersion, conceptKey)
	validateOptionalUserID(v, "owner_user_id", ownerUserID)
	trimmedToken := strings.TrimSpace(leaseToken)
	v.Check(trimmedToken != "" && trimmedToken == leaseToken, "lease_token", "must be a trimmed non-empty token")
	v.Check(leaseDuration > 0, "lease_duration", "must be positive")
	if !v.Valid() {
		return ClaimResult{}, fmt.Errorf("media.FirestoreRepository.ClaimForGeneration: %w", &ValidationError{Fields: v.Errors})
	}

	docID, err := DocID(styleVersion, conceptKey)
	if err != nil {
		return ClaimResult{}, fmt.Errorf("media.FirestoreRepository.ClaimForGeneration: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return ClaimResult{}, fmt.Errorf("media.FirestoreRepository.ClaimForGeneration: %w", err)
	}

	var out ClaimResult
	err = r.runAssetTx(ctx, "ClaimForGeneration", docID, func(tx *firestore.Transaction, ref *firestore.DocumentRef, existing *MediaAsset) error {
		next, res, write, applyErr := applyClaim(existing, claimInput{
			StyleVersion:  styleVersion,
			ConceptKey:    conceptKey,
			OwnerUserID:   cloneStringPtr(ownerUserID),
			LeaseToken:    leaseToken,
			LeaseDuration: leaseDuration,
		}, now)
		if applyErr != nil {
			return applyErr
		}
		if write {
			if setErr := tx.Set(ref, CloneMediaAsset(*next)); setErr != nil {
				return setErr
			}
		}
		res.Asset = CloneMediaAsset(res.Asset)
		res.LeaseExpiresAt = cloneTimePtr(res.LeaseExpiresAt)
		out = res
		return nil
	})
	if err != nil {
		return ClaimResult{}, err
	}
	return out, nil
}

// CompleteGeneration atomically validates the lease token and transitions the asset to ready.
func (r *FirestoreRepository) CompleteGeneration(ctx context.Context, input CompleteGenerationInput, now time.Time) (MediaAsset, error) {
	if err := r.checkClient("CompleteGeneration", ctx); err != nil {
		return MediaAsset{}, err
	}

	docID, err := DocID(input.StyleVersion, input.ConceptKey)
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.FirestoreRepository.CompleteGeneration: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return MediaAsset{}, fmt.Errorf("media.FirestoreRepository.CompleteGeneration: %w", err)
	}

	var out MediaAsset
	err = r.runAssetTx(ctx, "CompleteGeneration", docID, func(tx *firestore.Transaction, ref *firestore.DocumentRef, existing *MediaAsset) error {
		next, applyErr := applyComplete(existing, input, now)
		if applyErr != nil {
			return applyErr
		}
		stored := CloneMediaAsset(next)
		if setErr := tx.Set(ref, stored); setErr != nil {
			return setErr
		}
		out = CloneMediaAsset(stored)
		return nil
	})
	if err != nil {
		return MediaAsset{}, err
	}
	return out, nil
}

// FailGeneration atomically validates the lease token and transitions the asset to failed.
func (r *FirestoreRepository) FailGeneration(ctx context.Context, input FailGenerationInput, now time.Time) (MediaAsset, error) {
	if err := r.checkClient("FailGeneration", ctx); err != nil {
		return MediaAsset{}, err
	}

	docID, err := DocID(input.StyleVersion, input.ConceptKey)
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.FirestoreRepository.FailGeneration: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return MediaAsset{}, fmt.Errorf("media.FirestoreRepository.FailGeneration: %w", err)
	}

	var out MediaAsset
	err = r.runAssetTx(ctx, "FailGeneration", docID, func(tx *firestore.Transaction, ref *firestore.DocumentRef, existing *MediaAsset) error {
		next, applyErr := applyFail(existing, input, now)
		if applyErr != nil {
			return applyErr
		}
		stored := CloneMediaAsset(next)
		if setErr := tx.Set(ref, stored); setErr != nil {
			return setErr
		}
		out = CloneMediaAsset(stored)
		return nil
	})
	if err != nil {
		return MediaAsset{}, err
	}
	return out, nil
}

// SyncCuratedAsset atomically applies a curated manifest entry in a Firestore transaction.
func (r *FirestoreRepository) SyncCuratedAsset(ctx context.Context, entry ManifestEntry, now time.Time) (SyncOutcome, error) {
	if err := r.checkClient("SyncCuratedAsset", ctx); err != nil {
		return "", err
	}

	v := validator.New()
	validateManifestEntry(v, "", entry)
	if !v.Valid() {
		return "", fmt.Errorf("media.FirestoreRepository.SyncCuratedAsset: %w", &ValidationError{Fields: v.Errors})
	}
	docID, err := DocID(entry.StyleVersion, entry.ConceptKey)
	if err != nil {
		return "", fmt.Errorf("media.FirestoreRepository.SyncCuratedAsset: %w", err)
	}
	if err := ctx.Err(); err != nil {
		return "", fmt.Errorf("media.FirestoreRepository.SyncCuratedAsset: %w", err)
	}

	var outcome SyncOutcome
	err = r.runAssetTx(ctx, "SyncCuratedAsset", docID, func(tx *firestore.Transaction, ref *firestore.DocumentRef, existing *MediaAsset) error {
		next, nextOutcome, write, applyErr := applyCuratedSync(existing, entry, now)
		if applyErr != nil {
			return applyErr
		}
		if write {
			if setErr := tx.Set(ref, CloneMediaAsset(*next)); setErr != nil {
				return setErr
			}
		}
		outcome = nextOutcome
		return nil
	})
	if err != nil {
		return "", err
	}
	return outcome, nil
}

func (r *FirestoreRepository) checkClient(method string, ctx context.Context) error {
	if r == nil || r.client == nil {
		return fmt.Errorf("media.FirestoreRepository.%s: firestore client is nil", method)
	}
	if ctx == nil {
		return fmt.Errorf("media.FirestoreRepository.%s: context must not be nil", method)
	}
	return nil
}

func (r *FirestoreRepository) runAssetTx(
	ctx context.Context,
	method string,
	docID string,
	fn func(tx *firestore.Transaction, ref *firestore.DocumentRef, existing *MediaAsset) error,
) error {
	ref := r.client.Collection(CollectionMediaAssets).Doc(docID)
	callCtx, cancel := context.WithTimeout(ctx, defaultFirestoreTimeout)
	defer cancel()

	err := r.client.RunTransaction(callCtx, func(_ context.Context, tx *firestore.Transaction) error {
		existing, readErr := getMediaAssetInTx(tx, ref)
		if readErr != nil {
			return readErr
		}
		return fn(tx, ref, existing)
	})
	if err != nil {
		return wrapRepositoryError(method, ctx, callCtx, err)
	}
	return nil
}

func getMediaAssetInTx(tx *firestore.Transaction, ref *firestore.DocumentRef) (*MediaAsset, error) {
	doc, err := tx.Get(ref)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return nil, nil
		}
		return nil, err
	}
	if !doc.Exists() {
		return nil, nil
	}
	var decoded MediaAsset
	if err := doc.DataTo(&decoded); err != nil {
		return nil, err
	}
	normalizeLoadedAsset(&decoded)
	return &decoded, nil
}

func decodeAssetIterator(iter *firestore.DocumentIterator) ([]MediaAsset, error) {
	assets := []MediaAsset{}
	for {
		doc, err := iter.Next()
		if errors.Is(err, iterator.Done) {
			return assets, nil
		}
		if err != nil {
			return nil, err
		}
		var asset MediaAsset
		if err := doc.DataTo(&asset); err != nil {
			return nil, err
		}
		normalizeLoadedAsset(&asset)
		assets = append(assets, asset)
	}
}

func normalizeLoadedAsset(asset *MediaAsset) {
	if asset == nil {
		return
	}
	if asset.Aliases == nil {
		asset.Aliases = []string{}
	}
	if asset.Tags == nil {
		asset.Tags = []string{}
	}
}

func dedupeAndSortAssets(assets []MediaAsset) []MediaAsset {
	if len(assets) == 0 {
		return []MediaAsset{}
	}
	byConcept := make(map[string]MediaAsset, len(assets))
	for _, asset := range assets {
		if _, exists := byConcept[asset.ConceptKey]; exists {
			continue
		}
		normalizeLoadedAsset(&asset)
		byConcept[asset.ConceptKey] = asset
	}
	out := make([]MediaAsset, 0, len(byConcept))
	for _, asset := range byConcept {
		out = append(out, asset)
	}
	slices.SortFunc(out, func(a, b MediaAsset) int {
		return cmp.Compare(a.ConceptKey, b.ConceptKey)
	})
	return out
}

func chunkSlice[T any](items []T, chunkSize int) [][]T {
	if len(items) == 0 || chunkSize <= 0 {
		return nil
	}
	chunks := make([][]T, 0, (len(items)+chunkSize-1)/chunkSize)
	for start := 0; start < len(items); start += chunkSize {
		end := min(start+chunkSize, len(items))
		chunks = append(chunks, items[start:end])
	}
	return chunks
}

func wrapRepositoryError(method string, parentCtx, callCtx context.Context, err error) error {
	if err == nil {
		return nil
	}
	if parentCtx != nil && parentCtx.Err() != nil && !errors.Is(err, parentCtx.Err()) {
		if code := status.Code(err); code == codes.Canceled || code == codes.DeadlineExceeded {
			return fmt.Errorf("media.FirestoreRepository.%s: %w", method, errors.Join(err, parentCtx.Err()))
		}
	}
	if callCtx != nil && callCtx.Err() != nil && !errors.Is(err, callCtx.Err()) {
		if code := status.Code(err); code == codes.Canceled || code == codes.DeadlineExceeded {
			return fmt.Errorf("media.FirestoreRepository.%s: %w", method, errors.Join(err, callCtx.Err()))
		}
	}
	return fmt.Errorf("media.FirestoreRepository.%s: %w", method, err)
}
