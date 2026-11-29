package main

import (
	"net/http"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/jsonutil"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/middleware"
)

func (app *application) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", app.health)
	mux.HandleFunc("GET /v1/resources", app.catalog.ListResources)
	mux.HandleFunc("GET /v1/resources/{resource_id}", app.catalog.GetResource)
	mux.HandleFunc("GET /v1/modules", app.catalog.ListModules)
	mux.HandleFunc("GET /v1/modules/{module_id}", app.catalog.GetModule)

	var handler http.Handler = mux
	handler = middleware.RateLimit(300, time.Minute)(handler)
	handler = middleware.EnableCORS(app.config.CORSOrigins)(handler)
	handler = middleware.LogRequest(app.logger)(handler)
	handler = middleware.RecoverPanic(handler)
	return handler
}

func (app *application) health(w http.ResponseWriter, r *http.Request) {
	body := map[string]string{
		"status":         "ok",
		"firestore_mode": app.config.FirestoreMode(),
	}
	if err := jsonutil.WriteJSON(w, http.StatusOK, body); err != nil {
		httperr.ServerError(w, r, err)
	}
}
