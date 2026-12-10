package catalog

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

func decodeJSONValue(v *validator.Validator, field string, raw json.RawMessage, dst any) bool {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		v.Check(false, field, payloadDecodeMessage(err))
		return false
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		v.Check(false, field, "must contain a single JSON value")
		return false
	}
	return true
}

func payloadDecodeMessage(err error) string {
	var typeErr *json.UnmarshalTypeError
	switch {
	case errors.As(err, &typeErr):
		return fmt.Sprintf("contains an invalid value for %s", typeErr.Field)
	case strings.HasPrefix(err.Error(), "json: unknown field"):
		field := strings.Trim(strings.TrimPrefix(err.Error(), "json: unknown field "), `"`)
		return "contains unknown field " + field
	default:
		return "must be a JSON object for the resource type"
	}
}

// DecodeModule parses one module document and rejects unknown fields.
func DecodeModule(data []byte) (Module, error) {
	var module Module
	if err := decodeStrict(data, &module); err != nil {
		return Module{}, fmt.Errorf("catalog.DecodeModule: %w", err)
	}
	return module, nil
}

// DecodeResource parses one resource document and rejects unknown fields.
func DecodeResource(data []byte) (Resource, error) {
	var resource Resource
	if err := decodeStrict(data, &resource); err != nil {
		return Resource{}, fmt.Errorf("catalog.DecodeResource: %w", err)
	}
	return resource, nil
}

func decodeStrict(data []byte, dst any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return errors.New("json must contain a single value")
	}
	return nil
}
