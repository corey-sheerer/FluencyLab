package media

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/visualasset"
)

// Manifest is the curated visual asset manifest generated alongside static WebP assets.
type Manifest struct {
	Assets []ManifestEntry `json:"assets"`
}

// ManifestEntry represents one curated visual asset entry in manifest.json.
type ManifestEntry struct {
	StyleVersion string `json:"style_version"`
	ConceptKey   string `json:"concept_key"`
	Path         string `json:"path"`
	Alt          string `json:"alt"`
	ContentHash  string `json:"content_hash"`
}

// DecodeManifest strictly decodes and validates a curated visual asset manifest from r.
func DecodeManifest(r io.Reader) ([]ManifestEntry, error) {
	if r == nil {
		return nil, fmt.Errorf("media.DecodeManifest: nil reader")
	}

	var m Manifest
	dec := json.NewDecoder(r)
	dec.DisallowUnknownFields()
	if err := dec.Decode(&m); err != nil {
		return nil, fmt.Errorf("media.DecodeManifest: %w", err)
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return nil, fmt.Errorf("media.DecodeManifest: manifest must contain a single JSON value")
	}

	v := validator.New()
	if m.Assets == nil {
		v.AddError("assets", "must be provided as a JSON array")
		return nil, &ValidationError{Fields: v.Errors}
	}

	validateManifestEntries(v, m.Assets)

	if !v.Valid() {
		return nil, &ValidationError{Fields: v.Errors}
	}
	return m.Assets, nil
}

func validateManifestEntries(v *validator.Validator, entries []ManifestEntry) {
	type manifestKey struct {
		styleVersion string
		conceptKey   string
	}
	seen := make(map[manifestKey]struct{}, len(entries))

	for i, entry := range entries {
		prefix := fmt.Sprintf("assets[%d]", i)
		validateManifestEntry(v, prefix, entry)

		if entry.StyleVersion != "" && entry.ConceptKey != "" {
			key := manifestKey{
				styleVersion: entry.StyleVersion,
				conceptKey:   entry.ConceptKey,
			}
			if _, dup := seen[key]; dup {
				v.AddError(prefix+".concept_key", "duplicate (style_version, concept_key) in manifest")
			} else {
				seen[key] = struct{}{}
			}
		}
	}
}

func validateManifestEntry(v *validator.Validator, prefix string, entry ManifestEntry) {
	visualasset.ValidateFields(v, prefix, entry.Path, entry.ConceptKey, entry.Alt, entry.StyleVersion)

	hashValid := visualasset.ValidContentHash(entry.ContentHash)
	v.Check(hashValid, manifestField(prefix, "content_hash"), "must be an 8-character lowercase hex hash")
	if hashValid && visualasset.ValidPath(entry.Path) {
		v.Check(visualasset.MatchesContentHash(entry.Path, entry.ContentHash), manifestField(prefix, "content_hash"), "must match the hash suffix in path")
	}

	if visualasset.ValidStyleVersion(entry.StyleVersion) && visualasset.ValidConceptKey(entry.ConceptKey) {
		if _, err := DocID(entry.StyleVersion, entry.ConceptKey); err != nil {
			v.AddError(manifestField(prefix, "doc_id"), fmt.Sprintf("must not exceed %d bytes", MaxDocIDBytes))
		}
	}
}

func manifestField(prefix, name string) string {
	if prefix == "" {
		return name
	}
	return prefix + "." + name
}
