// Package jsonutil reads and writes JSON HTTP bodies with strict decoding.
package jsonutil

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

const maxBodyBytes int64 = 1_048_576

// MalformedRequestError is a client JSON problem safe to return as a 400 detail.
type MalformedRequestError struct {
	Message string
}

// BodyTooLargeError is a client body that exceeded the configured byte cap.
type BodyTooLargeError struct {
	Limit int64
}

func (e *BodyTooLargeError) Error() string {
	return "request body exceeds the size limit"
}

func (e *MalformedRequestError) Error() string {
	return e.Message
}

// WriteJSON encodes data as a single JSON document without HTML escaping.
func WriteJSON(w http.ResponseWriter, status int, data any) error {
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(data); err != nil {
		return fmt.Errorf("jsonutil.WriteJSON: %w", err)
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if _, err := w.Write(buf.Bytes()); err != nil {
		return fmt.Errorf("jsonutil.WriteJSON: %w", err)
	}
	return nil
}

// ReadJSON decodes one JSON object from the request body.
// Unknown fields, multiple values, and bodies over 1 MiB are rejected.
func ReadJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	return ReadJSONLimit(w, r, dst, maxBodyBytes)
}

// ReadJSONLimit decodes one JSON object, rejecting bodies larger than maxBytes.
func ReadJSONLimit(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(dst); err != nil {
		return classifyDecodeError(err)
	}

	trailing := struct{}{}
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return &MalformedRequestError{Message: "request body must only contain a single JSON value"}
	}
	return nil
}

func classifyDecodeError(err error) error {
	var syntax *json.SyntaxError
	var unmarshalType *json.UnmarshalTypeError
	var maxBytes *http.MaxBytesError

	switch {
	case errors.As(err, &maxBytes):
		return &BodyTooLargeError{Limit: maxBytes.Limit}
	case errors.As(err, &syntax):
		return &MalformedRequestError{Message: "request body contains badly-formed JSON"}
	case errors.As(err, &unmarshalType):
		field := unmarshalType.Field
		if field == "" {
			field = unmarshalType.Value
		}
		return &MalformedRequestError{
			Message: fmt.Sprintf("request body contains an invalid value for %s", field),
		}
	case errors.Is(err, io.EOF):
		return &MalformedRequestError{Message: "request body must not be empty"}
	case errors.Is(err, io.ErrUnexpectedEOF):
		return &MalformedRequestError{Message: "request body contains badly-formed JSON"}
	case strings.HasPrefix(err.Error(), "json: unknown field"):
		field := strings.TrimPrefix(err.Error(), "json: unknown field ")
		field = strings.Trim(field, `"`)
		return &MalformedRequestError{
			Message: fmt.Sprintf("request body contains unknown field %s", field),
		}
	default:
		return &MalformedRequestError{Message: "request body contains badly-formed JSON"}
	}
}
