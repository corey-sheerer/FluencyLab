// Package validator collects field errors in one pass.
package validator

// Validator accumulates the first message for each field.
type Validator struct {
	Errors map[string]string
}

// New returns an empty validator.
func New() *Validator {
	return &Validator{Errors: map[string]string{}}
}

// Check records message when ok is false and the field has no error yet.
func (v *Validator) Check(ok bool, field, message string) {
	if ok {
		return
	}
	v.AddError(field, message)
}

// AddError records message unless the field already has one.
func (v *Validator) AddError(field, message string) {
	if _, exists := v.Errors[field]; exists {
		return
	}
	v.Errors[field] = message
}

// Valid reports whether any field errors were recorded.
func (v *Validator) Valid() bool {
	return len(v.Errors) == 0
}
