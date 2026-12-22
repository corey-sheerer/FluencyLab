package catalog

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

const (
	maxModuleTitleRunes       = 80
	maxModuleDescriptionRunes = 280
	maxModuleResourceIDs      = 50
	defaultModuleLanguage     = "es"
	defaultModuleVisualIcon   = IconSlug("lucide:book-open")
)

// Optional tracks whether a JSON field was omitted, explicitly null, or set to a value.
type Optional[T any] struct {
	Set   bool
	Null  bool
	Value T
}

// UnmarshalJSON distinguishes omitted fields from explicit JSON null and concrete values.
func (o *Optional[T]) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	o.Set = true
	var zero T
	if bytes.Equal(trimmed, []byte("null")) {
		o.Null = true
		o.Value = zero
		return nil
	}
	o.Null = false
	var value T
	if err := decodeStrict(trimmed, &value); err != nil {
		o.Value = zero
		return err
	}
	o.Value = value
	return nil
}

// CreateModuleRequest is the validated input payload for creating a personal module.
type CreateModuleRequest struct {
	Title       Optional[string]   `json:"title"`
	Description Optional[string]   `json:"description"`
	Language    Optional[string]   `json:"language"`
	CEFRLevel   Optional[string]   `json:"cefr_level"`
	VisualIcon  Optional[string]   `json:"visual_icon"`
	ResourceIDs Optional[[]string] `json:"resource_ids"`
}

// UpdateModuleRequest is the validated partial-update payload for a personal module.
type UpdateModuleRequest struct {
	Title       Optional[string]   `json:"title"`
	Description Optional[string]   `json:"description"`
	CEFRLevel   Optional[string]   `json:"cefr_level"`
	VisualIcon  Optional[string]   `json:"visual_icon"`
	ResourceIDs Optional[[]string] `json:"resource_ids"`
}

// ServiceOption configures optional dependencies on Service.
type ServiceOption func(*Service)

// WithClock overrides the clock used by Service for timestamps.
func WithClock(now func() time.Time) ServiceOption {
	return func(s *Service) {
		if now != nil {
			s.now = now
		}
	}
}

// WithIDGenerator overrides the ID generator used by Service when creating modules.
func WithIDGenerator(idGen func() (string, error)) ServiceOption {
	return func(s *Service) {
		if idGen != nil {
			s.idGen = idGen
		}
	}
}

func newPrefixedID(prefix string) (string, error) {
	if prefix == "" {
		return "", fmt.Errorf("catalog.newPrefixedID: prefix is required")
	}
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "", fmt.Errorf("catalog.newPrefixedID: %w", err)
	}
	return prefix + "-" + strings.ToUpper(hex.EncodeToString(buf[:])), nil
}

func newModuleID() (string, error) {
	return newPrefixedID("MOD")
}

func validCatalogDocID(id string) bool {
	return id != "" && id != "." && id != ".." && !strings.Contains(id, "/")
}

func slugify(title string) string {
	var b strings.Builder
	b.Grow(len(title))
	prevHyphen := true

	for _, r := range title {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		folded := foldLatinRune(unicode.ToLower(r))
		if folded != "" {
			b.WriteString(folded)
			prevHyphen = false
			continue
		}
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(unicode.ToLower(r))
			prevHyphen = false
			continue
		}
		if !prevHyphen {
			b.WriteByte('-')
			prevHyphen = true
		}
	}

	slug := strings.Trim(b.String(), "-")
	if slug == "" {
		return "module"
	}
	return slug
}

func foldLatinRune(r rune) string {
	switch r {
	case 'á', 'à', 'â', 'ä', 'ã', 'å':
		return "a"
	case 'é', 'è', 'ê', 'ë':
		return "e"
	case 'í', 'ì', 'î', 'ï':
		return "i"
	case 'ó', 'ò', 'ô', 'ö', 'õ', 'ø':
		return "o"
	case 'ú', 'ù', 'û', 'ü':
		return "u"
	case 'ñ', 'ń':
		return "n"
	case 'ç', 'ć', 'č':
		return "c"
	case 'ý', 'ÿ':
		return "y"
	case 'ß':
		return "ss"
	case 'æ':
		return "ae"
	case 'œ':
		return "oe"
	case 'đ':
		return "d"
	case 'ł':
		return "l"
	case 'ř':
		return "r"
	case 'ś', 'š':
		return "s"
	case 'ź', 'ż', 'ž':
		return "z"
	default:
		return ""
	}
}

type validatedCreateModule struct {
	title            string
	description      string
	language         string
	cefrLevel        *CEFRLevel
	visualIcon       IconSlug
	resourceIDsValid bool
}

func validateCreateModuleRequest(v *validator.Validator, req CreateModuleRequest) validatedCreateModule {
	return validatedCreateModule{
		title:            validateTrimmedRuneField(v, "title", req.Title, true, maxModuleTitleRunes),
		description:      validateTrimmedRuneField(v, "description", req.Description, true, maxModuleDescriptionRunes),
		language:         validateModuleLanguage(v, req.Language),
		cefrLevel:        validateModuleCEFRLevel(v, req.CEFRLevel),
		visualIcon:       validateModuleVisualIcon(v, req.VisualIcon, defaultModuleVisualIcon),
		resourceIDsValid: validateModuleResourceIDs(v, req.ResourceIDs),
	}
}

type validatedUpdateModule struct {
	title            string
	description      string
	cefrLevel        *CEFRLevel
	visualIcon       IconSlug
	resourceIDsValid bool
}

func validateUpdateModuleRequest(v *validator.Validator, req UpdateModuleRequest) validatedUpdateModule {
	if !req.Title.Set && !req.Description.Set && !req.CEFRLevel.Set && !req.VisualIcon.Set && !req.ResourceIDs.Set {
		v.AddError("body", "at least one field must be provided")
		return validatedUpdateModule{}
	}
	return validatedUpdateModule{
		title:            validateTrimmedRuneField(v, "title", req.Title, false, maxModuleTitleRunes),
		description:      validateTrimmedRuneField(v, "description", req.Description, false, maxModuleDescriptionRunes),
		cefrLevel:        validateModuleCEFRLevel(v, req.CEFRLevel),
		visualIcon:       validateModuleVisualIcon(v, req.VisualIcon, ""),
		resourceIDsValid: validateModuleResourceIDs(v, req.ResourceIDs),
	}
}

func validateTrimmedRuneField(v *validator.Validator, field string, opt Optional[string], required bool, maxRunes int) string {
	if !opt.Set {
		if required {
			v.AddError(field, "is required")
		}
		return ""
	}
	if opt.Null {
		v.AddError(field, "cannot be null")
		return ""
	}
	trimmed := strings.TrimSpace(opt.Value)
	count := utf8.RuneCountInString(trimmed)
	v.Check(count >= 1 && count <= maxRunes, field, fmt.Sprintf("must be between 1 and %d characters", maxRunes))
	return trimmed
}

func validateModuleLanguage(v *validator.Validator, opt Optional[string]) string {
	if !opt.Set {
		return defaultModuleLanguage
	}
	if opt.Null {
		v.AddError("language", "cannot be null")
		return ""
	}
	trimmed := strings.TrimSpace(opt.Value)
	v.Check(ValidLanguage(trimmed), "language", "must be a BCP-47 language code")
	return trimmed
}

func validateModuleCEFRLevel(v *validator.Validator, opt Optional[string]) *CEFRLevel {
	if !opt.Set || opt.Null {
		return nil
	}
	level := CEFRLevel(strings.TrimSpace(opt.Value))
	v.Check(level.Valid(), "cefr_level", "must be A1, A2, B1, B2, C1, or C2")
	if !level.Valid() {
		return nil
	}
	return &level
}

func validateModuleVisualIcon(v *validator.Validator, opt Optional[string], defaultIcon IconSlug) IconSlug {
	if !opt.Set {
		return defaultIcon
	}
	if opt.Null {
		v.AddError("visual_icon", "cannot be null")
		return ""
	}
	icon := IconSlug(strings.TrimSpace(opt.Value))
	v.Check(icon.Valid(), "visual_icon", "must be a permissive Iconify slug")
	return icon
}

func validateModuleResourceIDs(v *validator.Validator, opt Optional[[]string]) bool {
	if !opt.Set {
		return false
	}
	if opt.Null {
		v.AddError("resource_ids", "cannot be null")
		return false
	}
	allValid := true
	if len(opt.Value) > maxModuleResourceIDs {
		v.AddError("resource_ids", fmt.Sprintf("must contain at most %d items", maxModuleResourceIDs))
		allValid = false
	}
	seen := make(map[string]struct{}, len(opt.Value))
	for i, id := range opt.Value {
		field := indexed("resource_ids", i)
		if !catalogIDPattern.MatchString(id) {
			v.AddError(field, "must match PREFIX-XXXXXXXXXXXXXXXX")
			allValid = false
			continue
		}
		if _, duplicate := seen[id]; duplicate {
			v.AddError(field, "must not duplicate a resource_id")
			allValid = false
			continue
		}
		seen[id] = struct{}{}
	}
	return allValid
}
