package media

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/visualasset"
)

const (
	// DefaultLeaseDuration is the default exclusive lease TTL granted when claiming generation.
	DefaultLeaseDuration = 2 * time.Minute
	// MaxLeaseDuration is the maximum configurable lease TTL for generation claims.
	MaxLeaseDuration = 15 * time.Minute
	// MaxResolveBatchSize is the maximum number of concept requests accepted in one ResolveConcepts call.
	MaxResolveBatchSize = 100
	// AliasQueryChunkSize is the maximum number of aliases queried per FindReadyByAliases call (Firestore array-contains-any limit).
	AliasQueryChunkSize = 10
	// DefaultListLimit is the default limit used by ListByStatus when limit is 0.
	DefaultListLimit = 50
	// MaxListLimit is the maximum limit accepted by ListByStatus.
	MaxListLimit = 200
)

// Repository is the persistence port owned by the media domain.
type Repository interface {
	GetManyByConceptKeys(ctx context.Context, styleVersion string, conceptKeys []string) (map[string]MediaAsset, error)
	FindReadyByAliases(ctx context.Context, styleVersion string, aliases []string) ([]MediaAsset, error)
	ListByStatus(ctx context.Context, styleVersion string, status Status, limit int) ([]MediaAsset, error)
	ClaimForGeneration(ctx context.Context, styleVersion, conceptKey string, ownerUserID *string, leaseToken string, leaseDuration time.Duration, now time.Time) (ClaimResult, error)
	CompleteGeneration(ctx context.Context, input CompleteGenerationInput, now time.Time) (MediaAsset, error)
	FailGeneration(ctx context.Context, input FailGenerationInput, now time.Time) (MediaAsset, error)
	SyncCuratedAsset(ctx context.Context, entry ManifestEntry, now time.Time) (SyncOutcome, error)
}

// ServiceOption configures optional dependencies or limits on a media Service.
type ServiceOption func(*Service) error

// WithClock overrides the UTC clock used for lease expiration and document timestamps.
func WithClock(fn func() time.Time) ServiceOption {
	return func(s *Service) error {
		if fn == nil {
			return errors.New("media.WithClock: clock function must not be nil")
		}
		s.now = fn
		return nil
	}
}

// WithLeaseTokenGenerator overrides the generator used to mint unique generation lease tokens.
func WithLeaseTokenGenerator(fn func() (string, error)) ServiceOption {
	return func(s *Service) error {
		if fn == nil {
			return errors.New("media.WithLeaseTokenGenerator: generator function must not be nil")
		}
		s.newLeaseToken = fn
		return nil
	}
}

// WithLeaseDuration overrides the lease TTL granted by ClaimForGeneration.
func WithLeaseDuration(d time.Duration) ServiceOption {
	return func(s *Service) error {
		s.leaseDuration = d
		return nil
	}
}

// Service implements shared visual media concept resolution, generation lease fencing, and curated sync.
type Service struct {
	repo          Repository
	now           func() time.Time
	newLeaseToken func() (string, error)
	leaseDuration time.Duration
}

// NewService constructs a media Service backed by repo and optional configuration overrides.
func NewService(repo Repository, opts ...ServiceOption) (*Service, error) {
	if repo == nil {
		return nil, errors.New("media.NewService: repository must not be nil")
	}

	s := &Service{
		repo:          repo,
		now:           func() time.Time { return time.Now().UTC() },
		newLeaseToken: defaultLeaseTokenGenerator,
		leaseDuration: DefaultLeaseDuration,
	}

	for _, opt := range opts {
		if opt == nil {
			return nil, errors.New("media.NewService: option must not be nil")
		}
		if err := opt(s); err != nil {
			return nil, err
		}
	}

	if s.leaseDuration <= 0 || s.leaseDuration > MaxLeaseDuration {
		return nil, fmt.Errorf("media.NewService: lease duration %v must be > 0 and <= %v", s.leaseDuration, MaxLeaseDuration)
	}
	return s, nil
}

func defaultLeaseTokenGenerator() (string, error) {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", fmt.Errorf("media.defaultLeaseTokenGenerator: %w", err)
	}
	return "LEASE-" + hex.EncodeToString(raw[:]), nil
}

// ResolveConcepts resolves a batch of concept requests by exact concept_key first and prioritized alias fallback second.
func (s *Service) ResolveConcepts(ctx context.Context, styleVersion string, requests []ConceptRequest) (ResolveConceptsResult, error) {
	if s == nil || s.repo == nil {
		return ResolveConceptsResult{}, errors.New("media.Service.ResolveConcepts: service is not initialized")
	}

	v := validator.New()
	styleValid := visualasset.ValidStyleVersion(styleVersion)
	v.Check(styleValid, "style_version", "must be a lowercase style version")
	v.Check(len(requests) <= MaxResolveBatchSize, "requests", fmt.Sprintf("must contain at most %d items", MaxResolveBatchSize))

	for i, req := range requests {
		prefix := fmt.Sprintf("requests[%d]", i)
		conceptValid := visualasset.ValidConceptKey(req.ConceptKey)
		v.Check(conceptValid, prefix+".concept_key", "must be a pos:concept_slug key")
		if styleValid && conceptValid {
			if _, err := DocID(styleVersion, req.ConceptKey); err != nil {
				v.AddError(prefix+".doc_id", fmt.Sprintf("must not exceed %d bytes", MaxDocIDBytes))
			}
		}
	}
	if !v.Valid() {
		return ResolveConceptsResult{}, &ValidationError{Fields: v.Errors}
	}

	if len(requests) == 0 {
		return ResolveConceptsResult{
			StyleVersion: styleVersion,
			Matched:      []ConceptMatch{},
			Unmatched:    []ConceptRequest{},
		}, nil
	}

	uniqueKeys := make([]string, 0, len(requests))
	seenKeys := make(map[string]struct{}, len(requests))
	for _, req := range requests {
		if _, ok := seenKeys[req.ConceptKey]; ok {
			continue
		}
		seenKeys[req.ConceptKey] = struct{}{}
		uniqueKeys = append(uniqueKeys, req.ConceptKey)
	}

	exactByKey, err := s.repo.GetManyByConceptKeys(ctx, styleVersion, uniqueKeys)
	if err != nil {
		return ResolveConceptsResult{}, fmt.Errorf("media.Service.ResolveConcepts: %w", err)
	}

	exactReady := make(map[string]MediaAsset, len(exactByKey))
	for key, asset := range exactByKey {
		if asset.Status == StatusReady && asset.StyleVersion == styleVersion {
			exactReady[key] = CloneMediaAsset(asset)
		}
	}

	orderedAliases := make([][]string, len(requests))
	distinctAliasesSet := make(map[string]struct{})
	for i, req := range requests {
		if _, ok := exactReady[req.ConceptKey]; ok {
			continue
		}
		normalized := normalizeAliasesPreserveOrder(req.Aliases)
		orderedAliases[i] = normalized
		for _, alias := range normalized {
			distinctAliasesSet[alias] = struct{}{}
		}
	}

	byAlias := make(map[string][]MediaAsset)
	if len(distinctAliasesSet) > 0 {
		allAliases := make([]string, 0, len(distinctAliasesSet))
		for alias := range distinctAliasesSet {
			allAliases = append(allAliases, alias)
		}
		slices.Sort(allAliases)

		candidatesByConcept := make(map[string]MediaAsset)
		for start := 0; start < len(allAliases); start += AliasQueryChunkSize {
			end := min(start+AliasQueryChunkSize, len(allAliases))
			docs, err := s.repo.FindReadyByAliases(ctx, styleVersion, allAliases[start:end])
			if err != nil {
				return ResolveConceptsResult{}, fmt.Errorf("media.Service.ResolveConcepts: %w", err)
			}
			for _, doc := range docs {
				if doc.Status != StatusReady || doc.StyleVersion != styleVersion {
					continue
				}
				candidatesByConcept[doc.ConceptKey] = CloneMediaAsset(doc)
			}
		}

		for _, doc := range candidatesByConcept {
			seenDocAliases := make(map[string]struct{}, len(doc.Aliases))
			for _, rawAlias := range doc.Aliases {
				alias := NormalizeAlias(rawAlias)
				if alias == "" {
					continue
				}
				if _, dup := seenDocAliases[alias]; dup {
					continue
				}
				seenDocAliases[alias] = struct{}{}
				byAlias[alias] = append(byAlias[alias], doc)
			}
		}
	}

	matched := []ConceptMatch{}
	unmatched := []ConceptRequest{}
	for i, req := range requests {
		if asset, ok := exactReady[req.ConceptKey]; ok {
			matched = append(matched, ConceptMatch{
				Request:    cloneConceptRequest(req),
				ConceptKey: asset.ConceptKey,
				MatchType:  MatchTypeExact,
				Asset:      asset.ToVisualAsset(),
			})
			continue
		}

		var chosen *MediaAsset
		for _, alias := range orderedAliases[i] {
			candidates := byAlias[alias]
			if len(candidates) == 0 {
				continue
			}
			best := pickBestAliasCandidate(req.ConceptKey, candidates)
			chosen = &best
			break
		}

		if chosen != nil {
			matched = append(matched, ConceptMatch{
				Request:    cloneConceptRequest(req),
				ConceptKey: chosen.ConceptKey,
				MatchType:  MatchTypeAlias,
				Asset:      chosen.ToVisualAsset(),
			})
			continue
		}
		unmatched = append(unmatched, cloneConceptRequest(req))
	}

	return ResolveConceptsResult{
		StyleVersion: styleVersion,
		Matched:      matched,
		Unmatched:    unmatched,
	}, nil
}

// ClaimForGeneration attempts to claim an exclusive generation lease for (styleVersion, conceptKey).
func (s *Service) ClaimForGeneration(ctx context.Context, styleVersion, conceptKey string, ownerUserID *string) (ClaimResult, error) {
	if s == nil || s.repo == nil {
		return ClaimResult{}, errors.New("media.Service.ClaimForGeneration: service is not initialized")
	}

	v := validator.New()
	addDocIDValidation(v, styleVersion, conceptKey)
	validateOptionalUserID(v, "owner_user_id", ownerUserID)
	if !v.Valid() {
		return ClaimResult{}, &ValidationError{Fields: v.Errors}
	}

	leaseToken, err := s.newLeaseToken()
	if err != nil {
		return ClaimResult{}, fmt.Errorf("media.Service.ClaimForGeneration: generate lease token: %w", err)
	}
	trimmedToken := strings.TrimSpace(leaseToken)
	if trimmedToken == "" || trimmedToken != leaseToken {
		return ClaimResult{}, errors.New("media.Service.ClaimForGeneration: generated lease token must be a trimmed non-empty string")
	}

	res, err := s.repo.ClaimForGeneration(ctx, styleVersion, conceptKey, cloneStringPtr(ownerUserID), leaseToken, s.leaseDuration, s.now().UTC())
	if err != nil {
		return ClaimResult{}, fmt.Errorf("media.Service.ClaimForGeneration: %w", err)
	}
	res.Asset = CloneMediaAsset(res.Asset)
	res.LeaseExpiresAt = cloneTimePtr(res.LeaseExpiresAt)
	return res, nil
}

// CompleteGeneration commits verified asset output for an active generation lease.
func (s *Service) CompleteGeneration(ctx context.Context, input CompleteGenerationInput) (MediaAsset, error) {
	if s == nil || s.repo == nil {
		return MediaAsset{}, errors.New("media.Service.CompleteGeneration: service is not initialized")
	}

	v := validator.New()
	addDocIDValidation(v, input.StyleVersion, input.ConceptKey)
	trimmedToken := strings.TrimSpace(input.LeaseToken)
	v.Check(trimmedToken != "" && trimmedToken == input.LeaseToken, "lease_token", "must be a trimmed non-empty token")
	if !v.Valid() {
		return MediaAsset{}, &ValidationError{Fields: v.Errors}
	}

	asset, err := s.repo.CompleteGeneration(ctx, input, s.now().UTC())
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.Service.CompleteGeneration: %w", err)
	}
	return CloneMediaAsset(asset), nil
}

// FailGeneration releases an active generation lease and records a diagnostic failure reason.
func (s *Service) FailGeneration(ctx context.Context, input FailGenerationInput) (MediaAsset, error) {
	if s == nil || s.repo == nil {
		return MediaAsset{}, errors.New("media.Service.FailGeneration: service is not initialized")
	}

	v := validator.New()
	addDocIDValidation(v, input.StyleVersion, input.ConceptKey)
	trimmedToken := strings.TrimSpace(input.LeaseToken)
	v.Check(trimmedToken != "" && trimmedToken == input.LeaseToken, "lease_token", "must be a trimmed non-empty token")
	if !v.Valid() {
		return MediaAsset{}, &ValidationError{Fields: v.Errors}
	}

	asset, err := s.repo.FailGeneration(ctx, input, s.now().UTC())
	if err != nil {
		return MediaAsset{}, fmt.Errorf("media.Service.FailGeneration: %w", err)
	}
	return CloneMediaAsset(asset), nil
}

// SyncCuratedAssets validates all curated manifest entries up front and idempotently syncs each entry.
func (s *Service) SyncCuratedAssets(ctx context.Context, entries []ManifestEntry) (SyncSummary, error) {
	if s == nil || s.repo == nil {
		return SyncSummary{}, errors.New("media.Service.SyncCuratedAssets: service is not initialized")
	}

	v := validator.New()
	validateManifestEntries(v, entries)
	if !v.Valid() {
		return SyncSummary{}, &ValidationError{Fields: v.Errors}
	}

	var summary SyncSummary
	for _, entry := range entries {
		outcome, err := s.repo.SyncCuratedAsset(ctx, entry, s.now().UTC())
		if err != nil {
			return SyncSummary{}, fmt.Errorf("media.Service.SyncCuratedAssets: %w", err)
		}
		summary.Total++
		switch outcome {
		case SyncOutcomeCreated:
			summary.Created++
		case SyncOutcomeUpdated:
			summary.Updated++
		case SyncOutcomeUnchanged:
			summary.Unchanged++
		case SyncOutcomeSkippedRejected:
			summary.SkippedRejected++
		default:
			return SyncSummary{}, fmt.Errorf("media.Service.SyncCuratedAssets: unexpected sync outcome %q", outcome)
		}
	}
	return summary, nil
}

// ListByStatus returns media assets for styleVersion and status ordered by UpdatedAt DESC, up to limit.
func (s *Service) ListByStatus(ctx context.Context, styleVersion string, status Status, limit int) ([]MediaAsset, error) {
	if s == nil || s.repo == nil {
		return nil, errors.New("media.Service.ListByStatus: service is not initialized")
	}

	v := validator.New()
	v.Check(visualasset.ValidStyleVersion(styleVersion), "style_version", "must be a lowercase style version")
	v.Check(status.Valid(), "status", "must be ready, generating, failed, or rejected")
	v.Check(limit >= 0 && limit <= MaxListLimit, "limit", fmt.Sprintf("must be between 0 and %d", MaxListLimit))
	if !v.Valid() {
		return nil, &ValidationError{Fields: v.Errors}
	}

	if limit == 0 {
		limit = DefaultListLimit
	}

	assets, err := s.repo.ListByStatus(ctx, styleVersion, status, limit)
	if err != nil {
		return nil, fmt.Errorf("media.Service.ListByStatus: %w", err)
	}
	if len(assets) == 0 {
		return []MediaAsset{}, nil
	}

	out := make([]MediaAsset, len(assets))
	for i, asset := range assets {
		out[i] = CloneMediaAsset(asset)
	}
	return out, nil
}

func addDocIDValidation(v *validator.Validator, styleVersion, conceptKey string) {
	if _, err := DocID(styleVersion, conceptKey); err != nil {
		var valErr *ValidationError
		if errors.As(err, &valErr) {
			for field, msg := range valErr.Fields {
				v.AddError(field, msg)
			}
			return
		}
		v.AddError("concept_key", err.Error())
	}
}

func normalizeAliasesPreserveOrder(raw []string) []string {
	if len(raw) == 0 {
		return []string{}
	}
	out := make([]string, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))
	for _, alias := range raw {
		normalized := NormalizeAlias(alias)
		if normalized == "" {
			continue
		}
		if _, dup := seen[normalized]; dup {
			continue
		}
		seen[normalized] = struct{}{}
		out = append(out, normalized)
	}
	return out
}

func cloneConceptRequest(req ConceptRequest) ConceptRequest {
	out := req
	if req.Aliases != nil {
		out.Aliases = slices.Clone(req.Aliases)
	} else {
		out.Aliases = []string{}
	}
	return out
}

func pickBestAliasCandidate(requestConceptKey string, candidates []MediaAsset) MediaAsset {
	targetPOS := ConceptPOS(requestConceptKey)
	best := candidates[0]
	for _, cand := range candidates[1:] {
		if isBetterAliasCandidate(cand, best, targetPOS) {
			best = cand
		}
	}
	return best
}

func isBetterAliasCandidate(cand, best MediaAsset, targetPOS string) bool {
	candPOSMatch := targetPOS != "" && ConceptPOS(cand.ConceptKey) == targetPOS
	bestPOSMatch := targetPOS != "" && ConceptPOS(best.ConceptKey) == targetPOS
	if candPOSMatch != bestPOSMatch {
		return candPOSMatch
	}
	if cand.UsageCount != best.UsageCount {
		return cand.UsageCount > best.UsageCount
	}
	return cand.ConceptKey < best.ConceptKey
}
