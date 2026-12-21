package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

func TestOptionalUnmarshalJSON(t *testing.T) {
	t.Parallel()

	type payload struct {
		Title       Optional[string]   `json:"title"`
		CEFRLevel   Optional[string]   `json:"cefr_level"`
		ResourceIDs Optional[[]string] `json:"resource_ids"`
	}

	t.Run("omitted null and value", func(t *testing.T) {
		t.Parallel()
		raw := []byte(`{"cefr_level": null , "resource_ids":["VOCAB-1111111111111111"]}`)
		var got payload
		dec := json.NewDecoder(bytes.NewReader(raw))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&got); err != nil {
			t.Fatalf("Decode() error = %v", err)
		}
		if got.Title.Set || got.Title.Null || got.Title.Value != "" {
			t.Fatalf("Title = %#v, want unset", got.Title)
		}
		if !got.CEFRLevel.Set || !got.CEFRLevel.Null || got.CEFRLevel.Value != "" {
			t.Fatalf("CEFRLevel = %#v, want set+null", got.CEFRLevel)
		}
		if !got.ResourceIDs.Set || got.ResourceIDs.Null || len(got.ResourceIDs.Value) != 1 || got.ResourceIDs.Value[0] != "VOCAB-1111111111111111" {
			t.Fatalf("ResourceIDs = %#v", got.ResourceIDs)
		}
	})

	t.Run("invalid json type returns UnmarshalTypeError", func(t *testing.T) {
		t.Parallel()
		var got payload
		dec := json.NewDecoder(bytes.NewReader([]byte(`{"title": 123}`)))
		dec.DisallowUnknownFields()
		err := dec.Decode(&got)
		var typeErr *json.UnmarshalTypeError
		if !errors.As(err, &typeErr) {
			t.Fatalf("Decode() error = %v, want *json.UnmarshalTypeError", err)
		}
	})

	t.Run("unknown field rejected", func(t *testing.T) {
		t.Parallel()
		var got payload
		dec := json.NewDecoder(bytes.NewReader([]byte(`{"slug": "hack"}`)))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&got); err == nil {
			t.Fatal("expected unknown field error")
		}
	})
}

func TestSlugify(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name  string
		input string
		want  string
	}{
		{
			name:  "spanish punctuation and diacritics",
			input: "Comida de Oaxaca — ¡Qué rico!",
			want:  "comida-de-oaxaca-que-rico",
		},
		{
			name:  "tilde and acute",
			input: "Ñandú y café",
			want:  "nandu-y-cafe",
		},
		{
			name:  "punctuation only fallback",
			input: "!!!",
			want:  "module",
		},
		{
			name:  "empty fallback",
			input: "   ",
			want:  "module",
		},
		{
			name:  "leading trailing hyphens collapsed",
			input: "  ---Hola   Mundo---  ",
			want:  "hola-mundo",
		},
		{
			name:  "nfd combining accent",
			input: "Cafe\u0301 con leche",
			want:  "cafe-con-leche",
		},
		{
			name:  "extended latin ligatures and letters",
			input: "Straße Æther Œuvre Đorđe Łódź",
			want:  "strasse-aether-oeuvre-dorde-lodz",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			got := slugify(tt.input)
			if got != tt.want {
				t.Fatalf("slugify(%q) = %q, want %q", tt.input, got, tt.want)
			}
			if !slugPattern.MatchString(got) {
				t.Fatalf("slugify(%q) = %q does not match slugPattern", tt.input, got)
			}
		})
	}
}

func TestNewModuleID(t *testing.T) {
	t.Parallel()

	seen := make(map[string]struct{}, 32)
	for range 32 {
		id, err := newModuleID()
		if err != nil {
			t.Fatalf("newModuleID() error = %v", err)
		}
		if !strings.HasPrefix(id, "MOD-") || !catalogIDPattern.MatchString(id) {
			t.Fatalf("newModuleID() = %q, want MOD-<16 uppercase hex>", id)
		}
		if _, dup := seen[id]; dup {
			t.Fatalf("duplicate module ID generated: %q", id)
		}
		seen[id] = struct{}{}
	}
}

func TestValidateCreateModuleRequest(t *testing.T) {
	t.Parallel()

	t.Run("defaults and multibyte rune limits pass", func(t *testing.T) {
		t.Parallel()
		req := CreateModuleRequest{
			Title:       Optional[string]{Set: true, Value: " " + strings.Repeat("á", 80) + " "},
			Description: Optional[string]{Set: true, Value: strings.Repeat("😀", 280)},
		}
		v := validator.New()
		parsed := validateCreateModuleRequest(v, req)
		if !v.Valid() {
			t.Fatalf("unexpected validation errors: %#v", v.Errors)
		}
		if parsed.language != "es" {
			t.Fatalf("default language = %q, want es", parsed.language)
		}
		if parsed.visualIcon != IconSlug("lucide:book-open") {
			t.Fatalf("default visualIcon = %q, want lucide:book-open", parsed.visualIcon)
		}
		if parsed.cefrLevel != nil {
			t.Fatalf("cefrLevel = %v, want nil", parsed.cefrLevel)
		}
	})

	t.Run("collects all field errors including nulls and resource limits", func(t *testing.T) {
		t.Parallel()
		tooMany := make([]string, 51)
		for i := range tooMany {
			tooMany[i] = "VOCAB-0000000000000000"
		}
		req := CreateModuleRequest{
			Title:       Optional[string]{Set: true, Null: true},
			Description: Optional[string]{Set: true, Value: strings.Repeat("ñ", 281)},
			Language:    Optional[string]{Set: true, Null: true},
			CEFRLevel:   Optional[string]{Set: true, Value: ""},
			VisualIcon:  Optional[string]{Set: true, Value: "custom:icon"},
			ResourceIDs: Optional[[]string]{Set: true, Value: tooMany},
		}
		v := validator.New()
		validateCreateModuleRequest(v, req)
		for _, field := range []string{"title", "description", "language", "cefr_level", "visual_icon", "resource_ids", "resource_ids[1]"} {
			if v.Errors[field] == "" {
				t.Fatalf("missing expected error for %q; got %#v", field, v.Errors)
			}
		}
	})

	t.Run("missing required fields and invalid resource id format", func(t *testing.T) {
		t.Parallel()
		req := CreateModuleRequest{
			ResourceIDs: Optional[[]string]{Set: true, Value: []string{"bad-id"}},
		}
		v := validator.New()
		validateCreateModuleRequest(v, req)
		if v.Errors["title"] != "is required" {
			t.Fatalf("title error = %q", v.Errors["title"])
		}
		if v.Errors["description"] != "is required" {
			t.Fatalf("description error = %q", v.Errors["description"])
		}
		if v.Errors["resource_ids[0]"] == "" {
			t.Fatalf("expected resource_ids[0] error, got %#v", v.Errors)
		}
	})
}

func TestValidateUpdateModuleRequest(t *testing.T) {
	t.Parallel()

	t.Run("empty body rejected", func(t *testing.T) {
		t.Parallel()
		v := validator.New()
		validateUpdateModuleRequest(v, UpdateModuleRequest{})
		if v.Errors["body"] == "" {
			t.Fatalf("expected body error, got %#v", v.Errors)
		}
	})

	t.Run("null cefr_level allowed while other null fields rejected", func(t *testing.T) {
		t.Parallel()
		req := UpdateModuleRequest{
			Title:       Optional[string]{Set: true, Null: true},
			Description: Optional[string]{Set: true, Null: true},
			CEFRLevel:   Optional[string]{Set: true, Null: true},
			VisualIcon:  Optional[string]{Set: true, Null: true},
			ResourceIDs: Optional[[]string]{Set: true, Null: true},
		}
		v := validator.New()
		parsed := validateUpdateModuleRequest(v, req)
		if parsed.cefrLevel != nil {
			t.Fatalf("cefrLevel = %v, want nil", parsed.cefrLevel)
		}
		if _, hasCEFR := v.Errors["cefr_level"]; hasCEFR {
			t.Fatalf("unexpected cefr_level error: %#v", v.Errors)
		}
		for _, field := range []string{"title", "description", "visual_icon", "resource_ids"} {
			if v.Errors[field] != "cannot be null" {
				t.Fatalf("field %q error = %q, want cannot be null", field, v.Errors[field])
			}
		}
	})
}
