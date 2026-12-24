package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"time"

	"cloud.google.com/go/firestore"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/media"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
)

const (
	moduleFixture        = "fixtures/sample_cooking/mod_spanish_cooking.json"
	resourceFixture      = "fixtures/sample_cooking/res_cooking_vocab_01.json"
	mediaManifestFixture = "../../agents/assets/manifest.json"
	seedTimeout          = 60 * time.Second
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)
	if err := run(); err != nil {
		logger.Error("seed failed", "error", err)
		os.Exit(1)
	}
}

func run() error {
	if err := config.ApplyEnvFile(".env"); err != nil {
		return err
	}
	if err := requireEmulatorHost(); err != nil {
		return err
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), seedTimeout)
	defer cancel()

	client, err := firestore.NewClientWithDatabase(ctx, cfg.GCPProjectID, cfg.FirestoreDatabaseID)
	if err != nil {
		return fmt.Errorf("cmd/seed: firestore client: %w", err)
	}
	defer func() {
		if closeErr := client.Close(); closeErr != nil {
			slog.Error("firestore client close", "error", closeErr)
		}
	}()

	service := catalog.NewService(catalog.NewFirestoreRepository(client))
	if err := seedIfPresent(ctx, service.SaveModule, moduleFixture, catalog.DecodeModule); err != nil {
		return err
	}
	if err := seedFile(ctx, service.SaveResource, resourceFixture, catalog.DecodeResource); err != nil {
		return err
	}
	slog.Info("seeded local fixtures", "resource", resourceFixture)

	mediaService, err := media.NewService(media.NewFirestoreRepository(client))
	if err != nil {
		return fmt.Errorf("cmd/seed: media service: %w", err)
	}
	if err := seedMediaManifestIfPresent(ctx, mediaService, mediaManifestFixture); err != nil {
		return err
	}
	return nil
}

func seedMediaManifestIfPresent(ctx context.Context, mediaService *media.Service, path string) error {
	summary, found, err := syncMediaManifestIfPresent(ctx, mediaService, path)
	if err != nil {
		return err
	}
	if !found {
		slog.Info("media manifest not present, skipping", "path", path)
		return nil
	}
	slog.Info("seeded curated media assets",
		"path", path,
		"total", summary.Total,
		"created", summary.Created,
		"updated", summary.Updated,
		"unchanged", summary.Unchanged,
		"skipped_rejected", summary.SkippedRejected,
	)
	return nil
}

func syncMediaManifestIfPresent(ctx context.Context, mediaService *media.Service, path string) (summary media.SyncSummary, found bool, err error) {
	file, err := os.Open(path)
	if err != nil {
		if os.IsNotExist(err) {
			return media.SyncSummary{}, false, nil
		}
		return media.SyncSummary{}, false, fmt.Errorf("cmd/seed: open %s: %w", path, err)
	}
	defer func() {
		if closeErr := file.Close(); closeErr != nil && err == nil {
			err = fmt.Errorf("cmd/seed: close %s: %w", path, closeErr)
		}
	}()

	entries, err := media.DecodeManifest(file)
	if err != nil {
		return media.SyncSummary{}, true, fmt.Errorf("cmd/seed: decode %s: %w", path, err)
	}
	summary, err = mediaService.SyncCuratedAssets(ctx, entries)
	if err != nil {
		return media.SyncSummary{}, true, fmt.Errorf("cmd/seed: sync %s: %w", path, err)
	}
	return summary, true, nil
}

func seedIfPresent[T any](ctx context.Context, save func(context.Context, T) error, path string, decode func([]byte) (T, error)) error {
	if _, err := os.Stat(path); err != nil {
		if os.IsNotExist(err) {
			slog.Info("fixture not present, skipping", "path", path)
			return nil
		}
		return fmt.Errorf("cmd/seed: stat %s: %w", path, err)
	}
	return seedFile(ctx, save, path, decode)
}

func requireEmulatorHost() error {
	if os.Getenv("FIRESTORE_EMULATOR_HOST") == "" {
		return fmt.Errorf("FIRESTORE_EMULATOR_HOST is unset; refusing to write so cloud Firestore cannot be overwritten")
	}
	return nil
}

func seedFile[T any](ctx context.Context, save func(context.Context, T) error, path string, decode func([]byte) (T, error)) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("cmd/seed: read %s: %w", path, err)
	}
	value, err := decode(data)
	if err != nil {
		return fmt.Errorf("cmd/seed: decode %s: %w", path, err)
	}
	if err := save(ctx, value); err != nil {
		return fmt.Errorf("cmd/seed: save %s: %w", path, err)
	}
	return nil
}
