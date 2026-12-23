package media

import (
	"slices"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// NormalizeAlias folds diacritics, lowercases, and collapses whitespace for deterministic concept matching.
func NormalizeAlias(raw string) string {
	if raw == "" {
		return ""
	}
	decomposed := norm.NFD.String(raw)
	var b strings.Builder
	b.Grow(len(decomposed))
	for _, r := range decomposed {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		b.WriteRune(r)
	}
	lowered := strings.ToLower(b.String())
	fields := strings.Fields(lowered)
	if len(fields) == 0 {
		return ""
	}
	return strings.Join(fields, " ")
}

// NormalizeAliases normalizes, deduplicates, drops empties, and sorts terms into a non-nil slice.
func NormalizeAliases(raw []string) []string {
	return MergeTerms(nil, raw)
}

// MergeTerms combines existing and incoming term slices into a sorted, deduplicated, normalized non-nil slice.
func MergeTerms(existing, incoming []string) []string {
	seen := make(map[string]struct{}, len(existing)+len(incoming))
	for _, group := range [2][]string{existing, incoming} {
		for _, term := range group {
			if normalized := NormalizeAlias(term); normalized != "" {
				seen[normalized] = struct{}{}
			}
		}
	}
	if len(seen) == 0 {
		return []string{}
	}
	out := make([]string, 0, len(seen))
	for term := range seen {
		out = append(out, term)
	}
	slices.Sort(out)
	return out
}

// ConceptPOS returns the part-of-speech prefix before ':' in conceptKey, or "" if absent.
func ConceptPOS(conceptKey string) string {
	pos, _, ok := strings.Cut(conceptKey, ":")
	if !ok {
		return ""
	}
	return pos
}

// TruncateRunes trims surrounding whitespace and truncates s cleanly at maxRunes Unicode code points.
func TruncateRunes(s string, maxRunes int) string {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" || maxRunes <= 0 {
		return ""
	}
	count := 0
	for i := range trimmed {
		if count == maxRunes {
			return trimmed[:i]
		}
		count++
	}
	return trimmed
}
