package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestNewPrefixedID(t *testing.T) {
	t.Parallel()

	for _, prefix := range []string{"MOD", "VOCAB", "LEX", "SENSE", "SUB"} {
		t.Run(prefix, func(t *testing.T) {
			t.Parallel()
			seen := make(map[string]struct{}, 16)
			for range 16 {
				id, err := newPrefixedID(prefix)
				if err != nil {
					t.Fatalf("newPrefixedID(%q) error = %v", prefix, err)
				}
				if !strings.HasPrefix(id, prefix+"-") || !catalogIDPattern.MatchString(id) {
					t.Fatalf("newPrefixedID(%q) = %q, want %s-<16 uppercase hex>", prefix, id, prefix)
				}
				if _, dup := seen[id]; dup {
					t.Fatalf("duplicate ID generated: %q", id)
				}
				seen[id] = struct{}{}
			}
		})
	}

	if _, err := newPrefixedID(""); err == nil {
		t.Fatal("expected error for empty prefix")
	}
}

func TestServiceCreatePersonalResource(t *testing.T) {
	t.Parallel()

	ctx := t.Context()
	fixedNow := time.Date(2026, 12, 22, 18, 0, 0, 0, time.UTC)
	user1 := "user-1"

	deterministicService := func(repo Repository) *Service {
		var seq atomic.Uint64
		return NewService(
			repo,
			WithClock(func() time.Time { return fixedNow }),
			WithResourceIDGenerator(func(prefix string) (string, error) {
				n := seq.Add(1)
				return fmt.Sprintf("%s-%016X", prefix, n), nil
			}),
		)
	}

	t.Run("minimal valid payload applies defaults and server envelope", func(t *testing.T) {
		t.Parallel()

		repo := NewMemoryRepository()
		svc := deterministicService(repo)
		payload := []byte(`{
			"resource_type": "vocabulary",
			"title": "  Oaxaca   Market  ",
			"body": {
				"items": [{
					"term": "  el puesto  ",
					"part_of_speech": "noun",
					"senses": [{
						"translation": "  stall  ",
						"definition": "  A small market booth.  "
					}]
				}]
			}
		}`)

		created, err := svc.CreatePersonalResource(ctx, user1, payload)
		if err != nil {
			t.Fatalf("CreatePersonalResource() error = %v", err)
		}

		if created.SchemaVersion != SchemaVersionV1 {
			t.Fatalf("SchemaVersion = %q, want %q", created.SchemaVersion, SchemaVersionV1)
		}
		if created.ID != "VOCAB-0000000000000001" {
			t.Fatalf("ID = %q, want VOCAB-0000000000000001", created.ID)
		}
		if created.ResourceType != ResourceTypeVocabulary {
			t.Fatalf("ResourceType = %q, want vocabulary", created.ResourceType)
		}
		if created.Visibility != VisibilityPersonal || created.CurationStatus != CurationPrivate {
			t.Fatalf("visibility/curation = (%q, %q)", created.Visibility, created.CurationStatus)
		}
		if created.OwnerUserID == nil || *created.OwnerUserID != user1 {
			t.Fatalf("OwnerUserID = %v, want %q", created.OwnerUserID, user1)
		}
		if created.Language != "es" || created.CEFRLevel != nil || created.VisualIcon != IconSlug("lucide:library") {
			t.Fatalf("defaults = (%q, %v, %q)", created.Language, created.CEFRLevel, created.VisualIcon)
		}
		if created.Title != "Oaxaca   Market" {
			t.Fatalf("Title = %q", created.Title)
		}
		if !created.UpdatedAt.Equal(fixedNow) {
			t.Fatalf("UpdatedAt = %v, want %v", created.UpdatedAt, fixedNow)
		}

		// Verify serialized JSON ensures seed_examples is [] (never null) and subtopics omitted
		encoded, err := json.Marshal(created)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Contains(encoded, []byte(`"seed_examples":[]`)) {
			t.Fatalf("expected non-null empty seed_examples array in %s", encoded)
		}
		if bytes.Contains(encoded, []byte(`"subtopics"`)) {
			t.Fatalf("expected subtopics to be omitted in %s", encoded)
		}
		if bytes.Contains(encoded, []byte(`"visual_asset"`)) {
			t.Fatalf("expected visual_asset to be omitted in %s", encoded)
		}

		var body VocabularyBody
		if err := json.Unmarshal(created.Body, &body); err != nil {
			t.Fatal(err)
		}
		if len(body.Items) != 1 || body.Items[0].LexemeID != "LEX-0000000000000002" || body.Items[0].Term != "el puesto" {
			t.Fatalf("item = %#v", body.Items)
		}
		sense := body.Items[0].Senses[0]
		if sense.SenseID != "SENSE-0000000000000003" ||
			sense.ContextTag != "general" ||
			sense.Frequency != FrequencyStandard ||
			sense.VisualIcon != IconSlug("lucide:book-open") ||
			sense.Translation != "stall" ||
			sense.Definition != "A small market booth." ||
			sense.SeedExamples == nil || len(sense.SeedExamples) != 0 {
			t.Fatalf("sense = %#v", sense)
		}

		stored, err := svc.GetResource(ctx, user1, created.ID)
		if err != nil || stored.ID != created.ID {
			t.Fatalf("GetResource() = (%q, %v)", stored.ID, err)
		}
	})

	t.Run("full payload with explicit ids, cefr_level, subtopics, and seed_examples", func(t *testing.T) {
		t.Parallel()

		repo := NewMemoryRepository()
		svc := deterministicService(repo)
		payload := []byte(`{
			"resource_type": "vocabulary",
			"title": "` + strings.Repeat("á", 120) + `",
			"language": "es-MX",
			"cefr_level": "B1",
			"visual_icon": "lucide:utensils",
			"body": {
				"items": [{
					"lexeme_id": "LEX-AAAAAAAAAAAAAAAA",
					"term": "  comal  ",
					"part_of_speech": "noun",
					"senses": [{
						"sense_id": "SENSE-BBBBBBBBBBBBBBBB",
						"context_tag": "cookware",
						"translation": "  griddle  ",
						"definition": "  Flat pan for tortillas.  ",
						"frequency": "common",
						"visual_icon": "tabler:chef-hat",
						"seed_examples": [{
							"target": "  Calienta el comal.  ",
							"english": "  Heat the griddle.  "
						}]
					}]
				}],
				"subtopics": [{
					"subtopic_id": "SUB-CCCCCCCCCCCCCCCC",
					"title": "  Cookware  ",
					"sense_ids": ["SENSE-BBBBBBBBBBBBBBBB"]
				}, {
					"subtopic_id": null,
					"title": "  Essentials  ",
					"sense_ids": ["SENSE-BBBBBBBBBBBBBBBB"]
				}]
			}
		}`)

		created, err := svc.CreatePersonalResource(ctx, user1, payload)
		if err != nil {
			t.Fatalf("CreatePersonalResource() error = %v", err)
		}
		if created.Language != "es-MX" || created.CEFRLevel == nil || *created.CEFRLevel != CEFRLevel("B1") || created.VisualIcon != IconSlug("lucide:utensils") {
			t.Fatalf("envelope = %#v", created.Envelope)
		}

		var body VocabularyBody
		if err := json.Unmarshal(created.Body, &body); err != nil {
			t.Fatal(err)
		}
		if body.Items[0].LexemeID != "LEX-AAAAAAAAAAAAAAAA" {
			t.Fatalf("LexemeID = %q", body.Items[0].LexemeID)
		}
		sense := body.Items[0].Senses[0]
		if sense.SenseID != "SENSE-BBBBBBBBBBBBBBBB" ||
			sense.ContextTag != "cookware" ||
			sense.Frequency != FrequencyCommon ||
			sense.VisualIcon != IconSlug("tabler:chef-hat") ||
			!reflect.DeepEqual(sense.SeedExamples, []SeedExample{{Target: "Calienta el comal.", English: "Heat the griddle."}}) {
			t.Fatalf("sense = %#v", sense)
		}
		if len(body.Subtopics) != 2 {
			t.Fatalf("subtopics = %#v", body.Subtopics)
		}
		if body.Subtopics[0].SubtopicID != "SUB-CCCCCCCCCCCCCCCC" || body.Subtopics[0].Title != "Cookware" {
			t.Fatalf("subtopics[0] = %#v", body.Subtopics[0])
		}
		if !subtopicIDPattern.MatchString(body.Subtopics[1].SubtopicID) || body.Subtopics[1].Title != "Essentials" {
			t.Fatalf("subtopics[1] = %#v", body.Subtopics[1])
		}
	})

	t.Run("explicit null on nullable sense fields, lexeme_id, subtopic_id, and cefr_level applies defaults", func(t *testing.T) {
		t.Parallel()

		repo := NewMemoryRepository()
		svc := deterministicService(repo)
		payload := []byte(`{
			"resource_type": "vocabulary",
			"title": "Nulls Test",
			"cefr_level": null,
			"body": {
				"items": [{
					"lexeme_id": null,
					"term": "sal",
					"part_of_speech": "noun",
					"senses": [{
						"sense_id": null,
						"context_tag": null,
						"translation": "salt",
						"definition": "A mineral seasoning.",
						"frequency": null,
						"visual_icon": null,
						"seed_examples": null
					}]
				}]
			}
		}`)

		created, err := svc.CreatePersonalResource(ctx, user1, payload)
		if err != nil {
			t.Fatalf("CreatePersonalResource() error = %v", err)
		}
		if created.CEFRLevel != nil {
			t.Fatalf("CEFRLevel = %v, want nil", created.CEFRLevel)
		}
		var body VocabularyBody
		if err := json.Unmarshal(created.Body, &body); err != nil {
			t.Fatal(err)
		}
		item := body.Items[0]
		if !lexemeIDPattern.MatchString(item.LexemeID) {
			t.Fatalf("LexemeID = %q", item.LexemeID)
		}
		sense := item.Senses[0]
		if !senseIDPattern.MatchString(sense.SenseID) ||
			sense.ContextTag != "general" ||
			sense.Frequency != FrequencyStandard ||
			sense.VisualIcon != IconSlug("lucide:book-open") ||
			sense.SeedExamples == nil || len(sense.SeedExamples) != 0 {
			t.Fatalf("sense = %#v", sense)
		}
	})

	t.Run("auto-generated IDs skip colliding client-supplied IDs", func(t *testing.T) {
		t.Parallel()

		repo := NewMemoryRepository()
		var seq atomic.Uint64
		svc := NewService(
			repo,
			WithClock(func() time.Time { return fixedNow }),
			WithResourceIDGenerator(func(prefix string) (string, error) {
				// First call for LEX/SENSE/SUB collides with client-supplied ID 1; second returns 2
				n := seq.Add(1)
				if prefix == "VOCAB" {
					return "VOCAB-0000000000000001", nil
				}
				if n <= 4 {
					return fmt.Sprintf("%s-0000000000000001", prefix), nil
				}
				return fmt.Sprintf("%s-0000000000000002", prefix), nil
			}),
		)

		payload := []byte(`{
			"resource_type": "vocabulary",
			"title": "Collision Avoidance",
			"body": {
				"items": [
					{
						"lexeme_id": "LEX-0000000000000001",
						"term": "uno",
						"part_of_speech": "noun",
						"senses": [{
							"sense_id": "SENSE-0000000000000001",
							"translation": "one",
							"definition": "The number 1."
						}]
					},
					{
						"term": "dos",
						"part_of_speech": "noun",
						"senses": [{
							"translation": "two",
							"definition": "The number 2."
						}]
					}
				],
				"subtopics": [
					{
						"subtopic_id": "SUB-0000000000000001",
						"title": "First",
						"sense_ids": ["SENSE-0000000000000001"]
					},
					{
						"title": "Second",
						"sense_ids": ["SENSE-0000000000000001"]
					}
				]
			}
		}`)

		created, err := svc.CreatePersonalResource(ctx, user1, payload)
		if err != nil {
			t.Fatalf("CreatePersonalResource() error = %v", err)
		}
		var body VocabularyBody
		if err := json.Unmarshal(created.Body, &body); err != nil {
			t.Fatal(err)
		}
		if body.Items[1].LexemeID == "LEX-0000000000000001" {
			t.Fatalf("generated LexemeID collided with client ID: %q", body.Items[1].LexemeID)
		}
		if body.Items[1].Senses[0].SenseID == "SENSE-0000000000000001" {
			t.Fatalf("generated SenseID collided with client ID: %q", body.Items[1].Senses[0].SenseID)
		}
		if body.Subtopics[1].SubtopicID == "SUB-0000000000000001" {
			t.Fatalf("generated SubtopicID collided with client ID: %q", body.Subtopics[1].SubtopicID)
		}
	})

	t.Run("validation errors (422)", func(t *testing.T) {
		t.Parallel()

		svc := deterministicService(NewMemoryRepository())

		tests := []struct {
			name    string
			payload string
			fields  []string
		}{
			{
				name:    "missing resource_type",
				payload: `{"title":"Test","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`,
				fields:  []string{"resource_type"},
			},
			{
				name:    "null resource_type",
				payload: `{"resource_type":null,"title":"Test","body":{"items":[]}}`,
				fields:  []string{"resource_type"},
			},
			{
				name:    "empty resource_type",
				payload: `{"resource_type":"","title":"Test","body":{"items":[]}}`,
				fields:  []string{"resource_type"},
			},
			{
				name:    "unsupported resource_type song",
				payload: `{"resource_type":"song","title":"Test","body":{}}`,
				fields:  []string{"resource_type"},
			},
			{
				name:    "unknown resource_type",
				payload: `{"resource_type":"podcast","title":"Test","body":{}}`,
				fields:  []string{"resource_type"},
			},
			{
				name:    "non-nullable top-level language and visual_icon as null",
				payload: `{"resource_type":"vocabulary","title":"Test","language":null,"visual_icon":null,"body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`,
				fields:  []string{"language", "visual_icon"},
			},
			{
				name:    "blank title and title over 120 runes",
				payload: `{"resource_type":"vocabulary","title":"   ","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`,
				fields:  []string{"title"},
			},
			{
				name:    "title 121 runes",
				payload: `{"resource_type":"vocabulary","title":"` + strings.Repeat("á", 121) + `","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`,
				fields:  []string{"title"},
			},
			{
				name:    "missing body and null body",
				payload: `{"resource_type":"vocabulary","title":"Test"}`,
				fields:  []string{"body"},
			},
			{
				name:    "null body",
				payload: `{"resource_type":"vocabulary","title":"Test","body":null}`,
				fields:  []string{"body"},
			},
			{
				name:    "empty items and empty senses",
				payload: `{"resource_type":"vocabulary","title":"Test","body":{"items":[]}}`,
				fields:  []string{"body.items"},
			},
			{
				name:    "item with empty senses",
				payload: `{"resource_type":"vocabulary","title":"Test","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[]}]}}`,
				fields:  []string{"body.items[0].senses"},
			},
			{
				name:    "explicit empty string on nullable IDs, context_tag, and sense visual_icon",
				payload: `{"resource_type":"vocabulary","title":"Test","body":{"items":[{"lexeme_id":"","term":"sal","part_of_speech":"noun","senses":[{"sense_id":"","context_tag":"","translation":"salt","definition":"mineral","visual_icon":""}]}],"subtopics":[{"subtopic_id":"","title":"Prep","sense_ids":[""]}]}}`,
				fields: []string{
					"body.items[0].lexeme_id",
					"body.items[0].senses[0].sense_id",
					"body.items[0].senses[0].context_tag",
					"body.items[0].senses[0].visual_icon",
					"body.subtopics[0].subtopic_id",
					"body.subtopics[0].sense_ids[0]",
				},
			},
			{
				name:    "wrong prefix on lexeme_id, sense_id, subtopic_id and invalid frequency/pos",
				payload: `{"resource_type":"vocabulary","title":"Test","body":{"items":[{"lexeme_id":"SENSE-1111111111111111","term":"  ","part_of_speech":"preposition","senses":[{"sense_id":"LEX-1111111111111111","translation":" ","definition":" ","frequency":"daily"}]}],"subtopics":[{"subtopic_id":"LEX-1111111111111111","title":" ","sense_ids":["LEX-1111111111111111"]}]}}`,
				fields: []string{
					"body.items[0].lexeme_id",
					"body.items[0].term",
					"body.items[0].part_of_speech",
					"body.items[0].senses[0].sense_id",
					"body.items[0].senses[0].translation",
					"body.items[0].senses[0].definition",
					"body.items[0].senses[0].frequency",
					"body.subtopics[0].subtopic_id",
					"body.subtopics[0].title",
					"body.subtopics[0].sense_ids[0]",
				},
			},
			{
				name: "duplicate client lexeme_id, sense_id, and subtopic_id",
				payload: `{
					"resource_type":"vocabulary",
					"title":"Dup IDs",
					"body":{
						"items":[
							{"lexeme_id":"LEX-1111111111111111","term":"sal","part_of_speech":"noun","senses":[{"sense_id":"SENSE-1111111111111111","translation":"salt","definition":"mineral"}]},
							{"lexeme_id":"LEX-1111111111111111","term":"pan","part_of_speech":"noun","senses":[{"sense_id":"SENSE-1111111111111111","translation":"bread","definition":"baked food"}]}
						],
						"subtopics":[
							{"subtopic_id":"SUB-1111111111111111","title":"One","sense_ids":["SENSE-1111111111111111","SENSE-1111111111111111"]},
							{"subtopic_id":"SUB-1111111111111111","title":"Two","sense_ids":["SENSE-1111111111111111"]}
						]
					}
				}`,
				fields: []string{
					"body.items[1].lexeme_id",
					"body.items[1].senses[0].sense_id",
					"body.subtopics[0].sense_ids[1]",
					"body.subtopics[1].subtopic_id",
				},
			},
			{
				name: "subtopics referencing unknown or omitted sense_id",
				payload: `{
					"resource_type":"vocabulary",
					"title":"Dangling Subtopic",
					"body":{
						"items":[
							{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}
						],
						"subtopics":[
							{"title":"Kitchen","sense_ids":["SENSE-0000000000000003"]}
						]
					}
				}`,
				fields: []string{"body.subtopics[0].sense_ids[0]"},
			},
			{
				name:    "invalid seed_examples entries",
				payload: `{"resource_type":"vocabulary","title":"Test","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral","seed_examples":[{"target":"  ","english":""},{"target":null}]}]}]}}`,
				fields: []string{
					"body.items[0].senses[0].seed_examples[0].target",
					"body.items[0].senses[0].seed_examples[0].english",
					"body.items[0].senses[0].seed_examples[1].target",
					"body.items[0].senses[0].seed_examples[1].english",
				},
			},
			{
				name:    "null subtopics rejected",
				payload: `{"resource_type":"vocabulary","title":"Test","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}],"subtopics":null}}`,
				fields:  []string{"body.subtopics"},
			},
		}

		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				t.Parallel()
				_, err := svc.CreatePersonalResource(ctx, user1, []byte(tt.payload))
				var vErr *ValidationError
				if !errors.As(err, &vErr) {
					t.Fatalf("error = %v, want *ValidationError", err)
				}
				for _, field := range tt.fields {
					if vErr.Fields[field] == "" {
						t.Fatalf("missing field %q in %#v", field, vErr.Fields)
					}
				}
			})
		}

		// Verify dangling subtopic message clearly explains explicit sense_id requirement
		_, err := svc.CreatePersonalResource(ctx, user1, []byte(`{
			"resource_type":"vocabulary",
			"title":"Dangling Message",
			"body":{
				"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}],
				"subtopics":[{"title":"Kitchen","sense_ids":["SENSE-9999999999999999"]}]
			}
		}`))
		var vErr *ValidationError
		if !errors.As(err, &vErr) {
			t.Fatalf("error = %v, want *ValidationError", err)
		}
		if !strings.Contains(vErr.Fields["body.subtopics[0].sense_ids[0]"], "explicit") {
			t.Fatalf("subtopic message = %q, want mention of explicit sense_id", vErr.Fields["body.subtopics[0].sense_ids[0]"])
		}
	})

	t.Run("decode errors (400) for malformed JSON, unknown fields, and spoofed envelope fields", func(t *testing.T) {
		t.Parallel()

		svc := deterministicService(NewMemoryRepository())

		cases := []struct {
			name    string
			payload string
		}{
			{name: "empty", payload: "   "},
			{name: "malformed json", payload: `{"resource_type":"vocabulary",`},
			{name: "trailing json", payload: `{"resource_type":"vocabulary"}{}`},
			{name: "top-level null", payload: `null`},
			{name: "top-level array", payload: `[]`},
			{name: "wrong type resource_type", payload: `{"resource_type":123}`},
			{name: "wrong type title", payload: `{"resource_type":"vocabulary","title":123,"body":{"items":[]}}`},
			{name: "spoofed schema_version", payload: `{"resource_type":"vocabulary","schema_version":"1.0","title":"T","body":{"items":[]}}`},
			{name: "spoofed id", payload: `{"resource_type":"vocabulary","id":"VOCAB-1111111111111111","title":"T","body":{"items":[]}}`},
			{name: "spoofed visibility", payload: `{"resource_type":"vocabulary","visibility":"global","title":"T","body":{"items":[]}}`},
			{name: "spoofed owner_user_id", payload: `{"resource_type":"vocabulary","owner_user_id":"other","title":"T","body":{"items":[]}}`},
			{name: "spoofed curation_status", payload: `{"resource_type":"vocabulary","curation_status":"approved","title":"T","body":{"items":[]}}`},
			{name: "spoofed updated_at", payload: `{"resource_type":"vocabulary","updated_at":"2026-01-01T00:00:00Z","title":"T","body":{"items":[]}}`},
			{name: "unknown body field", payload: `{"resource_type":"vocabulary","title":"T","body":{"items":[],"extra":true}}`},
			{name: "unknown item field", payload: `{"resource_type":"vocabulary","title":"T","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[],"extra":1}]}}`},
			{name: "spoofed visual_asset on sense", payload: `{"resource_type":"vocabulary","title":"T","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral","visual_asset":{"path":"senses/editorial-v1/noun-salt-12345678.webp","concept_key":"noun:salt","alt":"Salt","style_version":"editorial-v1"}}]}]}}`},
			{name: "unknown seed_example field", payload: `{"resource_type":"vocabulary","title":"T","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral","seed_examples":[{"target":"a","english":"b","extra":1}]}]}]}}`},
			{name: "unknown subtopic field", payload: `{"resource_type":"vocabulary","title":"T","body":{"items":[],"subtopics":[{"title":"X","sense_ids":[],"extra":1}]}}`},
		}

		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				t.Parallel()
				_, err := svc.CreatePersonalResource(ctx, user1, []byte(tc.payload))
				var dErr *DecodeError
				if !errors.As(err, &dErr) {
					t.Fatalf("error = %v, want *DecodeError", err)
				}
				if dErr.Message == "" {
					t.Fatal("DecodeError.Message must not be empty")
				}
			})
		}
	})

	t.Run("unauthenticated caller rejected with ErrUnauthorized", func(t *testing.T) {
		t.Parallel()

		svc := deterministicService(NewMemoryRepository())
		validPayload := []byte(`{"resource_type":"vocabulary","title":"Test","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`)
		for _, badUser := range []string{"", "../bad"} {
			if _, err := svc.CreatePersonalResource(ctx, badUser, validPayload); !errors.Is(err, ErrUnauthorized) {
				t.Fatalf("caller=%q error = %v, want ErrUnauthorized", badUser, err)
			}
		}
	})

	t.Run("repository ErrConflict propagates and preserves existing resource", func(t *testing.T) {
		t.Parallel()

		repo := NewMemoryRepository()
		svc := NewService(
			repo,
			WithClock(func() time.Time { return fixedNow }),
			WithResourceIDGenerator(func(prefix string) (string, error) {
				return prefix + "-1111111111111111", nil
			}),
		)

		firstPayload := []byte(`{"resource_type":"vocabulary","title":"Original","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`)
		first, err := svc.CreatePersonalResource(ctx, user1, firstPayload)
		if err != nil {
			t.Fatalf("first CreatePersonalResource() error = %v", err)
		}

		secondPayload := []byte(`{"resource_type":"vocabulary","title":"Colliding","body":{"items":[{"term":"pan","part_of_speech":"noun","senses":[{"translation":"bread","definition":"food"}]}]}}`)
		if _, err := svc.CreatePersonalResource(ctx, user1, secondPayload); !errors.Is(err, ErrConflict) {
			t.Fatalf("colliding CreatePersonalResource() error = %v, want ErrConflict", err)
		}

		stored, err := svc.GetResource(ctx, user1, first.ID)
		if err != nil || stored.Title != "Original" {
			t.Fatalf("stored after conflict = (%#v, %v)", stored.Title, err)
		}
	})

	t.Run("id generator error propagates", func(t *testing.T) {
		t.Parallel()

		genErr := errors.New("entropy exhausted")
		svc := NewService(
			NewMemoryRepository(),
			WithResourceIDGenerator(func(string) (string, error) { return "", genErr }),
		)
		payload := []byte(`{"resource_type":"vocabulary","title":"Test","body":{"items":[{"term":"sal","part_of_speech":"noun","senses":[{"translation":"salt","definition":"mineral"}]}]}}`)
		if _, err := svc.CreatePersonalResource(ctx, user1, payload); !errors.Is(err, genErr) {
			t.Fatalf("CreatePersonalResource() error = %v, want genErr", err)
		}
	})
}
