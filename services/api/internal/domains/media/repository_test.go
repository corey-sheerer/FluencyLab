package media

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"cloud.google.com/go/firestore"
)

func TestFirestoreRepository_NilGuards(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)

	var nilRepo *FirestoreRepository
	nilClientRepo := NewFirestoreRepository(nil)

	repos := []struct {
		name string
		repo *FirestoreRepository
	}{
		{name: "nil receiver", repo: nilRepo},
		{name: "nil client", repo: nilClientRepo},
	}

	for _, tc := range repos {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			if _, err := tc.repo.GetManyByConceptKeys(ctx, "editorial-v1", []string{"noun:frying_pan"}); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("GetManyByConceptKeys error = %v, want firestore client is nil", err)
			}
			if _, err := tc.repo.FindReadyByAliases(ctx, "editorial-v1", []string{"skillet"}); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("FindReadyByAliases error = %v, want firestore client is nil", err)
			}
			if _, err := tc.repo.ListByStatus(ctx, "editorial-v1", StatusReady, 10); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("ListByStatus error = %v, want firestore client is nil", err)
			}
			if _, err := tc.repo.ClaimForGeneration(ctx, "editorial-v1", "noun:frying_pan", nil, "LEASE-123", time.Minute, now); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("ClaimForGeneration error = %v, want firestore client is nil", err)
			}
			if _, err := tc.repo.CompleteGeneration(ctx, CompleteGenerationInput{
				StyleVersion: "editorial-v1",
				ConceptKey:   "noun:frying_pan",
				LeaseToken:   "LEASE-123",
			}, now); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("CompleteGeneration error = %v, want firestore client is nil", err)
			}
			if _, err := tc.repo.FailGeneration(ctx, FailGenerationInput{
				StyleVersion: "editorial-v1",
				ConceptKey:   "noun:frying_pan",
				LeaseToken:   "LEASE-123",
				Reason:       "timeout",
			}, now); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("FailGeneration error = %v, want firestore client is nil", err)
			}
			if _, err := tc.repo.SyncCuratedAsset(ctx, ManifestEntry{
				StyleVersion: "editorial-v1",
				ConceptKey:   "noun:frying_pan",
				Path:         "senses/editorial-v1/noun-frying-pan-1b4542f6.webp",
				Alt:          "A shallow frying pan.",
				ContentHash:  "1b4542f6",
			}, now); err == nil || !strings.Contains(err.Error(), "firestore client is nil") {
				t.Fatalf("SyncCuratedAsset error = %v, want firestore client is nil", err)
			}
		})
	}
}

func TestFirestoreRepository_ValidationBeforeFirestore(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	repo := NewFirestoreRepository(&firestore.Client{})

	tests := []struct {
		name      string
		call      func() error
		wantField string
	}{
		{
			name: "GetManyByConceptKeys invalid styleVersion with empty keys",
			call: func() error {
				_, err := repo.GetManyByConceptKeys(ctx, "BadStyle", nil)
				return err
			},
			wantField: "style_version",
		},
		{
			name: "GetManyByConceptKeys invalid styleVersion with keys",
			call: func() error {
				_, err := repo.GetManyByConceptKeys(ctx, "BadStyle", []string{"noun:frying_pan"})
				return err
			},
			wantField: "style_version",
		},
		{
			name: "GetManyByConceptKeys invalid conceptKey",
			call: func() error {
				_, err := repo.GetManyByConceptKeys(ctx, "editorial-v1", []string{"noun:frying_pan", "bad_key"})
				return err
			},
			wantField: "concept_key",
		},
		{
			name: "FindReadyByAliases invalid styleVersion",
			call: func() error {
				_, err := repo.FindReadyByAliases(ctx, "BadStyle", []string{"skillet"})
				return err
			},
			wantField: "style_version",
		},
		{
			name: "ListByStatus invalid styleVersion",
			call: func() error {
				_, err := repo.ListByStatus(ctx, "BadStyle", StatusReady, 10)
				return err
			},
			wantField: "style_version",
		},
		{
			name: "ListByStatus invalid status",
			call: func() error {
				_, err := repo.ListByStatus(ctx, "editorial-v1", Status("unknown"), 10)
				return err
			},
			wantField: "status",
		},
		{
			name: "ListByStatus zero limit",
			call: func() error {
				_, err := repo.ListByStatus(ctx, "editorial-v1", StatusReady, 0)
				return err
			},
			wantField: "limit",
		},
		{
			name: "ListByStatus negative limit",
			call: func() error {
				_, err := repo.ListByStatus(ctx, "editorial-v1", StatusReady, -5)
				return err
			},
			wantField: "limit",
		},
		{
			name: "ClaimForGeneration invalid styleVersion",
			call: func() error {
				_, err := repo.ClaimForGeneration(ctx, "BadStyle", "noun:frying_pan", nil, "LEASE-123", time.Minute, now)
				return err
			},
			wantField: "style_version",
		},
		{
			name: "ClaimForGeneration invalid conceptKey",
			call: func() error {
				_, err := repo.ClaimForGeneration(ctx, "editorial-v1", "invalid", nil, "LEASE-123", time.Minute, now)
				return err
			},
			wantField: "concept_key",
		},
		{
			name: "ClaimForGeneration blank leaseToken",
			call: func() error {
				_, err := repo.ClaimForGeneration(ctx, "editorial-v1", "noun:frying_pan", nil, "   ", time.Minute, now)
				return err
			},
			wantField: "lease_token",
		},
		{
			name: "ClaimForGeneration non-positive leaseDuration",
			call: func() error {
				_, err := repo.ClaimForGeneration(ctx, "editorial-v1", "noun:frying_pan", nil, "LEASE-123", 0, now)
				return err
			},
			wantField: "lease_duration",
		},
		{
			name: "CompleteGeneration invalid styleVersion",
			call: func() error {
				_, err := repo.CompleteGeneration(ctx, CompleteGenerationInput{
					StyleVersion: "BadStyle",
					ConceptKey:   "noun:frying_pan",
					LeaseToken:   "LEASE-123",
				}, now)
				return err
			},
			wantField: "style_version",
		},
		{
			name: "CompleteGeneration invalid conceptKey",
			call: func() error {
				_, err := repo.CompleteGeneration(ctx, CompleteGenerationInput{
					StyleVersion: "editorial-v1",
					ConceptKey:   "invalid",
					LeaseToken:   "LEASE-123",
				}, now)
				return err
			},
			wantField: "concept_key",
		},
		{
			name: "FailGeneration invalid styleVersion",
			call: func() error {
				_, err := repo.FailGeneration(ctx, FailGenerationInput{
					StyleVersion: "BadStyle",
					ConceptKey:   "noun:frying_pan",
					LeaseToken:   "LEASE-123",
				}, now)
				return err
			},
			wantField: "style_version",
		},
		{
			name: "FailGeneration invalid conceptKey",
			call: func() error {
				_, err := repo.FailGeneration(ctx, FailGenerationInput{
					StyleVersion: "editorial-v1",
					ConceptKey:   "invalid",
					LeaseToken:   "LEASE-123",
				}, now)
				return err
			},
			wantField: "concept_key",
		},
		{
			name: "SyncCuratedAsset invalid ManifestEntry",
			call: func() error {
				_, err := repo.SyncCuratedAsset(ctx, ManifestEntry{
					StyleVersion: "editorial-v1",
					ConceptKey:   "noun:frying_pan",
					Path:         "senses/editorial-v1/noun-frying-pan-1b4542f6.webp",
					Alt:          "A shallow frying pan.",
					ContentHash:  "deadbeef",
				}, now)
				return err
			},
			wantField: "content_hash",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			err := tc.call()
			if err == nil {
				t.Fatal("expected error, got nil")
			}
			if !errors.Is(err, ErrValidation) {
				t.Fatalf("expected ErrValidation, got %v", err)
			}
			var valErr *ValidationError
			if !errors.As(err, &valErr) {
				t.Fatalf("expected *ValidationError, got %T", err)
			}
			if _, ok := valErr.Fields[tc.wantField]; !ok {
				t.Fatalf("expected field %q in %#v", tc.wantField, valErr.Fields)
			}
		})
	}
}

func TestFirestoreRepository_EmptyFastPaths(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	repo := NewFirestoreRepository(&firestore.Client{})

	t.Run("GetManyByConceptKeys nil keys", func(t *testing.T) {
		t.Parallel()
		got, err := repo.GetManyByConceptKeys(ctx, "editorial-v1", nil)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got == nil || len(got) != 0 {
			t.Fatalf("got %#v, want empty non-nil map", got)
		}
	})

	t.Run("GetManyByConceptKeys empty slice", func(t *testing.T) {
		t.Parallel()
		got, err := repo.GetManyByConceptKeys(ctx, "editorial-v1", []string{})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got == nil || len(got) != 0 {
			t.Fatalf("got %#v, want empty non-nil map", got)
		}
	})

	t.Run("FindReadyByAliases nil aliases", func(t *testing.T) {
		t.Parallel()
		got, err := repo.FindReadyByAliases(ctx, "editorial-v1", nil)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got == nil || len(got) != 0 {
			t.Fatalf("got %#v, want empty non-nil slice", got)
		}
	})

	t.Run("FindReadyByAliases whitespace-only aliases", func(t *testing.T) {
		t.Parallel()
		got, err := repo.FindReadyByAliases(ctx, "editorial-v1", []string{"", "   ", "\t\n"})
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got == nil || len(got) != 0 {
			t.Fatalf("got %#v, want empty non-nil slice", got)
		}
	})
}

func TestFirestoreRepository_CancelledContextBeforeFirestore(t *testing.T) {
	t.Parallel()

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	repo := NewFirestoreRepository(&firestore.Client{})

	tests := []struct {
		name string
		call func() error
	}{
		{
			name: "GetManyByConceptKeys",
			call: func() error {
				_, err := repo.GetManyByConceptKeys(ctx, "editorial-v1", []string{"noun:frying_pan"})
				return err
			},
		},
		{
			name: "FindReadyByAliases",
			call: func() error {
				_, err := repo.FindReadyByAliases(ctx, "editorial-v1", []string{"skillet"})
				return err
			},
		},
		{
			name: "ListByStatus",
			call: func() error {
				_, err := repo.ListByStatus(ctx, "editorial-v1", StatusReady, 10)
				return err
			},
		},
		{
			name: "ClaimForGeneration",
			call: func() error {
				_, err := repo.ClaimForGeneration(ctx, "editorial-v1", "noun:frying_pan", nil, "LEASE-123", time.Minute, now)
				return err
			},
		},
		{
			name: "CompleteGeneration",
			call: func() error {
				_, err := repo.CompleteGeneration(ctx, CompleteGenerationInput{
					StyleVersion: "editorial-v1",
					ConceptKey:   "noun:frying_pan",
					LeaseToken:   "LEASE-123",
				}, now)
				return err
			},
		},
		{
			name: "FailGeneration",
			call: func() error {
				_, err := repo.FailGeneration(ctx, FailGenerationInput{
					StyleVersion: "editorial-v1",
					ConceptKey:   "noun:frying_pan",
					LeaseToken:   "LEASE-123",
					Reason:       "timeout",
				}, now)
				return err
			},
		},
		{
			name: "SyncCuratedAsset",
			call: func() error {
				_, err := repo.SyncCuratedAsset(ctx, ManifestEntry{
					StyleVersion: "editorial-v1",
					ConceptKey:   "noun:frying_pan",
					Path:         "senses/editorial-v1/noun-frying-pan-1b4542f6.webp",
					Alt:          "A shallow frying pan.",
					ContentHash:  "1b4542f6",
				}, now)
				return err
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			err := tc.call()
			if !errors.Is(err, context.Canceled) {
				t.Fatalf("expected context.Canceled, got %v", err)
			}
		})
	}
}

func TestChunkSlice(t *testing.T) {
	t.Parallel()

	sizes := []int{0, 1, 9, 10, 11, 25, 100, 101, 205}
	chunkLimits := []int{firestoreAliasChunkSize, firestoreGetAllChunkSize}

	for _, limit := range chunkLimits {
		for _, total := range sizes {
			items := make([]int, total)
			for i := range items {
				items[i] = i
			}

			chunks := chunkSlice(items, limit)
			if total == 0 {
				if len(chunks) != 0 {
					t.Fatalf("chunkSlice(len=0, limit=%d) returned %d chunks, want 0", limit, len(chunks))
				}
				continue
			}

			wantChunks := (total + limit - 1) / limit
			if len(chunks) != wantChunks {
				t.Fatalf("chunkSlice(len=%d, limit=%d) returned %d chunks, want %d", total, limit, len(chunks), wantChunks)
			}

			var flattened []int
			for idx, chunk := range chunks {
				if len(chunk) == 0 || len(chunk) > limit {
					t.Fatalf("chunk %d for len=%d, limit=%d has invalid length %d", idx, total, limit, len(chunk))
				}
				if idx < len(chunks)-1 && len(chunk) != limit {
					t.Fatalf("non-final chunk %d for len=%d, limit=%d has length %d, want %d", idx, total, limit, len(chunk), limit)
				}
				flattened = append(flattened, chunk...)
			}
			if !slices.Equal(flattened, items) {
				t.Fatalf("flattened chunks mismatch for len=%d, limit=%d", total, limit)
			}
		}
	}
}

func TestNormalizeLoadedAsset(t *testing.T) {
	t.Parallel()

	t.Run("converts nil slices to non-nil empty slices", func(t *testing.T) {
		t.Parallel()
		asset := baseReadyAsset()
		asset.Aliases = nil
		asset.Tags = nil

		normalizeLoadedAsset(&asset)

		if asset.Aliases == nil || len(asset.Aliases) != 0 {
			t.Fatalf("Aliases = %#v, want non-nil empty slice", asset.Aliases)
		}
		if asset.Tags == nil || len(asset.Tags) != 0 {
			t.Fatalf("Tags = %#v, want non-nil empty slice", asset.Tags)
		}
	})

	t.Run("preserves populated slices", func(t *testing.T) {
		t.Parallel()
		asset := baseReadyAsset()
		normalizeLoadedAsset(&asset)

		if !slices.Equal(asset.Aliases, []string{"sarten", "skillet"}) {
			t.Fatalf("Aliases = %#v, want [sarten skillet]", asset.Aliases)
		}
		if !slices.Equal(asset.Tags, []string{"cookware", "kitchen"}) {
			t.Fatalf("Tags = %#v, want [cookware kitchen]", asset.Tags)
		}
	})

	t.Run("handles nil pointer safely", func(t *testing.T) {
		t.Parallel()
		normalizeLoadedAsset(nil)
	})
}

func TestDedupeAndSortAssets(t *testing.T) {
	t.Parallel()

	t.Run("empty input returns non-nil empty slice", func(t *testing.T) {
		t.Parallel()
		got := dedupeAndSortAssets(nil)
		if got == nil || len(got) != 0 {
			t.Fatalf("got %#v, want non-nil empty slice", got)
		}
	})

	t.Run("deduplicates across chunks and sorts by ConceptKey ASC", func(t *testing.T) {
		t.Parallel()

		aPan := baseReadyAsset()
		aPan.ConceptKey = "noun:frying_pan"
		aPan.Aliases = nil

		aApple := baseReadyAsset()
		aApple.ConceptKey = "noun:apple"
		aApple.Path = "senses/editorial-v1/noun-apple-1b4542f6.webp"
		aApple.Tags = nil

		aRun := baseReadyAsset()
		aRun.ConceptKey = "verb:run"
		aRun.Path = "senses/editorial-v1/verb-run-1b4542f6.webp"

		aPanDup := baseReadyAsset()
		aPanDup.ConceptKey = "noun:frying_pan"

		got := dedupeAndSortAssets([]MediaAsset{aRun, aPan, aApple, aPanDup})
		if len(got) != 3 {
			t.Fatalf("len(got) = %d, want 3", len(got))
		}

		wantKeys := []string{"noun:apple", "noun:frying_pan", "verb:run"}
		for i, want := range wantKeys {
			if got[i].ConceptKey != want {
				t.Fatalf("got[%d].ConceptKey = %q, want %q", i, got[i].ConceptKey, want)
			}
		}
		if got[0].Tags == nil || got[1].Aliases == nil {
			t.Fatal("expected normalized non-nil slices on deduped assets")
		}
	})
}
