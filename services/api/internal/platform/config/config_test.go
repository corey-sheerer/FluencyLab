package config

import "testing"

func TestLoadDefaultsFirestoreDatabaseID(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "test-project")
	t.Setenv("FIRESTORE_DATABASE_ID", "")
	t.Setenv("APP_ENV", "")
	t.Setenv("PORT", "")
	t.Setenv("CORS_ORIGINS", "")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.FirestoreDatabaseID != DefaultFirestoreDatabaseID {
		t.Fatalf("database = %q", cfg.FirestoreDatabaseID)
	}
	if cfg.GCPProjectID != "test-project" {
		t.Fatalf("project = %q", cfg.GCPProjectID)
	}
}

func TestLoadKeepsNamedFirestoreDatabase(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "test-project")
	t.Setenv("FIRESTORE_DATABASE_ID", "dev")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.FirestoreDatabaseID != "dev" {
		t.Fatalf("database = %q", cfg.FirestoreDatabaseID)
	}
}
