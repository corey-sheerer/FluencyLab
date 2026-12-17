package speech

import (
	"encoding/base64"
	"regexp"
	"strings"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

const (
	// MaxAudioBytes is the decoded clip cap for one transcription.
	MaxAudioBytes = 256 * 1024
	// MaxRequestBytes is the JSON body cap, including base64 overhead.
	MaxRequestBytes = 512 * 1024
	maxPhraseHints  = 10
	maxPhraseRunes  = 64
)

// TranscribeRequest is the JSON body for POST /v1/speech/transcribe.
type TranscribeRequest struct {
	AudioBase64 string   `json:"audio_base64"`
	MIMEType    string   `json:"mime_type"`
	Language    string   `json:"language"`
	PhraseHints []string `json:"phrase_hints,omitempty"`
}

// TranscribeInput is a validated clip ready for a Transcriber.
type TranscribeInput struct {
	Audio       []byte
	MIMEType    string
	Language    string
	PhraseHints []string
}

// TranscribeResponse is the transcript returned to the client.
type TranscribeResponse struct {
	Transcript   string   `json:"transcript"`
	Alternatives []string `json:"alternatives"`
}

// ValidationError is a field map produced by speech request validation.
type ValidationError struct {
	Fields map[string]string
}

func (e *ValidationError) Error() string {
	return "speech validation failed"
}

var (
	audioMIMEPattern = regexp.MustCompile(`(?i)^audio/(webm|ogg|mp4|wav)(?:;[a-z0-9.-]+=[^;]+)*$`)
	speechLanguages  = map[string]struct{}{
		"es-419": {},
		"es-MX":  {},
		"es-US":  {},
		"es-ES":  {},
		"es":     {},
		"en-US":  {},
		"en":     {},
	}
)

// Decode validates the request and returns decoded audio within MaxAudioBytes.
func (r TranscribeRequest) Decode() (TranscribeInput, error) {
	v := validator.New()
	mime := normalizeMIME(r.MIMEType)
	v.Check(audioMIMEPattern.MatchString(mime), "mime_type", "must be audio/webm, audio/ogg, audio/mp4, or audio/wav")
	language := strings.TrimSpace(r.Language)
	_, languageOK := speechLanguages[language]
	v.Check(languageOK, "language", "must be a supported BCP-47 language")
	hints, hintErr := normalizePhraseHints(r.PhraseHints)
	if hintErr != "" {
		v.AddError("phrase_hints", hintErr)
	}
	encoded := strings.TrimSpace(r.AudioBase64)
	switch {
	case encoded == "":
		v.AddError("audio_base64", "must not be empty")
	case len(encoded) > base64.StdEncoding.EncodedLen(MaxAudioBytes):
		return TranscribeInput{}, ErrTooLarge
	}
	if !v.Valid() {
		return TranscribeInput{}, &ValidationError{Fields: v.Errors}
	}
	audio, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return TranscribeInput{}, &ValidationError{Fields: map[string]string{
			"audio_base64": "must be standard base64",
		}}
	}
	if len(audio) == 0 {
		return TranscribeInput{}, &ValidationError{Fields: map[string]string{
			"audio_base64": "must contain audio bytes",
		}}
	}
	if len(audio) > MaxAudioBytes {
		return TranscribeInput{}, ErrTooLarge
	}
	return TranscribeInput{
		Audio:       audio,
		MIMEType:    mime,
		Language:    language,
		PhraseHints: hints,
	}, nil
}

func normalizeMIME(raw string) string {
	return strings.ToLower(strings.ReplaceAll(strings.TrimSpace(raw), " ", ""))
}

func normalizePhraseHints(raw []string) ([]string, string) {
	if len(raw) > maxPhraseHints {
		return nil, "must contain at most 10 phrases"
	}
	seen := map[string]struct{}{}
	hints := make([]string, 0, len(raw))
	for _, hint := range raw {
		trimmed := strings.TrimSpace(hint)
		if trimmed == "" || strings.Contains(trimmed, "$") {
			continue
		}
		if len([]rune(trimmed)) > maxPhraseRunes {
			return nil, "each phrase must be 1 to 64 characters"
		}
		if _, ok := seen[trimmed]; ok {
			continue
		}
		seen[trimmed] = struct{}{}
		hints = append(hints, trimmed)
	}
	return hints, ""
}
