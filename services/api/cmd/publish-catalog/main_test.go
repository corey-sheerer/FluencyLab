package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseArgsDryRunDefaultsToTrue(t *testing.T) {
	opts, err := parseArgs([]string{"--project", "test-project", "--dir", "fixtures"})
	if err != nil {
		t.Fatal(err)
	}
	if !opts.DryRun {
		t.Fatal("dry-run default = false")
	}
	if opts.Database != "(default)" {
		t.Fatalf("database = %q", opts.Database)
	}
	if opts.Project != "test-project" {
		t.Fatalf("project = %q", opts.Project)
	}
}

func TestParseArgsApplyDisablesDryRun(t *testing.T) {
	opts, err := parseArgs([]string{
		"--project", "test-project",
		"--database", "dev",
		"--dir", "fixtures",
		"--apply",
	})
	if err != nil {
		t.Fatal(err)
	}
	if opts.DryRun {
		t.Fatal("apply left dry-run enabled")
	}
	if opts.Database != "dev" {
		t.Fatalf("database = %q", opts.Database)
	}
}

func TestConfirmProjectRequiresMatch(t *testing.T) {
	t.Setenv("GCP_PROJECT_ID", "")
	if err := confirmProject("test-project"); err == nil {
		t.Fatal("expected missing GCP_PROJECT_ID error")
	}

	t.Setenv("GCP_PROJECT_ID", "other-project")
	if err := confirmProject("test-project"); err == nil {
		t.Fatal("expected project mismatch error")
	}

	t.Setenv("GCP_PROJECT_ID", "test-project")
	if err := confirmProject("test-project"); err != nil {
		t.Fatal(err)
	}
}

func TestConfirmDatabase(t *testing.T) {
	t.Setenv("FIRESTORE_DATABASE_ID", "")
	if err := confirmDatabase("dev"); err != nil {
		t.Fatal(err)
	}
	t.Setenv("FIRESTORE_DATABASE_ID", "(default)")
	if err := confirmDatabase("dev"); err == nil {
		t.Fatal("expected database mismatch error")
	}
	if err := confirmDatabase("(default)"); err != nil {
		t.Fatal(err)
	}
}

func TestRefuseEmulatorOnApply(t *testing.T) {
	t.Setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")
	if err := refuseEmulator(); err == nil {
		t.Fatal("expected emulator refusal")
	}
	t.Setenv("FIRESTORE_EMULATOR_HOST", "")
	if err := refuseEmulator(); err != nil {
		t.Fatal(err)
	}
}

func TestRunIgnoresDotEnv(t *testing.T) {
	fixtures, err := filepath.Abs("../../fixtures/sample_cooking")
	if err != nil {
		t.Fatal(err)
	}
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
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte(envFile), 0o644); err != nil {
		t.Fatal(err)
	}
	t.Chdir(dir)

	if err := run([]string{"--project", "cloud-project", "--database", "dev", "--dir", fixtures}); err != nil {
		t.Fatal(err)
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
	err = run([]string{"--project", "from-dotenv", "--database", "dev", "--dir", fixtures})
	if err == nil || !strings.Contains(err.Error(), "GCP_PROJECT_ID") {
		t.Fatalf("error = %v", err)
	}
}

func TestLoadCookingCatalog(t *testing.T) {
	files, err := loadGlobalCatalog("../../fixtures/sample_cooking")
	if err != nil {
		t.Fatal(err)
	}
	if len(files.modules) != 1 || files.modules[0].ID != "MOD-A17C4E90B2D86F31" {
		t.Fatalf("modules = %#v", files.modules)
	}
	if len(files.resources) != 1 || files.resources[0].ID != "VOCAB-8DFE31A04C92B7E1" {
		t.Fatalf("resources = %#v", files.resources)
	}
}

func TestLoadGlobalCatalogRejectsPersonalModule(t *testing.T) {
	dir := t.TempDir()
	body := []byte(`{
		"schema_version": "1.0",
		"id": "MOD-A17C4E90B2D86F31",
		"slug": "spanish-cooking",
		"language": "es",
		"visibility": "personal",
		"owner_user_id": "user-1",
		"curation_status": "private",
		"cefr_level": null,
		"title": "Cooking & Kitchen",
		"description": "Personal draft",
		"visual_icon": "lucide:cooking-pot",
		"resources": [],
		"updated_at": "2026-11-28T17:41:00Z"
	}`)
	if err := os.WriteFile(filepath.Join(dir, "personal.json"), body, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := loadGlobalCatalog(dir); err == nil {
		t.Fatal("expected personal module to be rejected")
	}
}
