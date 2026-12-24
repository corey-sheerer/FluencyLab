package media

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func strPtr(s string) *string {
	return &s
}

func timePtr(t time.Time) *time.Time {
	return &t
}

func baseReadyAsset() MediaAsset {
	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	return MediaAsset{
		SchemaVersion: SchemaVersion,
		StyleVersion:  "editorial-v1",
		ConceptKey:    "noun:frying_pan",
		Path:          "senses/editorial-v1/noun-frying-pan-1b4542f6.webp",
		Alt:           "A shallow frying pan used on the stovetop.",
		ContentHash:   "1b4542f6",
		Aliases:       []string{"sarten", "skillet"},
		Tags:          []string{"cookware", "kitchen"},
		Status:        StatusReady,
		Source:        SourceCurated,
		UsageCount:    1,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
}

func TestValueObjectsValid(t *testing.T) {
	t.Parallel()

	for _, s := range []Status{StatusReady, StatusGenerating, StatusFailed, StatusRejected} {
		if !s.Valid() {
			t.Fatalf("Status(%q).Valid() = false, want true", s)
		}
	}
	if Status("unknown").Valid() {
		t.Fatal("Status(\"unknown\").Valid() = true, want false")
	}

	for _, src := range []Source{SourceCurated, SourceGenerated} {
		if !src.Valid() {
			t.Fatalf("Source(%q).Valid() = false, want true", src)
		}
	}
	if Source("imported").Valid() {
		t.Fatal("Source(\"imported\").Valid() = true, want false")
	}

	for _, o := range []ClaimOutcome{ClaimOutcomeClaimed, ClaimOutcomeReady, ClaimOutcomeAlreadyGenerating, ClaimOutcomeRejected} {
		if !o.Valid() {
			t.Fatalf("ClaimOutcome(%q).Valid() = false, want true", o)
		}
	}
	if ClaimOutcome("other").Valid() {
		t.Fatal("ClaimOutcome(\"other\").Valid() = true, want false")
	}

	for _, o := range []SyncOutcome{SyncOutcomeCreated, SyncOutcomeUpdated, SyncOutcomeUnchanged, SyncOutcomeSkippedRejected} {
		if !o.Valid() {
			t.Fatalf("SyncOutcome(%q).Valid() = false, want true", o)
		}
	}
	if SyncOutcome("deleted").Valid() {
		t.Fatal("SyncOutcome(\"deleted\").Valid() = true, want false")
	}

	for _, m := range []MatchType{MatchTypeExact, MatchTypeAlias} {
		if !m.Valid() {
			t.Fatalf("MatchType(%q).Valid() = false, want true", m)
		}
	}
	if MatchType("fuzzy").Valid() {
		t.Fatal("MatchType(\"fuzzy\").Valid() = true, want false")
	}
}

func TestDocID(t *testing.T) {
	t.Parallel()

	longSlug := strings.Repeat("a", MaxDocIDBytes)
	tests := []struct {
		name         string
		styleVersion string
		conceptKey   string
		wantID       string
		wantErrField string
	}{
		{
			name:         "valid simple",
			styleVersion: "editorial-v1",
			conceptKey:   "noun:frying_pan",
			wantID:       "editorial-v1__noun-frying_pan",
		},
		{
			name:         "exact max doc id bytes",
			styleVersion: "v1",
			conceptKey:   "noun:" + strings.Repeat("x", MaxDocIDBytes-len("v1__noun-")),
			wantID:       "v1__noun-" + strings.Repeat("x", MaxDocIDBytes-len("v1__noun-")),
		},
		{
			name:         "invalid style version",
			styleVersion: "Editorial_V1",
			conceptKey:   "noun:bowl",
			wantErrField: "style_version",
		},
		{
			name:         "invalid concept key",
			styleVersion: "editorial-v1",
			conceptKey:   "bowl",
			wantErrField: "concept_key",
		},
		{
			name:         "exceeds max doc id bytes",
			styleVersion: "editorial-v1",
			conceptKey:   "noun:" + longSlug,
			wantErrField: "doc_id",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			got, err := DocID(tt.styleVersion, tt.conceptKey)
			if tt.wantErrField == "" {
				if err != nil {
					t.Fatalf("DocID() unexpected error: %v", err)
				}
				if got != tt.wantID {
					t.Fatalf("DocID() = %q, want %q", got, tt.wantID)
				}
				return
			}
			if !errors.Is(err, ErrValidation) {
				t.Fatalf("DocID() err = %v, want ErrValidation", err)
			}
			var valErr *ValidationError
			if !errors.As(err, &valErr) {
				t.Fatalf("DocID() err = %T, want *ValidationError", err)
			}
			if _, ok := valErr.Fields[tt.wantErrField]; !ok {
				t.Fatalf("DocID() fields = %v, want key %q", valErr.Fields, tt.wantErrField)
			}
		})
	}
}

func TestCloneMediaAssetAndProjection(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	orig := MediaAsset{
		SchemaVersion:    SchemaVersion,
		StyleVersion:     "editorial-v1",
		ConceptKey:       "noun:bowl",
		Path:             "senses/editorial-v1/noun-bowl-02340ef1.webp",
		Alt:              "A ceramic mixing bowl.",
		ContentHash:      "02340ef1",
		Aliases:          nil,
		Tags:             []string{"kitchen"},
		Status:           StatusGenerating,
		Source:           SourceGenerated,
		CreatedByUserID:  strPtr("user-1"),
		LeaseToken:       strPtr("lease-1"),
		LeaseOwnerUserID: strPtr("user-1"),
		LeaseExpiresAt:   timePtr(now),
		LastError:        strPtr("transient"),
	}

	cloned := CloneMediaAsset(orig)
	if cloned.Aliases == nil || len(cloned.Aliases) != 0 {
		t.Fatalf("cloned.Aliases = %#v, want non-nil empty slice", cloned.Aliases)
	}
	cloned.Tags[0] = "mutated"
	*cloned.CreatedByUserID = "user-2"
	*cloned.LeaseToken = "lease-2"
	*cloned.LeaseOwnerUserID = "user-2"
	*cloned.LeaseExpiresAt = now.Add(time.Hour)
	*cloned.LastError = "other"

	if orig.Tags[0] != "kitchen" || *orig.CreatedByUserID != "user-1" || *orig.LeaseToken != "lease-1" || *orig.LeaseOwnerUserID != "user-1" || !orig.LeaseExpiresAt.Equal(now) || *orig.LastError != "transient" {
		t.Fatalf("CloneMediaAsset mutated original: %+v", orig)
	}

	va := orig.ToVisualAsset()
	if va.Path != orig.Path || va.ConceptKey != orig.ConceptKey || va.Alt != orig.Alt || va.StyleVersion != orig.StyleVersion {
		t.Fatalf("ToVisualAsset() = %+v, mismatch with %+v", va, orig)
	}
}

func TestMediaAssetValidate(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)

	tooManyAliases := make([]string, MaxAliases+1)
	for i := range tooManyAliases {
		tooManyAliases[i] = strings.Repeat("a", 2) + string(rune('a'+(i%26))) + string(rune('a'+(i/26)))
	}
	tooManyTags := make([]string, MaxTags+1)
	for i := range tooManyTags {
		tooManyTags[i] = strings.Repeat("t", 2) + string(rune('a'+(i%26))) + string(rune('a'+(i/26)))
	}

	tests := []struct {
		name       string
		mutate     func(*MediaAsset)
		wantFields []string
	}{
		{
			name:   "valid ready curated asset",
			mutate: func(a *MediaAsset) {},
		},
		{
			name: "valid generating asset with minimal fields",
			mutate: func(a *MediaAsset) {
				a.Status = StatusGenerating
				a.Source = SourceGenerated
				a.Path = ""
				a.Alt = ""
				a.ContentHash = ""
				a.CreatedByUserID = strPtr("user-123")
				a.LeaseToken = strPtr("lease-abc")
				a.LeaseOwnerUserID = strPtr("user-123")
				a.LeaseExpiresAt = timePtr(now.Add(2 * time.Minute))
			},
		},
		{
			name: "valid failed asset with last_error",
			mutate: func(a *MediaAsset) {
				a.Status = StatusFailed
				a.Source = SourceGenerated
				a.Path = ""
				a.Alt = ""
				a.ContentHash = ""
				a.LastError = strPtr("vertex generation timeout")
			},
		},
		{
			name: "valid rejected asset with partial visual fields",
			mutate: func(a *MediaAsset) {
				a.Status = StatusRejected
				a.Source = SourceGenerated
				a.LastError = strPtr("policy violation")
			},
		},
		{
			name: "invalid schema version, status, source, usage_count",
			mutate: func(a *MediaAsset) {
				a.SchemaVersion = "2.0"
				a.Status = Status("archived")
				a.Source = Source("manual")
				a.UsageCount = -1
			},
			wantFields: []string{"schema_version", "status", "source", "usage_count"},
		},
		{
			name: "invalid doc_id length",
			mutate: func(a *MediaAsset) {
				a.ConceptKey = "noun:" + strings.Repeat("k", MaxDocIDBytes)
			},
			wantFields: []string{"doc_id"},
		},
		{
			name: "non-nil empty created_by_user_id and invalid lease_owner_user_id",
			mutate: func(a *MediaAsset) {
				a.Status = StatusGenerating
				a.LeaseToken = strPtr("tok")
				a.LeaseExpiresAt = timePtr(now.Add(time.Minute))
				a.CreatedByUserID = strPtr("")
				a.LeaseOwnerUserID = strPtr("bad/user")
			},
			wantFields: []string{"created_by_user_id", "lease_owner_user_id"},
		},
		{
			name: "ready missing visual fields and mismatched hash",
			mutate: func(a *MediaAsset) {
				a.Path = "senses/other-style/noun-frying-pan-1b4542f6.webp"
				a.Alt = "   "
				a.ContentHash = "deadbeef"
			},
			wantFields: []string{"style_version", "alt", "content_hash"},
		},
		{
			name: "non-ready invalid partial visual fields",
			mutate: func(a *MediaAsset) {
				a.Status = StatusFailed
				a.Path = "senses/other-v1/noun-frying-pan-1b4542f6.webp"
				a.Alt = " untrimmed "
				a.ContentHash = "deadbeef"
			},
			wantFields: []string{"path", "alt", "content_hash"},
		},
		{
			name: "generating missing lease token and zero expires_at",
			mutate: func(a *MediaAsset) {
				a.Status = StatusGenerating
				a.LeaseToken = strPtr("   ")
				a.LeaseExpiresAt = timePtr(time.Time{})
				a.LastError = strPtr("should not exist")
			},
			wantFields: []string{"lease_token", "lease_expires_at", "last_error"},
		},
		{
			name: "ready with leftover lease fields and last_error",
			mutate: func(a *MediaAsset) {
				a.LeaseToken = strPtr("stale")
				a.LeaseOwnerUserID = strPtr("user-1")
				a.LeaseExpiresAt = timePtr(now)
				a.LastError = strPtr("stale err")
			},
			wantFields: []string{"lease_token", "lease_owner_user_id", "lease_expires_at", "last_error"},
		},
		{
			name: "failed with untrimmed or too-long last_error",
			mutate: func(a *MediaAsset) {
				a.Status = StatusFailed
				a.LastError = strPtr(strings.Repeat("e", MaxLastErrorRunes+1))
			},
			wantFields: []string{"last_error"},
		},
		{
			name: "failed with blank last_error",
			mutate: func(a *MediaAsset) {
				a.Status = StatusFailed
				a.LastError = strPtr("  ")
			},
			wantFields: []string{"last_error"},
		},
		{
			name: "aliases and tags normalization, duplicate, rune limit, and empty checks",
			mutate: func(a *MediaAsset) {
				a.Aliases = []string{"", "Sartén", "ok", "ok", strings.Repeat("x", MaxTermRunes+1)}
				a.Tags = []string{"  spaced"}
			},
			wantFields: []string{"aliases[0]", "aliases[1]", "aliases[3]", "aliases[4]", "tags[0]"},
		},
		{
			name: "aliases and tags exceed max count",
			mutate: func(a *MediaAsset) {
				a.Aliases = tooManyAliases
				a.Tags = tooManyTags
			},
			wantFields: []string{"aliases", "tags"},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			asset := baseReadyAsset()
			tt.mutate(&asset)
			err := asset.Validate()

			if len(tt.wantFields) == 0 {
				if err != nil {
					var valErr *ValidationError
					if errors.As(err, &valErr) {
						t.Fatalf("Validate() unexpected error fields: %v", valErr.Fields)
					}
					t.Fatalf("Validate() unexpected error: %v", err)
				}
				return
			}

			if !errors.Is(err, ErrValidation) {
				t.Fatalf("Validate() err = %v, want ErrValidation", err)
			}
			var valErr *ValidationError
			if !errors.As(err, &valErr) {
				t.Fatalf("Validate() err = %T, want *ValidationError", err)
			}
			for _, field := range tt.wantFields {
				if _, ok := valErr.Fields[field]; !ok {
					t.Fatalf("Validate() fields = %v, missing %q", valErr.Fields, field)
				}
			}
		})
	}
}

func TestNormalizationHelpers(t *testing.T) {
	t.Parallel()

	aliasTests := []struct {
		raw  string
		want string
	}{
		{raw: "", want: ""},
		{raw: "   \t\n  ", want: ""},
		{raw: "sartén", want: "sarten"},
		{raw: "azúcar", want: "azucar"},
		{raw: "ñandú", want: "nandu"},
		{raw: "Pingüino", want: "pinguino"},
		{raw: "  la\t\tcarta\n\nblanca  ", want: "la carta blanca"},
	}

	for _, tt := range aliasTests {
		if got := NormalizeAlias(tt.raw); got != tt.want {
			t.Errorf("NormalizeAlias(%q) = %q, want %q", tt.raw, got, tt.want)
		}
	}

	gotAliases := NormalizeAliases([]string{"  Sartén ", "", "   ", "azúcar", "sarten", "Pingüino\t", "ñandú"})
	wantAliases := []string{"azucar", "nandu", "pinguino", "sarten"}
	if !slices.Equal(gotAliases, wantAliases) {
		t.Fatalf("NormalizeAliases() = %v, want %v", gotAliases, wantAliases)
	}

	empty := NormalizeAliases(nil)
	if empty == nil || len(empty) != 0 {
		t.Fatalf("NormalizeAliases(nil) = %#v, want non-nil empty slice", empty)
	}

	merged := MergeTerms([]string{"sarten", "olla"}, []string{"  Sartén\n", "cazuela", ""})
	wantMerged := []string{"cazuela", "olla", "sarten"}
	if !slices.Equal(merged, wantMerged) {
		t.Fatalf("MergeTerms() = %v, want %v", merged, wantMerged)
	}

	if got := ConceptPOS("verb:heat_up"); got != "verb" {
		t.Fatalf("ConceptPOS(\"verb:heat_up\") = %q, want \"verb\"", got)
	}
	if got := ConceptPOS("noscheme"); got != "" {
		t.Fatalf("ConceptPOS(\"noscheme\") = %q, want \"\"", got)
	}

	trunc := TruncateRunes("  áéíóú  ", 3)
	if trunc != "áéí" || utf8.RuneCountInString(trunc) != 3 {
		t.Fatalf("TruncateRunes() = %q, want \"áéí\"", trunc)
	}
	if got := TruncateRunes("   ", 10); got != "" {
		t.Fatalf("TruncateRunes(blank) = %q, want \"\"", got)
	}
}

func TestDecodeManifest(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name      string
		raw       string
		wantCount int
		wantErr   bool
		wantField string
	}{
		{
			name: "valid single entry",
			raw: `{
				"assets": [{
					"style_version": "editorial-v1",
					"concept_key": "noun:bowl",
					"path": "senses/editorial-v1/noun-bowl-02340ef1.webp",
					"alt": "A smooth ceramic mixing bowl.",
					"content_hash": "02340ef1"
				}]
			}`,
			wantCount: 1,
		},
		{
			name:      "valid empty assets array",
			raw:       `{"assets": []}`,
			wantCount: 0,
		},
		{
			name:      "missing assets field",
			raw:       `{}`,
			wantErr:   true,
			wantField: "assets",
		},
		{
			name:    "unknown field rejected",
			raw:     `{"assets": [], "extra": 1}`,
			wantErr: true,
		},
		{
			name:    "trailing JSON token rejected",
			raw:     `{"assets": []} {"assets": []}`,
			wantErr: true,
		},
		{
			name: "invalid entry hash mismatch",
			raw: `{
				"assets": [{
					"style_version": "editorial-v1",
					"concept_key": "noun:bowl",
					"path": "senses/editorial-v1/noun-bowl-02340ef1.webp",
					"alt": "A smooth ceramic mixing bowl.",
					"content_hash": "ffffffff"
				}]
			}`,
			wantErr:   true,
			wantField: "assets[0].content_hash",
		},
		{
			name: "duplicate style_version and concept_key",
			raw: `{
				"assets": [
					{
						"style_version": "editorial-v1",
						"concept_key": "noun:bowl",
						"path": "senses/editorial-v1/noun-bowl-02340ef1.webp",
						"alt": "Bowl one.",
						"content_hash": "02340ef1"
					},
					{
						"style_version": "editorial-v1",
						"concept_key": "noun:bowl",
						"path": "senses/editorial-v1/noun-bowl-11111111.webp",
						"alt": "Bowl two.",
						"content_hash": "11111111"
					}
				]
			}`,
			wantErr:   true,
			wantField: "assets[1].concept_key",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			entries, err := DecodeManifest(strings.NewReader(tt.raw))
			if !tt.wantErr {
				if err != nil {
					t.Fatalf("DecodeManifest() unexpected error: %v", err)
				}
				if len(entries) != tt.wantCount {
					t.Fatalf("len(entries) = %d, want %d", len(entries), tt.wantCount)
				}
				return
			}
			if err == nil {
				t.Fatal("DecodeManifest() error = nil, want non-nil")
			}
			if tt.wantField != "" {
				var valErr *ValidationError
				if !errors.As(err, &valErr) {
					t.Fatalf("DecodeManifest() err = %T, want *ValidationError", err)
				}
				if _, ok := valErr.Fields[tt.wantField]; !ok {
					t.Fatalf("DecodeManifest() fields = %v, missing %q", valErr.Fields, tt.wantField)
				}
			}
		})
	}
}

func TestDecodeRealRepoManifestFixture(t *testing.T) {
	t.Parallel()

	manifestPath := filepath.Join("..", "..", "..", "..", "..", "agents", "assets", "manifest.json")
	f, err := os.Open(manifestPath)
	if err != nil {
		t.Fatalf("os.Open(%q) failed: %v", manifestPath, err)
	}
	t.Cleanup(func() {
		if closeErr := f.Close(); closeErr != nil {
			t.Errorf("close %q: %v", manifestPath, closeErr)
		}
	})

	entries, err := DecodeManifest(f)
	if err != nil {
		t.Fatalf("DecodeManifest(%q) failed: %v", manifestPath, err)
	}
	if len(entries) < 57 {
		t.Fatalf("len(entries) = %d, want at least 57 curated manifest entries", len(entries))
	}
}

func TestApplyClaimTransitions(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 23, 12, 0, 0, 0, time.UTC)
	createdAt := now.Add(-time.Hour)
	in := claimInput{
		StyleVersion:  "editorial-v1",
		ConceptKey:    "noun:spoon",
		OwnerUserID:   strPtr("user-abc"),
		LeaseToken:    "lease-new",
		LeaseDuration: 2 * time.Minute,
	}

	t.Run("absent record creates generating slot", func(t *testing.T) {
		t.Parallel()
		next, res, write, err := applyClaim(nil, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if !write || res.Outcome != ClaimOutcomeClaimed || res.LeaseToken != "lease-new" {
			t.Fatalf("unexpected claim result: write=%v res=%+v", write, res)
		}
		if next.Status != StatusGenerating || next.Source != SourceGenerated || next.UsageCount != 0 {
			t.Fatalf("unexpected next asset: %+v", next)
		}
		if next.CreatedByUserID == nil || *next.CreatedByUserID != "user-abc" {
			t.Fatalf("CreatedByUserID = %v, want user-abc", next.CreatedByUserID)
		}
		if next.LeaseExpiresAt == nil || !next.LeaseExpiresAt.Equal(now.Add(2*time.Minute)) {
			t.Fatalf("LeaseExpiresAt = %v, want %v", next.LeaseExpiresAt, now.Add(2*time.Minute))
		}
	})

	t.Run("ready record returns no-op ready", func(t *testing.T) {
		t.Parallel()
		ready := baseReadyAsset()
		next, res, write, err := applyClaim(&ready, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if write || res.Outcome != ClaimOutcomeReady || res.LeaseToken != "" || next.LeaseToken != nil {
			t.Fatalf("unexpected ready claim: write=%v res=%+v next=%+v", write, res, next)
		}
	})

	t.Run("rejected record returns no-op rejected", func(t *testing.T) {
		t.Parallel()
		rejected := baseReadyAsset()
		rejected.Status = StatusRejected
		rejected.LastError = strPtr("blocked")
		_, res, write, err := applyClaim(&rejected, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if write || res.Outcome != ClaimOutcomeRejected || res.LeaseToken != "" {
			t.Fatalf("unexpected rejected claim: write=%v res=%+v", write, res)
		}
	})

	t.Run("active generating lease redacts LeaseToken", func(t *testing.T) {
		t.Parallel()
		active := MediaAsset{
			SchemaVersion:    SchemaVersion,
			StyleVersion:     "editorial-v1",
			ConceptKey:       "noun:spoon",
			Aliases:          []string{},
			Tags:             []string{},
			Status:           StatusGenerating,
			Source:           SourceGenerated,
			LeaseToken:       strPtr("secret-other-worker-token"),
			LeaseOwnerUserID: strPtr("other-user"),
			LeaseExpiresAt:   timePtr(now.Add(30 * time.Second)),
			CreatedAt:        createdAt,
			UpdatedAt:        createdAt,
		}
		next, res, write, err := applyClaim(&active, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if write || res.Outcome != ClaimOutcomeAlreadyGenerating {
			t.Fatalf("write=%v outcome=%s, want false / already_generating", write, res.Outcome)
		}
		if res.LeaseToken != "" || res.Asset.LeaseToken != nil || next.LeaseToken != nil {
			t.Fatalf("expected LeaseToken to be redacted, got res.LeaseToken=%q asset=%v next=%v", res.LeaseToken, res.Asset.LeaseToken, next.LeaseToken)
		}
		if res.LeaseExpiresAt == nil || !res.LeaseExpiresAt.Equal(now.Add(30*time.Second)) {
			t.Fatalf("LeaseExpiresAt = %v, want %v", res.LeaseExpiresAt, now.Add(30*time.Second))
		}
	})

	t.Run("strictly expired lease reclaims slot", func(t *testing.T) {
		t.Parallel()
		expired := MediaAsset{
			SchemaVersion:    SchemaVersion,
			StyleVersion:     "editorial-v1",
			ConceptKey:       "noun:spoon",
			Aliases:          []string{"cuchara"},
			Tags:             []string{"utensil"},
			Status:           StatusGenerating,
			Source:           SourceGenerated,
			CreatedByUserID:  strPtr("original-user"),
			UsageCount:       5,
			LeaseToken:       strPtr("expired-token"),
			LeaseOwnerUserID: strPtr("original-user"),
			LeaseExpiresAt:   timePtr(now.Add(-time.Second)),
			CreatedAt:        createdAt,
			UpdatedAt:        createdAt,
		}
		next, res, write, err := applyClaim(&expired, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if !write || res.Outcome != ClaimOutcomeClaimed || res.LeaseToken != "lease-new" {
			t.Fatalf("write=%v res=%+v, want reclaimed", write, res)
		}
		if *next.LeaseToken != "lease-new" || next.UsageCount != 5 || !next.CreatedAt.Equal(createdAt) {
			t.Fatalf("reclaim did not update lease or preserve metadata: %+v", next)
		}
	})

	t.Run("exact boundary now == lease_expires_at reclaims slot", func(t *testing.T) {
		t.Parallel()
		expiring := MediaAsset{
			SchemaVersion:    SchemaVersion,
			StyleVersion:     "editorial-v1",
			ConceptKey:       "noun:spoon",
			Aliases:          []string{"cuchara"},
			Tags:             []string{"utensil"},
			Status:           StatusGenerating,
			Source:           SourceGenerated,
			CreatedByUserID:  strPtr("original-user"),
			UsageCount:       4,
			LeaseToken:       strPtr("old-token"),
			LeaseOwnerUserID: strPtr("original-user"),
			LeaseExpiresAt:   timePtr(now),
			CreatedAt:        createdAt,
			UpdatedAt:        createdAt,
		}
		next, res, write, err := applyClaim(&expiring, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if !write || res.Outcome != ClaimOutcomeClaimed || res.LeaseToken != "lease-new" {
			t.Fatalf("write=%v res=%+v, want reclaimed", write, res)
		}
		if !slices.Equal(next.Aliases, []string{"cuchara"}) || !slices.Equal(next.Tags, []string{"utensil"}) || next.UsageCount != 4 || !next.CreatedAt.Equal(createdAt) || *next.CreatedByUserID != "original-user" {
			t.Fatalf("reclaim did not preserve metadata: %+v", next)
		}
	})

	t.Run("failed status reclaims slot and clears LastError", func(t *testing.T) {
		t.Parallel()
		failed := MediaAsset{
			SchemaVersion:   SchemaVersion,
			StyleVersion:    "editorial-v1",
			ConceptKey:      "noun:spoon",
			Aliases:         []string{"cuchara"},
			Tags:            []string{"utensil"},
			Status:          StatusFailed,
			Source:          SourceGenerated,
			CreatedByUserID: strPtr("original-user"),
			UsageCount:      2,
			LastError:       strPtr("previous failure"),
			CreatedAt:       createdAt,
			UpdatedAt:       createdAt,
		}
		next, res, write, err := applyClaim(&failed, in, now)
		if err != nil {
			t.Fatalf("applyClaim() error = %v", err)
		}
		if !write || res.Outcome != ClaimOutcomeClaimed || next.LastError != nil || *next.LeaseToken != "lease-new" {
			t.Fatalf("unexpected failed reclaim: write=%v res=%+v next=%+v", write, res, next)
		}
	})
}

func TestApplyCompleteTransitions(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 23, 12, 5, 0, 0, time.UTC)
	createdAt := now.Add(-10 * time.Minute)

	generating := MediaAsset{
		SchemaVersion:    SchemaVersion,
		StyleVersion:     "editorial-v1",
		ConceptKey:       "noun:spoon",
		Aliases:          []string{"cuchara"},
		Tags:             []string{"kitchen"},
		Status:           StatusGenerating,
		Source:           SourceGenerated,
		CreatedByUserID:  strPtr("user-1"),
		UsageCount:       3,
		LeaseToken:       strPtr("lease-1"),
		LeaseOwnerUserID: strPtr("user-1"),
		LeaseExpiresAt:   timePtr(now.Add(-time.Minute)), // expired but not reclaimed
		CreatedAt:        createdAt,
		UpdatedAt:        createdAt,
	}

	t.Run("missing record returns ErrRecordNotFound", func(t *testing.T) {
		t.Parallel()
		_, err := applyComplete(nil, CompleteGenerationInput{LeaseToken: "lease-1"}, now)
		if !errors.Is(err, ErrRecordNotFound) {
			t.Fatalf("err = %v, want ErrRecordNotFound", err)
		}
	})

	t.Run("mismatched lease returns ErrLeaseLost", func(t *testing.T) {
		t.Parallel()
		_, err := applyComplete(&generating, CompleteGenerationInput{LeaseToken: "wrong"}, now)
		if !errors.Is(err, ErrLeaseLost) {
			t.Fatalf("err = %v, want ErrLeaseLost", err)
		}
	})

	t.Run("non-generating doc returns ErrLeaseLost", func(t *testing.T) {
		t.Parallel()
		ready := baseReadyAsset()
		_, err := applyComplete(&ready, CompleteGenerationInput{LeaseToken: "lease-1"}, now)
		if !errors.Is(err, ErrLeaseLost) {
			t.Fatalf("err = %v, want ErrLeaseLost", err)
		}
	})

	t.Run("expired but matching lease completes ready and merges terms", func(t *testing.T) {
		t.Parallel()
		got, err := applyComplete(&generating, CompleteGenerationInput{
			StyleVersion: "editorial-v1",
			ConceptKey:   "noun:spoon",
			LeaseToken:   "lease-1",
			Path:         "senses/editorial-v1/noun-spoon-17a8aa1a.webp",
			Alt:          "A spoon used to stir, serve, or eat.",
			ContentHash:  "17a8aa1a",
			Aliases:      []string{"  Cuchara ", "cucharilla"},
			Tags:         []string{"utensil", "Kitchen"},
		}, now)
		if err != nil {
			t.Fatalf("applyComplete() error = %v", err)
		}
		if got.Status != StatusReady || got.LeaseToken != nil || got.LeaseOwnerUserID != nil || got.LeaseExpiresAt != nil || got.LastError != nil {
			t.Fatalf("unexpected completed state: %+v", got)
		}
		if !slices.Equal(got.Aliases, []string{"cuchara", "cucharilla"}) {
			t.Fatalf("Aliases = %v, want [cuchara cucharilla]", got.Aliases)
		}
		if !slices.Equal(got.Tags, []string{"kitchen", "utensil"}) {
			t.Fatalf("Tags = %v, want [kitchen utensil]", got.Tags)
		}
		if got.UsageCount != 3 || !got.CreatedAt.Equal(createdAt) || !got.UpdatedAt.Equal(now) || *got.CreatedByUserID != "user-1" {
			t.Fatalf("metadata not preserved: %+v", got)
		}
	})

	t.Run("invalid path or hash or alias cap overflow fails validation", func(t *testing.T) {
		t.Parallel()
		overflow := make([]string, MaxAliases+1)
		for i := range overflow {
			overflow[i] = strings.Repeat("b", 2) + string(rune('a'+(i%26))) + string(rune('a'+(i/26)))
		}
		_, err := applyComplete(&generating, CompleteGenerationInput{
			LeaseToken:  "lease-1",
			Path:        "senses/editorial-v1/noun-spoon-17a8aa1a.webp",
			Alt:         "A spoon.",
			ContentHash: "badhash1",
			Aliases:     overflow,
		}, now)
		if !errors.Is(err, ErrValidation) {
			t.Fatalf("err = %v, want ErrValidation", err)
		}
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("err = %T, want *ValidationError", err)
		}
		for _, wantField := range []string{"content_hash", "aliases"} {
			if _, ok := valErr.Fields[wantField]; !ok {
				t.Fatalf("ValidationError.Fields = %v, missing %q", valErr.Fields, wantField)
			}
		}
	})
}

func TestApplyFailTransitions(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 23, 12, 5, 0, 0, time.UTC)
	createdAt := now.Add(-10 * time.Minute)
	generating := MediaAsset{
		SchemaVersion:    SchemaVersion,
		StyleVersion:     "editorial-v1",
		ConceptKey:       "noun:spoon",
		Aliases:          []string{"cuchara"},
		Tags:             []string{"kitchen"},
		Status:           StatusGenerating,
		Source:           SourceGenerated,
		CreatedByUserID:  strPtr("user-1"),
		UsageCount:       1,
		LeaseToken:       strPtr("lease-1"),
		LeaseOwnerUserID: strPtr("user-1"),
		LeaseExpiresAt:   timePtr(now.Add(time.Minute)),
		CreatedAt:        createdAt,
		UpdatedAt:        createdAt,
	}

	t.Run("missing and lease lost errors", func(t *testing.T) {
		t.Parallel()
		if _, err := applyFail(nil, FailGenerationInput{LeaseToken: "lease-1"}, now); !errors.Is(err, ErrRecordNotFound) {
			t.Fatalf("err = %v, want ErrRecordNotFound", err)
		}
		if _, err := applyFail(&generating, FailGenerationInput{LeaseToken: "other"}, now); !errors.Is(err, ErrLeaseLost) {
			t.Fatalf("err = %v, want ErrLeaseLost", err)
		}
	})

	t.Run("truncates >500 rune reason and clears lease", func(t *testing.T) {
		t.Parallel()
		longReason := "  " + strings.Repeat("á", MaxLastErrorRunes+25) + "  "
		got, err := applyFail(&generating, FailGenerationInput{
			LeaseToken: "lease-1",
			Reason:     longReason,
		}, now)
		if err != nil {
			t.Fatalf("applyFail() error = %v", err)
		}
		if got.Status != StatusFailed || got.LeaseToken != nil || got.LeaseOwnerUserID != nil || got.LeaseExpiresAt != nil {
			t.Fatalf("unexpected failed asset: %+v", got)
		}
		if got.LastError == nil || utf8.RuneCountInString(*got.LastError) != MaxLastErrorRunes {
			t.Fatalf("LastError = %v, want %d runes", got.LastError, MaxLastErrorRunes)
		}
	})

	t.Run("blank reason sets LastError nil", func(t *testing.T) {
		t.Parallel()
		got, err := applyFail(&generating, FailGenerationInput{
			LeaseToken: "lease-1",
			Reason:     "   \n\t ",
		}, now)
		if err != nil {
			t.Fatalf("applyFail() error = %v", err)
		}
		if got.LastError != nil || got.Status != StatusFailed {
			t.Fatalf("unexpected failed asset: %+v", got)
		}
	})
}

func TestApplyCuratedSyncTransitions(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 12, 23, 12, 10, 0, 0, time.UTC)
	createdAt := now.Add(-24 * time.Hour)
	entry := ManifestEntry{
		StyleVersion: "editorial-v1",
		ConceptKey:   "noun:frying_pan",
		Path:         "senses/editorial-v1/noun-frying-pan-1b4542f6.webp",
		Alt:          "A shallow frying pan used on the stovetop.",
		ContentHash:  "1b4542f6",
	}

	t.Run("creates new curated ready record", func(t *testing.T) {
		t.Parallel()
		next, outcome, write, err := applyCuratedSync(nil, entry, now)
		if err != nil {
			t.Fatalf("applyCuratedSync() error = %v", err)
		}
		if !write || outcome != SyncOutcomeCreated {
			t.Fatalf("write=%v outcome=%s, want true / created", write, outcome)
		}
		if next.Source != SourceCurated || next.Status != StatusReady || next.UsageCount != 1 || next.CreatedByUserID != nil {
			t.Fatalf("unexpected created curated asset: %+v", next)
		}
	})

	t.Run("invalid manifest entry returns validation field without leading dot", func(t *testing.T) {
		t.Parallel()
		badEntry := entry
		badEntry.ContentHash = "deadbeef"
		_, _, write, err := applyCuratedSync(nil, badEntry, now)
		if write {
			t.Fatal("write = true, want false on invalid manifest entry")
		}
		if !errors.Is(err, ErrValidation) {
			t.Fatalf("err = %v, want ErrValidation", err)
		}
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("err = %T, want *ValidationError", err)
		}
		if _, ok := valErr.Fields["content_hash"]; !ok {
			t.Fatalf("ValidationError.Fields = %v, want key \"content_hash\"", valErr.Fields)
		}
		for field := range valErr.Fields {
			if strings.HasPrefix(field, ".") {
				t.Fatalf("ValidationError.Fields contains malformed leading-dot key %q: %v", field, valErr.Fields)
			}
		}
	})

	t.Run("unchanged curated record is no-op", func(t *testing.T) {
		t.Parallel()
		existing := baseReadyAsset()
		_, outcome, write, err := applyCuratedSync(&existing, entry, now)
		if err != nil {
			t.Fatalf("applyCuratedSync() error = %v", err)
		}
		if write || outcome != SyncOutcomeUnchanged {
			t.Fatalf("write=%v outcome=%s, want false / unchanged", write, outcome)
		}
	})

	t.Run("updates record with older schema_version", func(t *testing.T) {
		t.Parallel()
		existing := baseReadyAsset()
		existing.SchemaVersion = "0.9"
		next, outcome, write, err := applyCuratedSync(&existing, entry, now)
		if err != nil {
			t.Fatalf("applyCuratedSync() error = %v", err)
		}
		if !write || outcome != SyncOutcomeUpdated || next.SchemaVersion != SchemaVersion {
			t.Fatalf("write=%v outcome=%s schema=%q, want true / updated / %q", write, outcome, next.SchemaVersion, SchemaVersion)
		}
	})

	t.Run("skips rejected record", func(t *testing.T) {
		t.Parallel()
		rejected := baseReadyAsset()
		rejected.Status = StatusRejected
		rejected.LastError = strPtr("moderated")
		_, outcome, write, err := applyCuratedSync(&rejected, entry, now)
		if err != nil {
			t.Fatalf("applyCuratedSync() error = %v", err)
		}
		if write || outcome != SyncOutcomeSkippedRejected {
			t.Fatalf("write=%v outcome=%s, want false / skipped_rejected", write, outcome)
		}
	})

	t.Run("updates changed ready record preserving usage_count, created_at, aliases, tags", func(t *testing.T) {
		t.Parallel()
		existing := baseReadyAsset()
		existing.UsageCount = 19
		existing.CreatedAt = createdAt
		existing.Alt = "Old description."
		next, outcome, write, err := applyCuratedSync(&existing, entry, now)
		if err != nil {
			t.Fatalf("applyCuratedSync() error = %v", err)
		}
		if !write || outcome != SyncOutcomeUpdated {
			t.Fatalf("write=%v outcome=%s, want true / updated", write, outcome)
		}
		if next.UsageCount != 19 || !next.CreatedAt.Equal(createdAt) || !next.UpdatedAt.Equal(now) {
			t.Fatalf("metadata not preserved: %+v", next)
		}
		if !slices.Equal(next.Aliases, []string{"sarten", "skillet"}) || !slices.Equal(next.Tags, []string{"cookware", "kitchen"}) {
			t.Fatalf("aliases/tags lost: aliases=%v tags=%v", next.Aliases, next.Tags)
		}
	})

	t.Run("supersedes generating, failed, and generated records", func(t *testing.T) {
		t.Parallel()
		cases := []struct {
			name   string
			mutate func(*MediaAsset)
		}{
			{
				name: "supersede generating",
				mutate: func(a *MediaAsset) {
					a.Status = StatusGenerating
					a.Source = SourceGenerated
					a.CreatedByUserID = strPtr("user-1")
					a.LeaseToken = strPtr("tok")
					a.LeaseOwnerUserID = strPtr("user-1")
					a.LeaseExpiresAt = timePtr(now.Add(time.Minute))
				},
			},
			{
				name: "supersede failed",
				mutate: func(a *MediaAsset) {
					a.Status = StatusFailed
					a.Source = SourceGenerated
					a.CreatedByUserID = strPtr("user-1")
					a.LastError = strPtr("boom")
				},
			},
			{
				name: "supersede generated ready",
				mutate: func(a *MediaAsset) {
					a.Status = StatusReady
					a.Source = SourceGenerated
					a.CreatedByUserID = strPtr("user-1")
				},
			},
		}

		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				t.Parallel()
				existing := baseReadyAsset()
				existing.UsageCount = 7
				existing.CreatedAt = createdAt
				tc.mutate(&existing)

				next, outcome, write, err := applyCuratedSync(&existing, entry, now)
				if err != nil {
					t.Fatalf("applyCuratedSync() error = %v", err)
				}
				if !write || outcome != SyncOutcomeUpdated {
					t.Fatalf("write=%v outcome=%s, want true / updated", write, outcome)
				}
				if next.Status != StatusReady || next.Source != SourceCurated || next.CreatedByUserID != nil || next.LeaseToken != nil || next.LeaseOwnerUserID != nil || next.LeaseExpiresAt != nil || next.LastError != nil {
					t.Fatalf("supersede did not normalize state: %+v", next)
				}
				if next.UsageCount != 7 || !next.CreatedAt.Equal(createdAt) {
					t.Fatalf("usage/created_at not preserved: %+v", next)
				}
			})
		}
	})
}
