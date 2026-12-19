package config

import "testing"

func TestLoadDefaultsFirestoreDatabaseID(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "test-project")
	t.Setenv("AUTH_PROJECT_ID", "")
	t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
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
	if cfg.AuthProjectID != "test-project" {
		t.Fatalf("auth project = %q, want %q", cfg.AuthProjectID, "test-project")
	}
	if cfg.AppEnv != "local" {
		t.Fatalf("app env = %q, want %q", cfg.AppEnv, "local")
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

func TestLoadAuthProjectID(t *testing.T) {
	tests := []struct {
		name          string
		gcpProjectID  string
		authProjectID string
		want          string
	}{
		{
			name:          "defaults to GCP_PROJECT_ID when AUTH_PROJECT_ID is empty",
			gcpProjectID:  "fluencylab-dev",
			authProjectID: "",
			want:          "fluencylab-dev",
		},
		{
			name:          "uses explicit AUTH_PROJECT_ID override",
			gcpProjectID:  "fluencylab-dev",
			authProjectID: "fluencylab-auth-shared",
			want:          "fluencylab-auth-shared",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("GCP_PROJECT_ID", tt.gcpProjectID)
			t.Setenv("AUTH_PROJECT_ID", tt.authProjectID)
			t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
			t.Setenv("APP_ENV", "dev")

			cfg, err := Load()
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if cfg.AuthProjectID != tt.want {
				t.Fatalf("AuthProjectID = %q, want %q", cfg.AuthProjectID, tt.want)
			}
		})
	}
}

func TestLoadFailClosedAuthEmulatorHost(t *testing.T) {
	tests := []struct {
		name         string
		appEnv       string
		emulatorHost string
		wantErr      bool
	}{
		{
			name:         "allows auth emulator when APP_ENV is unset (defaults to local)",
			appEnv:       "",
			emulatorHost: "127.0.0.1:9099",
			wantErr:      false,
		},
		{
			name:         "allows auth emulator when APP_ENV=local",
			appEnv:       "local",
			emulatorHost: "127.0.0.1:9099",
			wantErr:      false,
		},
		{
			name:         "rejects auth emulator when APP_ENV=dev",
			appEnv:       "dev",
			emulatorHost: "127.0.0.1:9099",
			wantErr:      true,
		},
		{
			name:         "rejects auth emulator when APP_ENV=prod",
			appEnv:       "prod",
			emulatorHost: "127.0.0.1:9099",
			wantErr:      true,
		},
		{
			name:         "allows dev and prod when auth emulator host is unset",
			appEnv:       "prod",
			emulatorHost: "",
			wantErr:      false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("GCP_PROJECT_ID", "test-project")
			t.Setenv("APP_ENV", tt.appEnv)
			t.Setenv("FIREBASE_AUTH_EMULATOR_HOST", tt.emulatorHost)

			cfg, err := Load()
			if tt.wantErr {
				if err == nil {
					t.Fatalf("Load() succeeded with cfg=%#v, want error", cfg)
				}
				return
			}
			if err != nil {
				t.Fatalf("Load() unexpected error = %v", err)
			}
			if cfg.FirebaseAuthEmulatorHost != tt.emulatorHost {
				t.Fatalf("FirebaseAuthEmulatorHost = %q, want %q", cfg.FirebaseAuthEmulatorHost, tt.emulatorHost)
			}
		})
	}
}
