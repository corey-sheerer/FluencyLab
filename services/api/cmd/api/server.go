package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/catalog"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/speech"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/domains/users"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/config"
)

type application struct {
	config       config.Config
	logger       *slog.Logger
	verifier     auth.TokenVerifier
	catalog      *catalog.Handler
	usersHandler *users.Handler
	speech       *speech.Handler
}

func (app *application) serve() error {
	server := &http.Server{
		Addr:              ":" + app.config.Port,
		Handler:           app.routes(),
		ReadTimeout:       15 * time.Second,
		ReadHeaderTimeout: 2 * time.Second,
		WriteTimeout:      25 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	shutdown := make(chan error, 1)
	go func() {
		quit := make(chan os.Signal, 1)
		signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
		sig := <-quit
		app.logger.Info("shutdown signal", "signal", sig.String())
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		shutdown <- server.Shutdown(ctx)
	}()

	app.logger.Info("api listening",
		"addr", server.Addr,
		"auth_mode", authMode(app.config),
		"firestore_mode", app.config.FirestoreMode(),
		"firestore_database", app.config.FirestoreDatabaseID,
	)
	err := server.ListenAndServe()
	if !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("cmd/api: serve: %w", err)
	}
	if err := <-shutdown; err != nil {
		return fmt.Errorf("cmd/api: shutdown: %w", err)
	}
	app.logger.Info("api stopped")
	return nil
}
