// Package media manages shared visual media concept records, aliases, curated manifest sync, and generation leases.
package media

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/visualasset"
)

const (
	// SchemaVersion is the current persisted media asset document schema version.
	SchemaVersion = "1.0"
	// MaxDocIDBytes is the maximum byte length allowed for a canonical Firestore document ID.
	MaxDocIDBytes = 256
	// MaxAliases is the maximum number of normalized aliases stored on a MediaAsset.
	MaxAliases = 50
	// MaxTags is the maximum number of normalized tags stored on a MediaAsset.
	MaxTags = 50
	// MaxTermRunes is the maximum Unicode rune length allowed for each alias or tag.
	MaxTermRunes = 80
	// MaxLastErrorRunes is the maximum Unicode rune length allowed for persisted diagnostic errors.
	MaxLastErrorRunes = 500
)

var (
	// ErrRecordNotFound is returned when a requested media concept record does not exist.
	ErrRecordNotFound = errors.New("media record not found")
	// ErrLeaseLost is returned when a generation completion or failure attempt presents a stale or mismatched lease token.
	ErrLeaseLost = errors.New("media generation lease lost")
	// ErrValidation is returned when a media asset, manifest, or operation input fails validation.
	ErrValidation = errors.New("media validation failed")
)

// ValidationError is a field-level validation error map that unwraps to ErrValidation.
type ValidationError struct {
	Fields map[string]string
}

// Error returns the canonical validation failure message.
func (e *ValidationError) Error() string {
	return ErrValidation.Error()
}

// Unwrap returns ErrValidation so callers can match with errors.Is.
func (e *ValidationError) Unwrap() error {
	return ErrValidation
}

// Status is the lifecycle state of a MediaAsset generation/curation slot.
type Status string

const (
	StatusReady      Status = "ready"
	StatusGenerating Status = "generating"
	StatusFailed     Status = "failed"
	StatusRejected   Status = "rejected"
)

// Valid reports whether s is a known Status value.
func (s Status) Valid() bool {
	switch s {
	case StatusReady, StatusGenerating, StatusFailed, StatusRejected:
		return true
	default:
		return false
	}
}

// Source identifies how a MediaAsset was produced.
type Source string

const (
	SourceCurated   Source = "curated"
	SourceGenerated Source = "generated"
)

// Valid reports whether s is a known Source value.
func (s Source) Valid() bool {
	switch s {
	case SourceCurated, SourceGenerated:
		return true
	default:
		return false
	}
}

// ClaimOutcome describes the result of claiming a concept generation slot.
type ClaimOutcome string

const (
	ClaimOutcomeClaimed           ClaimOutcome = "claimed"
	ClaimOutcomeReady             ClaimOutcome = "ready"
	ClaimOutcomeAlreadyGenerating ClaimOutcome = "already_generating"
	ClaimOutcomeRejected          ClaimOutcome = "rejected"
)

// Valid reports whether o is a known ClaimOutcome value.
func (o ClaimOutcome) Valid() bool {
	switch o {
	case ClaimOutcomeClaimed, ClaimOutcomeReady, ClaimOutcomeAlreadyGenerating, ClaimOutcomeRejected:
		return true
	default:
		return false
	}
}

// SyncOutcome describes the per-entry result of syncing a curated manifest record.
type SyncOutcome string

const (
	SyncOutcomeCreated         SyncOutcome = "created"
	SyncOutcomeUpdated         SyncOutcome = "updated"
	SyncOutcomeUnchanged       SyncOutcome = "unchanged"
	SyncOutcomeSkippedRejected SyncOutcome = "skipped_rejected"
)

// Valid reports whether o is a known SyncOutcome value.
func (o SyncOutcome) Valid() bool {
	switch o {
	case SyncOutcomeCreated, SyncOutcomeUpdated, SyncOutcomeUnchanged, SyncOutcomeSkippedRejected:
		return true
	default:
		return false
	}
}

// MatchType indicates how a concept request matched a ready MediaAsset.
type MatchType string

const (
	MatchTypeExact MatchType = "exact"
	MatchTypeAlias MatchType = "alias"
)

// Valid reports whether m is a known MatchType value.
func (m MatchType) Valid() bool {
	switch m {
	case MatchTypeExact, MatchTypeAlias:
		return true
	default:
		return false
	}
}

// VisualAsset is the media domain's portable visual illustration projection.
type VisualAsset struct {
	Path         string `json:"path" firestore:"path"`
	ConceptKey   string `json:"concept_key" firestore:"concept_key"`
	Alt          string `json:"alt" firestore:"alt"`
	StyleVersion string `json:"style_version" firestore:"style_version"`
}

// MediaAsset is the canonical shared visual concept document persisted in Firestore.
type MediaAsset struct {
	SchemaVersion    string     `json:"schema_version" firestore:"schema_version"`
	StyleVersion     string     `json:"style_version" firestore:"style_version"`
	ConceptKey       string     `json:"concept_key" firestore:"concept_key"`
	Path             string     `json:"path" firestore:"path"`
	Alt              string     `json:"alt" firestore:"alt"`
	ContentHash      string     `json:"content_hash" firestore:"content_hash"`
	Aliases          []string   `json:"aliases" firestore:"aliases"`
	Tags             []string   `json:"tags" firestore:"tags"`
	Status           Status     `json:"status" firestore:"status"`
	Source           Source     `json:"source" firestore:"source"`
	CreatedByUserID  *string    `json:"created_by_user_id" firestore:"created_by_user_id"`
	UsageCount       int64      `json:"usage_count" firestore:"usage_count"`
	LeaseToken       *string    `json:"lease_token,omitempty" firestore:"lease_token,omitempty"`
	LeaseOwnerUserID *string    `json:"lease_owner_user_id,omitempty" firestore:"lease_owner_user_id,omitempty"`
	LeaseExpiresAt   *time.Time `json:"lease_expires_at,omitempty" firestore:"lease_expires_at,omitempty"`
	LastError        *string    `json:"last_error,omitempty" firestore:"last_error,omitempty"`
	CreatedAt        time.Time  `json:"created_at" firestore:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at" firestore:"updated_at"`
}

// ToVisualAsset projects the portable visual asset fields from a MediaAsset.
func (a MediaAsset) ToVisualAsset() VisualAsset {
	return VisualAsset{
		Path:         a.Path,
		ConceptKey:   a.ConceptKey,
		Alt:          a.Alt,
		StyleVersion: a.StyleVersion,
	}
}

// ClaimResult is the outcome of a ClaimGeneration operation.
type ClaimResult struct {
	Outcome        ClaimOutcome `json:"outcome"`
	Asset          MediaAsset   `json:"asset"`
	LeaseToken     string       `json:"lease_token,omitempty"`
	LeaseExpiresAt *time.Time   `json:"lease_expires_at,omitempty"`
}

// CompleteGenerationInput carries the verified asset output and lease token to mark generation ready.
type CompleteGenerationInput struct {
	StyleVersion string   `json:"style_version"`
	ConceptKey   string   `json:"concept_key"`
	LeaseToken   string   `json:"lease_token"`
	Path         string   `json:"path"`
	Alt          string   `json:"alt"`
	ContentHash  string   `json:"content_hash"`
	Aliases      []string `json:"aliases"`
	Tags         []string `json:"tags"`
}

// FailGenerationInput carries the lease token and diagnostic reason to mark generation failed.
type FailGenerationInput struct {
	StyleVersion string `json:"style_version"`
	ConceptKey   string `json:"concept_key"`
	LeaseToken   string `json:"lease_token"`
	Reason       string `json:"reason"`
}

// SyncSummary aggregates outcomes from syncing a curated manifest into the media store.
type SyncSummary struct {
	Total           int `json:"total"`
	Created         int `json:"created"`
	Updated         int `json:"updated"`
	Unchanged       int `json:"unchanged"`
	SkippedRejected int `json:"skipped_rejected"`
}

// ConceptRequest describes a learner/catalog concept lookup candidate.
type ConceptRequest struct {
	Term         string   `json:"term"`
	PartOfSpeech string   `json:"part_of_speech"`
	ConceptKey   string   `json:"concept_key,omitempty"`
	Aliases      []string `json:"aliases,omitempty"`
}

// ConceptMatch pairs a ConceptRequest with the resolved ready VisualAsset.
type ConceptMatch struct {
	Request    ConceptRequest `json:"request"`
	ConceptKey string         `json:"concept_key"`
	MatchType  MatchType      `json:"match_type"`
	Asset      VisualAsset    `json:"asset"`
}

// ResolveConceptsResult partitions requested concepts into matched visual assets and unmatched requests.
type ResolveConceptsResult struct {
	StyleVersion string           `json:"style_version"`
	Matched      []ConceptMatch   `json:"matched"`
	Unmatched    []ConceptRequest `json:"unmatched"`
}

// DocID builds the canonical deterministic Firestore document ID for a (styleVersion, conceptKey) pair.
func DocID(styleVersion, conceptKey string) (string, error) {
	v := validator.New()
	v.Check(visualasset.ValidStyleVersion(styleVersion), "style_version", "must be a lowercase style version")
	v.Check(visualasset.ValidConceptKey(conceptKey), "concept_key", "must be a pos:concept_slug key")
	if !v.Valid() {
		return "", &ValidationError{Fields: v.Errors}
	}

	id := styleVersion + "__" + strings.ReplaceAll(conceptKey, ":", "-")
	if len(id) > MaxDocIDBytes {
		v.AddError("doc_id", fmt.Sprintf("must not exceed %d bytes", MaxDocIDBytes))
		return "", &ValidationError{Fields: v.Errors}
	}
	return id, nil
}

// CloneMediaAsset returns a deep copy of a with independent slices (always non-nil) and pointers.
func CloneMediaAsset(a MediaAsset) MediaAsset {
	out := a
	if a.Aliases != nil {
		out.Aliases = slices.Clone(a.Aliases)
	} else {
		out.Aliases = []string{}
	}
	if a.Tags != nil {
		out.Tags = slices.Clone(a.Tags)
	} else {
		out.Tags = []string{}
	}
	out.CreatedByUserID = cloneStringPtr(a.CreatedByUserID)
	out.LeaseToken = cloneStringPtr(a.LeaseToken)
	out.LeaseOwnerUserID = cloneStringPtr(a.LeaseOwnerUserID)
	out.LeaseExpiresAt = cloneTimePtr(a.LeaseExpiresAt)
	out.LastError = cloneStringPtr(a.LastError)
	return out
}

// Validate enforces all schema, lease fencing, diagnostic, and normalized term invariants on MediaAsset.
func (a MediaAsset) Validate() error {
	v := validator.New()

	v.Check(a.SchemaVersion == SchemaVersion, "schema_version", fmt.Sprintf("must be %q", SchemaVersion))
	styleValid := visualasset.ValidStyleVersion(a.StyleVersion)
	conceptValid := visualasset.ValidConceptKey(a.ConceptKey)
	v.Check(styleValid, "style_version", "must be a lowercase style version")
	v.Check(conceptValid, "concept_key", "must be a pos:concept_slug key")
	if styleValid && conceptValid {
		if _, err := DocID(a.StyleVersion, a.ConceptKey); err != nil {
			v.AddError("doc_id", fmt.Sprintf("must not exceed %d bytes", MaxDocIDBytes))
		}
	}

	v.Check(a.Status.Valid(), "status", "must be ready, generating, failed, or rejected")
	v.Check(a.Source.Valid(), "source", "must be curated or generated")
	v.Check(a.UsageCount >= 0, "usage_count", "must be non-negative")

	validateOptionalUserID(v, "created_by_user_id", a.CreatedByUserID)
	validateOptionalUserID(v, "lease_owner_user_id", a.LeaseOwnerUserID)

	validateTerms(v, "aliases", a.Aliases, MaxAliases)
	validateTerms(v, "tags", a.Tags, MaxTags)

	if a.Status == StatusReady {
		visualasset.ValidateFields(v, "", a.Path, a.ConceptKey, a.Alt, a.StyleVersion)
		hashValid := visualasset.ValidContentHash(a.ContentHash)
		v.Check(hashValid, "content_hash", "must be an 8-character lowercase hex hash")
		if hashValid && visualasset.ValidPath(a.Path) {
			v.Check(visualasset.MatchesContentHash(a.Path, a.ContentHash), "content_hash", "must match the hash suffix in path")
		}
	} else {
		validatePartialVisualFields(v, a.Path, a.Alt, a.ContentHash, a.StyleVersion, styleValid)
	}

	validateLeaseFields(v, a)
	validateLastError(v, a)

	if !v.Valid() {
		return &ValidationError{Fields: v.Errors}
	}
	return nil
}

func validateOptionalUserID(v *validator.Validator, field string, userID *string) {
	if userID == nil {
		return
	}
	if err := auth.ValidateUserID(*userID); err != nil {
		v.AddError(field, err.Error())
	}
}

func validateTerms(v *validator.Validator, field string, terms []string, maxCount int) {
	v.Check(len(terms) <= maxCount, field, fmt.Sprintf("must contain at most %d items", maxCount))
	seen := make(map[string]struct{}, len(terms))
	for i, term := range terms {
		itemField := fmt.Sprintf("%s[%d]", field, i)
		if term == "" {
			v.AddError(itemField, "must not be empty")
			continue
		}
		if utf8.RuneCountInString(term) > MaxTermRunes {
			v.AddError(itemField, fmt.Sprintf("must be at most %d characters", MaxTermRunes))
			continue
		}
		if NormalizeAlias(term) != term {
			v.AddError(itemField, "must be normalized")
			continue
		}
		if _, dup := seen[term]; dup {
			v.AddError(itemField, "must be unique")
			continue
		}
		seen[term] = struct{}{}
	}
}

func validatePartialVisualFields(v *validator.Validator, path, alt, contentHash, styleVersion string, styleValid bool) {
	pathValid := false
	if path != "" {
		pathValid = visualasset.ValidPath(path)
		v.Check(pathValid, "path", "must be a portable relative WebP path")
		if pathValid && styleValid {
			v.Check(visualasset.MatchesStylePath(path, styleVersion), "path", "must match style_version directory")
		}
	}

	if alt != "" {
		trimmedAlt := strings.TrimSpace(alt)
		v.Check(trimmedAlt != "" && trimmedAlt == alt, "alt", "must be a trimmed non-empty description")
		if trimmedAlt != "" && trimmedAlt == alt {
			v.Check(utf8.RuneCountInString(alt) <= visualasset.AltMaxRunes, "alt", fmt.Sprintf("must be at most %d characters", visualasset.AltMaxRunes))
		}
	}

	if contentHash != "" {
		hashValid := visualasset.ValidContentHash(contentHash)
		v.Check(hashValid, "content_hash", "must be an 8-character lowercase hex hash")
		if hashValid && pathValid {
			v.Check(visualasset.MatchesContentHash(path, contentHash), "content_hash", "must match the hash suffix in path")
		}
	}
}

func validateLeaseFields(v *validator.Validator, a MediaAsset) {
	if a.Status == StatusGenerating {
		tokenValid := a.LeaseToken != nil && strings.TrimSpace(*a.LeaseToken) != "" && strings.TrimSpace(*a.LeaseToken) == *a.LeaseToken
		v.Check(tokenValid, "lease_token", "must be a trimmed non-empty token while generating")
		expiresValid := a.LeaseExpiresAt != nil && !a.LeaseExpiresAt.IsZero()
		v.Check(expiresValid, "lease_expires_at", "must be a non-zero timestamp while generating")
		return
	}

	v.Check(a.LeaseToken == nil, "lease_token", "must be nil unless status is generating")
	v.Check(a.LeaseOwnerUserID == nil, "lease_owner_user_id", "must be nil unless status is generating")
	v.Check(a.LeaseExpiresAt == nil, "lease_expires_at", "must be nil unless status is generating")
}

func validateLastError(v *validator.Validator, a MediaAsset) {
	if a.Status == StatusReady || a.Status == StatusGenerating {
		v.Check(a.LastError == nil, "last_error", "must be nil when status is ready or generating")
		return
	}
	if a.LastError == nil {
		return
	}
	trimmed := strings.TrimSpace(*a.LastError)
	v.Check(trimmed != "" && trimmed == *a.LastError, "last_error", "must be a trimmed non-empty string")
	if trimmed != "" && trimmed == *a.LastError {
		v.Check(utf8.RuneCountInString(*a.LastError) <= MaxLastErrorRunes, "last_error", fmt.Sprintf("must be at most %d characters", MaxLastErrorRunes))
	}
}

func cloneStringPtr(value *string) *string {
	if value == nil {
		return nil
	}
	copied := *value
	return &copied
}

func cloneTimePtr(value *time.Time) *time.Time {
	if value == nil {
		return nil
	}
	copied := *value
	return &copied
}
