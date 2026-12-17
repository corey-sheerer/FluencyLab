package speech

import (
	"context"
	"errors"
	"testing"

	"cloud.google.com/go/speech/apiv2/speechpb"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func TestGoogleTranscriberUsesChirpAndRetriesWithoutAdaptation(t *testing.T) {
	t.Parallel()
	var requests []*speechpb.RecognizeRequest
	transcriber := &GoogleTranscriber{
		projectID: "fluency-lab",
		region:    "us-central1",
		model:     "chirp_2",
		recognize: func(_ context.Context, req *speechpb.RecognizeRequest) (*speechpb.RecognizeResponse, error) {
			requests = append(requests, req)
			if len(requests) == 1 {
				return nil, status.Error(codes.InvalidArgument, "adaptation is not supported")
			}
			return &speechpb.RecognizeResponse{
				Results: []*speechpb.SpeechRecognitionResult{{
					Alternatives: []*speechpb.SpeechRecognitionAlternative{
						{Transcript: "cuchara"},
						{Transcript: "cuchara"},
						{Transcript: "cucharon"},
					},
				}},
			}, nil
		},
	}

	response, err := transcriber.Transcribe(context.Background(), TranscribeInput{
		Audio:       []byte("audio"),
		Language:    "es-419",
		PhraseHints: []string{"cuchara"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if response.Transcript != "cuchara" || len(response.Alternatives) != 2 {
		t.Fatalf("response = %#v", response)
	}
	if len(requests) != 2 {
		t.Fatalf("calls = %d", len(requests))
	}
	first := requests[0]
	if first.GetRecognizer() != "projects/fluency-lab/locations/us-central1/recognizers/_" {
		t.Fatalf("recognizer = %s", first.GetRecognizer())
	}
	if RegionalEndpoint("us-central1") != "us-central1-speech.googleapis.com:443" {
		t.Fatalf("endpoint = %s", RegionalEndpoint("us-central1"))
	}
	config := first.GetConfig()
	if config.GetModel() != "chirp_2" || config.GetFeatures().GetMaxAlternatives() != 0 {
		t.Fatalf("config = %v", config)
	}
	if config.GetAutoDecodingConfig() == nil {
		t.Fatal("expected auto decoding")
	}
	phraseSet := config.GetAdaptation().GetPhraseSets()[0].GetInlinePhraseSet()
	if phraseSet.GetBoost() != phraseBoost || phraseSet.GetPhrases()[0].GetValue() != "cuchara" {
		t.Fatalf("phrase set = %v", phraseSet)
	}
	if requests[1].GetConfig().GetAdaptation() != nil {
		t.Fatal("retry included adaptation")
	}
}

func TestGoogleTranscriberLeavesAlternativesUnsetWithoutHints(t *testing.T) {
	t.Parallel()
	transcriber := &GoogleTranscriber{
		projectID: "proj",
		region:    "us-central1",
		model:     "chirp_2",
		recognize: func(_ context.Context, req *speechpb.RecognizeRequest) (*speechpb.RecognizeResponse, error) {
			if req.GetConfig().GetAdaptation() != nil || req.GetConfig().GetFeatures() != nil {
				t.Fatalf("config = %v", req.GetConfig())
			}
			return &speechpb.RecognizeResponse{}, nil
		},
	}
	response, err := transcriber.Transcribe(context.Background(), TranscribeInput{
		Audio:    []byte("quiet"),
		Language: "es-MX",
	})
	if err != nil {
		t.Fatal(err)
	}
	if response.Transcript != "" || len(response.Alternatives) != 0 {
		t.Fatalf("response = %#v", response)
	}
}

func TestGoogleTranscriberJoinsResultSegments(t *testing.T) {
	t.Parallel()
	transcriber := &GoogleTranscriber{
		projectID: "proj",
		region:    "us-central1",
		model:     "chirp_2",
		recognize: func(context.Context, *speechpb.RecognizeRequest) (*speechpb.RecognizeResponse, error) {
			return &speechpb.RecognizeResponse{
				Results: []*speechpb.SpeechRecognitionResult{
					{Alternatives: []*speechpb.SpeechRecognitionAlternative{{Transcript: "tabla"}, {Transcript: "tapa"}}},
					{Alternatives: []*speechpb.SpeechRecognitionAlternative{{Transcript: " de cortar "}}},
				},
			}, nil
		},
	}
	response, err := transcriber.Transcribe(context.Background(), TranscribeInput{
		Audio:    []byte("phrase"),
		Language: "es-419",
	})
	if err != nil {
		t.Fatal(err)
	}
	if response.Transcript != "tabla de cortar" {
		t.Fatalf("transcript = %q", response.Transcript)
	}
	if len(response.Alternatives) != 3 || response.Alternatives[0] != "tabla" || response.Alternatives[2] != "de cortar" {
		t.Fatalf("alternatives = %#v", response.Alternatives)
	}
}

func TestUnavailableTranscriber(t *testing.T) {
	t.Parallel()
	_, err := UnavailableTranscriber{}.Transcribe(context.Background(), TranscribeInput{})
	if !errors.Is(err, ErrUnavailable) {
		t.Fatalf("error = %v", err)
	}
}
