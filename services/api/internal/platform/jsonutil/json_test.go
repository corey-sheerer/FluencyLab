package jsonutil

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestReadJSONRejectsUnknownField(t *testing.T) {
	t.Parallel()
	err := readBody(t, `{"title":"Cooking","extra":true}`)
	assertMalformed(t, err, "unknown field extra")
}

func TestReadJSONRejectsMalformedJSON(t *testing.T) {
	t.Parallel()
	err := readBody(t, `{"title":`)
	assertMalformed(t, err, "badly-formed JSON")
}

func TestReadJSONRejectsSecondValue(t *testing.T) {
	t.Parallel()
	err := readBody(t, `{"title":"Cooking"}{"title":"Travel"}`)
	assertMalformed(t, err, "single JSON value")
}

func TestReadJSONAcceptsObject(t *testing.T) {
	t.Parallel()
	request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"title":"Cooking"}`))
	recorder := httptest.NewRecorder()
	var dst struct {
		Title string `json:"title"`
	}
	if err := ReadJSON(recorder, request, &dst); err != nil {
		t.Fatal(err)
	}
	if dst.Title != "Cooking" {
		t.Fatalf("title = %q", dst.Title)
	}
}

func TestWriteJSON(t *testing.T) {
	t.Parallel()
	recorder := httptest.NewRecorder()
	if err := WriteJSON(recorder, http.StatusOK, map[string]string{"status": "ok"}); err != nil {
		t.Fatal(err)
	}
	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d", recorder.Code)
	}
	if !strings.Contains(recorder.Body.String(), `"status":"ok"`) && !strings.Contains(recorder.Body.String(), `"status": "ok"`) {
		t.Fatalf("body = %s", recorder.Body.String())
	}
}

func readBody(t *testing.T, body string) error {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	recorder := httptest.NewRecorder()
	var dst struct {
		Title string `json:"title"`
	}
	return ReadJSON(recorder, request, &dst)
}

func assertMalformed(t *testing.T, err error, fragment string) {
	t.Helper()
	var malformed *MalformedRequestError
	if !asMalformed(err, &malformed) {
		t.Fatalf("error = %v, want MalformedRequestError", err)
	}
	if !strings.Contains(malformed.Message, fragment) {
		t.Fatalf("message = %q, want fragment %q", malformed.Message, fragment)
	}
}

func asMalformed(err error, target **MalformedRequestError) bool {
	if err == nil {
		return false
	}
	value, ok := err.(*MalformedRequestError)
	if !ok {
		return false
	}
	*target = value
	return true
}
