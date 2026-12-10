// Command publish-catalog writes validated global catalog fixtures to Cloud Firestore.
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
	"path/filepath"
	"sort"
	"strings"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
)

type options struct {
	Project  string
	Database string
	Dir      string
	DryRun   bool
}

type catalogFiles struct {
	modules   []catalog.Module
	resources []catalog.Resource
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)
	if err := run(os.Args[1:]); err != nil {
		logger.Error("publish-catalog failed", "error", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	opts, err := parseArgs(args)
	if err != nil {
		return err
	}
	if err := confirmProject(opts.Project); err != nil {
		return err
	}
	if err := confirmDatabase(opts.Database); err != nil {
		return err
	}
	files, err := loadGlobalCatalog(opts.Dir)
	if err != nil {
		return err
	}
	if opts.DryRun {
		slog.Info("dry-run validated global catalog",
			"dir", opts.Dir,
			"database", opts.Database,
			"modules", len(files.modules),
			"resources", len(files.resources),
		)
		return nil
	}
	if err := refuseEmulator(); err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	client, err := firestore.NewClientWithDatabase(ctx, opts.Project, opts.Database)
	if err != nil {
		return fmt.Errorf("cmd/publish-catalog: firestore client: %w", err)
	}
	defer func() {
		if closeErr := client.Close(); closeErr != nil {
			slog.Error("firestore client close", "error", closeErr)
		}
	}()

	service := catalog.NewService(catalog.NewFirestoreRepository(client))
	for _, module := range files.modules {
		if err := service.SaveModule(ctx, module); err != nil {
			return fmt.Errorf("cmd/publish-catalog: save module %s: %w", module.ID, err)
		}
		slog.Info("wrote module", "id", module.ID, "database", opts.Database)
	}
	for _, resource := range files.resources {
		if err := service.SaveResource(ctx, resource); err != nil {
			return fmt.Errorf("cmd/publish-catalog: save resource %s: %w", resource.ID, err)
		}
		slog.Info("wrote resource", "id", resource.ID, "database", opts.Database)
	}
	return nil
}

func parseArgs(args []string) (options, error) {
	fs := flag.NewFlagSet("publish-catalog", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	project := fs.String("project", "", "GCP project ID; must match GCP_PROJECT_ID")
	database := fs.String("database", config.DefaultFirestoreDatabaseID, "Firestore database ID")
	dir := fs.String("dir", "", "directory of global catalog JSON files")
	dryRun := fs.Bool("dry-run", true, "validate without writing")
	apply := fs.Bool("apply", false, "write validated documents to Cloud Firestore")
	if err := fs.Parse(args); err != nil {
		return options{}, fmt.Errorf("cmd/publish-catalog: %w", err)
	}
	if fs.NArg() != 0 {
		return options{}, fmt.Errorf("cmd/publish-catalog: unexpected argument %q", fs.Arg(0))
	}
	if *apply {
		*dryRun = false
	}
	if strings.TrimSpace(*project) == "" {
		return options{}, errors.New("cmd/publish-catalog: --project is required")
	}
	if strings.TrimSpace(*dir) == "" {
		return options{}, errors.New("cmd/publish-catalog: --dir is required")
	}
	databaseID := strings.TrimSpace(*database)
	if databaseID == "" {
		databaseID = config.DefaultFirestoreDatabaseID
	}
	return options{
		Project:  strings.TrimSpace(*project),
		Database: databaseID,
		Dir:      *dir,
		DryRun:   *dryRun,
	}, nil
}

func confirmProject(project string) error {
	envProject := os.Getenv("GCP_PROJECT_ID")
	if envProject == "" {
		return errors.New("cmd/publish-catalog: GCP_PROJECT_ID is required and must match --project")
	}
	if project != envProject {
		return fmt.Errorf("cmd/publish-catalog: --project %q does not match GCP_PROJECT_ID", project)
	}
	return nil
}

func confirmDatabase(database string) error {
	envDatabase := os.Getenv("FIRESTORE_DATABASE_ID")
	if envDatabase != "" && envDatabase != database {
		return fmt.Errorf("cmd/publish-catalog: --database %q does not match FIRESTORE_DATABASE_ID", database)
	}
	return nil
}

func refuseEmulator() error {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") != "" {
		return errors.New("cmd/publish-catalog: FIRESTORE_EMULATOR_HOST is set; refusing to write because cmd/seed is the emulator writer")
	}
	return nil
}

func loadGlobalCatalog(dir string) (catalogFiles, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return catalogFiles{}, fmt.Errorf("cmd/publish-catalog: read %s: %w", dir, err)
	}
	names := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		if !strings.HasSuffix(entry.Name(), ".json") {
			return catalogFiles{}, fmt.Errorf("cmd/publish-catalog: %s is not a .json catalog file", entry.Name())
		}
		names = append(names, entry.Name())
	}
	if len(names) == 0 {
		return catalogFiles{}, fmt.Errorf("cmd/publish-catalog: no catalog files in %s", dir)
	}
	sort.Strings(names)

	var files catalogFiles
	for _, name := range names {
		data, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			return catalogFiles{}, fmt.Errorf("cmd/publish-catalog: read %s: %w", name, err)
		}
		if err := appendCatalogFile(&files, name, data); err != nil {
			return catalogFiles{}, err
		}
	}
	return files, nil
}

func appendCatalogFile(files *catalogFiles, name string, data []byte) error {
	module, moduleErr := catalog.DecodeModule(data)
	resource, resourceErr := catalog.DecodeResource(data)
	switch {
	case moduleErr == nil && resourceErr != nil:
		if err := validatePublishableModule(module); err != nil {
			return fmt.Errorf("cmd/publish-catalog: %s: %w", name, err)
		}
		files.modules = append(files.modules, module)
	case resourceErr == nil && moduleErr != nil:
		if err := validatePublishableResource(resource); err != nil {
			return fmt.Errorf("cmd/publish-catalog: %s: %w", name, err)
		}
		files.resources = append(files.resources, resource)
	default:
		return fmt.Errorf("cmd/publish-catalog: %s must be one module or one resource", name)
	}
	return nil
}

func validatePublishableModule(module catalog.Module) error {
	if err := module.Validate(); err != nil {
		return err
	}
	return requireGlobalApproved(module.Visibility, module.CurationStatus)
}

func validatePublishableResource(resource catalog.Resource) error {
	if err := resource.Validate(); err != nil {
		return err
	}
	return requireGlobalApproved(resource.Visibility, resource.CurationStatus)
}

func requireGlobalApproved(visibility catalog.Visibility, status catalog.CurationStatus) error {
	if visibility != catalog.VisibilityGlobal {
		return errors.New("visibility must be global")
	}
	if status != catalog.CurationApproved {
		return errors.New("curation_status must be approved")
	}
	return nil
}
