package catalog

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/auth"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/jsonutil"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/validator"
)

const (
	maxModuleWriteBytes   int64 = 64 << 10
	maxResourceWriteBytes int64 = 512 << 10
)

// Handler serves catalog read and write endpoints.
type Handler struct {
	service *Service
}

// NewHandler returns a catalog HTTP handler.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// Register attaches catalog routes to mux.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/modules", h.ListModules)
	mux.HandleFunc("POST /v1/modules", h.CreateModule)
	mux.HandleFunc("GET /v1/modules/{module_id}", h.GetModule)
	mux.HandleFunc("PATCH /v1/modules/{module_id}", h.UpdateModule)
	mux.HandleFunc("GET /v1/resources", h.ListResources)
	mux.HandleFunc("POST /v1/resources", h.CreateResource)
	mux.HandleFunc("GET /v1/resources/{resource_id}", h.GetResource)
}

// ListModules handles GET /v1/modules.
func (h *Handler) ListModules(w http.ResponseWriter, r *http.Request) {
	visibility, language, ok := moduleFilters(w, r)
	if !ok {
		return
	}
	modules, err := h.service.ListModules(r.Context(), callerUserIDFromRequest(r), visibility, language)
	if err != nil {
		writeServiceError(w, r, err, "")
		return
	}
	writeJSON(w, r, http.StatusOK, modules)
}

// GetModule handles GET /v1/modules/{module_id}.
func (h *Handler) GetModule(w http.ResponseWriter, r *http.Request) {
	module, err := h.service.GetModule(r.Context(), callerUserIDFromRequest(r), r.PathValue("module_id"))
	if err != nil {
		writeServiceError(w, r, err, "module not found")
		return
	}
	writeJSON(w, r, http.StatusOK, module)
}

// CreateModule handles POST /v1/modules.
func (h *Handler) CreateModule(w http.ResponseWriter, r *http.Request) {
	callerID := callerUserIDFromRequest(r)
	if callerID == "" {
		httperr.Unauthorized(w, "unauthorized", "authentication required")
		return
	}
	var req CreateModuleRequest
	if err := jsonutil.ReadJSONLimit(w, r, &req, maxModuleWriteBytes); err != nil {
		writeDecodeError(w, r, err)
		return
	}
	created, err := h.service.CreatePersonalModule(r.Context(), callerID, req)
	if err != nil {
		writeServiceError(w, r, err, "")
		return
	}
	w.Header().Set("Location", "/v1/modules/"+created.ID)
	writeJSON(w, r, http.StatusCreated, created)
}

// UpdateModule handles PATCH /v1/modules/{module_id}.
func (h *Handler) UpdateModule(w http.ResponseWriter, r *http.Request) {
	callerID := callerUserIDFromRequest(r)
	if callerID == "" {
		httperr.Unauthorized(w, "unauthorized", "authentication required")
		return
	}
	var req UpdateModuleRequest
	if err := jsonutil.ReadJSONLimit(w, r, &req, maxModuleWriteBytes); err != nil {
		writeDecodeError(w, r, err)
		return
	}
	updated, err := h.service.UpdatePersonalModule(r.Context(), callerID, r.PathValue("module_id"), req)
	if err != nil {
		writeServiceError(w, r, err, "module not found")
		return
	}
	writeJSON(w, r, http.StatusOK, updated)
}

// ListResources handles GET /v1/resources.
func (h *Handler) ListResources(w http.ResponseWriter, r *http.Request) {
	visibility, resourceType, language, ok := resourceFilters(w, r)
	if !ok {
		return
	}
	resources, err := h.service.ListResources(r.Context(), callerUserIDFromRequest(r), visibility, resourceType, language)
	if err != nil {
		writeServiceError(w, r, err, "")
		return
	}
	writeJSON(w, r, http.StatusOK, resources)
}

// GetResource handles GET /v1/resources/{resource_id}.
func (h *Handler) GetResource(w http.ResponseWriter, r *http.Request) {
	resource, err := h.service.GetResource(r.Context(), callerUserIDFromRequest(r), r.PathValue("resource_id"))
	if err != nil {
		writeServiceError(w, r, err, "resource not found")
		return
	}
	writeJSON(w, r, http.StatusOK, resource)
}

// CreateResource handles POST /v1/resources.
func (h *Handler) CreateResource(w http.ResponseWriter, r *http.Request) {
	callerID := callerUserIDFromRequest(r)
	if callerID == "" {
		httperr.Unauthorized(w, "unauthorized", "authentication required")
		return
	}
	var rawPayload json.RawMessage
	if err := jsonutil.ReadJSONLimit(w, r, &rawPayload, maxResourceWriteBytes); err != nil {
		writeDecodeError(w, r, err)
		return
	}
	created, err := h.service.CreatePersonalResource(r.Context(), callerID, rawPayload)
	if err != nil {
		writeServiceError(w, r, err, "")
		return
	}
	w.Header().Set("Location", "/v1/resources/"+created.ID)
	writeJSON(w, r, http.StatusCreated, created)
}

func callerUserIDFromRequest(r *http.Request) string {
	principal, ok := auth.PrincipalFromContext(r.Context())
	if !ok {
		return ""
	}
	return principal.UID
}

func moduleFilters(w http.ResponseWriter, r *http.Request) (string, string, bool) {
	if !knownQueryKeys(w, r, map[string]struct{}{"visibility": {}, "language": {}}) {
		return "", "", false
	}
	visibility := r.URL.Query().Get("visibility")
	language := r.URL.Query().Get("language")
	v := validator.New()
	if visibility != "" {
		v.Check(Visibility(visibility).Valid(), "visibility", "must be global or personal")
	}
	if language != "" {
		v.Check(ValidLanguage(language), "language", "must be a BCP-47 language code")
	}
	if !v.Valid() {
		httperr.FailedValidation(w, v.Errors)
		return "", "", false
	}
	return visibility, language, true
}

func resourceFilters(w http.ResponseWriter, r *http.Request) (string, string, string, bool) {
	if !knownQueryKeys(w, r, map[string]struct{}{"visibility": {}, "resource_type": {}, "language": {}}) {
		return "", "", "", false
	}
	visibility := r.URL.Query().Get("visibility")
	resourceType := r.URL.Query().Get("resource_type")
	language := r.URL.Query().Get("language")
	v := validator.New()
	if visibility != "" {
		v.Check(Visibility(visibility).Valid(), "visibility", "must be global or personal")
	}
	if resourceType != "" {
		v.Check(ResourceType(resourceType).Valid(), "resource_type", "must be a known resource type")
	}
	if language != "" {
		v.Check(ValidLanguage(language), "language", "must be a BCP-47 language code")
	}
	if !v.Valid() {
		httperr.FailedValidation(w, v.Errors)
		return "", "", "", false
	}
	return visibility, resourceType, language, true
}

func knownQueryKeys(w http.ResponseWriter, r *http.Request, allowed map[string]struct{}) bool {
	for key, values := range r.URL.Query() {
		if _, ok := allowed[key]; !ok {
			httperr.BadRequest(w, "request contains unknown query parameter "+key)
			return false
		}
		if len(values) > 1 {
			httperr.BadRequest(w, "query parameter "+key+" must be provided once")
			return false
		}
	}
	return true
}

func writeDecodeError(w http.ResponseWriter, r *http.Request, err error) {
	var tooLarge *jsonutil.BodyTooLargeError
	if errors.As(err, &tooLarge) {
		detail := fmt.Sprintf("request body must not be larger than %d bytes", tooLarge.Limit)
		if tooLarge.Limit > 0 && tooLarge.Limit%1024 == 0 {
			detail = fmt.Sprintf("request body must not be larger than %d KiB", tooLarge.Limit>>10)
		}
		httperr.PayloadTooLarge(w, detail)
		return
	}
	var malformed *jsonutil.MalformedRequestError
	if errors.As(err, &malformed) {
		httperr.BadRequest(w, malformed.Message)
		return
	}
	httperr.ServerError(w, r, err)
}

func writeServiceError(w http.ResponseWriter, r *http.Request, err error, notFoundDetail string) {
	if errors.Is(err, ErrUnauthorized) {
		httperr.Unauthorized(w, "unauthorized", "authentication required")
		return
	}
	if errors.Is(err, ErrForbidden) {
		httperr.Forbidden(w, "forbidden", "global modules cannot be modified")
		return
	}
	if errors.Is(err, ErrRecordNotFound) {
		httperr.NotFound(w, notFoundDetail)
		return
	}
	var decodeErr *DecodeError
	if errors.As(err, &decodeErr) {
		httperr.BadRequest(w, decodeErr.Message)
		return
	}
	var validation *ValidationError
	if errors.As(err, &validation) {
		httperr.FailedValidation(w, validation.Fields)
		return
	}
	httperr.ServerError(w, r, err)
}

func writeJSON(w http.ResponseWriter, r *http.Request, status int, data any) {
	if err := jsonutil.WriteJSON(w, status, data); err != nil {
		httperr.ServerError(w, r, err)
	}
}
