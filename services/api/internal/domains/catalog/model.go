// Package catalog stores thematic modules and polymorphic learning resources.
package catalog

import (
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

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
	// ErrUnauthorized is returned when an unauthenticated caller requests protected catalog data.
	ErrUnauthorized = errors.New("unauthorized")
	// ErrForbidden is returned when a caller attempts to modify a catalog record they cannot mutate.
	ErrForbidden = errors.New("forbidden")
	// ErrConflict is returned when creating a catalog record with an ID that already exists.
	ErrConflict = errors.New("record already exists")

	permissiveIconPattern  = regexp.MustCompile(`^(lucide|tabler|fluent-emoji-flat|noto|phosphor):[a-z0-9-]+$`)
	slugPattern            = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	catalogIDPattern       = regexp.MustCompile(`^[A-Z]+-[0-9A-F]{16}$`)
	languagePattern        = regexp.MustCompile(`^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$`)
	contextTagPattern      = regexp.MustCompile(`^[a-z]+(?:_[a-z]+)*$`)
	visualAssetPathPattern = regexp.MustCompile(`^senses/[a-z0-9-]+/[a-z0-9-]+-[0-9a-f]{8}\.webp$`)
	conceptKeyPattern      = regexp.MustCompile(`^(noun|verb|adjective|adverb|other):[a-z0-9]+(?:_[a-z0-9]+)*$`)
	styleVersionPattern    = regexp.MustCompile(`^[a-z0-9-]+$`)
)

const visualAssetAltMaxRunes = 140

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

// MarshalJSON writes the shared envelope and ensures resources never serializes as null.
func (m Module) MarshalJSON() ([]byte, error) {
	resources := m.Resources
	if resources == nil {
		resources = []ResourceRef{}
	}
	type envelope Envelope
	payload := struct {
		envelope
		Slug        string        `json:"slug"`
		Description string        `json:"description"`
		Resources   []ResourceRef `json:"resources"`
	}{
		envelope:    envelope(m.Envelope),
		Slug:        m.Slug,
		Description: m.Description,
		Resources:   resources,
	}
	return json.Marshal(payload)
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
	Items     []VocabularyItem     `json:"items"`
	Subtopics []VocabularySubtopic `json:"subtopics,omitempty" firestore:"subtopics,omitempty"`
}

// VocabularySubtopic groups vocabulary senses under a thematic label.
type VocabularySubtopic struct {
	SubtopicID string   `json:"subtopic_id" firestore:"subtopic_id"`
	Title      string   `json:"title" firestore:"title"`
	SenseIDs   []string `json:"sense_ids" firestore:"sense_ids"`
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
	VisualAsset  *VisualAsset  `json:"visual_asset,omitempty" firestore:"visual_asset,omitempty"`
	SeedExamples []SeedExample `json:"seed_examples"`
}

// VisualAsset is a portable illustration for one sense.
// Path is a relative WebP location, never a cloud URL.
type VisualAsset struct {
	Path         string `json:"path" firestore:"path"`
	ConceptKey   string `json:"concept_key" firestore:"concept_key"`
	Alt          string `json:"alt" firestore:"alt"`
	StyleVersion string `json:"style_version" firestore:"style_version"`
}

// Validate checks the portable path, concept key, English alt text, and style version.
func (a VisualAsset) Validate() error {
	v := validator.New()
	a.validate(v, "")
	return validationResult(v)
}

func (a VisualAsset) validate(v *validator.Validator, prefix string) {
	v.Check(validVisualAssetPath(a.Path), fieldName(prefix, "path"), "must be a portable relative WebP path")
	v.Check(conceptKeyPattern.MatchString(a.ConceptKey), fieldName(prefix, "concept_key"), "must be a pos:concept_slug key")
	trimmedAlt := strings.TrimSpace(a.Alt)
	v.Check(trimmedAlt != "" && trimmedAlt == a.Alt, fieldName(prefix, "alt"), "must be a trimmed non-empty description")
	if trimmedAlt != "" && trimmedAlt == a.Alt {
		v.Check(utf8.RuneCountInString(a.Alt) <= visualAssetAltMaxRunes, fieldName(prefix, "alt"), "must be at most 140 characters")
	}
	v.Check(styleVersionPattern.MatchString(a.StyleVersion), fieldName(prefix, "style_version"), "must be a lowercase style version")
	if styleVersionPattern.MatchString(a.StyleVersion) && visualAssetPathPattern.MatchString(a.Path) {
		v.Check(strings.HasPrefix(a.Path, "senses/"+a.StyleVersion+"/"), fieldName(prefix, "style_version"), "must match the style directory in path")
	}
}

func validVisualAssetPath(path string) bool {
	if path == "" || strings.HasPrefix(path, "/") || strings.Contains(path, "..") || strings.Contains(path, `\`) || strings.Contains(path, "://") {
		return false
	}
	return visualAssetPathPattern.MatchString(path)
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
		validateVocabulary(v, body)
	}
	return validationResult(v)
}

func validateVocabulary(v *validator.Validator, body VocabularyBody) {
	items := body.Items
	v.Check(len(items) > 0, "body.items", "must include at least one item")
	seenLexemes := make(map[string]struct{}, len(items))
	knownSenses := make(map[string]struct{}, len(items))
	for i, item := range items {
		prefix := indexed("body.items", i)
		lexemeValid := catalogIDPattern.MatchString(item.LexemeID)
		v.Check(lexemeValid, prefix+".lexeme_id", "must match PREFIX-XXXXXXXXXXXXXXXX")
		if lexemeValid {
			_, duplicate := seenLexemes[item.LexemeID]
			v.Check(!duplicate, prefix+".lexeme_id", "must be unique within body.items")
			seenLexemes[item.LexemeID] = struct{}{}
		}
		v.Check(item.Term != "", prefix+".term", "must be provided")
		v.Check(item.PartOfSpeech.Valid(), prefix+".part_of_speech", "must be noun, verb, adjective, adverb, or other")
		v.Check(len(item.Senses) > 0, prefix+".senses", "must include at least one sense")
		for j, sense := range item.Senses {
			sensePrefix := indexed(prefix+".senses", j)
			sense.validate(v, sensePrefix)
			if catalogIDPattern.MatchString(sense.SenseID) {
				_, duplicate := knownSenses[sense.SenseID]
				v.Check(!duplicate, sensePrefix+".sense_id", "must be unique within body.items")
				knownSenses[sense.SenseID] = struct{}{}
			}
		}
	}
	validateSubtopics(v, body.Subtopics, knownSenses)
}

func validateSubtopics(v *validator.Validator, subtopics []VocabularySubtopic, knownSenses map[string]struct{}) {
	seenSubtopics := make(map[string]struct{}, len(subtopics))
	for i, subtopic := range subtopics {
		prefix := indexed("body.subtopics", i)
		idValid := catalogIDPattern.MatchString(subtopic.SubtopicID)
		v.Check(idValid, prefix+".subtopic_id", "must match PREFIX-XXXXXXXXXXXXXXXX")
		if idValid {
			_, duplicate := seenSubtopics[subtopic.SubtopicID]
			v.Check(!duplicate, prefix+".subtopic_id", "must be unique within body.subtopics")
			seenSubtopics[subtopic.SubtopicID] = struct{}{}
		}
		trimmedTitle := strings.TrimSpace(subtopic.Title)
		v.Check(trimmedTitle != "" && trimmedTitle == subtopic.Title, prefix+".title", "must be a trimmed non-empty title")
		v.Check(len(subtopic.SenseIDs) > 0, prefix+".sense_ids", "must include at least one sense_id")
		seenSenses := make(map[string]struct{}, len(subtopic.SenseIDs))
		for j, senseID := range subtopic.SenseIDs {
			senseField := indexed(prefix+".sense_ids", j)
			if !catalogIDPattern.MatchString(senseID) {
				v.Check(false, senseField, "must match PREFIX-XXXXXXXXXXXXXXXX")
				continue
			}
			_, exists := knownSenses[senseID]
			v.Check(exists, senseField, "must reference a sense_id in body.items")
			_, duplicate := seenSenses[senseID]
			v.Check(!duplicate, senseField, "must not duplicate a sense_id in the same subtopic")
			seenSenses[senseID] = struct{}{}
		}
	}
}

// Validate checks one sense.
func (s VocabularySense) Validate() error {
	v := validator.New()
	s.validate(v, "")
	return validationResult(v)
}

func (s VocabularySense) validate(v *validator.Validator, prefix string) {
	v.Check(catalogIDPattern.MatchString(s.SenseID), fieldName(prefix, "sense_id"), "must match PREFIX-XXXXXXXXXXXXXXXX")
	v.Check(contextTagPattern.MatchString(s.ContextTag), fieldName(prefix, "context_tag"), "must be a lowercase tag")
	v.Check(s.Translation != "", fieldName(prefix, "translation"), "must be provided")
	v.Check(s.Definition != "", fieldName(prefix, "definition"), "must be provided")
	v.Check(s.Frequency.Valid(), fieldName(prefix, "frequency"), "must be common, standard, or rare")
	v.Check(s.VisualIcon.Valid(), fieldName(prefix, "visual_icon"), "must be a permissive Iconify slug")
	if s.VisualAsset != nil {
		s.VisualAsset.validate(v, fieldName(prefix, "visual_asset"))
	}
	for k, example := range s.SeedExamples {
		examplePrefix := indexed(fieldName(prefix, "seed_examples"), k)
		trimmedTarget := strings.TrimSpace(example.Target)
		v.Check(trimmedTarget != "" && trimmedTarget == example.Target, examplePrefix+".target", "must be a trimmed non-empty sentence")
		trimmedEnglish := strings.TrimSpace(example.English)
		v.Check(trimmedEnglish != "" && trimmedEnglish == example.English, examplePrefix+".english", "must be a trimmed non-empty sentence")
	}
}

func fieldName(prefix, name string) string {
	if prefix == "" {
		return name
	}
	return prefix + "." + name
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
