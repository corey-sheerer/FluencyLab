package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"

	"cloud.google.com/go/firestore"
	"golang.org/x/oauth2/google"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/speech"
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

	transcriber, closeSpeech, err := openSpeech(ctx, cfg, logger)
	if err != nil {
		return err
	}
	defer func() {
		if closeErr := closeSpeech(); closeErr != nil {
			logger.Error("speech client close", "error", closeErr)
		}
	}()

	app := &application{
		config:  cfg,
		logger:  logger,
		catalog: catalog.NewHandler(catalog.NewService(catalog.NewFirestoreRepository(client))),
		speech:  speech.NewHandler(speech.NewService(transcriber)),
	}
	return app.serve()
}

func openSpeech(ctx context.Context, cfg config.Config, logger *slog.Logger) (speech.Transcriber, func() error, error) {
	noop := func() error { return nil }
	if cfg.SpeechProvider == config.SpeechProviderDisabled {
		logger.Warn("speech transcription disabled", "reason", "SPEECH_PROVIDER=disabled")
		return speech.UnavailableTranscriber{}, noop, nil
	}
	if credErr := speechCredentials(ctx); credErr != nil {
		if cfg.AppEnv == "local" {
			logger.Warn("speech client unavailable; transcription disabled", "error", credErr)
			return speech.UnavailableTranscriber{}, noop, nil
		}
		return nil, nil, fmt.Errorf("cmd/api: speech credentials: %w", credErr)
	}
	client, err := speech.NewGoogleTranscriber(ctx, cfg.GCPProjectID, cfg.GCPRegion, cfg.SpeechModel)
	if err != nil {
		if cfg.AppEnv == "local" {
			logger.Warn("speech client unavailable; transcription disabled", "error", err)
			return speech.UnavailableTranscriber{}, noop, nil
		}
		return nil, nil, fmt.Errorf("cmd/api: speech client: %w", err)
	}
	return client, client.Close, nil
}

func speechCredentials(ctx context.Context) error {
	creds, err := google.FindDefaultCredentials(ctx, "https://www.googleapis.com/auth/cloud-platform")
	if err != nil {
		return err
	}
	if creds == nil {
		return errors.New("application default credentials were empty")
	}
	return nil
}
