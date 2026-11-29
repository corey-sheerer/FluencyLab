package main

import (
	"testing"
)

func TestRequireEmulatorHost(t *testing.T) {
	t.Setenv("FIRESTORE_EMULATOR_HOST", "")
	if err := requireEmulatorHost(); err == nil {
		t.Fatal("expected refusal when FIRESTORE_EMULATOR_HOST is unset")
	}

	t.Setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")
	if err := requireEmulatorHost(); err != nil {
		t.Fatal(err)
	}
}
