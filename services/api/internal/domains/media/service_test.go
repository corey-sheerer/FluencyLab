package media

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type spyMediaRepo struct {
	inner                  *MemoryRepository
	getManyCalls           int
	findByAliasCalls       [][]string
	syncCalls              int
	listLimits             []int
	overrideGetMany        func(ctx context.Context, styleVersion string, conceptKeys []string) (map[string]MediaAsset, error)
	overrideFindReadyAlias func(ctx context.Context, styleVersion string, aliases []string) ([]MediaAsset, error)
}

func (s *spyMediaRepo) GetManyByConceptKeys(ctx context.Context, styleVersion string, conceptKeys []string) (map[string]MediaAsset, error) {
	s.getManyCalls++
	if s.overrideGetMany != nil {
		return s.overrideGetMany(ctx, styleVersion, conceptKeys)
	}
	return s.inner.GetManyByConceptKeys(ctx, styleVersion, conceptKeys)
}

func (s *spyMediaRepo) FindReadyByAliases(ctx context.Context, styleVersion string, aliases []string) ([]MediaAsset, error) {
	s.findByAliasCalls = append(s.findByAliasCalls, slices.Clone(aliases))
	if s.overrideFindReadyAlias != nil {
		return s.overrideFindReadyAlias(ctx, styleVersion, aliases)
	}
	return s.inner.FindReadyByAliases(ctx, styleVersion, aliases)
}

func (s *spyMediaRepo) ListByStatus(ctx context.Context, styleVersion string, status Status, limit int) ([]MediaAsset, error) {
	s.listLimits = append(s.listLimits, limit)
	return s.inner.ListByStatus(ctx, styleVersion, status, limit)
}

func (s *spyMediaRepo) ClaimForGeneration(ctx context.Context, styleVersion, conceptKey string, ownerUserID *string, leaseToken string, leaseDuration time.Duration, now time.Time) (ClaimResult, error) {
	return s.inner.ClaimForGeneration(ctx, styleVersion, conceptKey, ownerUserID, leaseToken, leaseDuration, now)
}

func (s *spyMediaRepo) CompleteGeneration(ctx context.Context, input CompleteGenerationInput, now time.Time) (MediaAsset, error) {
	return s.inner.CompleteGeneration(ctx, input, now)
}

func (s *spyMediaRepo) FailGeneration(ctx context.Context, input FailGenerationInput, now time.Time) (MediaAsset, error) {
	return s.inner.FailGeneration(ctx, input, now)
}

func (s *spyMediaRepo) SyncCuratedAsset(ctx context.Context, entry ManifestEntry, now time.Time) (SyncOutcome, error) {
	s.syncCalls++
	return s.inner.SyncCuratedAsset(ctx, entry, now)
}

type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

func mustReadyAsset(t *testing.T, conceptKey, hash string, usage int64, aliases ...string) MediaAsset {
	t.Helper()
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	slug := strings.NewReplacer(":", "-", "_", "-").Replace(conceptKey)
	asset := MediaAsset{
		SchemaVersion: SchemaVersion,
		StyleVersion:  "editorial-v1",
		ConceptKey:    conceptKey,
		Path:          fmt.Sprintf("senses/editorial-v1/%s-%s.webp", slug, hash),
		Alt:           fmt.Sprintf("Illustration of %s.", conceptKey),
		ContentHash:   hash,
		Aliases:       NormalizeAliases(aliases),
		Tags:          []string{"test"},
		Status:        StatusReady,
		Source:        SourceCurated,
		UsageCount:    usage,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	if err := asset.Validate(); err != nil {
		t.Fatalf("mustReadyAsset(%q) invalid: %v", conceptKey, err)
	}
	return asset
}

func TestNewServiceOptionsAndDefaults(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()

	if _, err := NewService(nil); err == nil {
		t.Fatal("NewService(nil) error = nil, want error")
	}
	if _, err := NewService(repo, nil); err == nil {
		t.Fatal("NewService(repo, nil) error = nil, want error")
	}
	if _, err := NewService(repo, WithClock(nil)); err == nil {
		t.Fatal("NewService(WithClock(nil)) error = nil, want error")
	}
	if _, err := NewService(repo, WithLeaseTokenGenerator(nil)); err == nil {
		t.Fatal("NewService(WithLeaseTokenGenerator(nil)) error = nil, want error")
	}
	if _, err := NewService(repo, WithLeaseDuration(0)); err == nil {
		t.Fatal("NewService(WithLeaseDuration(0)) error = nil, want error")
	}
	if _, err := NewService(repo, WithLeaseDuration(-time.Second)); err == nil {
		t.Fatal("NewService(WithLeaseDuration(-1s)) error = nil, want error")
	}
	if _, err := NewService(repo, WithLeaseDuration(MaxLeaseDuration+time.Millisecond)); err == nil {
		t.Fatal("NewService(WithLeaseDuration(>MaxLeaseDuration)) error = nil, want error")
	}

	svc, err := NewService(repo, WithLeaseDuration(MaxLeaseDuration))
	if err != nil {
		t.Fatalf("NewService(MaxLeaseDuration) unexpected error: %v", err)
	}

	token1, err := svc.newLeaseToken()
	if err != nil {
		t.Fatalf("default token generator error: %v", err)
	}
	token2, err := svc.newLeaseToken()
	if err != nil {
		t.Fatalf("default token generator second call error: %v", err)
	}
	if !strings.HasPrefix(token1, "LEASE-") || len(token1) != len("LEASE-")+32 || token1 == token2 {
		t.Fatalf("unexpected generated tokens: %q, %q", token1, token2)
	}
	if gotNow := svc.now(); gotNow.Location() != time.UTC {
		t.Fatalf("default clock location = %v, want UTC", gotNow.Location())
	}
}

func TestResolveConcepts(t *testing.T) {
	t.Parallel()

	ctx := context.Background()

	t.Run("empty input returns non-nil slices without hitting repo", func(t *testing.T) {
		t.Parallel()
		spy := &spyMediaRepo{inner: NewMemoryRepository()}
		svc, err := NewService(spy)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		res, err := svc.ResolveConcepts(ctx, "editorial-v1", nil)
		if err != nil {
			t.Fatalf("ResolveConcepts() error = %v", err)
		}
		if res.StyleVersion != "editorial-v1" || res.Matched == nil || res.Unmatched == nil || len(res.Matched) != 0 || len(res.Unmatched) != 0 {
			t.Fatalf("unexpected empty result: %+v", res)
		}
		if spy.getManyCalls != 0 || len(spy.findByAliasCalls) != 0 {
			t.Fatalf("expected 0 repo calls, got getMany=%d findAlias=%d", spy.getManyCalls, len(spy.findByAliasCalls))
		}
	})

	t.Run("validation collects batch size, style_version, concept_key, and doc_id errors", func(t *testing.T) {
		t.Parallel()
		svc, err := NewService(NewMemoryRepository())
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		reqs := make([]ConceptRequest, MaxResolveBatchSize+1)
		for i := range reqs {
			reqs[i] = ConceptRequest{ConceptKey: fmt.Sprintf("noun:item_%d", i)}
		}
		reqs[0].ConceptKey = "bad-key"

		_, err = svc.ResolveConcepts(ctx, "BAD_STYLE", reqs)
		if !errors.Is(err, ErrValidation) {
			t.Fatalf("err = %v, want ErrValidation", err)
		}
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("err = %T, want *ValidationError", err)
		}
		for _, field := range []string{"style_version", "requests", "requests[0].concept_key"} {
			if _, ok := valErr.Fields[field]; !ok {
				t.Fatalf("ValidationError.Fields = %v, missing %q", valErr.Fields, field)
			}
		}

		oversized := []ConceptRequest{{ConceptKey: "noun:" + strings.Repeat("x", MaxDocIDBytes)}}
		_, err = svc.ResolveConcepts(ctx, "editorial-v1", oversized)
		if !errors.As(err, &valErr) {
			t.Fatalf("err = %T, want *ValidationError", err)
		}
		if _, ok := valErr.Fields["requests[0].doc_id"]; !ok {
			t.Fatalf("ValidationError.Fields = %v, missing requests[0].doc_id", valErr.Fields)
		}
	})

	t.Run("exact before alias, non-ready falls through, diacritic folding, priority order, and tie-breaking", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)

		// Exact ready asset (must win over alias match with higher usage).
		if err := repo.Seed(mustReadyAsset(t, "noun:pan", "11111111", 1, "skillet")); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(mustReadyAsset(t, "noun:skillet_alt", "22222222", 99, "skillet")); err != nil {
			t.Fatal(err)
		}

		// Non-ready exact records must NOT match exact; they fall through to alias or unmatched.
		if err := repo.Seed(MediaAsset{
			SchemaVersion:  SchemaVersion,
			StyleVersion:   "editorial-v1",
			ConceptKey:     "noun:generating_key",
			Aliases:        []string{"sarten"},
			Tags:           []string{},
			Status:         StatusGenerating,
			Source:         SourceGenerated,
			LeaseToken:     strPtr("tok"),
			LeaseExpiresAt: timePtr(now.Add(time.Minute)),
			CreatedAt:      now,
			UpdatedAt:      now,
		}); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(MediaAsset{
			SchemaVersion: SchemaVersion,
			StyleVersion:  "editorial-v1",
			ConceptKey:    "noun:failed_key",
			Status:        StatusFailed,
			Source:        SourceGenerated,
			LastError:     strPtr("err"),
			CreatedAt:     now,
			UpdatedAt:     now,
		}); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(MediaAsset{
			SchemaVersion: SchemaVersion,
			StyleVersion:  "editorial-v1",
			ConceptKey:    "noun:rejected_key",
			Status:        StatusRejected,
			Source:        SourceGenerated,
			LastError:     strPtr("blocked"),
			CreatedAt:     now,
			UpdatedAt:     now,
		}); err != nil {
			t.Fatal(err)
		}

		// Alias candidates for caller priority & tie-breaking:
		// 1) Caller priority: "first_alias" -> noun:pot (usage 1) beats "second_alias" -> noun:kettle (usage 50).
		if err := repo.Seed(mustReadyAsset(t, "noun:pot", "33333333", 1, "first_alias")); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(mustReadyAsset(t, "noun:kettle", "44444444", 50, "second_alias")); err != nil {
			t.Fatal(err)
		}

		// 2) Tie-breaker 1: POS match beats higher UsageCount with mismatched POS.
		if err := repo.Seed(mustReadyAsset(t, "verb:stir", "55555555", 5, "mix")); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(mustReadyAsset(t, "noun:mixture", "66666666", 500, "mix")); err != nil {
			t.Fatal(err)
		}

		// 3) Tie-breaker 2 & 3: Same POS -> higher UsageCount wins; equal UsageCount -> ConceptKey ASC wins.
		if err := repo.Seed(mustReadyAsset(t, "noun:cup_b", "77777777", 10, "mug")); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(mustReadyAsset(t, "noun:cup_a", "88888888", 10, "mug")); err != nil {
			t.Fatal(err)
		}
		if err := repo.Seed(mustReadyAsset(t, "noun:cup_c", "99999999", 9, "mug")); err != nil {
			t.Fatal(err)
		}

		// Diacritic folding candidate.
		if err := repo.Seed(mustReadyAsset(t, "noun:frying_pan", "aaaaaaaa", 2, "sarten")); err != nil {
			t.Fatal(err)
		}

		svc, err := NewService(repo)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		requests := []ConceptRequest{
			{Term: "pan", PartOfSpeech: "noun", ConceptKey: "noun:pan", Aliases: []string{"skillet"}},
			{Term: "sartén", PartOfSpeech: "noun", ConceptKey: "noun:generating_key", Aliases: []string{"  Sartén  "}},
			{Term: "failed", PartOfSpeech: "noun", ConceptKey: "noun:failed_key", Aliases: []string{"", "   "}},
			{Term: "rejected", PartOfSpeech: "noun", ConceptKey: "noun:rejected_key", Aliases: []string{"missing_alias"}},
			{Term: "pot", PartOfSpeech: "noun", ConceptKey: "noun:unknown_pot", Aliases: []string{"first_alias", "second_alias"}},
			{Term: "mix", PartOfSpeech: "verb", ConceptKey: "verb:blend", Aliases: []string{"mix"}},
			{Term: "mug", PartOfSpeech: "noun", ConceptKey: "noun:tumbler", Aliases: []string{"mug"}},
		}

		res, err := svc.ResolveConcepts(ctx, "editorial-v1", requests)
		if err != nil {
			t.Fatalf("ResolveConcepts() error = %v", err)
		}

		if len(res.Matched) != 5 || len(res.Unmatched) != 2 {
			t.Fatalf("Matched=%d Unmatched=%d, want 5 / 2", len(res.Matched), len(res.Unmatched))
		}

		// Verify caller order preservation in Matched and Unmatched.
		wantMatched := []struct {
			reqKey     string
			matchedKey string
			matchType  MatchType
		}{
			{"noun:pan", "noun:pan", MatchTypeExact},
			{"noun:generating_key", "noun:frying_pan", MatchTypeAlias},
			{"noun:unknown_pot", "noun:pot", MatchTypeAlias},
			{"verb:blend", "verb:stir", MatchTypeAlias},
			{"noun:tumbler", "noun:cup_a", MatchTypeAlias},
		}
		for i, want := range wantMatched {
			got := res.Matched[i]
			if got.Request.ConceptKey != want.reqKey || got.ConceptKey != want.matchedKey || got.MatchType != want.matchType {
				t.Fatalf("Matched[%d] = (%s -> %s, %s), want (%s -> %s, %s)", i, got.Request.ConceptKey, got.ConceptKey, got.MatchType, want.reqKey, want.matchedKey, want.matchType)
			}
			if got.Asset.ConceptKey != want.matchedKey {
				t.Fatalf("Matched[%d].Asset.ConceptKey = %q, want %q", i, got.Asset.ConceptKey, want.matchedKey)
			}
		}

		if res.Unmatched[0].ConceptKey != "noun:failed_key" || res.Unmatched[1].ConceptKey != "noun:rejected_key" {
			t.Fatalf("Unmatched order mismatch: %+v", res.Unmatched)
		}
	})

	t.Run("chunks distinct aliases into batches of at most AliasQueryChunkSize", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		if err := repo.Seed(mustReadyAsset(t, "noun:target", "abcdef12", 4, "alias_22")); err != nil {
			t.Fatal(err)
		}
		spy := &spyMediaRepo{inner: repo}
		svc, err := NewService(spy)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		aliases := make([]string, 0, 25)
		for i := range 23 {
			aliases = append(aliases, fmt.Sprintf("alias_%02d", i))
		}
		// Include duplicates and diacritic variants that collapse to existing entries.
		aliases = append(aliases, "ALIAS_00", "álías_01", "")

		res, err := svc.ResolveConcepts(ctx, "editorial-v1", []ConceptRequest{
			{Term: "target", PartOfSpeech: "noun", ConceptKey: "noun:missing", Aliases: aliases},
		})
		if err != nil {
			t.Fatalf("ResolveConcepts() error = %v", err)
		}
		if len(res.Matched) != 1 || res.Matched[0].ConceptKey != "noun:target" {
			t.Fatalf("Matched = %+v, want noun:target", res.Matched)
		}
		if len(spy.findByAliasCalls) != 3 {
			t.Fatalf("FindReadyByAliases call count = %d, want 3 (23 distinct aliases / 10)", len(spy.findByAliasCalls))
		}
		wantLens := []int{10, 10, 3}
		for i, chunk := range spy.findByAliasCalls {
			if len(chunk) > AliasQueryChunkSize || len(chunk) != wantLens[i] {
				t.Fatalf("chunk[%d] len = %d, want %d (<= %d)", i, len(chunk), wantLens[i], AliasQueryChunkSize)
			}
		}
	})

	t.Run("defensively ignores non-ready or wrong-style docs returned by custom repo", func(t *testing.T) {
		t.Parallel()
		wrongStyle := mustReadyAsset(t, "noun:other", "12345678", 10, "alias_hit")
		wrongStyle.StyleVersion = "other-v2"
		wrongStyle.Path = "senses/other-v2/noun-other-12345678.webp"

		notReady := mustReadyAsset(t, "noun:not_ready", "87654321", 10, "alias_hit")
		notReady.Status = StatusFailed

		spy := &spyMediaRepo{
			inner: NewMemoryRepository(),
			overrideGetMany: func(_ context.Context, _ string, _ []string) (map[string]MediaAsset, error) {
				return map[string]MediaAsset{"noun:other": wrongStyle}, nil
			},
			overrideFindReadyAlias: func(_ context.Context, _ string, _ []string) ([]MediaAsset, error) {
				return []MediaAsset{wrongStyle, notReady}, nil
			},
		}
		svc, err := NewService(spy)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		res, err := svc.ResolveConcepts(ctx, "editorial-v1", []ConceptRequest{
			{Term: "other", PartOfSpeech: "noun", ConceptKey: "noun:other", Aliases: []string{"alias_hit"}},
		})
		if err != nil {
			t.Fatalf("ResolveConcepts() error = %v", err)
		}
		if len(res.Matched) != 0 || len(res.Unmatched) != 1 {
			t.Fatalf("expected unmatched fallback when custom repo returned invalid style/status, got %+v", res)
		}
	})
}

func TestClaimForGenerationConcurrencyAndValidation(t *testing.T) {
	t.Parallel()

	ctx := context.Background()

	t.Run("16 concurrent workers race on same concept: 1 claimed, 15 already_generating with redacted token", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		clock := &fakeClock{now: time.Date(2026, 12, 23, 13, 0, 0, 0, time.UTC)}
		var seq atomic.Int64
		svc, err := NewService(
			repo,
			WithClock(clock.Now),
			WithLeaseTokenGenerator(func() (string, error) {
				return fmt.Sprintf("LEASE-%04d", seq.Add(1)), nil
			}),
		)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		const workers = 16
		results := make(chan ClaimResult, workers)
		errs := make(chan error, workers)

		var start sync.WaitGroup
		start.Add(1)
		var wg sync.WaitGroup
		for i := range workers {
			wg.Add(1)
			go func(id int) {
				defer wg.Done()
				start.Wait()
				uid := fmt.Sprintf("user-%d", id)
				res, claimErr := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:spoon", &uid)
				if claimErr != nil {
					errs <- claimErr
					return
				}
				results <- res
			}(i)
		}
		start.Done()
		wg.Wait()
		close(results)
		close(errs)

		for claimErr := range errs {
			t.Fatalf("unexpected concurrent ClaimForGeneration error: %v", claimErr)
		}

		var claimedCount, alreadyCount int
		for res := range results {
			switch res.Outcome {
			case ClaimOutcomeClaimed:
				claimedCount++
				if res.LeaseToken == "" || res.Asset.LeaseToken == nil || *res.Asset.LeaseToken != res.LeaseToken {
					t.Fatalf("claimed result missing lease token: %+v", res)
				}
			case ClaimOutcomeAlreadyGenerating:
				alreadyCount++
				if res.LeaseToken != "" || res.Asset.LeaseToken != nil {
					t.Fatalf("already_generating leaked lease token: %+v", res)
				}
				if res.LeaseExpiresAt == nil || !res.LeaseExpiresAt.Equal(clock.Now().Add(DefaultLeaseDuration)) {
					t.Fatalf("already_generating missing LeaseExpiresAt: %+v", res)
				}
			default:
				t.Fatalf("unexpected outcome: %+v", res)
			}
		}

		if claimedCount != 1 || alreadyCount != workers-1 {
			t.Fatalf("claimed=%d already_generating=%d, want 1 / %d", claimedCount, alreadyCount, workers-1)
		}
	})

	t.Run("validation rejects bad style, concept_key, empty owner_user_id, and generator failures", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		svc, err := NewService(repo)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		emptyUID := ""
		_, err = svc.ClaimForGeneration(ctx, "BAD", "invalid", &emptyUID)
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("err = %T, want *ValidationError", err)
		}
		for _, field := range []string{"style_version", "concept_key", "owner_user_id"} {
			if _, ok := valErr.Fields[field]; !ok {
				t.Fatalf("ValidationError.Fields = %v, missing %q", valErr.Fields, field)
			}
		}

		badGenSvc, err := NewService(repo, WithLeaseTokenGenerator(func() (string, error) {
			return "   ", nil
		}))
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}
		if _, err := badGenSvc.ClaimForGeneration(ctx, "editorial-v1", "noun:spoon", nil); err == nil {
			t.Fatal("expected error for blank generated lease token")
		}

		errGenSvc, err := NewService(repo, WithLeaseTokenGenerator(func() (string, error) {
			return "", errors.New("rng failure")
		}))
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}
		if _, err := errGenSvc.ClaimForGeneration(ctx, "editorial-v1", "noun:spoon", nil); err == nil {
			t.Fatal("expected error when lease token generator fails")
		}
	})
}

func TestLeaseRecoveryCompleteAndFailLifecycles(t *testing.T) {
	t.Parallel()

	ctx := context.Background()

	t.Run("expired lease recovery fences out stale worker", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		clock := &fakeClock{now: time.Date(2026, 12, 23, 14, 0, 0, 0, time.UTC)}
		var seq atomic.Int64
		svc, err := NewService(
			repo,
			WithClock(clock.Now),
			WithLeaseDuration(2*time.Minute),
			WithLeaseTokenGenerator(func() (string, error) {
				return fmt.Sprintf("LEASE-%d", seq.Add(1)), nil
			}),
		)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		first, err := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:spoon", strPtr("worker-1"))
		if err != nil || first.Outcome != ClaimOutcomeClaimed {
			t.Fatalf("first claim failed: res=%+v err=%v", first, err)
		}

		clock.Advance(3 * time.Minute)
		second, err := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:spoon", strPtr("worker-2"))
		if err != nil || second.Outcome != ClaimOutcomeClaimed || second.LeaseToken == first.LeaseToken {
			t.Fatalf("second reclaim failed: res=%+v err=%v", second, err)
		}

		// Stale worker gets ErrLeaseLost on both CompleteGeneration and FailGeneration.
		_, err = svc.CompleteGeneration(ctx, CompleteGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:spoon",
			LeaseToken:   first.LeaseToken,
			Path:         "senses/editorial-v1/noun-spoon-17a8aa1a.webp",
			Alt:          "A spoon.",
			ContentHash:  "17a8aa1a",
		})
		if !errors.Is(err, ErrLeaseLost) {
			t.Fatalf("stale CompleteGeneration err = %v, want ErrLeaseLost", err)
		}

		_, err = svc.FailGeneration(ctx, FailGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:spoon",
			LeaseToken:   first.LeaseToken,
			Reason:       "timed out",
		})
		if !errors.Is(err, ErrLeaseLost) {
			t.Fatalf("stale FailGeneration err = %v, want ErrLeaseLost", err)
		}

		// Active worker completes cleanly.
		done, err := svc.CompleteGeneration(ctx, CompleteGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:spoon",
			LeaseToken:   second.LeaseToken,
			Path:         "senses/editorial-v1/noun-spoon-17a8aa1a.webp",
			Alt:          "A stainless steel spoon.",
			ContentHash:  "17a8aa1a",
			Aliases:      []string{"cuchara"},
			Tags:         []string{"kitchen"},
		})
		if err != nil {
			t.Fatalf("active CompleteGeneration error = %v", err)
		}
		if done.Status != StatusReady || done.LeaseToken != nil {
			t.Fatalf("unexpected completed asset: %+v", done)
		}
	})

	t.Run("complete past lease expiry succeeds when unclaimed, and merges aliases and tags", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		clock := &fakeClock{now: time.Date(2026, 12, 23, 14, 0, 0, 0, time.UTC)}
		svc, err := NewService(
			repo,
			WithClock(clock.Now),
			WithLeaseTokenGenerator(func() (string, error) { return "LEASE-ONLY", nil }),
		)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		claim, err := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:fork", nil)
		if err != nil || claim.Outcome != ClaimOutcomeClaimed {
			t.Fatalf("claim failed: %+v err=%v", claim, err)
		}

		// Seeded aliases/tags on failed/reclaimed or prior record should merge; simulate via fail+reclaim or complete directly.
		clock.Advance(10 * time.Minute)
		completed, err := svc.CompleteGeneration(ctx, CompleteGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:fork",
			LeaseToken:   claim.LeaseToken,
			Path:         "senses/editorial-v1/noun-fork-11223344.webp",
			Alt:          "A silver dinner fork.",
			ContentHash:  "11223344",
			Aliases:      []string{"  Tenedor ", "tenedor", "fork"},
			Tags:         []string{"Utensil", "kitchen"},
		})
		if err != nil {
			t.Fatalf("CompleteGeneration() past expiry error = %v", err)
		}
		if !slices.Equal(completed.Aliases, []string{"fork", "tenedor"}) {
			t.Fatalf("Aliases = %v, want [fork tenedor]", completed.Aliases)
		}
		if !slices.Equal(completed.Tags, []string{"kitchen", "utensil"}) {
			t.Fatalf("Tags = %v, want [kitchen utensil]", completed.Tags)
		}
	})

	t.Run("fail then re-claim then complete full retry lifecycle", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		clock := &fakeClock{now: time.Date(2026, 12, 23, 15, 0, 0, 0, time.UTC)}
		var seq atomic.Int64
		svc, err := NewService(
			repo,
			WithClock(clock.Now),
			WithLeaseTokenGenerator(func() (string, error) {
				return fmt.Sprintf("LEASE-RETRY-%d", seq.Add(1)), nil
			}),
		)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		claim1, err := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:knife", strPtr("user-1"))
		if err != nil {
			t.Fatalf("first claim error = %v", err)
		}

		clock.Advance(10 * time.Second)
		failed, err := svc.FailGeneration(ctx, FailGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:knife",
			LeaseToken:   claim1.LeaseToken,
			Reason:       "vertex rate limit",
		})
		if err != nil {
			t.Fatalf("FailGeneration() error = %v", err)
		}
		if failed.Status != StatusFailed || failed.LastError == nil || *failed.LastError != "vertex rate limit" {
			t.Fatalf("unexpected failed state: %+v", failed)
		}

		clock.Advance(10 * time.Second)
		claim2, err := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:knife", strPtr("user-2"))
		if err != nil || claim2.Outcome != ClaimOutcomeClaimed {
			t.Fatalf("re-claim error = %v res=%+v", err, claim2)
		}
		if claim2.Asset.LastError != nil {
			t.Fatalf("re-claim did not clear LastError: %+v", claim2.Asset)
		}

		clock.Advance(10 * time.Second)
		ready, err := svc.CompleteGeneration(ctx, CompleteGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:knife",
			LeaseToken:   claim2.LeaseToken,
			Path:         "senses/editorial-v1/noun-knife-abcdef01.webp",
			Alt:          "A chef's kitchen knife.",
			ContentHash:  "abcdef01",
			Aliases:      []string{"cuchillo"},
			Tags:         []string{"cutlery"},
		})
		if err != nil {
			t.Fatalf("CompleteGeneration() error = %v", err)
		}
		if ready.Status != StatusReady || *ready.CreatedByUserID != "user-1" || ready.LeaseToken != nil {
			t.Fatalf("unexpected ready state: %+v", ready)
		}
	})

	t.Run("missing record and validation errors on CompleteGeneration and FailGeneration", func(t *testing.T) {
		t.Parallel()
		svc, err := NewService(NewMemoryRepository())
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		_, err = svc.CompleteGeneration(ctx, CompleteGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:missing",
			LeaseToken:   "LEASE-1",
		})
		if !errors.Is(err, ErrRecordNotFound) {
			t.Fatalf("CompleteGeneration(missing) err = %v, want ErrRecordNotFound", err)
		}

		_, err = svc.FailGeneration(ctx, FailGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:missing",
			LeaseToken:   "LEASE-1",
		})
		if !errors.Is(err, ErrRecordNotFound) {
			t.Fatalf("FailGeneration(missing) err = %v, want ErrRecordNotFound", err)
		}

		var valErr *ValidationError
		_, err = svc.CompleteGeneration(ctx, CompleteGenerationInput{
			StyleVersion: "BAD",
			ConceptKey:   "bad",
			LeaseToken:   " LEASE-1 ",
		})
		if !errors.As(err, &valErr) {
			t.Fatalf("CompleteGeneration(invalid) err = %T, want *ValidationError", err)
		}
		for _, field := range []string{"style_version", "concept_key", "lease_token"} {
			if _, ok := valErr.Fields[field]; !ok {
				t.Fatalf("CompleteGeneration ValidationError.Fields = %v, missing %q", valErr.Fields, field)
			}
		}

		_, err = svc.FailGeneration(ctx, FailGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:spoon",
			LeaseToken:   "  ",
		})
		if !errors.As(err, &valErr) || valErr.Fields["lease_token"] == "" {
			t.Fatalf("FailGeneration(blank token) err = %v, want lease_token validation error", err)
		}
	})
}

func TestSyncCuratedAssets(t *testing.T) {
	t.Parallel()

	ctx := context.Background()

	t.Run("idempotent Created -> Unchanged -> Updated -> SkippedRejected", func(t *testing.T) {
		t.Parallel()
		repo := NewMemoryRepository()
		clock := &fakeClock{now: time.Date(2026, 12, 23, 16, 0, 0, 0, time.UTC)}
		svc, err := NewService(repo, WithClock(clock.Now))
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		rejected := mustReadyAsset(t, "noun:blocked", "cccccccc", 3)
		rejected.Status = StatusRejected
		rejected.LastError = strPtr("moderated")
		if err := repo.Seed(rejected); err != nil {
			t.Fatal(err)
		}

		e1 := ManifestEntry{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:bowl",
			Path:         "senses/editorial-v1/noun-bowl-02340ef1.webp",
			Alt:          "A ceramic mixing bowl.",
			ContentHash:  "02340ef1",
		}
		e2 := ManifestEntry{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:blocked",
			Path:         "senses/editorial-v1/noun-blocked-cccccccc.webp",
			Alt:          "Blocked concept.",
			ContentHash:  "cccccccc",
		}

		// First sync: creates noun:bowl, skips rejected noun:blocked.
		s1, err := svc.SyncCuratedAssets(ctx, []ManifestEntry{e1, e2})
		if err != nil {
			t.Fatalf("first SyncCuratedAssets() error = %v", err)
		}
		if s1 != (SyncSummary{Total: 2, Created: 1, SkippedRejected: 1}) {
			t.Fatalf("first summary = %+v, want Total=2 Created=1 SkippedRejected=1", s1)
		}

		// Second sync with same entries: unchanged + skipped_rejected.
		s2, err := svc.SyncCuratedAssets(ctx, []ManifestEntry{e1, e2})
		if err != nil {
			t.Fatalf("second SyncCuratedAssets() error = %v", err)
		}
		if s2 != (SyncSummary{Total: 2, Unchanged: 1, SkippedRejected: 1}) {
			t.Fatalf("second summary = %+v, want Total=2 Unchanged=1 SkippedRejected=1", s2)
		}

		// Third sync with updated Alt/hash on e1: updated + skipped_rejected.
		clock.Advance(time.Minute)
		e1Updated := e1
		e1Updated.Path = "senses/editorial-v1/noun-bowl-99999999.webp"
		e1Updated.ContentHash = "99999999"
		e1Updated.Alt = "An updated ceramic mixing bowl."
		s3, err := svc.SyncCuratedAssets(ctx, []ManifestEntry{e1Updated, e2})
		if err != nil {
			t.Fatalf("third SyncCuratedAssets() error = %v", err)
		}
		if s3 != (SyncSummary{Total: 2, Updated: 1, SkippedRejected: 1}) {
			t.Fatalf("third summary = %+v, want Total=2 Updated=1 SkippedRejected=1", s3)
		}
	})

	t.Run("rejects duplicates and invalid entries before writing any entry", func(t *testing.T) {
		t.Parallel()
		spy := &spyMediaRepo{inner: NewMemoryRepository()}
		svc, err := NewService(spy)
		if err != nil {
			t.Fatalf("NewService() error = %v", err)
		}

		entries := []ManifestEntry{
			{
				StyleVersion: "editorial-v1",
				ConceptKey:   "noun:bowl",
				Path:         "senses/editorial-v1/noun-bowl-02340ef1.webp",
				Alt:          "Bowl one.",
				ContentHash:  "02340ef1",
			},
			{
				StyleVersion: "editorial-v1",
				ConceptKey:   "noun:bowl",
				Path:         "senses/editorial-v1/noun-bowl-11111111.webp",
				Alt:          "Bowl two.",
				ContentHash:  "11111111",
			},
		}

		_, err = svc.SyncCuratedAssets(ctx, entries)
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("err = %T, want *ValidationError", err)
		}
		if _, ok := valErr.Fields["assets[1].concept_key"]; !ok {
			t.Fatalf("ValidationError.Fields = %v, missing assets[1].concept_key", valErr.Fields)
		}
		if spy.syncCalls != 0 {
			t.Fatalf("SyncCuratedAsset called %d times, want 0 when pre-flight validation fails", spy.syncCalls)
		}
	})
}

func TestListByStatus(t *testing.T) {
	t.Parallel()

	ctx := context.Background()
	repo := NewMemoryRepository()
	base := time.Date(2026, 12, 23, 17, 0, 0, 0, time.UTC)

	seedFailed := func(key string, updatedAt time.Time) {
		t.Helper()
		if err := repo.Seed(MediaAsset{
			SchemaVersion: SchemaVersion,
			StyleVersion:  "editorial-v1",
			ConceptKey:    key,
			Status:        StatusFailed,
			Source:        SourceGenerated,
			LastError:     strPtr("err"),
			CreatedAt:     base,
			UpdatedAt:     updatedAt,
		}); err != nil {
			t.Fatal(err)
		}
	}

	seedFailed("noun:older", base)
	seedFailed("noun:tie_b", base.Add(2*time.Minute))
	seedFailed("noun:tie_a", base.Add(2*time.Minute))
	seedFailed("noun:newest", base.Add(5*time.Minute))
	if err := repo.Seed(mustReadyAsset(t, "noun:ready_one", "12345678", 1)); err != nil {
		t.Fatal(err)
	}

	spy := &spyMediaRepo{inner: repo}
	svc, err := NewService(spy)
	if err != nil {
		t.Fatalf("NewService() error = %v", err)
	}

	// Default limit (0 -> DefaultListLimit), ordered by UpdatedAt DESC then ConceptKey ASC.
	items, err := svc.ListByStatus(ctx, "editorial-v1", StatusFailed, 0)
	if err != nil {
		t.Fatalf("ListByStatus() error = %v", err)
	}
	if len(spy.listLimits) != 1 || spy.listLimits[0] != DefaultListLimit {
		t.Fatalf("forwarded limit = %v, want [%d]", spy.listLimits, DefaultListLimit)
	}
	wantOrder := []string{"noun:newest", "noun:tie_a", "noun:tie_b", "noun:older"}
	if len(items) != len(wantOrder) {
		t.Fatalf("len(items) = %d, want %d", len(items), len(wantOrder))
	}
	for i, wantKey := range wantOrder {
		if items[i].ConceptKey != wantKey {
			t.Fatalf("items[%d].ConceptKey = %q, want %q", i, items[i].ConceptKey, wantKey)
		}
	}

	// Custom limit truncates cleanly.
	limited, err := svc.ListByStatus(ctx, "editorial-v1", StatusFailed, 2)
	if err != nil {
		t.Fatalf("ListByStatus(limit=2) error = %v", err)
	}
	if len(limited) != 2 || limited[0].ConceptKey != "noun:newest" || limited[1].ConceptKey != "noun:tie_a" {
		t.Fatalf("unexpected truncated list: %+v", limited)
	}

	// Empty result returns non-nil empty slice.
	empty, err := svc.ListByStatus(ctx, "editorial-v1", StatusRejected, 10)
	if err != nil {
		t.Fatalf("ListByStatus(empty) error = %v", err)
	}
	if empty == nil || len(empty) != 0 {
		t.Fatalf("empty = %#v, want non-nil empty slice", empty)
	}

	// Invalid inputs collected into *ValidationError.
	for _, limit := range []int{-1, MaxListLimit + 1} {
		_, err = svc.ListByStatus(ctx, "BAD", Status("unknown"), limit)
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("limit=%d err = %T, want *ValidationError", limit, err)
		}
		for _, field := range []string{"style_version", "status", "limit"} {
			if _, ok := valErr.Fields[field]; !ok {
				t.Fatalf("limit=%d ValidationError.Fields = %v, missing %q", limit, valErr.Fields, field)
			}
		}
	}
}

func TestContextCancellationPropagation(t *testing.T) {
	t.Parallel()

	repo := NewMemoryRepository()
	if err := repo.Seed(mustReadyAsset(t, "noun:pan", "11111111", 1, "skillet")); err != nil {
		t.Fatal(err)
	}
	svc, err := NewService(repo)
	if err != nil {
		t.Fatalf("NewService() error = %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	if _, err := svc.ResolveConcepts(ctx, "editorial-v1", []ConceptRequest{{ConceptKey: "noun:pan"}}); !errors.Is(err, context.Canceled) {
		t.Fatalf("ResolveConcepts(canceled) err = %v, want context.Canceled", err)
	}
	if _, err := svc.ClaimForGeneration(ctx, "editorial-v1", "noun:cup", nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("ClaimForGeneration(canceled) err = %v, want context.Canceled", err)
	}
	if _, err := svc.CompleteGeneration(ctx, CompleteGenerationInput{
		StyleVersion: "editorial-v1",
		ConceptKey:   "noun:cup",
		LeaseToken:   "LEASE-1",
	}); !errors.Is(err, context.Canceled) {
		t.Fatalf("CompleteGeneration(canceled) err = %v, want context.Canceled", err)
	}
	if _, err := svc.FailGeneration(ctx, FailGenerationInput{
		StyleVersion: "editorial-v1",
		ConceptKey:   "noun:cup",
		LeaseToken:   "LEASE-1",
	}); !errors.Is(err, context.Canceled) {
		t.Fatalf("FailGeneration(canceled) err = %v, want context.Canceled", err)
	}
	if _, err := svc.SyncCuratedAssets(ctx, []ManifestEntry{{
		StyleVersion: "editorial-v1",
		ConceptKey:   "noun:bowl",
		Path:         "senses/editorial-v1/noun-bowl-02340ef1.webp",
		Alt:          "A bowl.",
		ContentHash:  "02340ef1",
	}}); !errors.Is(err, context.Canceled) {
		t.Fatalf("SyncCuratedAssets(canceled) err = %v, want context.Canceled", err)
	}
	if _, err := svc.ListByStatus(ctx, "editorial-v1", StatusReady, 10); !errors.Is(err, context.Canceled) {
		t.Fatalf("ListByStatus(canceled) err = %v, want context.Canceled", err)
	}
	if _, err := repo.FindReadyByAliases(ctx, "editorial-v1", []string{"skillet"}); !errors.Is(err, context.Canceled) {
		t.Fatalf("MemoryRepository.FindReadyByAliases(canceled) err = %v, want context.Canceled", err)
	}
}
