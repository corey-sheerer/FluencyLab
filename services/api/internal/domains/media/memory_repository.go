package media

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

var _ Repository = (*MemoryRepository)(nil)

// MemoryRepository is a thread-safe in-memory Repository for unit and HTTP tests.
type MemoryRepository struct {
	mu     sync.Mutex
	assets map[string]MediaAsset
}

// NewMemoryRepository returns an empty MemoryRepository.
func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{
		assets: make(map[string]MediaAsset),
	}
}

// Seed validates and stores a defensive clone of asset for test setup.
func (r *MemoryRepository) Seed(asset MediaAsset) error {
	cloned := CloneMediaAsset(asset)
	if err := cloned.Validate(); err != nil {
		return fmt.Errorf("media.MemoryRepository.Seed: %w", err)
	}
	docID, err := DocID(cloned.StyleVersion, cloned.ConceptKey)
	if err != nil {
		return fmt.Errorf("media.MemoryRepository.Seed: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	if r.assets == nil {
		r.assets = make(map[string]MediaAsset)
	}
	r.assets[docID] = cloned
	return nil
}

// GetManyByConceptKeys returns cloned assets keyed by concept_key for all matching documents.
func (r *MemoryRepository) GetManyByConceptKeys(ctx context.Context, styleVersion string, conceptKeys []string) (map[string]MediaAsset, error) {
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("media.MemoryRepository.GetManyByConceptKeys: %w", err)
	}

	out := make(map[string]MediaAsset, len(conceptKeys))
	if len(conceptKeys) == 0 {
		return out, nil
	}

	docIDs := make([]string, 0, len(conceptKeys))
	for _, key := range conceptKeys {
		docID, err := DocID(styleVersion, key)
		if err != nil {
			return nil, fmt.Errorf("media.MemoryRepository.GetManyByConceptKeys: %w", err)
		}
		docIDs = append(docIDs, docID)
	}

	r.mu.Lock()
	defer r.mu.Unlock()
	for _, docID := range docIDs {
		if asset, ok := r.assets[docID]; ok {
			out[asset.ConceptKey] = CloneMediaAsset(asset)
		}
	}
	return out, nil
}

// FindReadyByAliases returns all ready assets in styleVersion matching any alias, sorted by ConceptKey ASC.
func (r *MemoryRepository) FindReadyByAliases(ctx context.Context, styleVersion string, aliases []string) ([]MediaAsset, error) {
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("media.MemoryRepository.FindReadyByAliases: %w", err)
	}

	aliasSet := make(map[string]struct{}, len(aliases))
	for _, raw := range aliases {
		if normalized := NormalizeAlias(raw); normalized != "" {
			aliasSet[normalized] = struct{}{}
		}
	}
	if len(aliasSet) == 0 {
		return []MediaAsset{}, nil
	}

	r.mu.Lock()
	out := make([]MediaAsset, 0)
	for _, asset := range r.assets {
		if asset.StyleVersion != styleVersion || asset.Status != StatusReady {
			continue
		}
		for _, a := range asset.Aliases {
			if _, ok := aliasSet[a]; ok {
				out = append(out, CloneMediaAsset(asset))
				break
			}
		}
	}
	r.mu.Unlock()

	slices.SortFunc(out, func(a, b MediaAsset) int {
		return cmp.Compare(a.ConceptKey, b.ConceptKey)
	})
	return out, nil
}

// ListByStatus returns assets matching styleVersion and status, ordered by UpdatedAt DESC then ConceptKey ASC.
func (r *MemoryRepository) ListByStatus(ctx context.Context, styleVersion string, status Status, limit int) ([]MediaAsset, error) {
	if err := ctx.Err(); err != nil {
		return nil, fmt.Errorf("media.MemoryRepository.ListByStatus: %w", err)
	}
	if limit <= 0 {
		return []MediaAsset{}, nil
	}

	r.mu.Lock()
	out := make([]MediaAsset, 0)
	for _, asset := range r.assets {
		if asset.StyleVersion != styleVersion || asset.Status != status {
			continue
		}
		out = append(out, CloneMediaAsset(asset))
	}
	r.mu.Unlock()

	slices.SortFunc(out, func(a, b MediaAsset) int {
		if timeCmp := b.UpdatedAt.Compare(a.UpdatedAt); timeCmp != 0 {
			return timeCmp
		}
		return cmp.Compare(a.ConceptKey, b.ConceptKey)
	})

	if len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

// ClaimForGeneration atomically claims or inspects a generation slot using applyClaim.
func (r *MemoryRepository) ClaimForGeneration(ctx context.Context, styleVersion, conceptKey string, ownerUserID *string, leaseToken string, leaseDuration time.Duration, now time.Time) (ClaimResult, error) {
	if err := ctx.Err(); err != nil {
		return ClaimResult{}, fmt.Errorf("media.MemoryRepository.ClaimForGeneration: %w", err)
	}

	docID, err := DocID(styleVersion, conceptKey)
	if err != nil {
		return ClaimResult{}, fmt.Errorf("media.MemoryRepository.ClaimForGeneration: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	var existingPtr *MediaAsset
	if existing, ok := r.assets[docID]; ok {
		cloned := CloneMediaAsset(existing)
		existingPtr = &cloned
	}

	next, res, write, err := applyClaim(existingPtr, claimInput{
		StyleVersion:  styleVersion,
		ConceptKey:    conceptKey,
		OwnerUserID:   ownerUserID,
		LeaseToken:    leaseToken,
		LeaseDuration: leaseDuration,
	}, now)
	if err != nil {
		return ClaimResult{}, fmt.Errorf("media.MemoryRepository.ClaimForGeneration: %w", err)
	}
	if write {
		if r.assets == nil {
			r.assets = make(map[string]MediaAsset)
		}
		r.assets[docID] = CloneMediaAsset(*next)
	}
	res.Asset = CloneMediaAsset(res.Asset)
	res.LeaseExpiresAt = cloneTimePtr(res.LeaseExpiresAt)
	return res, nil
}

// CompleteGeneration atomically validates the lease token and transitions the asset to ready.
func (r *MemoryRepository) CompleteGeneration(ctx context.Context, input CompleteGenerationInput, now time.Time) (MediaAsset, error) {
	if err := ctx.Err(); err != nil {
		return MediaAsset{}, fmt.Errorf("media.MemoryRepository.CompleteGeneration: %w", err)
	}

	docID, err := DocID(input.StyleVersion, input.ConceptKey)
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.MemoryRepository.CompleteGeneration: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	var existingPtr *MediaAsset
	if existing, ok := r.assets[docID]; ok {
		cloned := CloneMediaAsset(existing)
		existingPtr = &cloned
	}

	next, err := applyComplete(existingPtr, input, now)
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.MemoryRepository.CompleteGeneration: %w", err)
	}
	if r.assets == nil {
		r.assets = make(map[string]MediaAsset)
	}
	stored := CloneMediaAsset(next)
	r.assets[docID] = stored
	return CloneMediaAsset(stored), nil
}

// FailGeneration atomically validates the lease token and transitions the asset to failed.
func (r *MemoryRepository) FailGeneration(ctx context.Context, input FailGenerationInput, now time.Time) (MediaAsset, error) {
	if err := ctx.Err(); err != nil {
		return MediaAsset{}, fmt.Errorf("media.MemoryRepository.FailGeneration: %w", err)
	}

	docID, err := DocID(input.StyleVersion, input.ConceptKey)
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.MemoryRepository.FailGeneration: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	var existingPtr *MediaAsset
	if existing, ok := r.assets[docID]; ok {
		cloned := CloneMediaAsset(existing)
		existingPtr = &cloned
	}

	next, err := applyFail(existingPtr, input, now)
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.MemoryRepository.FailGeneration: %w", err)
	}
	if r.assets == nil {
		r.assets = make(map[string]MediaAsset)
	}
	stored := CloneMediaAsset(next)
	r.assets[docID] = stored
	return CloneMediaAsset(stored), nil
}

// SyncCuratedAsset atomically applies a curated manifest entry using applyCuratedSync.
func (r *MemoryRepository) SyncCuratedAsset(ctx context.Context, entry ManifestEntry, now time.Time) (SyncOutcome, error) {
	if err := ctx.Err(); err != nil {
		return "", fmt.Errorf("media.MemoryRepository.SyncCuratedAsset: %w", err)
	}

	v := validator.New()
	validateManifestEntry(v, "", entry)
	if !v.Valid() {
		return "", fmt.Errorf("media.MemoryRepository.SyncCuratedAsset: %w", &ValidationError{Fields: v.Errors})
	}

	docID, err := DocID(entry.StyleVersion, entry.ConceptKey)
	if err != nil {
		return "", fmt.Errorf("media.MemoryRepository.SyncCuratedAsset: %w", err)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	var existingPtr *MediaAsset
	if existing, ok := r.assets[docID]; ok {
		cloned := CloneMediaAsset(existing)
		existingPtr = &cloned
	}

	next, outcome, write, err := applyCuratedSync(existingPtr, entry, now)
	if err != nil {
		return "", fmt.Errorf("media.MemoryRepository.SyncCuratedAsset: %w", err)
	}
	if write {
		if r.assets == nil {
			r.assets = make(map[string]MediaAsset)
		}
		r.assets[docID] = CloneMediaAsset(*next)
	}
	return outcome, nil
}
