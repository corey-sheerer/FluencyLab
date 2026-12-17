package speech

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	speechapi "cloud.google.com/go/speech/apiv2"
	"cloud.google.com/go/speech/apiv2/speechpb"
	"google.golang.org/api/option"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const (
	recognizeTimeout = 10 * time.Second
	phraseBoost      = float32(5)
)

var (
	// ErrUnavailable means transcription is disabled or has no credentials.
	ErrUnavailable = errors.New("speech: transcription unavailable")
	// ErrTooLarge means the decoded clip exceeds MaxAudioBytes.
	ErrTooLarge = errors.New("speech: audio exceeds 256KB")
	// ErrRejected means the recognizer rejected the request after the adaptation retry.
	ErrRejected = errors.New("speech: recognizer rejected the audio")
)

// Transcriber turns a validated clip into a transcript.
// Implementations own their SDK types; callers stay on domain types.
type Transcriber interface {
	Transcribe(ctx context.Context, input TranscribeInput) (TranscribeResponse, error)
}

// UnavailableTranscriber reports that speech is turned off.
type UnavailableTranscriber struct{}

// Transcribe returns ErrUnavailable.
func (UnavailableTranscriber) Transcribe(context.Context, TranscribeInput) (TranscribeResponse, error) {
	return TranscribeResponse{}, ErrUnavailable
}

// MemoryTranscriber is a test double that records the clips it receives.
type MemoryTranscriber struct {
	Response TranscribeResponse
	Err      error
	Inputs   []TranscribeInput
}

// Transcribe stores input and returns the configured response.
func (m *MemoryTranscriber) Transcribe(_ context.Context, input TranscribeInput) (TranscribeResponse, error) {
	m.Inputs = append(m.Inputs, input)
	if m.Err != nil {
		return TranscribeResponse{}, m.Err
	}
	response := m.Response
	if response.Alternatives == nil {
		response.Alternatives = []string{}
	}
	return response, nil
}

// GoogleTranscriber calls Cloud Speech-to-Text v2 on the regional endpoint.
type GoogleTranscriber struct {
	projectID string
	region    string
	model     string
	client    *speechapi.Client
	recognize func(context.Context, *speechpb.RecognizeRequest) (*speechpb.RecognizeResponse, error)
}

// NewGoogleTranscriber connects to <region>-speech.googleapis.com:443.
func NewGoogleTranscriber(ctx context.Context, projectID, region, model string) (*GoogleTranscriber, error) {
	client, err := speechapi.NewClient(ctx, option.WithEndpoint(RegionalEndpoint(region)))
	if err != nil {
		return nil, fmt.Errorf("speech.NewGoogleTranscriber: %w", err)
	}
	transcriber := &GoogleTranscriber{
		projectID: projectID,
		region:    region,
		model:     model,
		client:    client,
	}
	transcriber.recognize = func(ctx context.Context, req *speechpb.RecognizeRequest) (*speechpb.RecognizeResponse, error) {
		return client.Recognize(ctx, req)
	}
	return transcriber, nil
}

// Close releases the speech gRPC connection.
func (g *GoogleTranscriber) Close() error {
	if g == nil || g.client == nil {
		return nil
	}
	if err := g.client.Close(); err != nil {
		return fmt.Errorf("speech.GoogleTranscriber.Close: %w", err)
	}
	return nil
}

// Transcribe recognizes one clip with chirp_2 and a gentle phrase set.
// An InvalidArgument response that included Adaptation is retried once without it.
func (g *GoogleTranscriber) Transcribe(ctx context.Context, input TranscribeInput) (TranscribeResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, recognizeTimeout)
	defer cancel()

	response, err := g.recognize(ctx, g.request(input, true))
	if err != nil && len(input.PhraseHints) > 0 && invalidArgument(err) {
		response, err = g.recognize(ctx, g.request(input, false))
	}
	if err != nil {
		if invalidArgument(err) {
			return TranscribeResponse{}, fmt.Errorf("%w: %s", ErrRejected, status.Convert(err).Message())
		}
		return TranscribeResponse{}, fmt.Errorf("speech.GoogleTranscriber: %w", err)
	}
	return fromRecognizeResponse(response), nil
}

// RegionalEndpoint is the Speech-to-Text v2 host for a GCP region.
func RegionalEndpoint(region string) string {
	return fmt.Sprintf("%s-speech.googleapis.com:443", region)
}

// RecognizerName is the implicit wildcard recognizer for a project and region.
func RecognizerName(projectID, region string) string {
	return fmt.Sprintf("projects/%s/locations/%s/recognizers/_", projectID, region)
}

func (g *GoogleTranscriber) request(input TranscribeInput, adapt bool) *speechpb.RecognizeRequest {
	config := &speechpb.RecognitionConfig{
		Model:         g.model,
		LanguageCodes: []string{input.Language},
		DecodingConfig: &speechpb.RecognitionConfig_AutoDecodingConfig{
			AutoDecodingConfig: &speechpb.AutoDetectDecodingConfig{},
		},
	}
	if adapt && len(input.PhraseHints) > 0 {
		phrases := make([]*speechpb.PhraseSet_Phrase, 0, len(input.PhraseHints))
		for _, hint := range input.PhraseHints {
			phrases = append(phrases, &speechpb.PhraseSet_Phrase{Value: hint})
		}
		config.Adaptation = &speechpb.SpeechAdaptation{
			PhraseSets: []*speechpb.SpeechAdaptation_AdaptationPhraseSet{
				{
					Value: &speechpb.SpeechAdaptation_AdaptationPhraseSet_InlinePhraseSet{
						InlinePhraseSet: &speechpb.PhraseSet{
							Boost:   phraseBoost,
							Phrases: phrases,
						},
					},
				},
			},
		}
	}
	return &speechpb.RecognizeRequest{
		Recognizer: RecognizerName(g.projectID, g.region),
		Config:     config,
		AudioSource: &speechpb.RecognizeRequest_Content{
			Content: input.Audio,
		},
	}
}

func fromRecognizeResponse(response *speechpb.RecognizeResponse) TranscribeResponse {
	result := TranscribeResponse{Alternatives: []string{}}
	if response == nil {
		return result
	}
	parts := make([]string, 0, len(response.GetResults()))
	seen := map[string]struct{}{}
	for _, item := range response.GetResults() {
		alternatives := item.GetAlternatives()
		if len(alternatives) == 0 {
			continue
		}
		top := strings.TrimSpace(alternatives[0].GetTranscript())
		if top != "" {
			parts = append(parts, top)
		}
		for _, alternative := range alternatives {
			text := strings.TrimSpace(alternative.GetTranscript())
			if text == "" {
				continue
			}
			if _, ok := seen[text]; ok {
				continue
			}
			seen[text] = struct{}{}
			result.Alternatives = append(result.Alternatives, text)
		}
	}
	result.Transcript = strings.TrimSpace(strings.Join(parts, " "))
	return result
}

func invalidArgument(err error) bool {
	return status.Code(err) == codes.InvalidArgument
}
