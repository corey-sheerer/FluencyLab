package visualasset

import (
	"maps"
	"strings"
	"testing"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

func TestValidPath(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		path string
		want bool
	}{
		{name: "valid editorial path", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp", want: true},
		{name: "valid multi-segment slug", path: "senses/editorial-v2/verb-chop-food-2847de0e.webp", want: true},
		{name: "empty path", path: "", want: false},
		{name: "leading whitespace", path: " senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "trailing whitespace", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp\n", want: false},
		{name: "leading dot-dot traversal", path: "../senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "nested dot-dot traversal", path: "senses/../editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "absolute path", path: "/senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "http url", path: "http://example.com/senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "https url", path: "https://storage.googleapis.com/bucket/senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "gs url", path: "gs://bucket/senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "generic scheme", path: "file://senses/editorial-v1/noun-fork-9c41e8a2.webp", want: false},
		{name: "backslash separator", path: `senses\editorial-v1\noun-fork-9c41e8a2.webp`, want: false},
		{name: "non-webp extension", path: "senses/editorial-v1/noun-fork-9c41e8a2.png", want: false},
		{name: "uppercase extension", path: "senses/editorial-v1/noun-fork-9c41e8a2.WEBP", want: false},
		{name: "hash too short", path: "senses/editorial-v1/noun-fork-9c41e8a.webp", want: false},
		{name: "hash uppercase", path: "senses/editorial-v1/noun-fork-9C41E8A2.webp", want: false},
		{name: "missing style directory", path: "senses/noun-fork-9c41e8a2.webp", want: false},
		{name: "extra nested directory", path: "senses/editorial-v1/extra/noun-fork-9c41e8a2.webp", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := ValidPath(tt.path); got != tt.want {
				t.Fatalf("ValidPath(%q) = %t, want %t", tt.path, got, tt.want)
			}
		})
	}
}

func TestValidConceptKey(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		key  string
		want bool
	}{
		{name: "noun single word", key: "noun:fork", want: true},
		{name: "verb underscored", key: "verb:chop_food", want: true},
		{name: "adjective", key: "adjective:seared", want: true},
		{name: "adverb", key: "adverb:quickly", want: true},
		{name: "other with digits", key: "other:step_1", want: true},
		{name: "empty", key: "", want: false},
		{name: "unsupported pos", key: "food:fork", want: false},
		{name: "missing colon", key: "noun_fork", want: false},
		{name: "empty slug", key: "noun:", want: false},
		{name: "hyphen in slug", key: "noun:cutting-board", want: false},
		{name: "uppercase", key: "noun:Fork", want: false},
		{name: "leading underscore", key: "noun:_fork", want: false},
		{name: "trailing underscore", key: "noun:fork_", want: false},
		{name: "double underscore", key: "noun:cutting__board", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := ValidConceptKey(tt.key); got != tt.want {
				t.Fatalf("ValidConceptKey(%q) = %t, want %t", tt.key, got, tt.want)
			}
		})
	}
}

func TestValidStyleVersion(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name  string
		style string
		want  bool
	}{
		{name: "editorial-v1", style: "editorial-v1", want: true},
		{name: "single token", style: "v1", want: true},
		{name: "empty", style: "", want: false},
		{name: "uppercase", style: "Editorial-v1", want: false},
		{name: "underscore", style: "editorial_v1", want: false},
		{name: "whitespace", style: "editorial v1", want: false},
		{name: "slash", style: "editorial/v1", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := ValidStyleVersion(tt.style); got != tt.want {
				t.Fatalf("ValidStyleVersion(%q) = %t, want %t", tt.style, got, tt.want)
			}
		})
	}
}

func TestValidContentHash(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		hash string
		want bool
	}{
		{name: "valid 8 lowercase hex", hash: "9c41e8a2", want: true},
		{name: "all digits", hash: "01234567", want: true},
		{name: "all hex letters", hash: "abcdefab", want: true},
		{name: "empty", hash: "", want: false},
		{name: "too short", hash: "9c41e8a", want: false},
		{name: "too long", hash: "9c41e8a2f", want: false},
		{name: "uppercase hex", hash: "9C41E8A2", want: false},
		{name: "non-hex char", hash: "9c41e8az", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := ValidContentHash(tt.hash); got != tt.want {
				t.Fatalf("ValidContentHash(%q) = %t, want %t", tt.hash, got, tt.want)
			}
		})
	}
}

func TestMatchesStylePath(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name  string
		path  string
		style string
		want  bool
	}{
		{name: "matching style dir", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp", style: "editorial-v1", want: true},
		{name: "mismatched style dir", path: "senses/editorial-v2/noun-fork-9c41e8a2.webp", style: "editorial-v1", want: false},
		{name: "prefix substring without slash does not match", path: "senses/editorial-v10/noun-fork-9c41e8a2.webp", style: "editorial-v1", want: false},
		{name: "empty style", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp", style: "", want: false},
		{name: "empty path", path: "", style: "editorial-v1", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := MatchesStylePath(tt.path, tt.style); got != tt.want {
				t.Fatalf("MatchesStylePath(%q, %q) = %t, want %t", tt.path, tt.style, got, tt.want)
			}
		})
	}
}

func TestMatchesContentHash(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		path string
		hash string
		want bool
	}{
		{name: "matching hash", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp", hash: "9c41e8a2", want: true},
		{name: "mismatched hash", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp", hash: "deadbeef", want: false},
		{name: "empty hash", path: "senses/editorial-v1/noun-fork-9c41e8a2.webp", hash: "", want: false},
		{name: "empty path", path: "", hash: "9c41e8a2", want: false},
		{name: "both empty", path: "", hash: "", want: false},
		{name: "wrong extension", path: "senses/editorial-v1/noun-fork-9c41e8a2.png", hash: "9c41e8a2", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			if got := MatchesContentHash(tt.path, tt.hash); got != tt.want {
				t.Fatalf("MatchesContentHash(%q, %q) = %t, want %t", tt.path, tt.hash, got, tt.want)
			}
		})
	}
}

func TestValidateFields(t *testing.T) {
	t.Parallel()

	// 140 multibyte runes ("é" is 2 UTF-8 bytes) stays valid, whereas 141 exceeds AltMaxRunes.
	maxMultibyteAlt := strings.Repeat("é", AltMaxRunes)
	tooLongMultibyteAlt := strings.Repeat("é", AltMaxRunes+1)

	tests := []struct {
		name         string
		prefix       string
		path         string
		conceptKey   string
		alt          string
		styleVersion string
		wantErrors   map[string]string
	}{
		{
			name:         "valid fields without prefix",
			prefix:       "",
			path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          "A single silver metal fork",
			styleVersion: "editorial-v1",
			wantErrors:   map[string]string{},
		},
		{
			name:         "valid 140 multibyte rune alt",
			prefix:       "",
			path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          maxMultibyteAlt,
			styleVersion: "editorial-v1",
			wantErrors:   map[string]string{},
		},
		{
			name:         "empty alt",
			prefix:       "",
			path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          "   ",
			styleVersion: "editorial-v1",
			wantErrors: map[string]string{
				"alt": "must be a trimmed non-empty description",
			},
		},
		{
			name:         "untrimmed alt",
			prefix:       "",
			path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          " A fork ",
			styleVersion: "editorial-v1",
			wantErrors: map[string]string{
				"alt": "must be a trimmed non-empty description",
			},
		},
		{
			name:         "alt exceeds 140 runes with multibyte characters",
			prefix:       "",
			path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          tooLongMultibyteAlt,
			styleVersion: "editorial-v1",
			wantErrors: map[string]string{
				"alt": "must be at most 140 characters",
			},
		},
		{
			name:         "mismatched style directory in path",
			prefix:       "",
			path:         "senses/editorial-v2/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          "A single silver metal fork",
			styleVersion: "editorial-v1",
			wantErrors: map[string]string{
				"style_version": "must match the style directory in path",
			},
		},
		{
			name:         "invalid style version",
			prefix:       "",
			path:         "senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "noun:fork",
			alt:          "A single silver metal fork",
			styleVersion: "Editorial_V1",
			wantErrors: map[string]string{
				"style_version": "must be a lowercase style version",
			},
		},
		{
			name:         "multiple failures with nested prefix",
			prefix:       "senses[0].visual_asset",
			path:         "https://storage.googleapis.com/bucket/senses/editorial-v1/noun-fork-9c41e8a2.webp",
			conceptKey:   "food:fork",
			alt:          "",
			styleVersion: "Editorial_V1",
			wantErrors: map[string]string{
				"senses[0].visual_asset.path":          "must be a portable relative WebP path",
				"senses[0].visual_asset.concept_key":   "must be a pos:concept_slug key",
				"senses[0].visual_asset.alt":           "must be a trimmed non-empty description",
				"senses[0].visual_asset.style_version": "must be a lowercase style version",
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			v := validator.New()
			ValidateFields(v, tt.prefix, tt.path, tt.conceptKey, tt.alt, tt.styleVersion)
			if !maps.Equal(v.Errors, tt.wantErrors) {
				t.Fatalf("Errors = %v, want %v", v.Errors, tt.wantErrors)
			}
		})
	}
}
