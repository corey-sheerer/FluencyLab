package media

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

type claimInput struct {
	StyleVersion  string
	ConceptKey    string
	OwnerUserID   *string
	LeaseToken    string
	LeaseDuration time.Duration
}

func applyClaim(existing *MediaAsset, input claimInput, now time.Time) (*MediaAsset, ClaimResult, bool, error) {
	now = now.UTC()

	v := validator.New()
	if _, err := DocID(input.StyleVersion, input.ConceptKey); err != nil {
		var valErr *ValidationError
		if errors.As(err, &valErr) {
			for field, msg := range valErr.Fields {
				v.AddError(field, msg)
			}
		} else {
			v.AddError("concept_key", err.Error())
		}
	}
	validateOptionalUserID(v, "owner_user_id", input.OwnerUserID)
	trimmedToken := strings.TrimSpace(input.LeaseToken)
	v.Check(trimmedToken != "" && trimmedToken == input.LeaseToken, "lease_token", "must be a trimmed non-empty token")
	v.Check(input.LeaseDuration > 0, "lease_duration", "must be positive")
	if !v.Valid() {
		return nil, ClaimResult{}, false, &ValidationError{Fields: v.Errors}
	}

	expiresAt := now.Add(input.LeaseDuration)

	if existing == nil {
		asset := MediaAsset{
			SchemaVersion:    SchemaVersion,
			StyleVersion:     input.StyleVersion,
			ConceptKey:       input.ConceptKey,
			Aliases:          []string{},
			Tags:             []string{},
			Status:           StatusGenerating,
			Source:           SourceGenerated,
			CreatedByUserID:  cloneStringPtr(input.OwnerUserID),
			UsageCount:       0,
			LeaseToken:       cloneStringPtr(&input.LeaseToken),
			LeaseOwnerUserID: cloneStringPtr(input.OwnerUserID),
			LeaseExpiresAt:   &expiresAt,
			CreatedAt:        now,
			UpdatedAt:        now,
		}
		if err := asset.Validate(); err != nil {
			return nil, ClaimResult{}, false, err
		}
		return &asset, ClaimResult{
			Outcome:        ClaimOutcomeClaimed,
			Asset:          CloneMediaAsset(asset),
			LeaseToken:     input.LeaseToken,
			LeaseExpiresAt: cloneTimePtr(&expiresAt),
		}, true, nil
	}

	switch existing.Status {
	case StatusReady:
		cloned := CloneMediaAsset(*existing)
		return &cloned, ClaimResult{
			Outcome: ClaimOutcomeReady,
			Asset:   CloneMediaAsset(cloned),
		}, false, nil

	case StatusRejected:
		cloned := CloneMediaAsset(*existing)
		return &cloned, ClaimResult{
			Outcome: ClaimOutcomeRejected,
			Asset:   CloneMediaAsset(cloned),
		}, false, nil

	case StatusGenerating:
		if existing.LeaseExpiresAt != nil && existing.LeaseExpiresAt.After(now) {
			cloned := CloneMediaAsset(*existing)
			cloned.LeaseToken = nil
			return &cloned, ClaimResult{
				Outcome:        ClaimOutcomeAlreadyGenerating,
				Asset:          CloneMediaAsset(cloned),
				LeaseExpiresAt: cloneTimePtr(cloned.LeaseExpiresAt),
			}, false, nil
		}
		return reclaimSlot(existing, input, expiresAt, now)

	case StatusFailed:
		return reclaimSlot(existing, input, expiresAt, now)

	default:
		v := validator.New()
		v.AddError("status", fmt.Sprintf("unsupported status %q", existing.Status))
		return nil, ClaimResult{}, false, &ValidationError{Fields: v.Errors}
	}
}

func reclaimSlot(existing *MediaAsset, input claimInput, expiresAt, now time.Time) (*MediaAsset, ClaimResult, bool, error) {
	next := CloneMediaAsset(*existing)
	next.Status = StatusGenerating
	next.LeaseToken = cloneStringPtr(&input.LeaseToken)
	next.LeaseOwnerUserID = cloneStringPtr(input.OwnerUserID)
	next.LeaseExpiresAt = &expiresAt
	next.LastError = nil
	next.UpdatedAt = now
	if err := next.Validate(); err != nil {
		return nil, ClaimResult{}, false, err
	}
	return &next, ClaimResult{
		Outcome:        ClaimOutcomeClaimed,
		Asset:          CloneMediaAsset(next),
		LeaseToken:     input.LeaseToken,
		LeaseExpiresAt: cloneTimePtr(&expiresAt),
	}, true, nil
}

func applyComplete(existing *MediaAsset, input CompleteGenerationInput, now time.Time) (MediaAsset, error) {
	now = now.UTC()

	if existing == nil {
		return MediaAsset{}, ErrRecordNotFound
	}
	if existing.Status != StatusGenerating || existing.LeaseToken == nil || input.LeaseToken == "" || *existing.LeaseToken != input.LeaseToken {
		return MediaAsset{}, ErrLeaseLost
	}

	next := CloneMediaAsset(*existing)
	next.Path = input.Path
	next.Alt = input.Alt
	next.ContentHash = input.ContentHash
	next.Aliases = MergeTerms(existing.Aliases, input.Aliases)
	next.Tags = MergeTerms(existing.Tags, input.Tags)
	next.Status = StatusReady
	next.LeaseToken = nil
	next.LeaseOwnerUserID = nil
	next.LeaseExpiresAt = nil
	next.LastError = nil
	next.UpdatedAt = now

	if err := next.Validate(); err != nil {
		return MediaAsset{}, err
	}
	return next, nil
}

func applyFail(existing *MediaAsset, input FailGenerationInput, now time.Time) (MediaAsset, error) {
	now = now.UTC()

	if existing == nil {
		return MediaAsset{}, ErrRecordNotFound
	}
	if existing.Status != StatusGenerating || existing.LeaseToken == nil || input.LeaseToken == "" || *existing.LeaseToken != input.LeaseToken {
		return MediaAsset{}, ErrLeaseLost
	}

	next := CloneMediaAsset(*existing)
	next.Status = StatusFailed
	if reason := strings.TrimSpace(TruncateRunes(input.Reason, MaxLastErrorRunes)); reason != "" {
		next.LastError = &reason
	} else {
		next.LastError = nil
	}
	next.LeaseToken = nil
	next.LeaseOwnerUserID = nil
	next.LeaseExpiresAt = nil
	next.UpdatedAt = now

	if err := next.Validate(); err != nil {
		return MediaAsset{}, err
	}
	return next, nil
}

func applyCuratedSync(existing *MediaAsset, entry ManifestEntry, now time.Time) (*MediaAsset, SyncOutcome, bool, error) {
	now = now.UTC()

	v := validator.New()
	validateManifestEntry(v, "", entry)
	if !v.Valid() {
		return nil, "", false, &ValidationError{Fields: v.Errors}
	}

	if existing == nil {
		asset := MediaAsset{
			SchemaVersion:   SchemaVersion,
			StyleVersion:    entry.StyleVersion,
			ConceptKey:      entry.ConceptKey,
			Path:            entry.Path,
			Alt:             entry.Alt,
			ContentHash:     entry.ContentHash,
			Aliases:         []string{},
			Tags:            []string{},
			Status:          StatusReady,
			Source:          SourceCurated,
			CreatedByUserID: nil,
			UsageCount:      1,
			CreatedAt:       now,
			UpdatedAt:       now,
		}
		if err := asset.Validate(); err != nil {
			return nil, "", false, err
		}
		return &asset, SyncOutcomeCreated, true, nil
	}

	if existing.Status == StatusRejected {
		cloned := CloneMediaAsset(*existing)
		return &cloned, SyncOutcomeSkippedRejected, false, nil
	}

	if existing.SchemaVersion == SchemaVersion &&
		existing.Status == StatusReady &&
		existing.Path == entry.Path &&
		existing.Alt == entry.Alt &&
		existing.ContentHash == entry.ContentHash &&
		existing.Source == SourceCurated &&
		existing.CreatedByUserID == nil &&
		existing.LeaseToken == nil &&
		existing.LeaseOwnerUserID == nil &&
		existing.LeaseExpiresAt == nil &&
		existing.LastError == nil {
		cloned := CloneMediaAsset(*existing)
		return &cloned, SyncOutcomeUnchanged, false, nil
	}

	next := CloneMediaAsset(*existing)
	next.SchemaVersion = SchemaVersion
	next.StyleVersion = entry.StyleVersion
	next.ConceptKey = entry.ConceptKey
	next.Path = entry.Path
	next.Alt = entry.Alt
	next.ContentHash = entry.ContentHash
	next.Aliases = NormalizeAliases(existing.Aliases)
	next.Tags = NormalizeAliases(existing.Tags)
	next.Status = StatusReady
	next.Source = SourceCurated
	next.CreatedByUserID = nil
	next.LeaseToken = nil
	next.LeaseOwnerUserID = nil
	next.LeaseExpiresAt = nil
	next.LastError = nil
	next.UpdatedAt = now

	if err := next.Validate(); err != nil {
		return nil, "", false, err
	}
	return &next, SyncOutcomeUpdated, true, nil
}
