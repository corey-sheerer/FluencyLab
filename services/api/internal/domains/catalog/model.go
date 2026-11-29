// Package catalog stores thematic modules and polymorphic learning resources.
package catalog

import (
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"time"
)

const (
	// SchemaVersionV1 is the current persisted document version.
	SchemaVersionV1 = "1.0"

	VisibilityGlobal   = "global"
	VisibilityPersonal = "personal"

	CurationPrivate       = "private"
	CurationPendingReview = "pending_review"
	CurationApproved      = "approved"

	ResourceTypeVocabulary  = "vocabulary"
	ResourceTypeRecipe      = "recipe"
	ResourceTypeSongLyrics  = "song_lyrics"
	ResourceTypeExerciseSet = "exercise_set"

	FrequencyCommon   = "common"
	FrequencyStandard = "standard"
	FrequencyRare     = "rare"
)

var (
	// ErrRecordNotFound is returned when a module or resource id is absent.
	ErrRecordNotFound = errors.New("record not found")

	permissiveIconPattern = regexp.MustCompile(`^(lucide|tabler|fluent-emoji-flat|noto|phosphor):[a-z0-9-]+$`)
	slugPattern           = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	catalogIDPattern      = regexp.MustCompile(`^[A-Z]+-[0-9A-F]{16}$`)
	languagePattern       = regexp.MustCompile(`^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$`)
	contextTagPattern     = regexp.MustCompile(`^[a-z]+(?:_[a-z]+)*$`)
)

// ValidationError is a field map produced by domain validation.
type ValidationError struct {
	Fields map[string]string
}

func (e *ValidationError) Error() string {
	return "catalog validation failed"
}

// Module is a thematic container stored separately from learning resources.
// It points at resources. It does not copy their items.
type Module struct {
	SchemaVersion  string        `json:"schema_version" firestore:"schema_version"`
	ID             string        `json:"id" firestore:"id"`
	Slug           string        `json:"slug" firestore:"slug"`
	Language       string        `json:"language" firestore:"language"`
	Visibility     string        `json:"visibility" firestore:"visibility"`
	OwnerUserID    *string       `json:"owner_user_id" firestore:"owner_user_id"`
	CurationStatus string        `json:"curation_status" firestore:"curation_status"`
	CEFRLevel      *string       `json:"cefr_level" firestore:"cefr_level"`
	Title          string        `json:"title" firestore:"title"`
	Description    string        `json:"description" firestore:"description"`
	VisualIcon     string        `json:"visual_icon" firestore:"visual_icon"`
	Resources      []ResourceRef `json:"resources" firestore:"resources"`
	UpdatedAt      time.Time     `json:"updated_at" firestore:"updated_at"`
}

// ResourceRef is an ordered pointer from a module to a learning resource.
type ResourceRef struct {
	ID           string `json:"id" firestore:"id"`
	ResourceType string `json:"resource_type" firestore:"resource_type"`
	Title        string `json:"title" firestore:"title"`
}

// Resource is the shared envelope for every learning resource.
// Create, read, update, and delete all use this document.
// Items is the only section whose element shape depends on resource_type.
type Resource struct {
	SchemaVersion  string          `json:"schema_version" firestore:"schema_version"`
	ID             string          `json:"id" firestore:"id"`
	Language       string          `json:"language" firestore:"language"`
	ResourceType   string          `json:"resource_type" firestore:"resource_type"`
	Visibility     string          `json:"visibility" firestore:"visibility"`
	OwnerUserID    *string         `json:"owner_user_id" firestore:"owner_user_id"`
	CurationStatus string          `json:"curation_status" firestore:"curation_status"`
	CEFRLevel      *string         `json:"cefr_level" firestore:"cefr_level"`
	Title          string          `json:"title" firestore:"title"`
	VisualIcon     string          `json:"visual_icon" firestore:"visual_icon"`
	Items          json.RawMessage `json:"items" firestore:"-"`
	UpdatedAt      time.Time       `json:"updated_at" firestore:"updated_at"`
}

// MarshalJSON always writes the shared envelope, including null owner and level
// and an items array.
func (r Resource) MarshalJSON() ([]byte, error) {
	items := r.Items
	if len(items) == 0 || string(items) == "null" {
		items = []byte("[]")
	}
	body := struct {
		SchemaVersion  string          `json:"schema_version"`
		ID             string          `json:"id"`
		Language       string          `json:"language"`
		ResourceType   string          `json:"resource_type"`
		Visibility     string          `json:"visibility"`
		OwnerUserID    *string         `json:"owner_user_id"`
		CurationStatus string          `json:"curation_status"`
		CEFRLevel      *string         `json:"cefr_level"`
		Title          string          `json:"title"`
		VisualIcon     string          `json:"visual_icon"`
		Items          json.RawMessage `json:"items"`
		UpdatedAt      time.Time       `json:"updated_at"`
	}{
		SchemaVersion:  r.SchemaVersion,
		ID:             r.ID,
		Language:       r.Language,
		ResourceType:   r.ResourceType,
		Visibility:     r.Visibility,
		OwnerUserID:    r.OwnerUserID,
		CurationStatus: r.CurationStatus,
		CEFRLevel:      r.CEFRLevel,
		Title:          r.Title,
		VisualIcon:     r.VisualIcon,
		Items:          items,
		UpdatedAt:      r.UpdatedAt,
	}
	return json.Marshal(body)
}

// VocabularyItem is one headword and the senses taught with it.
type VocabularyItem struct {
	LexemeID     string            `json:"lexeme_id"`
	Term         string            `json:"term"`
	PartOfSpeech string            `json:"part_of_speech"`
	Senses       []VocabularySense `json:"senses"`
}

// VocabularySense is one meaning of a vocabulary item.
type VocabularySense struct {
	SenseID      string        `json:"sense_id"`
	ContextTag   string        `json:"context_tag"`
	Translation  string        `json:"translation"`
	Definition   string        `json:"definition"`
	Frequency    string        `json:"frequency"`
	VisualIcon   string        `json:"visual_icon"`
	SeedExamples []SeedExample `json:"seed_examples"`
}

// SeedExample is a ready-to-study sentence pair stored with a sense.
type SeedExample struct {
	Target  string `json:"target"`
	English string `json:"english"`
}

// Validate checks module invariants. Personal modules require an owner.
func (m Module) Validate() error {
	fields := map[string]string{}
	check(fields, m.SchemaVersion == SchemaVersionV1, "schema_version", `must be "1.0"`)
	check(fields, catalogIDPattern.MatchString(m.ID), "id", "must match PREFIX-XXXXXXXXXXXXXXXX")
	check(fields, slugPattern.MatchString(m.Slug), "slug", "must be a lowercase slug")
	check(fields, languagePattern.MatchString(m.Language), "language", "must be a BCP-47 language code")
	check(fields, m.Visibility == VisibilityGlobal || m.Visibility == VisibilityPersonal, "visibility", "must be global or personal")
	ownerMissing := m.OwnerUserID == nil || *m.OwnerUserID == ""
	check(fields, m.Visibility != VisibilityPersonal || !ownerMissing, "owner_user_id", "must be provided for personal modules")
	check(fields, validCuration(m.CurationStatus), "curation_status", "must be private, pending_review, or approved")
	check(fields, m.CEFRLevel == nil || validCEFR(*m.CEFRLevel), "cefr_level", "must be A1, A2, B1, B2, C1, or C2")
	check(fields, m.Title != "", "title", "must be provided")
	check(fields, m.Description != "", "description", "must be provided")
	check(fields, permissiveIconPattern.MatchString(m.VisualIcon), "visual_icon", "must be a permissive Iconify slug")
	check(fields, !m.UpdatedAt.IsZero(), "updated_at", "must be provided")
	if m.Resources == nil {
		check(fields, false, "resources", "must be provided")
	}
	for i, ref := range m.Resources {
		prefix := indexed("resources", i)
		check(fields, catalogIDPattern.MatchString(ref.ID), prefix+".id", "must match PREFIX-XXXXXXXXXXXXXXXX")
		check(fields, validResourceType(ref.ResourceType), prefix+".resource_type", "must be a known resource type")
		check(fields, ref.Title != "", prefix+".title", "must be provided")
	}
	return validationResult(fields)
}

// Validate checks the resource envelope and the body selected by resource_type.
func (r Resource) Validate() error {
	fields := map[string]string{}
	check(fields, r.SchemaVersion == SchemaVersionV1, "schema_version", `must be "1.0"`)
	check(fields, catalogIDPattern.MatchString(r.ID), "id", "must match PREFIX-XXXXXXXXXXXXXXXX")
	check(fields, languagePattern.MatchString(r.Language), "language", "must be a BCP-47 language code")
	check(fields, validResourceType(r.ResourceType), "resource_type", "must be a known resource type")
	check(fields, r.Visibility == VisibilityGlobal || r.Visibility == VisibilityPersonal, "visibility", "must be global or personal")
	ownerMissing := r.OwnerUserID == nil || *r.OwnerUserID == ""
	check(fields, r.Visibility != VisibilityPersonal || !ownerMissing, "owner_user_id", "must be provided for personal resources")
	check(fields, validCuration(r.CurationStatus), "curation_status", "must be private, pending_review, or approved")
	check(fields, r.CEFRLevel == nil || validCEFR(*r.CEFRLevel), "cefr_level", "must be A1, A2, B1, B2, C1, or C2")
	check(fields, r.Title != "", "title", "must be provided")
	check(fields, permissiveIconPattern.MatchString(r.VisualIcon), "visual_icon", "must be a permissive Iconify slug")
	check(fields, !r.UpdatedAt.IsZero(), "updated_at", "must be provided")
	if !validResourceType(r.ResourceType) {
		return validationResult(fields)
	}
	if len(r.Items) == 0 {
		check(fields, false, "items", "must be provided")
		return validationResult(fields)
	}
	if r.ResourceType == ResourceTypeVocabulary {
		var items []VocabularyItem
		if decodeJSONValue(fields, "items", r.Items, &items) {
			validateVocabulary(fields, items)
		}
		return validationResult(fields)
	}
	if !jsonArray(r.Items) {
		check(fields, false, "items", "must be a JSON array")
	}
	return validationResult(fields)
}

func jsonArray(raw json.RawMessage) bool {
	var items []json.RawMessage
	return json.Unmarshal(raw, &items) == nil
}

func validateVocabulary(fields map[string]string, items []VocabularyItem) {
	if len(items) == 0 {
		check(fields, false, "items", "must include at least one item")
	}
	for i, item := range items {
		prefix := indexed("items", i)
		check(fields, catalogIDPattern.MatchString(item.LexemeID), prefix+".lexeme_id", "must match PREFIX-XXXXXXXXXXXXXXXX")
		check(fields, item.Term != "", prefix+".term", "must be provided")
		check(fields, validPartOfSpeech(item.PartOfSpeech), prefix+".part_of_speech", "must be noun, verb, adjective, adverb, or other")
		if len(item.Senses) == 0 {
			check(fields, false, prefix+".senses", "must include at least one sense")
		}
		for j, sense := range item.Senses {
			sensePrefix := indexed(prefix+".senses", j)
			check(fields, catalogIDPattern.MatchString(sense.SenseID), sensePrefix+".sense_id", "must match PREFIX-XXXXXXXXXXXXXXXX")
			check(fields, contextTagPattern.MatchString(sense.ContextTag), sensePrefix+".context_tag", "must be a lowercase tag")
			check(fields, sense.Translation != "", sensePrefix+".translation", "must be provided")
			check(fields, sense.Definition != "", sensePrefix+".definition", "must be provided")
			check(fields, validFrequency(sense.Frequency), sensePrefix+".frequency", "must be common, standard, or rare")
			check(fields, permissiveIconPattern.MatchString(sense.VisualIcon), sensePrefix+".visual_icon", "must be a permissive Iconify slug")
			if len(sense.SeedExamples) == 0 {
				check(fields, false, sensePrefix+".seed_examples", "must include at least one example")
			}
			for k, example := range sense.SeedExamples {
				examplePrefix := indexed(sensePrefix+".seed_examples", k)
				check(fields, example.Target != "", examplePrefix+".target", "must be provided")
				check(fields, example.English != "", examplePrefix+".english", "must be provided")
			}
		}
	}
}

func validResourceType(value string) bool {
	switch value {
	case ResourceTypeVocabulary, ResourceTypeRecipe, ResourceTypeSongLyrics, ResourceTypeExerciseSet:
		return true
	default:
		return false
	}
}

func validCuration(value string) bool {
	switch value {
	case CurationPrivate, CurationPendingReview, CurationApproved:
		return true
	default:
		return false
	}
}

func validCEFR(value string) bool {
	switch value {
	case "A1", "A2", "B1", "B2", "C1", "C2":
		return true
	default:
		return false
	}
}

func validPartOfSpeech(value string) bool {
	switch value {
	case "noun", "verb", "adjective", "adverb", "other":
		return true
	default:
		return false
	}
}

func validFrequency(value string) bool {
	switch value {
	case FrequencyCommon, FrequencyStandard, FrequencyRare:
		return true
	default:
		return false
	}
}

func check(fields map[string]string, ok bool, field, message string) {
	if ok {
		return
	}
	if _, exists := fields[field]; exists {
		return
	}
	fields[field] = message
}

func validationResult(fields map[string]string) error {
	if len(fields) == 0 {
		return nil
	}
	return &ValidationError{Fields: fields}
}

func indexed(prefix string, index int) string {
	return prefix + "[" + strconv.Itoa(index) + "]"
}
