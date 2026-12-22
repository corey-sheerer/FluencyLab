package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

const (
	maxResourceTitleRunes     = 120
	defaultResourceLanguage   = "es"
	defaultResourceVisualIcon = IconSlug("lucide:library")
	defaultSenseContextTag    = "general"
	defaultSenseFrequency     = FrequencyStandard
	defaultSenseVisualIcon    = IconSlug("lucide:book-open")
	maxGeneratedIDRetries     = 16
)

var (
	lexemeIDPattern   = regexp.MustCompile(`^LEX-[0-9A-F]{16}$`)
	senseIDPattern    = regexp.MustCompile(`^SENSE-[0-9A-F]{16}$`)
	subtopicIDPattern = regexp.MustCompile(`^SUB-[0-9A-F]{16}$`)
)

// DecodeError is a client JSON syntax, type, or unknown-field error safe to surface as 400 Bad Request.
type DecodeError struct {
	Message string
}

func (e *DecodeError) Error() string {
	return e.Message
}

// CreateResourceInput is a discriminated create-resource payload decoded by resource_type.
type CreateResourceInput interface {
	isCreateResourceInput()
}

// CreateVocabularyResourceRequest is the create payload for a personal vocabulary resource.
type CreateVocabularyResourceRequest struct {
	ResourceType Optional[string]                    `json:"resource_type"`
	Title        Optional[string]                    `json:"title"`
	Language     Optional[string]                    `json:"language"`
	CEFRLevel    Optional[string]                    `json:"cefr_level"`
	VisualIcon   Optional[string]                    `json:"visual_icon"`
	Body         Optional[CreateVocabularyBodyInput] `json:"body"`
}

func (CreateVocabularyResourceRequest) isCreateResourceInput() {}

// CreateVocabularyBodyInput is the vocabulary body input for POST /v1/resources.
type CreateVocabularyBodyInput struct {
	Items     Optional[[]CreateVocabularyItemInput]     `json:"items"`
	Subtopics Optional[[]CreateVocabularySubtopicInput] `json:"subtopics"`
}

// CreateVocabularyItemInput is one lexeme entry in a vocabulary creation request.
type CreateVocabularyItemInput struct {
	LexemeID     Optional[string]                       `json:"lexeme_id"`
	Term         Optional[string]                       `json:"term"`
	PartOfSpeech Optional[string]                       `json:"part_of_speech"`
	Senses       Optional[[]CreateVocabularySenseInput] `json:"senses"`
}

// CreateVocabularySenseInput is one disambiguated sense in a vocabulary creation request.
type CreateVocabularySenseInput struct {
	SenseID      Optional[string]                   `json:"sense_id"`
	ContextTag   Optional[string]                   `json:"context_tag"`
	Translation  Optional[string]                   `json:"translation"`
	Definition   Optional[string]                   `json:"definition"`
	Frequency    Optional[string]                   `json:"frequency"`
	VisualIcon   Optional[string]                   `json:"visual_icon"`
	SeedExamples Optional[[]CreateSeedExampleInput] `json:"seed_examples"`
}

// CreateSeedExampleInput is an optional example sentence pair in a vocabulary creation request.
type CreateSeedExampleInput struct {
	Target  Optional[string] `json:"target"`
	English Optional[string] `json:"english"`
}

// CreateVocabularySubtopicInput is an optional thematic grouping of explicit sense_ids.
type CreateVocabularySubtopicInput struct {
	SubtopicID Optional[string]   `json:"subtopic_id"`
	Title      Optional[string]   `json:"title"`
	SenseIDs   Optional[[]string] `json:"sense_ids"`
}

// WithResourceIDGenerator overrides the prefixed ID generator used by Service when creating resources.
func WithResourceIDGenerator(fn func(prefix string) (string, error)) ServiceOption {
	return func(s *Service) {
		if fn != nil {
			s.resourceIDGen = fn
		}
	}
}

// DecodeCreateResourceRequest peeks resource_type and strictly decodes the discriminated request payload.
func DecodeCreateResourceRequest(raw []byte) (CreateResourceInput, error) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, &DecodeError{Message: "request body must not be empty"}
	}

	var probe map[string]json.RawMessage
	if err := decodeStrict(raw, &probe); err != nil {
		return nil, classifyResourceDecodeError(err)
	}
	if probe == nil {
		return nil, &DecodeError{Message: "request body must be a JSON object"}
	}

	rtRaw, hasRT := probe["resource_type"]
	if !hasRT {
		return nil, &ValidationError{Fields: map[string]string{"resource_type": "is required"}}
	}

	var rtOpt Optional[string]
	if err := decodeStrict(rtRaw, &rtOpt); err != nil {
		return nil, classifyResourceDecodeErrorForField(err, "resource_type")
	}
	if rtOpt.Null {
		return nil, &ValidationError{Fields: map[string]string{"resource_type": "cannot be null"}}
	}
	if rtOpt.Value == "" {
		return nil, &ValidationError{Fields: map[string]string{"resource_type": "must be vocabulary"}}
	}
	if ResourceType(rtOpt.Value) != ResourceTypeVocabulary {
		msg := "must be vocabulary"
		if ResourceType(rtOpt.Value).Valid() {
			msg = "must be vocabulary until this type has a body schema"
		}
		return nil, &ValidationError{Fields: map[string]string{"resource_type": msg}}
	}

	var req CreateVocabularyResourceRequest
	if err := decodeStrict(raw, &req); err != nil {
		return nil, classifyResourceDecodeError(err)
	}
	return req, nil
}

func classifyResourceDecodeError(err error) error {
	return classifyResourceDecodeErrorForField(err, "")
}

func classifyResourceDecodeErrorForField(err error, fallbackField string) error {
	var syntax *json.SyntaxError
	var unmarshalType *json.UnmarshalTypeError

	switch {
	case errors.As(err, &syntax):
		return &DecodeError{Message: "request body contains badly-formed JSON"}
	case errors.As(err, &unmarshalType):
		field := unmarshalType.Field
		if field == "" {
			field = fallbackField
		}
		if field == "" {
			field = unmarshalType.Value
		}
		return &DecodeError{
			Message: fmt.Sprintf("request body contains an invalid value for %s", field),
		}
	case errors.Is(err, io.EOF):
		return &DecodeError{Message: "request body must not be empty"}
	case errors.Is(err, io.ErrUnexpectedEOF):
		return &DecodeError{Message: "request body contains badly-formed JSON"}
	case strings.HasPrefix(err.Error(), "json: unknown field"):
		field := strings.TrimPrefix(err.Error(), "json: unknown field ")
		field = strings.Trim(field, `"`)
		return &DecodeError{
			Message: fmt.Sprintf("request body contains unknown field %s", field),
		}
	case err.Error() == "json must contain a single value":
		return &DecodeError{Message: "request body must only contain a single JSON value"}
	default:
		return &DecodeError{Message: "request body contains badly-formed JSON"}
	}
}

type validatedVocabularyResource struct {
	title      string
	language   string
	cefrLevel  *CEFRLevel
	visualIcon IconSlug
	items      []validatedVocabularyItem
	subtopics  []validatedVocabularySubtopic
	usedLexeme map[string]struct{}
	usedSense  map[string]struct{}
	usedSub    map[string]struct{}
}

type validatedVocabularyItem struct {
	lexemeID     string
	term         string
	partOfSpeech PartOfSpeech
	senses       []validatedVocabularySense
}

type validatedVocabularySense struct {
	senseID      string
	contextTag   string
	translation  string
	definition   string
	frequency    Frequency
	visualIcon   IconSlug
	seedExamples []SeedExample
}

type validatedVocabularySubtopic struct {
	subtopicID string
	title      string
	senseIDs   []string
}

func validateCreateVocabularyRequest(v *validator.Validator, req CreateVocabularyResourceRequest) validatedVocabularyResource {
	parsed := validatedVocabularyResource{
		title:      validateTrimmedRuneField(v, "title", req.Title, true, maxResourceTitleRunes),
		language:   validateLanguageWithDefault(v, req.Language, defaultResourceLanguage),
		cefrLevel:  validateModuleCEFRLevel(v, req.CEFRLevel),
		visualIcon: validateModuleVisualIcon(v, req.VisualIcon, defaultResourceVisualIcon),
		usedLexeme: map[string]struct{}{},
		usedSense:  map[string]struct{}{},
		usedSub:    map[string]struct{}{},
	}

	if !req.Body.Set {
		v.AddError("body", "is required")
		return parsed
	}
	if req.Body.Null {
		v.AddError("body", "cannot be null")
		return parsed
	}

	body := req.Body.Value
	if !body.Items.Set {
		v.AddError("body.items", "is required")
	} else if body.Items.Null {
		v.AddError("body.items", "cannot be null")
	} else if len(body.Items.Value) == 0 {
		v.AddError("body.items", "must include at least one item")
	} else {
		parsed.items = make([]validatedVocabularyItem, 0, len(body.Items.Value))
		for i, item := range body.Items.Value {
			parsed.items = append(parsed.items, validateCreateVocabularyItem(v, indexed("body.items", i), item, parsed.usedLexeme, parsed.usedSense))
		}
	}

	if body.Subtopics.Set {
		if body.Subtopics.Null {
			v.AddError("body.subtopics", "cannot be null")
		} else if len(body.Subtopics.Value) > 0 {
			parsed.subtopics = make([]validatedVocabularySubtopic, 0, len(body.Subtopics.Value))
			for i, sub := range body.Subtopics.Value {
				parsed.subtopics = append(parsed.subtopics, validateCreateVocabularySubtopic(v, indexed("body.subtopics", i), sub, parsed.usedSub, parsed.usedSense))
			}
		}
	}

	return parsed
}

func validateCreateVocabularyItem(
	v *validator.Validator,
	prefix string,
	item CreateVocabularyItemInput,
	usedLexeme map[string]struct{},
	usedSense map[string]struct{},
) validatedVocabularyItem {
	out := validatedVocabularyItem{
		term: validateTrimmedRequiredString(v, prefix+".term", item.Term),
	}

	if item.LexemeID.Set && !item.LexemeID.Null {
		if !lexemeIDPattern.MatchString(item.LexemeID.Value) {
			v.AddError(prefix+".lexeme_id", "must match LEX-XXXXXXXXXXXXXXXX")
		} else {
			if _, dup := usedLexeme[item.LexemeID.Value]; dup {
				v.AddError(prefix+".lexeme_id", "must be unique within body.items")
			} else {
				usedLexeme[item.LexemeID.Value] = struct{}{}
			}
			out.lexemeID = item.LexemeID.Value
		}
	}

	if !item.PartOfSpeech.Set {
		v.AddError(prefix+".part_of_speech", "is required")
	} else if item.PartOfSpeech.Null {
		v.AddError(prefix+".part_of_speech", "cannot be null")
	} else {
		pos := PartOfSpeech(item.PartOfSpeech.Value)
		v.Check(pos.Valid(), prefix+".part_of_speech", "must be noun, verb, adjective, adverb, or other")
		out.partOfSpeech = pos
	}

	if !item.Senses.Set {
		v.AddError(prefix+".senses", "is required")
	} else if item.Senses.Null {
		v.AddError(prefix+".senses", "cannot be null")
	} else if len(item.Senses.Value) == 0 {
		v.AddError(prefix+".senses", "must include at least one sense")
	} else {
		out.senses = make([]validatedVocabularySense, 0, len(item.Senses.Value))
		for j, sense := range item.Senses.Value {
			out.senses = append(out.senses, validateCreateVocabularySense(v, indexed(prefix+".senses", j), sense, usedSense))
		}
	}

	return out
}

func validateCreateVocabularySense(
	v *validator.Validator,
	prefix string,
	sense CreateVocabularySenseInput,
	usedSense map[string]struct{},
) validatedVocabularySense {
	out := validatedVocabularySense{
		translation:  validateTrimmedRequiredString(v, prefix+".translation", sense.Translation),
		definition:   validateTrimmedRequiredString(v, prefix+".definition", sense.Definition),
		contextTag:   defaultSenseContextTag,
		frequency:    defaultSenseFrequency,
		visualIcon:   defaultSenseVisualIcon,
		seedExamples: []SeedExample{},
	}

	if sense.SenseID.Set && !sense.SenseID.Null {
		if !senseIDPattern.MatchString(sense.SenseID.Value) {
			v.AddError(prefix+".sense_id", "must match SENSE-XXXXXXXXXXXXXXXX")
		} else {
			if _, dup := usedSense[sense.SenseID.Value]; dup {
				v.AddError(prefix+".sense_id", "must be unique within body.items")
			} else {
				usedSense[sense.SenseID.Value] = struct{}{}
			}
			out.senseID = sense.SenseID.Value
		}
	}

	if sense.ContextTag.Set && !sense.ContextTag.Null {
		v.Check(contextTagPattern.MatchString(sense.ContextTag.Value), prefix+".context_tag", "must be a lowercase tag")
		out.contextTag = sense.ContextTag.Value
	}

	if sense.Frequency.Set && !sense.Frequency.Null {
		freq := Frequency(sense.Frequency.Value)
		v.Check(freq.Valid(), prefix+".frequency", "must be common, standard, or rare")
		out.frequency = freq
	}

	if sense.VisualIcon.Set && !sense.VisualIcon.Null {
		icon := IconSlug(strings.TrimSpace(sense.VisualIcon.Value))
		v.Check(icon.Valid(), prefix+".visual_icon", "must be a permissive Iconify slug")
		out.visualIcon = icon
	}

	if sense.SeedExamples.Set && !sense.SeedExamples.Null {
		out.seedExamples = make([]SeedExample, 0, len(sense.SeedExamples.Value))
		for k, ex := range sense.SeedExamples.Value {
			exPrefix := indexed(prefix+".seed_examples", k)
			out.seedExamples = append(out.seedExamples, SeedExample{
				Target:  validateTrimmedRequiredString(v, exPrefix+".target", ex.Target),
				English: validateTrimmedRequiredString(v, exPrefix+".english", ex.English),
			})
		}
	}

	return out
}

func validateCreateVocabularySubtopic(
	v *validator.Validator,
	prefix string,
	sub CreateVocabularySubtopicInput,
	usedSub map[string]struct{},
	knownSenses map[string]struct{},
) validatedVocabularySubtopic {
	out := validatedVocabularySubtopic{
		title: validateTrimmedRequiredString(v, prefix+".title", sub.Title),
	}

	if sub.SubtopicID.Set && !sub.SubtopicID.Null {
		if !subtopicIDPattern.MatchString(sub.SubtopicID.Value) {
			v.AddError(prefix+".subtopic_id", "must match SUB-XXXXXXXXXXXXXXXX")
		} else {
			if _, dup := usedSub[sub.SubtopicID.Value]; dup {
				v.AddError(prefix+".subtopic_id", "must be unique within body.subtopics")
			} else {
				usedSub[sub.SubtopicID.Value] = struct{}{}
			}
			out.subtopicID = sub.SubtopicID.Value
		}
	}

	if !sub.SenseIDs.Set {
		v.AddError(prefix+".sense_ids", "is required")
		return out
	}
	if sub.SenseIDs.Null {
		v.AddError(prefix+".sense_ids", "cannot be null")
		return out
	}
	if len(sub.SenseIDs.Value) == 0 {
		v.AddError(prefix+".sense_ids", "must include at least one sense_id")
		return out
	}

	out.senseIDs = make([]string, 0, len(sub.SenseIDs.Value))
	seenInSubtopic := make(map[string]struct{}, len(sub.SenseIDs.Value))
	for j, sid := range sub.SenseIDs.Value {
		sidField := indexed(prefix+".sense_ids", j)
		if !senseIDPattern.MatchString(sid) {
			v.AddError(sidField, "must match SENSE-XXXXXXXXXXXXXXXX")
			continue
		}
		if _, exists := knownSenses[sid]; !exists {
			v.AddError(sidField, "subtopics must reference explicit sense_ids defined on body.items")
			continue
		}
		if _, dup := seenInSubtopic[sid]; dup {
			v.AddError(sidField, "must not duplicate a sense_id in the same subtopic")
			continue
		}
		seenInSubtopic[sid] = struct{}{}
		out.senseIDs = append(out.senseIDs, sid)
	}

	return out
}

func validateLanguageWithDefault(v *validator.Validator, opt Optional[string], fallback string) string {
	if !opt.Set {
		return fallback
	}
	if opt.Null {
		v.AddError("language", "cannot be null")
		return ""
	}
	trimmed := strings.TrimSpace(opt.Value)
	v.Check(ValidLanguage(trimmed), "language", "must be a BCP-47 language code")
	return trimmed
}

func validateTrimmedRequiredString(v *validator.Validator, field string, opt Optional[string]) string {
	if !opt.Set {
		v.AddError(field, "is required")
		return ""
	}
	if opt.Null {
		v.AddError(field, "cannot be null")
		return ""
	}
	trimmed := strings.TrimSpace(opt.Value)
	v.Check(trimmed != "", field, "must be provided")
	return trimmed
}

func buildNormalizedVocabularyBody(parsed validatedVocabularyResource, idGen func(string) (string, error)) (VocabularyBody, error) {
	items := make([]VocabularyItem, 0, len(parsed.items))
	for _, item := range parsed.items {
		lexemeID := item.lexemeID
		if lexemeID == "" {
			var err error
			lexemeID, err = nextUniquePrefixedID("LEX", parsed.usedLexeme, idGen)
			if err != nil {
				return VocabularyBody{}, err
			}
		}

		senses := make([]VocabularySense, 0, len(item.senses))
		for _, sense := range item.senses {
			senseID := sense.senseID
			if senseID == "" {
				var err error
				senseID, err = nextUniquePrefixedID("SENSE", parsed.usedSense, idGen)
				if err != nil {
					return VocabularyBody{}, err
				}
			}
			senses = append(senses, VocabularySense{
				SenseID:      senseID,
				ContextTag:   sense.contextTag,
				Translation:  sense.translation,
				Definition:   sense.definition,
				Frequency:    sense.frequency,
				VisualIcon:   sense.visualIcon,
				SeedExamples: sense.seedExamples,
			})
		}

		items = append(items, VocabularyItem{
			LexemeID:     lexemeID,
			Term:         item.term,
			PartOfSpeech: item.partOfSpeech,
			Senses:       senses,
		})
	}

	var subtopics []VocabularySubtopic
	if len(parsed.subtopics) > 0 {
		subtopics = make([]VocabularySubtopic, 0, len(parsed.subtopics))
		for _, sub := range parsed.subtopics {
			subID := sub.subtopicID
			if subID == "" {
				var err error
				subID, err = nextUniquePrefixedID("SUB", parsed.usedSub, idGen)
				if err != nil {
					return VocabularyBody{}, err
				}
			}
			subtopics = append(subtopics, VocabularySubtopic{
				SubtopicID: subID,
				Title:      sub.title,
				SenseIDs:   sub.senseIDs,
			})
		}
	}

	return VocabularyBody{
		Items:     items,
		Subtopics: subtopics,
	}, nil
}

func nextUniquePrefixedID(prefix string, used map[string]struct{}, idGen func(string) (string, error)) (string, error) {
	for range maxGeneratedIDRetries {
		id, err := idGen(prefix)
		if err != nil {
			return "", err
		}
		if _, exists := used[id]; !exists {
			used[id] = struct{}{}
			return id, nil
		}
	}
	return "", fmt.Errorf("failed to generate unique %s id", prefix)
}
