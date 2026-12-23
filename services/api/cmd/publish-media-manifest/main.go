// Command publish-media-manifest writes validated curated visual media manifest entries to Cloud Firestore.
// It reads only process environment variables (it does not load .env). It refuses to
// run unless --project matches GCP_PROJECT_ID. Writes require --apply; the default
// is a dry run. cmd/seed remains the only emulator writer.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"slices"
	"strings"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/media"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
)

const (
	defaultManifestPath = "../../agents/assets/manifest.json"
	applyTimeout        = 2 * time.Minute
)

type options struct {
	Project  string
	Database string
	Manifest string
	DryRun   bool
}

type manifestSyncer interface {
	SyncCuratedAssets(ctx context.Context, entries []media.ManifestEntry) (media.SyncSummary, error)
}

type runtimeDeps struct {
	getenv    func(string) string
	stdout    io.Writer
	newSyncer func(ctx context.Context, projectID, databaseID string) (manifestSyncer, func() error, error)
}

type dryRunPlan struct {
	Total         int
	StyleVersions []string
	CountsByStyle map[string]int
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)
	if err := run(os.Args[1:], defaultDeps(os.Stdout)); err != nil {
		logger.Error("publish-media-manifest failed", "error", err)
		os.Exit(1)
	}
}

func defaultDeps(stdout io.Writer) runtimeDeps {
	return runtimeDeps{
		getenv:    os.Getenv,
		stdout:    stdout,
		newSyncer: newFirestoreManifestSyncer,
	}
}

func run(args []string, deps runtimeDeps) error {
	getenv := deps.getenv
	if getenv == nil {
		getenv = os.Getenv
	}
	stdout := deps.stdout
	if stdout == nil {
		stdout = os.Stdout
	}
	logger := slog.New(slog.NewJSONHandler(stdout, nil))

	opts, err := parseArgs(args, getenv)
	if err != nil {
		return err
	}
	if err := confirmProject(opts.Project, getenv); err != nil {
		return err
	}
	if err := confirmDatabase(opts.Database, getenv); err != nil {
		return err
	}

	entries, err := loadManifest(opts.Manifest)
	if err != nil {
		return err
	}

	if opts.DryRun {
		plan := buildDryRunPlan(entries)
		logger.Info("dry-run validated curated media manifest",
			"manifest", opts.Manifest,
			"project", opts.Project,
			"database", opts.Database,
			"total", plan.Total,
			"style_versions", plan.StyleVersions,
			"counts_by_style", plan.CountsByStyle,
		)
		return nil
	}

	if err := refuseEmulator(getenv); err != nil {
		return err
	}
	if deps.newSyncer == nil {
		return errors.New("cmd/publish-media-manifest: syncer factory is nil")
	}

	ctx, cancel := context.WithTimeout(context.Background(), applyTimeout)
	defer cancel()

	syncer, cleanup, err := deps.newSyncer(ctx, opts.Project, opts.Database)
	if err != nil {
		return err
	}
	if cleanup != nil {
		defer func() {
			if closeErr := cleanup(); closeErr != nil {
				logger.Error("firestore client close", "error", closeErr)
			}
		}()
	}

	summary, err := syncer.SyncCuratedAssets(ctx, entries)
	if err != nil {
		return fmt.Errorf("cmd/publish-media-manifest: sync %s: %w", opts.Manifest, err)
	}

	logger.Info("published curated media manifest",
		"manifest", opts.Manifest,
		"project", opts.Project,
		"database", opts.Database,
		"total", summary.Total,
		"created", summary.Created,
		"updated", summary.Updated,
		"unchanged", summary.Unchanged,
		"skipped_rejected", summary.SkippedRejected,
	)
	return nil
}

func newFirestoreManifestSyncer(ctx context.Context, projectID, databaseID string) (manifestSyncer, func() error, error) {
	client, err := firestore.NewClientWithDatabase(ctx, projectID, databaseID)
	if err != nil {
		return nil, nil, fmt.Errorf("cmd/publish-media-manifest: firestore client: %w", err)
	}
	svc, err := media.NewService(media.NewFirestoreRepository(client))
	if err != nil {
		if closeErr := client.Close(); closeErr != nil {
			return nil, nil, fmt.Errorf("cmd/publish-media-manifest: media service: %w (close error: %v)", err, closeErr)
		}
		return nil, nil, fmt.Errorf("cmd/publish-media-manifest: media service: %w", err)
	}
	return svc, client.Close, nil
}

func parseArgs(args []string, getenv func(string) string) (options, error) {
	if getenv == nil {
		getenv = os.Getenv
	}

	defaultDatabase := strings.TrimSpace(getenv("FIRESTORE_DATABASE_ID"))
	if defaultDatabase == "" {
		defaultDatabase = config.DefaultFirestoreDatabaseID
	}

	fs := flag.NewFlagSet("publish-media-manifest", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	project := fs.String("project", "", "GCP project ID; must match GCP_PROJECT_ID")
	database := fs.String("database", defaultDatabase, "Firestore database ID")
	manifest := fs.String("manifest", defaultManifestPath, "path to curated media manifest JSON file")
	dryRun := fs.Bool("dry-run", true, "validate without writing")
	apply := fs.Bool("apply", false, "write validated curated media assets to Cloud Firestore")
	if err := fs.Parse(args); err != nil {
		return options{}, fmt.Errorf("cmd/publish-media-manifest: %w", err)
	}
	if fs.NArg() != 0 {
		return options{}, fmt.Errorf("cmd/publish-media-manifest: unexpected argument %q", fs.Arg(0))
	}

	visited := make(map[string]bool)
	fs.Visit(func(f *flag.Flag) {
		visited[f.Name] = true
	})
	if *apply && visited["dry-run"] && *dryRun {
		return options{}, errors.New("cmd/publish-media-manifest: --dry-run=true and --apply cannot be combined")
	}
	if visited["dry-run"] && !*dryRun && !*apply {
		return options{}, errors.New("cmd/publish-media-manifest: writes require --apply")
	}
	if *apply {
		*dryRun = false
	}

	trimmedProject := strings.TrimSpace(*project)
	if trimmedProject == "" {
		return options{}, errors.New("cmd/publish-media-manifest: --project is required")
	}
	trimmedManifest := strings.TrimSpace(*manifest)
	if trimmedManifest == "" {
		return options{}, errors.New("cmd/publish-media-manifest: --manifest is required")
	}
	databaseID := strings.TrimSpace(*database)
	if databaseID == "" {
		databaseID = defaultDatabase
	}

	return options{
		Project:  trimmedProject,
		Database: databaseID,
		Manifest: trimmedManifest,
		DryRun:   *dryRun,
	}, nil
}

func confirmProject(project string, getenv func(string) string) error {
	envProject := getenv("GCP_PROJECT_ID")
	if envProject == "" {
		return errors.New("cmd/publish-media-manifest: GCP_PROJECT_ID is required and must match --project")
	}
	if project != envProject {
		return fmt.Errorf("cmd/publish-media-manifest: --project %q does not match GCP_PROJECT_ID", project)
	}
	return nil
}

func confirmDatabase(database string, getenv func(string) string) error {
	envDatabase := getenv("FIRESTORE_DATABASE_ID")
	if envDatabase != "" && envDatabase != database {
		return fmt.Errorf("cmd/publish-media-manifest: --database %q does not match FIRESTORE_DATABASE_ID", database)
	}
	return nil
}

func refuseEmulator(getenv func(string) string) error {
	if getenv("FIRESTORE_EMULATOR_HOST") != "" {
		return errors.New("cmd/publish-media-manifest: FIRESTORE_EMULATOR_HOST is set; refusing to write because cmd/seed is the emulator writer")
	}
	return nil
}

func loadManifest(path string) (entries []media.ManifestEntry, err error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("cmd/publish-media-manifest: open %s: %w", path, err)
	}
	defer func() {
		if closeErr := file.Close(); closeErr != nil && err == nil {
			err = fmt.Errorf("cmd/publish-media-manifest: close %s: %w", path, closeErr)
		}
	}()

	entries, err = media.DecodeManifest(file)
	if err != nil {
		return nil, fmt.Errorf("cmd/publish-media-manifest: decode %s: %w", path, err)
	}
	return entries, nil
}

func buildDryRunPlan(entries []media.ManifestEntry) dryRunPlan {
	counts := make(map[string]int)
	for _, entry := range entries {
		counts[entry.StyleVersion]++
	}
	styles := make([]string, 0, len(counts))
	for style := range counts {
		styles = append(styles, style)
	}
	slices.Sort(styles)
	return dryRunPlan{
		Total:         len(entries),
		StyleVersions: styles,
		CountsByStyle: counts,
	}
}
