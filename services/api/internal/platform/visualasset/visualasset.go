// Package visualasset validates portable visual asset paths, concept keys, style versions, and content hashes.
package visualasset

import (
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

// AltMaxRunes is the maximum Unicode rune length allowed for visual asset alt text.
const AltMaxRunes = 140

var (
	pathPattern         = regexp.MustCompile(`^senses/[a-z0-9-]+/[a-z0-9-]+-[0-9a-f]{8}\.webp$`)
	conceptKeyPattern   = regexp.MustCompile(`^(noun|verb|adjective|adverb|other):[a-z0-9]+(?:_[a-z0-9]+)*$`)
	styleVersionPattern = regexp.MustCompile(`^[a-z0-9-]+$`)
	contentHashPattern  = regexp.MustCompile(`^[0-9a-f]{8}$`)
)

// ValidPath reports whether path is a portable relative WebP path under senses/<style_version>/.
func ValidPath(path string) bool {
	if path == "" || strings.TrimSpace(path) != path || strings.HasPrefix(path, "/") || strings.Contains(path, "..") || strings.Contains(path, `\`) || strings.Contains(path, "://") {
		return false
	}
	return pathPattern.MatchString(path)
}

// ValidConceptKey reports whether conceptKey matches pos:concept_slug.
func ValidConceptKey(conceptKey string) bool {
	return conceptKeyPattern.MatchString(conceptKey)
}

// ValidStyleVersion reports whether styleVersion is a lowercase style identifier.
func ValidStyleVersion(styleVersion string) bool {
	return styleVersionPattern.MatchString(styleVersion)
}

// ValidContentHash reports whether hash is an 8-character lowercase hexadecimal content hash.
func ValidContentHash(hash string) bool {
	return contentHashPattern.MatchString(hash)
}

// MatchesStylePath reports whether path resides under senses/<style_version>/.
func MatchesStylePath(path, styleVersion string) bool {
	if path == "" || styleVersion == "" {
		return false
	}
	return strings.HasPrefix(path, "senses/"+styleVersion+"/")
}

// MatchesContentHash reports whether path ends with -<contentHash>.webp.
func MatchesContentHash(path, contentHash string) bool {
	if path == "" || contentHash == "" {
		return false
	}
	return strings.HasSuffix(path, "-"+contentHash+".webp")
}

// ValidateFields checks portable visual asset fields and records errors on v.
func ValidateFields(v *validator.Validator, prefix, path, conceptKey, alt, styleVersion string) {
	v.Check(ValidPath(path), fieldName(prefix, "path"), "must be a portable relative WebP path")
	v.Check(ValidConceptKey(conceptKey), fieldName(prefix, "concept_key"), "must be a pos:concept_slug key")
	trimmedAlt := strings.TrimSpace(alt)
	v.Check(trimmedAlt != "" && trimmedAlt == alt, fieldName(prefix, "alt"), "must be a trimmed non-empty description")
	if trimmedAlt != "" && trimmedAlt == alt {
		v.Check(utf8.RuneCountInString(alt) <= AltMaxRunes, fieldName(prefix, "alt"), "must be at most 140 characters")
	}
	v.Check(ValidStyleVersion(styleVersion), fieldName(prefix, "style_version"), "must be a lowercase style version")
	if ValidStyleVersion(styleVersion) && ValidPath(path) {
		v.Check(MatchesStylePath(path, styleVersion), fieldName(prefix, "style_version"), "must match the style directory in path")
	}
}

func fieldName(prefix, name string) string {
	if prefix == "" {
		return name
	}
	return prefix + "." + name
}
