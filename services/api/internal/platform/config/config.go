// Package config loads process environment for the local API and seeder.
package config

import (
	"bufio"
	"fmt"
	"os"
	"regexp"
	"strings"
)

const (
	defaultPort       = "8000"
	defaultCORSOrigin = "http://localhost:5173"
	envFile           = ".env"

	// DefaultFirestoreDatabaseID is the always-present Firestore database.
	// Local emulator and prod use it. Named databases such as "dev" are set
	// with FIRESTORE_DATABASE_ID.
	DefaultFirestoreDatabaseID = "(default)"

	// DefaultGCPRegion is the local-dev fallback when GCP_REGION is unset.
	// Cloud Run sets GCP_REGION explicitly.
	DefaultGCPRegion = "us-central1"
	// DefaultSpeechModel is Cloud Speech-to-Text v2 Chirp 2.
	DefaultSpeechModel = "chirp_2"

	// SpeechProviderGoogle calls Cloud Speech-to-Text.
	SpeechProviderGoogle = "google"
	// SpeechProviderDisabled skips the speech client.
	SpeechProviderDisabled = "disabled"
)

var (
	regionPattern = regexp.MustCompile(`^[a-z][a-z0-9-]{0,30}[0-9]$`)
	modelPattern  = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)
)

// Config is the runtime configuration for the API process.
type Config struct {
	AppEnv                   string
	Port                     string
	GCPProjectID             string
	AuthProjectID            string
	FirebaseAuthEmulatorHost string
	FirestoreDatabaseID      string
	FirestoreEmulatorHost    string
	CORSOrigins              []string
	GCPRegion                string
	SpeechModel              string
	SpeechProvider           string
}

// Load reads .env when present, without overriding variables already set,
// then returns the process configuration. GCP project ID is required.
func Load() (Config, error) {
	if err := ApplyEnvFile(envFile); err != nil {
		return Config{}, err
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = defaultPort
	}
	origins := splitCSV(os.Getenv("CORS_ORIGINS"))
	if len(origins) == 0 {
		origins = []string{defaultCORSOrigin}
	}

	databaseID := os.Getenv("FIRESTORE_DATABASE_ID")
	if databaseID == "" {
		databaseID = DefaultFirestoreDatabaseID
	}

	region := os.Getenv("GCP_REGION")
	if region == "" {
		region = DefaultGCPRegion
	}
	if !regionPattern.MatchString(region) {
		return Config{}, fmt.Errorf("config.Load: GCP_REGION must be a GCP region name")
	}
	model := os.Getenv("SPEECH_MODEL")
	if model == "" {
		model = DefaultSpeechModel
	}
	if !modelPattern.MatchString(model) {
		return Config{}, fmt.Errorf("config.Load: SPEECH_MODEL must contain letters, digits, underscores, or hyphens")
	}
	provider := os.Getenv("SPEECH_PROVIDER")
	if provider == "" {
		provider = SpeechProviderGoogle
	}
	if provider != SpeechProviderGoogle && provider != SpeechProviderDisabled {
		return Config{}, fmt.Errorf("config.Load: SPEECH_PROVIDER must be %s or %s", SpeechProviderGoogle, SpeechProviderDisabled)
	}

	gcpProjectID := os.Getenv("GCP_PROJECT_ID")
	if gcpProjectID == "" {
		return Config{}, fmt.Errorf("config.Load: GCP_PROJECT_ID is required")
	}
	authProjectID := os.Getenv("AUTH_PROJECT_ID")
	if authProjectID == "" {
		authProjectID = gcpProjectID
	}

	appEnv := os.Getenv("APP_ENV")
	if appEnv == "" {
		appEnv = "local"
	}
	firebaseAuthEmulatorHost := os.Getenv("FIREBASE_AUTH_EMULATOR_HOST")
	if firebaseAuthEmulatorHost != "" && appEnv != "local" {
		return Config{}, fmt.Errorf("config.Load: FIREBASE_AUTH_EMULATOR_HOST is only allowed when APP_ENV=local (got %q)", appEnv)
	}

	cfg := Config{
		AppEnv:                   appEnv,
		Port:                     port,
		GCPProjectID:             gcpProjectID,
		AuthProjectID:            authProjectID,
		FirebaseAuthEmulatorHost: firebaseAuthEmulatorHost,
		FirestoreDatabaseID:      databaseID,
		FirestoreEmulatorHost:    os.Getenv("FIRESTORE_EMULATOR_HOST"),
		CORSOrigins:              origins,
		GCPRegion:                region,
		SpeechModel:              model,
		SpeechProvider:           provider,
	}
	return cfg, nil
}

// FirestoreMode reports whether the official SDK will target the emulator.
func (c Config) FirestoreMode() string {
	if c.FirestoreEmulatorHost != "" {
		return "emulator"
	}
	return "cloud"
}

// ApplyEnvFile sets unset environment variables from a KEY=VALUE file.
// A missing file is ignored.
func ApplyEnvFile(path string) (err error) {
	file, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("config.ApplyEnvFile: %w", err)
	}
	defer func() {
		closeErr := file.Close()
		if closeErr != nil && err == nil {
			err = fmt.Errorf("config.ApplyEnvFile: %w", closeErr)
		}
	}()

	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), `"'`)
		if key == "" || os.Getenv(key) != "" {
			continue
		}
		if err := os.Setenv(key, value); err != nil {
			return fmt.Errorf("config.ApplyEnvFile: %w", err)
		}
	}
	if err := scanner.Err(); err != nil {
		return fmt.Errorf("config.ApplyEnvFile: %w", err)
	}
	return nil
}

func splitCSV(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
