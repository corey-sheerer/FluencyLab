package speech

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTranscribeReturnsTranscript(t *testing.T) {
	t.Parallel()
	memory := &MemoryTranscriber{Response: TranscribeResponse{Transcript: "olla", Alternatives: []string{"olla", "hola"}}}
	handler := NewHandler(NewService(memory))
	recorder := postTranscribe(t, handler, map[string]any{
		"audio_base64": base64.StdEncoding.EncodeToString([]byte("clip")),
		"mime_type":    "audio/webm",
		"language":     "es-419",
		"phrase_hints": []string{"olla"},
	})
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	var body TranscribeResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Transcript != "olla" || len(body.Alternatives) != 2 {
		t.Fatalf("body = %#v", body)
	}
	if string(memory.Inputs[0].Audio) != "clip" || memory.Inputs[0].PhraseHints[0] != "olla" {
		t.Fatalf("input = %#v", memory.Inputs[0])
	}
}

func TestTranscribeEmptySilence(t *testing.T) {
	t.Parallel()
	handler := NewHandler(NewService(&MemoryTranscriber{}))
	recorder := postTranscribe(t, handler, validBody(t))
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d", recorder.Code)
	}
	if !strings.Contains(recorder.Body.String(), `"transcript":""`) || !strings.Contains(recorder.Body.String(), `"alternatives":[]`) {
		t.Fatalf("body = %s", recorder.Body.String())
	}
}

func TestTranscribeUnavailable(t *testing.T) {
	t.Parallel()
	handler := NewHandler(NewService(UnavailableTranscriber{}))
	recorder := postTranscribe(t, handler, validBody(t))
	assertProblem(t, recorder, http.StatusServiceUnavailable, "speech_unavailable")
}

func TestTranscribeValidationAndSize(t *testing.T) {
	t.Parallel()
	handler := NewHandler(NewService(&MemoryTranscriber{}))
	recorder := postTranscribe(t, handler, map[string]any{
		"audio_base64": "",
		"mime_type":    "audio/mpeg",
		"language":     "fr",
	})
	assertProblem(t, recorder, http.StatusBadRequest, "validation_error")

	oversized := validBody(t)
	oversized["audio_base64"] = base64.StdEncoding.EncodeToString(make([]byte, MaxAudioBytes+1))
	recorder = postTranscribe(t, handler, oversized)
	assertProblem(t, recorder, http.StatusRequestEntityTooLarge, "payload_too_large")

	request := httptest.NewRequest(http.MethodPost, "/v1/speech/transcribe", strings.NewReader(`{"audio_base64":"`+strings.Repeat("A", MaxRequestBytes)+`"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	handler.Transcribe(response, request)
	assertProblem(t, response, http.StatusRequestEntityTooLarge, "payload_too_large")
}

func postTranscribe(t *testing.T, handler *Handler, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/speech/transcribe", strings.NewReader(string(encoded)))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	mux := http.NewServeMux()
	handler.Register(mux)
	mux.ServeHTTP(recorder, request)
	return recorder
}

func validBody(t *testing.T) map[string]any {
	t.Helper()
	return map[string]any{
		"audio_base64": base64.StdEncoding.EncodeToString([]byte("clip")),
		"mime_type":    "audio/mp4",
		"language":     "en",
	}
}

func assertProblem(t *testing.T, recorder *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	if recorder.Code != status {
		t.Fatalf("status = %d body = %s", recorder.Code, recorder.Body.String())
	}
	var problem struct {
		ErrorCode string `json:"error_code"`
		Status    int    `json:"status"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &problem); err != nil {
		t.Fatal(err)
	}
	if problem.ErrorCode != code || problem.Status != status {
		t.Fatalf("problem = %#v", problem)
	}
}
