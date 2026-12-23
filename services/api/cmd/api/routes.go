package main

import (
	"net/http"
	"time"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/jsonutil"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/middleware"
)

const speechRatePerMinute = 60

func (app *application) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", app.health)

	optionalAuth := auth.OptionalAuth(app.verifier, app.logger)
	requireAuth := auth.RequireAuth(app.verifier, app.logger)

	mux.Handle("GET /v1/modules", optionalAuth(http.HandlerFunc(app.catalog.ListModules)))
	mux.Handle("POST /v1/modules", requireAuth(http.HandlerFunc(app.catalog.CreateModule)))
	mux.Handle("GET /v1/modules/{module_id}", optionalAuth(http.HandlerFunc(app.catalog.GetModule)))
	mux.Handle("PATCH /v1/modules/{module_id}", requireAuth(http.HandlerFunc(app.catalog.UpdateModule)))
	mux.Handle("GET /v1/me", requireAuth(http.HandlerFunc(app.usersHandler.GetMe)))
	mux.Handle("GET /v1/resources", requireAuth(http.HandlerFunc(app.catalog.ListResources)))
	mux.Handle("POST /v1/resources", requireAuth(http.HandlerFunc(app.catalog.CreateResource)))
	mux.Handle("GET /v1/resources/{resource_id}", requireAuth(http.HandlerFunc(app.catalog.GetResource)))

	speechLimiter := middleware.RateLimitByKey(speechRatePerMinute, time.Minute, authUserKey)
	mux.Handle(
		"POST /v1/speech/transcribe",
		requireAuth(speechLimiter(http.HandlerFunc(app.speech.Transcribe))),
	)

	var handler http.Handler = mux
	handler = middleware.RateLimit(300, time.Minute)(handler)
	handler = middleware.EnableCORS(app.config.CORSOrigins)(handler)
	handler = middleware.LogRequest(app.logger)(handler)
	handler = middleware.RecoverPanic(handler)
	return handler
}

func authUserKey(r *http.Request) string {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		return ""
	}
	return principal.UID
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
