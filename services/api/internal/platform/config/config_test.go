package config

import "testing"

func TestLoadDefaultsFirestoreDatabaseID(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "test-project")
	t.Setenv("FIRESTORE_DATABASE_ID", "")
	t.Setenv("APP_ENV", "")
	t.Setenv("PORT", "")
	t.Setenv("CORS_ORIGINS", "")
	t.Setenv("GCP_REGION", "")
	t.Setenv("SPEECH_MODEL", "")
	t.Setenv("SPEECH_PROVIDER", "")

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
	if cfg.GCPRegion != DefaultGCPRegion || cfg.SpeechModel != DefaultSpeechModel || cfg.SpeechProvider != SpeechProviderGoogle {
		t.Fatalf("speech config = %#v", cfg)
	}
}

func TestLoadSpeechOverrides(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "test-project")
	t.Setenv("GCP_REGION", "europe-west1")
	t.Setenv("SPEECH_MODEL", "chirp_2")
	t.Setenv("SPEECH_PROVIDER", SpeechProviderDisabled)

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.GCPRegion != "europe-west1" || cfg.SpeechProvider != SpeechProviderDisabled {
		t.Fatalf("speech config = %#v", cfg)
	}
}

func TestLoadRejectsSpeechProvider(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "test-project")
	t.Setenv("SPEECH_PROVIDER", "whisper")

	if _, err := Load(); err == nil {
		t.Fatal("expected SPEECH_PROVIDER error")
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
