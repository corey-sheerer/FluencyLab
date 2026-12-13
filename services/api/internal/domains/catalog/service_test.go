package catalog

import (
	"encoding/json"
	"errors"
	"testing"
)

func TestSaveResourceRoundTripsVisualAsset(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	resource := withVisualAsset(t, sampleResource(), &asset)
	repo := NewMemoryRepository()
	service := NewService(repo)
	if err := service.SaveResource(t.Context(), resource); err != nil {
		t.Fatal(err)
	}

	got, err := service.GetResource(t.Context(), resource.ID)
	if err != nil {
		t.Fatal(err)
	}
	var body VocabularyBody
	if err := json.Unmarshal(got.Body, &body); err != nil {
		t.Fatal(err)
	}
	decoded := body.Items[0].Senses[0].VisualAsset
	if decoded == nil || *decoded != asset {
		t.Fatalf("visual asset = %#v", decoded)
	}
}

func TestSaveResourceRejectsInvalidVisualAsset(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	asset.Path = "https://storage.googleapis.com/bucket/senses/editorial-v1/noun-fork-9c41e8a2.webp"
	asset.ConceptKey = "Fork"
	asset.Alt = ""
	resource := withVisualAsset(t, sampleResource(), &asset)
	service := NewService(NewMemoryRepository())
	err := service.SaveResource(t.Context(), resource)
	var validation *ValidationError
	if !errors.As(err, &validation) {
		t.Fatalf("SaveResource() error = %v, want ValidationError", err)
	}
	if validation.Fields["body.items[0].senses[0].visual_asset.path"] == "" {
		t.Fatalf("fields = %#v", validation.Fields)
	}
	if _, err := service.GetResource(t.Context(), resource.ID); !errors.Is(err, ErrRecordNotFound) {
		t.Fatalf("GetResource() error = %v, want ErrRecordNotFound", err)
	}
}

func TestResourceRecordRoundTripsVisualAsset(t *testing.T) {
	t.Parallel()

	asset := sampleVisualAsset()
	resource := withVisualAsset(t, sampleResource(), &asset)
	record, err := resourceToRecord(resource)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := resourceFromRecord(record)
	if err != nil {
		t.Fatal(err)
	}
	var body VocabularyBody
	if err := json.Unmarshal(restored.Body, &body); err != nil {
		t.Fatal(err)
	}
	decoded := body.Items[0].Senses[0].VisualAsset
	if decoded == nil || *decoded != asset {
		t.Fatalf("visual asset = %#v", decoded)
	}

	without, err := resourceToRecord(sampleResource())
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(without.Body)
	if err != nil {
		t.Fatal(err)
	}
	if jsonContainsKey(encoded, "visual_asset") {
		t.Fatalf("absent visual asset was stored: %s", encoded)
	}
}

func jsonContainsKey(encoded []byte, key string) bool {
	var body any
	if err := json.Unmarshal(encoded, &body); err != nil {
		return true
	}
	var walk func(any) bool
	walk = func(node any) bool {
		switch value := node.(type) {
		case map[string]any:
			if _, ok := value[key]; ok {
				return true
			}
			for _, child := range value {
				if walk(child) {
					return true
				}
			}
		case []any:
			for _, child := range value {
				if walk(child) {
					return true
				}
			}
		}
		return false
	}
	return walk(body)
}
