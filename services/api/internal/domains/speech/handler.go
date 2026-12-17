package speech

import (
	"context"
	"errors"
	"net/http"

	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/httperr"
	"github.com/corey-sheerer/FluencyLab/services/api/internal/platform/jsonutil"
)

// Handler serves speech transcription.
type Handler struct {
	service *Service
}

// NewHandler returns a speech HTTP handler.
func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// Register attaches POST /v1/speech/transcribe.
func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /v1/speech/transcribe", h.Transcribe)
}

// Transcribe handles POST /v1/speech/transcribe.
func (h *Handler) Transcribe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		httperr.BadRequest(w, "method must be POST")
		return
	}
	var request TranscribeRequest
	if err := jsonutil.ReadJSONLimit(w, r, &request, MaxRequestBytes); err != nil {
		writeDecodeError(w, r, err)
		return
	}
	response, err := h.service.Transcribe(r.Context(), request)
	if err != nil {
		writeTranscribeError(w, r, err)
		return
	}
	if err := jsonutil.WriteJSON(w, http.StatusOK, response); err != nil {
		httperr.ServerError(w, r, err)
	}
}

func writeDecodeError(w http.ResponseWriter, r *http.Request, err error) {
	var tooLarge *jsonutil.BodyTooLargeError
	if errors.As(err, &tooLarge) {
		httperr.PayloadTooLarge(w, "request body must not be larger than 512KB")
		return
	}
	var malformed *jsonutil.MalformedRequestError
	if errors.As(err, &malformed) {
		httperr.BadRequest(w, malformed.Message)
		return
	}
	httperr.ServerError(w, r, err)
}

func writeTranscribeError(w http.ResponseWriter, r *http.Request, err error) {
	var validation *ValidationError
	switch {
	case errors.As(err, &validation):
		httperr.Validation(w, validation.Fields)
	case errors.Is(err, ErrTooLarge):
		httperr.PayloadTooLarge(w, "decoded audio must not be larger than 256KB")
	case errors.Is(err, ErrUnavailable):
		httperr.Unavailable(w, "speech_unavailable", "Speech transcription is unavailable.")
	case errors.Is(err, ErrRejected):
		httperr.BadRequest(w, "The audio could not be transcribed.")
	case errors.Is(err, context.DeadlineExceeded):
		httperr.Unavailable(w, "speech_unavailable", "Transcription timed out.")
	default:
		httperr.ServerError(w, r, err)
	}
}
