package speech

import (
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

func TestDecodeAcceptsShortClip(t *testing.T) {
	t.Parallel()
	input, err := TranscribeRequest{
		AudioBase64: base64.StdEncoding.EncodeToString([]byte("clip")),
		MIMEType:    "audio/webm;codecs=opus",
		Language:    "es-419",
		PhraseHints: []string{" olla ", "olla", "$OOV", "pan"},
	}.Decode()
	if err != nil {
		t.Fatal(err)
	}
	if string(input.Audio) != "clip" || input.MIMEType != "audio/webm;codecs=opus" || input.Language != "es-419" {
		t.Fatalf("input = %#v", input)
	}
	if strings.Join(input.PhraseHints, ",") != "olla,pan" {
		t.Fatalf("hints = %#v", input.PhraseHints)
	}
}

func TestDecodeRejectsInvalidAudio(t *testing.T) {
	t.Parallel()
	cases := []TranscribeRequest{
		{MIMEType: "audio/webm", Language: "es-419"},
		{AudioBase64: "!!!!", MIMEType: "audio/webm", Language: "es-419"},
		{AudioBase64: base64.StdEncoding.EncodeToString([]byte("clip")), MIMEType: "audio/mpeg", Language: "es-419"},
		{AudioBase64: base64.StdEncoding.EncodeToString([]byte("clip")), MIMEType: "audio/webm", Language: "fr-FR"},
	}
	for _, request := range cases {
		_, err := request.Decode()
		var validation *ValidationError
		if !errors.As(err, &validation) {
			t.Fatalf("Decode() error = %v, want ValidationError", err)
		}
	}
}

func TestDecodeRejectsTooManyHints(t *testing.T) {
	t.Parallel()
	hints := make([]string, 11)
	for i := range hints {
		hints[i] = "palabra"
	}
	_, err := TranscribeRequest{
		AudioBase64: base64.StdEncoding.EncodeToString([]byte("clip")),
		MIMEType:    "audio/ogg",
		Language:    "es",
		PhraseHints: hints,
	}.Decode()
	var validation *ValidationError
	if !errors.As(err, &validation) || validation.Fields["phrase_hints"] == "" {
		t.Fatalf("error = %v", err)
	}
}

func TestDecodeRejectsOversizedAudio(t *testing.T) {
	t.Parallel()
	payload := base64.StdEncoding.EncodeToString(make([]byte, MaxAudioBytes+1))
	_, err := TranscribeRequest{
		AudioBase64: payload,
		MIMEType:    "audio/wav",
		Language:    "en-US",
	}.Decode()
	if !errors.Is(err, ErrTooLarge) {
		t.Fatalf("error = %v, want ErrTooLarge", err)
	}
}
