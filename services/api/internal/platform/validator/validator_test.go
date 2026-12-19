package validator

import (
	"maps"
	"testing"
)

func TestNew(t *testing.T) {
	t.Parallel()

	v := New()
	if v == nil {
		t.Fatal("New() returned nil")
	}
	if v.Errors == nil {
		t.Fatal("New().Errors is nil, want non-nil empty map")
	}
	if len(v.Errors) != 0 {
		t.Fatalf("len(New().Errors) = %d, want 0", len(v.Errors))
	}
	if !v.Valid() {
		t.Fatal("New().Valid() = false, want true")
	}
}

func TestValidator(t *testing.T) {
	t.Parallel()

	type step struct {
		useAddError bool
		ok          bool
		field       string
		message     string
	}

	tests := []struct {
		name       string
		steps      []step
		wantValid  bool
		wantErrors map[string]string
	}{
		{
			name: "Check(true) records no errors",
			steps: []step{
				{ok: true, field: "title", message: "must be provided"},
				{ok: true, field: "cefr_level", message: "must be valid"},
			},
			wantValid:  true,
			wantErrors: map[string]string{},
		},
		{
			name: "Check(false) records field error",
			steps: []step{
				{ok: false, field: "title", message: "must be provided"},
			},
			wantValid: false,
			wantErrors: map[string]string{
				"title": "must be provided",
			},
		},
		{
			name: "AddError records field error",
			steps: []step{
				{useAddError: true, field: "audio_base64", message: "must be valid base64"},
			},
			wantValid: false,
			wantErrors: map[string]string{
				"audio_base64": "must be valid base64",
			},
		},
		{
			name: "first-error-wins across repeated Check(false) on same field",
			steps: []step{
				{ok: false, field: "title", message: "must be provided"},
				{ok: false, field: "title", message: "must not be more than 120 bytes long"},
				{ok: true, field: "title", message: "ignored"},
			},
			wantValid: false,
			wantErrors: map[string]string{
				"title": "must be provided",
			},
		},
		{
			name: "first-error-wins across AddError and Check(false) on same field",
			steps: []step{
				{useAddError: true, field: "resource_type", message: "must be supported"},
				{useAddError: true, field: "resource_type", message: "second AddError ignored"},
				{ok: false, field: "resource_type", message: "Check(false) ignored"},
			},
			wantValid: false,
			wantErrors: map[string]string{
				"resource_type": "must be supported",
			},
		},
		{
			name: "multi-field accumulation in one pass preserves first error per field",
			steps: []step{
				{ok: true, field: "id", message: "must not be empty"},
				{ok: false, field: "title", message: "must be provided"},
				{ok: false, field: "cefr_level", message: "must be one of A1, A2, B1, B2, C1, C2"},
				{useAddError: true, field: "target_lang", message: "must be a valid BCP-47 tag"},
				{ok: false, field: "title", message: "must be unique"},
				{ok: true, field: "visibility", message: "must be global or personal"},
				{ok: false, field: "target_lang", message: "must not be empty"},
			},
			wantValid: false,
			wantErrors: map[string]string{
				"title":       "must be provided",
				"cefr_level":  "must be one of A1, A2, B1, B2, C1, C2",
				"target_lang": "must be a valid BCP-47 tag",
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			v := New()
			for _, s := range tt.steps {
				if s.useAddError {
					v.AddError(s.field, s.message)
					continue
				}
				v.Check(s.ok, s.field, s.message)
			}

			if got := v.Valid(); got != tt.wantValid {
				t.Fatalf("Valid() = %t, want %t", got, tt.wantValid)
			}
			if !maps.Equal(v.Errors, tt.wantErrors) {
				t.Fatalf("Errors = %v, want %v", v.Errors, tt.wantErrors)
			}
		})
	}
}
