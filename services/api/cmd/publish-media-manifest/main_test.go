package main

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/media"
)

func testEnv(values map[string]string) func(string) string {
	return func(key string) string {
		return values[key]
	}
}

func writeTestManifest(t *testing.T, body string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "manifest.json")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestParseArgsAndSafetyFlags(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name      string
		args      []string
		env       map[string]string
		wantOpts  options
		wantError string
	}{
		{
			name: "dry-run defaults to true and database defaults to (default)",
			args: []string{"--project", "test-project"},
			env:  map[string]string{},
			wantOpts: options{
				Project:  "test-project",
				Database: "(default)",
				Manifest: defaultManifestPath,
				DryRun:   true,
			},
		},
		{
			name: "database defaults to FIRESTORE_DATABASE_ID when set",
			args: []string{"--project", "test-project"},
			env:  map[string]string{"FIRESTORE_DATABASE_ID": "dev"},
			wantOpts: options{
				Project:  "test-project",
				Database: "dev",
				Manifest: defaultManifestPath,
				DryRun:   true,
			},
		},
		{
			name: "apply disables dry-run",
			args: []string{"--project", "test-project", "--database", "dev", "--manifest", "custom.json", "--apply"},
			env:  map[string]string{},
			wantOpts: options{
				Project:  "test-project",
				Database: "dev",
				Manifest: "custom.json",
				DryRun:   false,
			},
		},
		{
			name:      "missing project rejected",
			args:      []string{},
			env:       map[string]string{},
			wantError: "--project is required",
		},
		{
			name:      "conflicting dry-run=true and apply rejected",
			args:      []string{"--project", "test-project", "--dry-run=true", "--apply"},
			env:       map[string]string{},
			wantError: "cannot be combined",
		},
		{
			name:      "dry-run=false without apply rejected",
			args:      []string{"--project", "test-project", "--dry-run=false"},
			env:       map[string]string{},
			wantError: "writes require --apply",
		},
		{
			name:      "empty manifest rejected",
			args:      []string{"--project", "test-project", "--manifest", "   "},
			env:       map[string]string{},
			wantError: "--manifest is required",
		},
		{
			name:      "unexpected positional arg rejected",
			args:      []string{"--project", "test-project", "extra"},
			env:       map[string]string{},
			wantError: "unexpected argument",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			opts, err := parseArgs(tt.args, testEnv(tt.env))
			if tt.wantError != "" {
				if err == nil || !strings.Contains(err.Error(), tt.wantError) {
					t.Fatalf("expected error containing %q, got %v", tt.wantError, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if opts != tt.wantOpts {
				t.Fatalf("opts = %+v, want %+v", opts, tt.wantOpts)
			}
		})
	}
}

func TestDryRunDoesNotInvokeWriter(t *testing.T) {
	t.Parallel()

	manifestPath := writeTestManifest(t, `{
  "assets": [
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-1a2b3c4d.webp",
      "alt": "A cast-iron frying pan resting on a neutral surface.",
      "content_hash": "1a2b3c4d"
    }
  ]
}`)

	var out bytes.Buffer
	deps := runtimeDeps{
		getenv: testEnv(map[string]string{
			"GCP_PROJECT_ID":        "cloud-project",
			"FIRESTORE_DATABASE_ID": "dev",
		}),
		stdout: &out,
		newSyncer: func(context.Context, string, string) (manifestSyncer, func() error, error) {
			t.Fatal("dry-run must not initialize a Firestore syncer")
			return nil, nil, nil
		},
	}

	err := run([]string{
		"--project", "cloud-project",
		"--database", "dev",
		"--manifest", manifestPath,
	}, deps)
	if err != nil {
		t.Fatalf("dry-run failed: %v", err)
	}

	var logEntry map[string]any
	if err := json.Unmarshal(out.Bytes(), &logEntry); err != nil {
		t.Fatalf("decode dry-run stdout %q: %v", out.String(), err)
	}
	if logEntry["msg"] != "dry-run validated curated media manifest" {
		t.Fatalf("unexpected log msg: %v", logEntry["msg"])
	}
	if logEntry["total"] != float64(1) {
		t.Fatalf("total = %v, want 1", logEntry["total"])
	}
}

func TestApplyIdempotencyWithMemoryRepository(t *testing.T) {
	t.Parallel()

	manifestPath := writeTestManifest(t, `{
  "assets": [
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-1a2b3c4d.webp",
      "alt": "A cast-iron frying pan resting on a neutral surface.",
      "content_hash": "1a2b3c4d"
    },
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:knife",
      "path": "senses/editorial-v1/noun-knife-abcdef01.webp",
      "alt": "A stainless steel chef knife on a wooden board.",
      "content_hash": "abcdef01"
    }
  ]
}`)

	repo := media.NewMemoryRepository()
	svc, err := media.NewService(repo)
	if err != nil {
		t.Fatal(err)
	}

	runApply := func() map[string]any {
		var out bytes.Buffer
		closed := false
		deps := runtimeDeps{
			getenv: testEnv(map[string]string{
				"GCP_PROJECT_ID":        "cloud-project",
				"FIRESTORE_DATABASE_ID": "dev",
			}),
			stdout: &out,
			newSyncer: func(_ context.Context, projectID, databaseID string) (manifestSyncer, func() error, error) {
				if projectID != "cloud-project" || databaseID != "dev" {
					t.Fatalf("unexpected target (%q, %q)", projectID, databaseID)
				}
				return svc, func() error {
					closed = true
					return nil
				}, nil
			},
		}

		err := run([]string{
			"--project", "cloud-project",
			"--database", "dev",
			"--manifest", manifestPath,
			"--apply",
		}, deps)
		if err != nil {
			t.Fatalf("apply failed: %v", err)
		}
		if !closed {
			t.Fatal("expected cleanup function to be invoked")
		}

		var logEntry map[string]any
		if err := json.Unmarshal(out.Bytes(), &logEntry); err != nil {
			t.Fatalf("decode apply stdout %q: %v", out.String(), err)
		}
		return logEntry
	}

	first := runApply()
	if first["total"] != float64(2) || first["created"] != float64(2) || first["unchanged"] != float64(0) {
		t.Fatalf("first apply summary = %v", first)
	}

	second := runApply()
	if second["total"] != float64(2) || second["created"] != float64(0) || second["unchanged"] != float64(2) {
		t.Fatalf("second apply summary = %v", second)
	}

	stored, err := repo.GetManyByConceptKeys(context.Background(), "editorial-v1", []string{"noun:pan", "noun:knife"})
	if err != nil {
		t.Fatal(err)
	}
	if len(stored) != 2 {
		t.Fatalf("expected 2 stored assets, got %d", len(stored))
	}
}

func TestEnvGuardrailsProjectDatabaseAndEmulator(t *testing.T) {
	t.Parallel()

	manifestPath := writeTestManifest(t, `{"assets": []}`)

	tests := []struct {
		name      string
		args      []string
		env       map[string]string
		wantError string
	}{
		{
			name:      "missing GCP_PROJECT_ID",
			args:      []string{"--project", "cloud-project", "--manifest", manifestPath},
			env:       map[string]string{},
			wantError: "GCP_PROJECT_ID is required",
		},
		{
			name: "mismatched GCP_PROJECT_ID",
			args: []string{"--project", "cloud-project", "--manifest", manifestPath},
			env: map[string]string{
				"GCP_PROJECT_ID": "other-project",
			},
			wantError: "does not match GCP_PROJECT_ID",
		},
		{
			name: "mismatched FIRESTORE_DATABASE_ID",
			args: []string{"--project", "cloud-project", "--database", "(default)", "--manifest", manifestPath},
			env: map[string]string{
				"GCP_PROJECT_ID":        "cloud-project",
				"FIRESTORE_DATABASE_ID": "dev",
			},
			wantError: "does not match FIRESTORE_DATABASE_ID",
		},
		{
			name: "emulator refused on apply",
			args: []string{"--project", "cloud-project", "--manifest", manifestPath, "--apply"},
			env: map[string]string{
				"GCP_PROJECT_ID":          "cloud-project",
				"FIRESTORE_EMULATOR_HOST": "127.0.0.1:8080",
			},
			wantError: "FIRESTORE_EMULATOR_HOST is set",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			var out bytes.Buffer
			deps := runtimeDeps{
				getenv: testEnv(tt.env),
				stdout: &out,
				newSyncer: func(context.Context, string, string) (manifestSyncer, func() error, error) {
					t.Fatal("guardrail failure must prevent syncer creation")
					return nil, nil, nil
				},
			}

			err := run(tt.args, deps)
			if err == nil || !strings.Contains(err.Error(), tt.wantError) {
				t.Fatalf("expected error containing %q, got %v", tt.wantError, err)
			}
		})
	}
}

func TestRunIgnoresDotEnv(t *testing.T) {
	manifestPath := writeTestManifest(t, `{"assets": []}`)

	t.Setenv("GCP_PROJECT_ID", "cloud-project")
	t.Setenv("FIRESTORE_DATABASE_ID", "dev")
	t.Setenv("FIRESTORE_EMULATOR_HOST", "")

	dir := t.TempDir()
	envFile := strings.Join([]string{
		"GCP_PROJECT_ID=from-dotenv",
		"FIRESTORE_DATABASE_ID=(default)",
		"FIRESTORE_EMULATOR_HOST=127.0.0.1:8080",
		"",
	}, "\n")
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte(envFile), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)

	var out bytes.Buffer
	err := run([]string{"--project", "cloud-project", "--database", "dev", "--manifest", manifestPath}, runtimeDeps{
		getenv: os.Getenv,
		stdout: &out,
		newSyncer: func(context.Context, string, string) (manifestSyncer, func() error, error) {
			t.Fatal("dry-run must not initialize syncer")
			return nil, nil, nil
		},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if os.Getenv("GCP_PROJECT_ID") != "cloud-project" {
		t.Fatalf("GCP_PROJECT_ID = %q", os.Getenv("GCP_PROJECT_ID"))
	}
	if os.Getenv("FIRESTORE_DATABASE_ID") != "dev" {
		t.Fatalf("FIRESTORE_DATABASE_ID = %q", os.Getenv("FIRESTORE_DATABASE_ID"))
	}
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "" {
		t.Fatalf("FIRESTORE_EMULATOR_HOST = %q", os.Getenv("FIRESTORE_EMULATOR_HOST"))
	}

	t.Setenv("GCP_PROJECT_ID", "")
	err = run([]string{"--project", "from-dotenv", "--database", "dev", "--manifest", manifestPath}, runtimeDeps{
		getenv: os.Getenv,
		stdout: &out,
	})
	if err == nil || !strings.Contains(err.Error(), "GCP_PROJECT_ID") {
		t.Fatalf("expected missing GCP_PROJECT_ID error, got %v", err)
	}
}

func TestRealRepoManifestDryRunAndApplyInMemory(t *testing.T) {
	t.Parallel()

	realManifest := filepath.Clean("../../../../agents/assets/manifest.json")
	entries, err := loadManifest(realManifest)
	if err != nil {
		t.Fatalf("load real repo manifest %s: %v", realManifest, err)
	}
	if len(entries) == 0 {
		t.Fatal("expected non-empty repo manifest")
	}

	repo := media.NewMemoryRepository()
	svc, err := media.NewService(repo)
	if err != nil {
		t.Fatal(err)
	}

	var dryOut bytes.Buffer
	err = run([]string{"--project", "cloud-project", "--manifest", realManifest}, runtimeDeps{
		getenv: testEnv(map[string]string{"GCP_PROJECT_ID": "cloud-project"}),
		stdout: &dryOut,
		newSyncer: func(context.Context, string, string) (manifestSyncer, func() error, error) {
			t.Fatal("dry-run must not open syncer")
			return nil, nil, nil
		},
	})
	if err != nil {
		t.Fatalf("dry-run real manifest failed: %v", err)
	}

	applyOnce := func() map[string]any {
		var out bytes.Buffer
		err := run([]string{"--project", "cloud-project", "--manifest", realManifest, "--apply"}, runtimeDeps{
			getenv: testEnv(map[string]string{"GCP_PROJECT_ID": "cloud-project"}),
			stdout: &out,
			newSyncer: func(context.Context, string, string) (manifestSyncer, func() error, error) {
				return svc, func() error { return nil }, nil
			},
		})
		if err != nil {
			t.Fatalf("apply real manifest failed: %v", err)
		}
		var logEntry map[string]any
		if err := json.Unmarshal(out.Bytes(), &logEntry); err != nil {
			t.Fatalf("decode output: %v", err)
		}
		return logEntry
	}

	first := applyOnce()
	wantTotal := float64(len(entries))
	if first["total"] != wantTotal || first["created"] != wantTotal {
		t.Fatalf("first apply = %v, want total=%v created=%v", first, wantTotal, wantTotal)
	}

	second := applyOnce()
	if second["total"] != wantTotal || second["unchanged"] != wantTotal {
		t.Fatalf("second apply = %v, want total=%v unchanged=%v", second, wantTotal, wantTotal)
	}
}

func TestRejectsInvalidOrDuplicateManifestBeforeWrite(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name    string
		payload string
	}{
		{
			name:    "unknown field",
			payload: `{"assets": [], "unexpected": 1}`,
		},
		{
			name: "invalid content hash",
			payload: `{
  "assets": [
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-1a2b3c4d.webp",
      "alt": "A frying pan.",
      "content_hash": "deadbeef"
    }
  ]
}`,
		},
		{
			name: "duplicate concept_key within style_version",
			payload: `{
  "assets": [
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-1a2b3c4d.webp",
      "alt": "A frying pan.",
      "content_hash": "1a2b3c4d"
    },
    {
      "style_version": "editorial-v1",
      "concept_key": "noun:pan",
      "path": "senses/editorial-v1/noun-pan-2b3c4d5e.webp",
      "alt": "Another frying pan.",
      "content_hash": "2b3c4d5e"
    }
  ]
}`,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()

			manifestPath := writeTestManifest(t, tt.payload)
			var out bytes.Buffer
			err := run([]string{
				"--project", "cloud-project",
				"--manifest", manifestPath,
				"--apply",
			}, runtimeDeps{
				getenv: testEnv(map[string]string{"GCP_PROJECT_ID": "cloud-project"}),
				stdout: &out,
				newSyncer: func(context.Context, string, string) (manifestSyncer, func() error, error) {
					t.Fatal("invalid manifest must fail before creating syncer or writing")
					return nil, nil, nil
				},
			})
			if err == nil {
				t.Fatalf("expected error for %s", tt.name)
			}
		})
	}
}
