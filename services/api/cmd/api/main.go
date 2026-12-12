package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"

	"cloud.google.com/go/firestore"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	slog.SetDefault(logger)
	if err := run(logger); err != nil {
		logger.Error("api stopped", "error", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if cfg.FirestoreEmulatorHost == "" {
		logger.Warn("FIRESTORE_EMULATOR_HOST is unset; Firestore client targets cloud")
	}

	ctx := context.Background()
	client, err := firestore.NewClientWithDatabase(ctx, cfg.GCPProjectID, cfg.FirestoreDatabaseID)
	if err != nil {
		return fmt.Errorf("cmd/api: firestore client: %w", err)
	}
	defer func() {
		if closeErr := client.Close(); closeErr != nil {
			logger.Error("firestore client close", "error", closeErr)
		}
	}()

	app := &application{
		config:  cfg,
		logger:  logger,
		catalog: catalog.NewHandler(catalog.NewService(catalog.NewFirestoreRepository(client))),
	}
	return app.serve()
}
