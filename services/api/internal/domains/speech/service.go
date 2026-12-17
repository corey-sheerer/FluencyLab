// Package speech transcribes short Speak clips.
package speech

import "context"

// Service validates a transcription request and delegates to a Transcriber.
type Service struct {
	transcriber Transcriber
}

// NewService returns a speech service.
func NewService(transcriber Transcriber) *Service {
	return &Service{transcriber: transcriber}
}

// Transcribe validates input and returns the provider transcript.
func (s *Service) Transcribe(ctx context.Context, request TranscribeRequest) (TranscribeResponse, error) {
	input, err := request.Decode()
	if err != nil {
		return TranscribeResponse{}, err
	}
	response, err := s.transcriber.Transcribe(ctx, input)
	if err != nil {
		return TranscribeResponse{}, err
	}
	if response.Alternatives == nil {
		response.Alternatives = []string{}
	}
	return response, nil
}
