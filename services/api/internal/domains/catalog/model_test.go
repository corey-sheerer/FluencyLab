package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestVisualAssetValidate(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	if err := asset.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}

	sense := sampleSense()
	sense.VisualAsset = &asset
	if err := sense.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}

	resource := withVisualAsset(t, sampleResource(), &asset)
	if err := resource.Validate(); err != nil {
		t.Fatalf("resource Validate() error = %v", err)
	}
}

func TestVisualAssetRejectsUnsafePaths(t *testing.T) {
	t.Parallel()

	cases := []string{
		"../senses/editorial-v1/noun-fork-9c41e8a2.webp",
		"senses/../editorial-v1/noun-fork-9c41e8a2.webp",
		"/senses/editorial-v1/noun-fork-9c41e8a2.webp",
		"https://storage.googleapis.com/bucket/senses/editorial-v1/noun-fork-9c41e8a2.webp",
		`senses\editorial-v1\noun-fork-9c41e8a2.webp`,
		"senses/editorial-v1/noun-fork-9c41e8a2.png",
	}
	for _, path := range cases {
		t.Run(path, func(t *testing.T) {
			t.Parallel()
			asset := sampleVisualAsset()
			asset.Path = path
			assertField(t, asset.Validate(), "path")

			resource := withVisualAsset(t, sampleResource(), &asset)
			err := resource.Validate()
			assertField(t, err, "body.items[0].senses[0].visual_asset.path")
		})
	}
}

func TestVisualAssetRejectsInvalidConceptKeyAndAlt(t *testing.T) {
	t.Parallel()

	invalidKey := sampleVisualAsset()
	invalidKey.ConceptKey = "food:fork"
	assertField(t, invalidKey.Validate(), "concept_key")

	missingAlt := sampleVisualAsset()
	missingAlt.Alt = "  "
	assertField(t, missingAlt.Validate(), "alt")

	longAlt := sampleVisualAsset()
	longAlt.Alt = strings.Repeat("a", 141)
	assertField(t, longAlt.Validate(), "alt")

	mismatchedStyle := sampleVisualAsset()
	mismatchedStyle.Path = "senses/editorial-v2/noun-fork-9c41e8a2.webp"
	mismatchedStyle.StyleVersion = "editorial-v1"
	assertField(t, mismatchedStyle.Validate(), "style_version")

	cognate := sampleVisualAsset()
	cognate.ConceptKey = "noun:chocolate"
	cognate.Alt = "A bar of chocolate"
	if err := cognate.Validate(); err != nil {
		t.Fatalf("cognate alt error = %v", err)
	}
	homograph := sampleVisualAsset()
	homograph.ConceptKey = "noun:bread"
	homograph.Alt = "A loaf of bread in a baking pan"
	if err := homograph.Validate(); err != nil {
		t.Fatalf("homograph alt error = %v", err)
	}
}

func TestVisualAssetJSONOmitempty(t *testing.T) {
	t.Parallel()

	encoded, err := json.Marshal(sampleSense())
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(encoded, []byte(`"visual_asset"`)) {
		t.Fatalf("nil visual asset was serialized: %s", encoded)
	}

	asset := sampleVisualAsset()
	sense := sampleSense()
	sense.VisualAsset = &asset
	encoded, err = json.Marshal(sense)
	if err != nil {
		t.Fatal(err)
	}
	var decoded VocabularySense
	if err := json.Unmarshal(encoded, &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.VisualAsset == nil || *decoded.VisualAsset != asset {
		t.Fatalf("decoded = %#v", decoded.VisualAsset)
	}

	field, ok := reflect.TypeOf(VocabularySense{}).FieldByName("VisualAsset")
	if !ok {
		t.Fatal("missing VisualAsset field")
	}
	if field.Tag.Get("json") != "visual_asset,omitempty" || field.Tag.Get("firestore") != "visual_asset,omitempty" {
		t.Fatalf("tags = %s", field.Tag)
	}
}

func TestAbsentVisualAssetStaysValid(t *testing.T) {
	t.Parallel()

	if err := sampleSense().Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}
	var decoded VocabularySense
	payload := []byte(`{
		"sense_id": "SENSE-7E12D4F910B8C3E5",
		"context_tag": "food_prep",
		"translation": "to chop / to mince",
		"definition": "To cut food into very small pieces.",
		"frequency": "common",
		"visual_icon": "fluent-emoji-flat:kitchen-knife",
		"seed_examples": [{"target": "Pica la cebolla.", "english": "Chop the onion."}]
	}`)
	if err := json.Unmarshal(payload, &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.VisualAsset != nil {
		t.Fatalf("visual asset = %#v", decoded.VisualAsset)
	}
	if err := decoded.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}
}

func TestVocabularySubtopicsValidate(t *testing.T) {
	t.Parallel()

	subtopics := []VocabularySubtopic{
		{
			SubtopicID: "SUB-1111222233334444",
			Title:      "Cooking & Prep",
			SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5"},
		},
		{
			SubtopicID: "SUB-5555666677778888",
			Title:      "Knife Skills",
			SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5"},
		},
	}
	resource := withSubtopics(t, sampleResource(), subtopics)
	if err := resource.Validate(); err != nil {
		t.Fatalf("Validate() error = %v", err)
	}
}

func TestVocabularySubtopicsRejectInvalidFields(t *testing.T) {
	t.Parallel()

	badID := withSubtopics(t, sampleResource(), []VocabularySubtopic{{
		SubtopicID: "bad-id",
		Title:      "Food",
		SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5"},
	}})
	assertField(t, badID.Validate(), "body.subtopics[0].subtopic_id")

	duplicateSubtopicID := withSubtopics(t, sampleResource(), []VocabularySubtopic{
		{
			SubtopicID: "SUB-1111222233334444",
			Title:      "Food",
			SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5"},
		},
		{
			SubtopicID: "SUB-1111222233334444",
			Title:      "Kitchenware",
			SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5"},
		},
	})
	assertField(t, duplicateSubtopicID.Validate(), "body.subtopics[1].subtopic_id")

	blankTitle := withSubtopics(t, sampleResource(), []VocabularySubtopic{{
		SubtopicID: "SUB-1111222233334444",
		Title:      "  ",
		SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5"},
	}})
	assertField(t, blankTitle.Validate(), "body.subtopics[0].title")

	emptySenses := withSubtopics(t, sampleResource(), []VocabularySubtopic{{
		SubtopicID: "SUB-1111222233334444",
		Title:      "Food",
		SenseIDs:   []string{},
	}})
	assertField(t, emptySenses.Validate(), "body.subtopics[0].sense_ids")

	danglingSense := withSubtopics(t, sampleResource(), []VocabularySubtopic{{
		SubtopicID: "SUB-1111222233334444",
		Title:      "Food",
		SenseIDs:   []string{"SENSE-0000000000000000"},
	}})
	assertField(t, danglingSense.Validate(), "body.subtopics[0].sense_ids[0]")

	duplicateSense := withSubtopics(t, sampleResource(), []VocabularySubtopic{{
		SubtopicID: "SUB-1111222233334444",
		Title:      "Food",
		SenseIDs:   []string{"SENSE-7E12D4F910B8C3E5", "SENSE-7E12D4F910B8C3E5"},
	}})
	assertField(t, duplicateSense.Validate(), "body.subtopics[0].sense_ids[1]")
}

func TestVocabularySubtopicsOmitempty(t *testing.T) {
	t.Parallel()

	encoded, err := json.Marshal(VocabularyBody{
		Items: []VocabularyItem{{
			LexemeID:     "LEX-4B81C902F3A188D0",
			Term:         "picar",
			PartOfSpeech: PartVerb,
			Senses:       []VocabularySense{sampleSense()},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(encoded, []byte(`"subtopics"`)) {
		t.Fatalf("empty subtopics was serialized: %s", encoded)
	}
}

func TestVocabularyEmptySeedExamplesAndDuplicateIDs(t *testing.T) {
	t.Parallel()

	t.Run("empty seed_examples is allowed", func(t *testing.T) {
		t.Parallel()

		sense := sampleSense()
		sense.SeedExamples = []SeedExample{}
		if err := sense.Validate(); err != nil {
			t.Fatalf("sense.Validate() with empty seed_examples error = %v", err)
		}

		res := sampleResource()
		var body VocabularyBody
		if err := json.Unmarshal(res.Body, &body); err != nil {
			t.Fatal(err)
		}
		body.Items[0].Senses[0].SeedExamples = []SeedExample{}
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		res.Body = encoded
		if err := res.Validate(); err != nil {
			t.Fatalf("res.Validate() with empty seed_examples error = %v", err)
		}
	})

	t.Run("seed_examples require trimmed non-empty target and english", func(t *testing.T) {
		t.Parallel()

		for _, tc := range []struct {
			name    string
			example SeedExample
			field   string
		}{
			{name: "blank target", example: SeedExample{Target: "   ", English: "Hello"}, field: "seed_examples[0].target"},
			{name: "untrimmed target", example: SeedExample{Target: " Hola ", English: "Hello"}, field: "seed_examples[0].target"},
			{name: "blank english", example: SeedExample{Target: "Hola", English: "\t"}, field: "seed_examples[0].english"},
			{name: "untrimmed english", example: SeedExample{Target: "Hola", English: " Hello "}, field: "seed_examples[0].english"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				t.Parallel()
				sense := sampleSense()
				sense.SeedExamples = []SeedExample{tc.example}
				assertField(t, sense.Validate(), tc.field)
			})
		}
	})

	t.Run("duplicate lexeme_id across body.items rejected", func(t *testing.T) {
		t.Parallel()

		res := sampleResource()
		var body VocabularyBody
		if err := json.Unmarshal(res.Body, &body); err != nil {
			t.Fatal(err)
		}
		second := body.Items[0]
		second.Term = "cortar"
		second.Senses = []VocabularySense{sampleSense()}
		second.Senses[0].SenseID = "SENSE-8888888888888888"
		body.Items = append(body.Items, second)
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		res.Body = encoded
		assertField(t, res.Validate(), "body.items[1].lexeme_id")
	})

	t.Run("duplicate sense_id across body.items rejected", func(t *testing.T) {
		t.Parallel()

		res := sampleResource()
		var body VocabularyBody
		if err := json.Unmarshal(res.Body, &body); err != nil {
			t.Fatal(err)
		}
		second := body.Items[0]
		second.LexemeID = "LEX-9999999999999999"
		second.Term = "cortar"
		body.Items = append(body.Items, second)
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		res.Body = encoded
		assertField(t, res.Validate(), "body.items[1].senses[0].sense_id")
	})
}

func TestModuleMarshalJSON(t *testing.T) {
	t.Parallel()

	t.Run("nil resources serializes as empty JSON array and preserves envelope fields", func(t *testing.T) {
		t.Parallel()

		mod := sampleModule()
		mod.Resources = nil

		encoded, err := json.Marshal(mod)
		if err != nil {
			t.Fatalf("json.Marshal() error = %v", err)
		}
		if bytes.Contains(encoded, []byte(`"resources":null`)) {
			t.Fatalf("nil resources serialized as null: %s", encoded)
		}
		if !bytes.Contains(encoded, []byte(`"resources":[]`)) {
			t.Fatalf("expected empty resources array in %s", encoded)
		}

		var raw map[string]any
		if err := json.Unmarshal(encoded, &raw); err != nil {
			t.Fatalf("json.Unmarshal() error = %v", err)
		}
		for _, key := range []string{
			"schema_version", "id", "slug", "language", "visibility",
			"owner_user_id", "curation_status", "cefr_level", "title",
			"description", "visual_icon", "resources", "updated_at",
		} {
			if _, ok := raw[key]; !ok {
				t.Fatalf("missing %s in %s", key, encoded)
			}
		}
		resources, ok := raw["resources"].([]any)
		if !ok || len(resources) != 0 {
			t.Fatalf("resources = %#v, want empty []any", raw["resources"])
		}
	})

	t.Run("non-empty resources and populated envelope round-trip cleanly", func(t *testing.T) {
		t.Parallel()

		owner := "user-123"
		level := CEFRLevel("B1")
		mod := Module{
			Envelope: Envelope{
				SchemaVersion:  SchemaVersionV1,
				ID:             "MOD-1111222233334444",
				Language:       "es-MX",
				Visibility:     VisibilityPersonal,
				OwnerUserID:    &owner,
				CurationStatus: CurationPrivate,
				CEFRLevel:      &level,
				Title:          "Oaxaca Market",
				VisualIcon:     "lucide:utensils",
				UpdatedAt:      time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC),
			},
			Slug:        "oaxaca-market",
			Description: "Food and bargaining terms.",
			Resources: []ResourceRef{
				{
					ID:           "VOCAB-8DFE31A04C92B7E1",
					ResourceType: ResourceTypeVocabulary,
					Title:        "Market Vocabulary",
				},
			},
		}

		encoded, err := json.Marshal(mod)
		if err != nil {
			t.Fatalf("json.Marshal() error = %v", err)
		}
		decoded, err := DecodeModule(encoded)
		if err != nil {
			t.Fatalf("DecodeModule() error = %v", err)
		}
		if decoded.SchemaVersion != mod.SchemaVersion ||
			decoded.ID != mod.ID ||
			decoded.Language != mod.Language ||
			decoded.Visibility != mod.Visibility ||
			decoded.OwnerUserID == nil || *decoded.OwnerUserID != owner ||
			decoded.CurationStatus != mod.CurationStatus ||
			decoded.CEFRLevel == nil || *decoded.CEFRLevel != level ||
			decoded.Title != mod.Title ||
			decoded.VisualIcon != mod.VisualIcon ||
			!decoded.UpdatedAt.Equal(mod.UpdatedAt) ||
			decoded.Slug != mod.Slug ||
			decoded.Description != mod.Description ||
			!reflect.DeepEqual(decoded.Resources, mod.Resources) {
			t.Fatalf("round-trip mismatch:\ngot  = %#v\nwant = %#v", decoded, mod)
		}
	})
}

func sampleSense() VocabularySense {
	return VocabularySense{
		SenseID:      "SENSE-7E12D4F910B8C3E5",
		ContextTag:   "food_prep",
		Translation:  "to chop / to mince",
		Definition:   "To cut food into very small pieces.",
		Frequency:    FrequencyCommon,
		VisualIcon:   "fluent-emoji-flat:kitchen-knife",
		SeedExamples: []SeedExample{{Target: "Pica la cebolla.", English: "Chop the onion."}},
	}
}

func sampleVisualAsset() VisualAsset {
	return VisualAsset{
		Path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
		ConceptKey:   "noun:fork",
		Alt:          "A single silver metal fork",
		StyleVersion: "editorial-v1",
	}
}

func withVisualAsset(t *testing.T, resource Resource, asset *VisualAsset) Resource {
	t.Helper()
	var body VocabularyBody
	if err := json.Unmarshal(resource.Body, &body); err != nil {
		t.Fatal(err)
	}
	body.Items[0].Senses[0].VisualAsset = asset
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	resource.Body = encoded
	return resource
}

func withSubtopics(t *testing.T, resource Resource, subtopics []VocabularySubtopic) Resource {
	t.Helper()
	var body VocabularyBody
	if err := json.Unmarshal(resource.Body, &body); err != nil {
		t.Fatal(err)
	}
	body.Subtopics = subtopics
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	resource.Body = encoded
	return resource
}

func assertField(t *testing.T, err error, field string) {
	t.Helper()
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("error = %v, want ValidationError", err)
	}
	if validation.Fields[field] == "" {
		t.Fatalf("fields = %#v, missing %s", validation.Fields, field)
	}
}
