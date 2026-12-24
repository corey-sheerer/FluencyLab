package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/media"
)

func TestRequireEmulatorHost(t *testing.T) {
	t.Setenv("FIRESTORE_EMULATOR_HOST", "")
	if err := requireEmulatorHost(); err == nil {
		t.Fatal("expected refusal when FIRESTORE_EMULATOR_HOST is unset")
	}

	t.Setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")
	if err := requireEmulatorHost(); err != nil {
		t.Fatal(err)
	}
}

func TestSeedMediaManifestIfPresentMissingFileSkips(t *testing.T) {
	t.Parallel()

	repo := media.NewMemoryRepository()
	svc, err := media.NewService(repo)
	if err != nil {
		t.Fatal(err)
	}

	missingPath := filepath.Join(t.TempDir(), "missing-manifest.json")
	summary, found, err := syncMediaManifestIfPresent(context.Background(), svc, missingPath)
	if err != nil {
		t.Fatalf("expected missing manifest to skip without error, got %v", err)
	}
	if found {
		t.Fatal("expected found = false for missing manifest")
	}
	if summary != (media.SyncSummary{}) {
		t.Fatalf("expected empty summary, got %+v", summary)
	}
	if err := seedMediaManifestIfPresent(context.Background(), svc, missingPath); err != nil {
		t.Fatalf("seedMediaManifestIfPresent unexpected error: %v", err)
	}
}

func TestSeedMediaManifestIfPresentIdempotent(t *testing.T) {
	t.Parallel()

	repo := media.NewMemoryRepository()
	svc, err := media.NewService(repo)
	if err != nil {
		t.Fatal(err)
	}

	manifestPath := filepath.Join(t.TempDir(), "manifest.json")
	payload := `{
  "assets": [
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-1a2b3c4d.webp",
      "alt": "A cast-iron frying pan resting on a neutral surface.",
      "content_hash": "1a2b3c4d"
    },
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:knife",
      "path": "senses/editorial-v1/noun-knife-abcdef01.webp",
      "alt": "A stainless steel chef knife on a wooden board.",
      "content_hash": "abcdef01"
    }
  ]
}`
	if err := os.WriteFile(manifestPath, []byte(payload), 0o600); err != nil {
		t.Fatal(err)
	}

	ctx := context.Background()
	first, found, err := syncMediaManifestIfPresent(ctx, svc, manifestPath)
	if err != nil {
		t.Fatalf("first sync failed: %v", err)
	}
	if !found {
		t.Fatal("expected found = true for existing manifest")
	}
	if first != (media.SyncSummary{Total: 2, Created: 2}) {
		t.Fatalf("first summary = %+v", first)
	}

	second, found, err := syncMediaManifestIfPresent(ctx, svc, manifestPath)
	if err != nil {
		t.Fatalf("second sync failed: %v", err)
	}
	if !found {
		t.Fatal("expected found = true on second sync")
	}
	if second != (media.SyncSummary{Total: 2, Unchanged: 2}) {
		t.Fatalf("second summary = %+v", second)
	}

	if err := seedMediaManifestIfPresent(ctx, svc, manifestPath); err != nil {
		t.Fatalf("seedMediaManifestIfPresent failed: %v", err)
	}

	stored, err := repo.GetManyByConceptKeys(ctx, "editorial-v1", []string{"noun:pan", "noun:knife"})
	if err != nil {
		t.Fatal(err)
	}
	if len(stored) != 2 {
		t.Fatalf("expected 2 stored assets, got %d", len(stored))
	}
	if stored["noun:pan"].Status != media.StatusReady || stored["noun:pan"].Source != media.SourceCurated {
		t.Fatalf("unexpected stored asset: %+v", stored["noun:pan"])
	}
}

func TestSeedMediaManifestIfPresentMalformedFails(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name    string
		payload string
	}{
		{
			name:    "invalid json",
			payload: `{"assets": [`,
		},
		{
			name:    "unknown field",
			payload: `{"assets": [], "extra": true}`,
		},
		{
			name: "invalid entry hash mismatch",
			payload: `{
  "assets": [
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-1a2b3c4d.webp",
      "alt": "A frying pan.",
      "content_hash": "ffffffff"
    }
  ]
}`,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			repo := media.NewMemoryRepository()
			svc, err := media.NewService(repo)
			if err != nil {
				t.Fatal(err)
			}

			manifestPath := filepath.Join(t.TempDir(), "manifest.json")
			if err := os.WriteFile(manifestPath, []byte(tt.payload), 0o600); err != nil {
				t.Fatal(err)
			}

			if err := seedMediaManifestIfPresent(context.Background(), svc, manifestPath); err == nil {
				t.Fatalf("expected error for %s", tt.name)
			}
		})
	}
}
