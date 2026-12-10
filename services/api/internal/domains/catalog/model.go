// Package catalog stores thematic modules and polymorphic learning resources.
package catalog

import (
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

const (
	// SchemaVersionV1 is the current persisted document version.
	SchemaVersionV1 = "1.0"
)

// Visibility is who may read a module or resource.
type Visibility string

const (
	VisibilityGlobal   Visibility = "global"
	VisibilityPersonal Visibility = "personal"
)

// Valid reports whether the visibility is a known value.
func (v Visibility) Valid() bool {
	switch v {
	case VisibilityGlobal, VisibilityPersonal:
		return true
	default:
		return false
	}
}

// CurationStatus is the review state of a module or resource.
type CurationStatus string

const (
	CurationPrivate       CurationStatus = "private"
	CurationPendingReview CurationStatus = "pending_review"
	CurationApproved      CurationStatus = "approved"
)

// Valid reports whether the curation status is a known value.
func (c CurationStatus) Valid() bool {
	switch c {
	case CurationPrivate, CurationPendingReview, CurationApproved:
		return true
	default:
		return false
	}
}

// ResourceType names a learning-resource body.
// Vocabulary is the only type with a validated body. The other names are reserved
// so a module can point at them before that body schema exists.
type ResourceType string

const (
	ResourceTypeVocabulary  ResourceType = "vocabulary"
	ResourceTypeSong        ResourceType = "song"
	ResourceTypeRecipe      ResourceType = "recipe"
	ResourceTypeStory       ResourceType = "story"
	ResourceTypeLesson      ResourceType = "lesson"
	ResourceTypeExerciseSet ResourceType = "exercise_set"
)

// Valid reports whether the resource type is a known name.
func (t ResourceType) Valid() bool {
	switch t {
	case ResourceTypeVocabulary, ResourceTypeSong, ResourceTypeRecipe, ResourceTypeStory, ResourceTypeLesson, ResourceTypeExerciseSet:
		return true
	default:
		return false
	}
}

// CEFRLevel is an optional proficiency band.
type CEFRLevel string

// Valid reports whether the level is a CEFR band.
func (c CEFRLevel) Valid() bool {
	switch c {
	case "A1", "A2", "B1", "B2", "C1", "C2":
		return true
	default:
		return false
	}
}

// IconSlug is a permissive Iconify identifier.
type IconSlug string

// Valid reports whether the slug uses an allowed icon collection.
func (s IconSlug) Valid() bool {
	return permissiveIconPattern.MatchString(string(s))
}

// PartOfSpeech is the grammatical class of a vocabulary lexeme.
type PartOfSpeech string

const (
	PartNoun      PartOfSpeech = "noun"
	PartVerb      PartOfSpeech = "verb"
	PartAdjective PartOfSpeech = "adjective"
	PartAdverb    PartOfSpeech = "adverb"
	PartOther     PartOfSpeech = "other"
)

// Valid reports whether the part of speech is a known class.
func (p PartOfSpeech) Valid() bool {
	switch p {
	case PartNoun, PartVerb, PartAdjective, PartAdverb, PartOther:
		return true
	default:
		return false
	}
}

// Frequency is how common a vocabulary sense is.
type Frequency string

const (
	FrequencyCommon   Frequency = "common"
	FrequencyStandard Frequency = "standard"
	FrequencyRare     Frequency = "rare"
)

// Valid reports whether the frequency is a known tier.
func (f Frequency) Valid() bool {
	switch f {
	case FrequencyCommon, FrequencyStandard, FrequencyRare:
		return true
	default:
		return false
	}
}

var (
	// ErrRecordNotFound is returned when a module or resource id is absent.
	ErrRecordNotFound = errors.New("record not found")

	permissiveIconPattern = regexp.MustCompile(`^(lucide|tabler|fluent-emoji-flat|noto|phosphor):[a-z0-9-]+$`)
	slugPattern           = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	catalogIDPattern      = regexp.MustCompile(`^[A-Z]+-[0-9A-F]{16}$`)
	languagePattern       = regexp.MustCompile(`^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$`)
	contextTagPattern     = regexp.MustCompile(`^[a-z]+(?:_[a-z]+)*$`)
)

// ValidLanguage reports whether code is a catalog BCP-47 language tag.
func ValidLanguage(code string) bool {
	return languagePattern.MatchString(code)
}

// ValidationError is a field map produced by domain validation.
type ValidationError struct {
	Fields map[string]string
}

func (e *ValidationError) Error() string {
	return "catalog validation failed"
}

// Envelope is the metadata shared by modules and learning resources.
type Envelope struct {
	SchemaVersion  string         `json:"schema_version" firestore:"schema_version"`
	ID             string         `json:"id" firestore:"id"`
	Language       string         `json:"language" firestore:"language"`
	Visibility     Visibility     `json:"visibility" firestore:"visibility"`
	OwnerUserID    *string        `json:"owner_user_id" firestore:"owner_user_id"`
	CurationStatus CurationStatus `json:"curation_status" firestore:"curation_status"`
	CEFRLevel      *CEFRLevel     `json:"cefr_level" firestore:"cefr_level"`
	Title          string         `json:"title" firestore:"title"`
	VisualIcon     IconSlug       `json:"visual_icon" firestore:"visual_icon"`
	UpdatedAt      time.Time      `json:"updated_at" firestore:"updated_at"`
}

func (e Envelope) validate(v *validator.Validator, ownerMessage string) {
	v.Check(e.SchemaVersion == SchemaVersionV1, "schema_version", `must be "1.0"`)
	v.Check(catalogIDPattern.MatchString(e.ID), "id", "must match PREFIX-XXXXXXXXXXXXXXXX")
	v.Check(languagePattern.MatchString(e.Language), "language", "must be a BCP-47 language code")
	v.Check(e.Visibility.Valid(), "visibility", "must be global or personal")
	ownerMissing := e.OwnerUserID == nil || *e.OwnerUserID == ""
	v.Check(e.Visibility != VisibilityPersonal || !ownerMissing, "owner_user_id", ownerMessage)
	v.Check(e.CurationStatus.Valid(), "curation_status", "must be private, pending_review, or approved")
	v.Check(e.CEFRLevel == nil || e.CEFRLevel.Valid(), "cefr_level", "must be A1, A2, B1, B2, C1, or C2")
	v.Check(e.Title != "", "title", "must be provided")
	v.Check(e.VisualIcon.Valid(), "visual_icon", "must be a permissive Iconify slug")
	v.Check(!e.UpdatedAt.IsZero(), "updated_at", "must be provided")
}

// Module is a thematic container stored separately from learning resources.
// It points at resources. It does not copy their bodies.
type Module struct {
	Envelope
	Slug        string        `json:"slug" firestore:"slug"`
	Description string        `json:"description" firestore:"description"`
	Resources   []ResourceRef `json:"resources" firestore:"resources"`
}

// ResourceRef is an ordered pointer from a module to a learning resource.
type ResourceRef struct {
	ID           string       `json:"id" firestore:"id"`
	ResourceType ResourceType `json:"resource_type" firestore:"resource_type"`
	Title        string       `json:"title" firestore:"title"`
}

// Resource is the shared envelope for every learning resource.
// Body is the only section whose shape depends on resource_type.
type Resource struct {
	Envelope
	ResourceType ResourceType    `json:"resource_type" firestore:"resource_type"`
	Body         json.RawMessage `json:"body" firestore:"-"`
}

// MarshalJSON writes the shared envelope and a JSON object body.
func (r Resource) MarshalJSON() ([]byte, error) {
	body := r.Body
	if len(body) == 0 || string(body) == "null" {
		body = []byte("{}")
	}
	type envelope Envelope
	payload := struct {
		envelope
		ResourceType ResourceType    `json:"resource_type"`
		Body         json.RawMessage `json:"body"`
	}{
		envelope:     envelope(r.Envelope),
		ResourceType: r.ResourceType,
		Body:         body,
	}
	return json.Marshal(payload)
}

// VocabularyBody is the typed content of a vocabulary resource.
type VocabularyBody struct {
	Items []VocabularyItem `json:"items"`
}

// VocabularyItem is one headword and the senses taught with it.
type VocabularyItem struct {
	LexemeID     string            `json:"lexeme_id"`
	Term         string            `json:"term"`
	PartOfSpeech PartOfSpeech      `json:"part_of_speech"`
	Senses       []VocabularySense `json:"senses"`
}

// VocabularySense is one meaning of a vocabulary item.
type VocabularySense struct {
	SenseID      string        `json:"sense_id"`
	ContextTag   string        `json:"context_tag"`
	Translation  string        `json:"translation"`
	Definition   string        `json:"definition"`
	Frequency    Frequency     `json:"frequency"`
	VisualIcon   IconSlug      `json:"visual_icon"`
	SeedExamples []SeedExample `json:"seed_examples"`
}

// SeedExample is a ready-to-study sentence pair stored with a sense.
type SeedExample struct {
	Target  string `json:"target"`
	English string `json:"english"`
}

// Validate checks module invariants. Personal modules require an owner.
func (m Module) Validate() error {
	v := validator.New()
	m.validate(v, "must be provided for personal modules")
	v.Check(slugPattern.MatchString(m.Slug), "slug", "must be a lowercase slug")
	v.Check(m.Description != "", "description", "must be provided")
	if m.Resources == nil {
		v.Check(false, "resources", "must be provided")
	}
	for i, ref := range m.Resources {
		prefix := indexed("resources", i)
		v.Check(catalogIDPattern.MatchString(ref.ID), prefix+".id", "must match PREFIX-XXXXXXXXXXXXXXXX")
		v.Check(ref.ResourceType.Valid(), prefix+".resource_type", "must be a known resource type")
		v.Check(ref.Title != "", prefix+".title", "must be provided")
	}
	return validationResult(v)
}

// Validate checks the resource envelope and the body selected by resource_type.
func (r Resource) Validate() error {
	v := validator.New()
	r.validate(v, "must be provided for personal resources")
	v.Check(r.ResourceType.Valid(), "resource_type", "must be a known resource type")
	if !r.ResourceType.Valid() {
		return validationResult(v)
	}
	if r.ResourceType != ResourceTypeVocabulary {
		v.Check(false, "resource_type", "must be vocabulary until this type has a body schema")
		return validationResult(v)
	}
	if len(r.Body) == 0 || string(r.Body) == "null" {
		v.Check(false, "body", "must be provided")
		return validationResult(v)
	}
	var body VocabularyBody
	if decodeJSONValue(v, "body", r.Body, &body) {
		validateVocabulary(v, body.Items)
	}
	return validationResult(v)
}

func validateVocabulary(v *validator.Validator, items []VocabularyItem) {
	v.Check(len(items) > 0, "body.items", "must include at least one item")
	for i, item := range items {
		prefix := indexed("body.items", i)
		v.Check(catalogIDPattern.MatchString(item.LexemeID), prefix+".lexeme_id", "must match PREFIX-XXXXXXXXXXXXXXXX")
		v.Check(item.Term != "", prefix+".term", "must be provided")
		v.Check(item.PartOfSpeech.Valid(), prefix+".part_of_speech", "must be noun, verb, adjective, adverb, or other")
		v.Check(len(item.Senses) > 0, prefix+".senses", "must include at least one sense")
		for j, sense := range item.Senses {
			sensePrefix := indexed(prefix+".senses", j)
			v.Check(catalogIDPattern.MatchString(sense.SenseID), sensePrefix+".sense_id", "must match PREFIX-XXXXXXXXXXXXXXXX")
			v.Check(contextTagPattern.MatchString(sense.ContextTag), sensePrefix+".context_tag", "must be a lowercase tag")
			v.Check(sense.Translation != "", sensePrefix+".translation", "must be provided")
			v.Check(sense.Definition != "", sensePrefix+".definition", "must be provided")
			v.Check(sense.Frequency.Valid(), sensePrefix+".frequency", "must be common, standard, or rare")
			v.Check(sense.VisualIcon.Valid(), sensePrefix+".visual_icon", "must be a permissive Iconify slug")
			v.Check(len(sense.SeedExamples) > 0, sensePrefix+".seed_examples", "must include at least one example")
			for k, example := range sense.SeedExamples {
				examplePrefix := indexed(sensePrefix+".seed_examples", k)
				v.Check(example.Target != "", examplePrefix+".target", "must be provided")
				v.Check(example.English != "", examplePrefix+".english", "must be provided")
			}
		}
	}
}

func validationResult(v *validator.Validator) error {
	if v.Valid() {
		return nil
	}
	return &ValidationError{Fields: v.Errors}
}

func indexed(prefix string, index int) string {
	return prefix + "[" + strconv.Itoa(index) + "]"
}
