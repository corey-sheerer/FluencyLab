---
trigger: glob
globs: "**/services/api/**/*.go, **/services/api/go.mod"
description: "Comprehensive Domain-Driven Design (DDD), Let's Go Further patterns, OpenAPI alignment, error handling, and testing standards for services/api in Go"
---

# 1. Tooling, Linting & Quality Gates
- **Go Version & Modules:** Use modern Go (1.23+) with standard library `net/http` enhanced routing (`GET /v1/sessions/{id}`). Minimize external dependencies.
- **Quality Gates (Must pass before completing any task):**
  - `gofmt -s -l .` (must return empty output; run `gofmt -s -w .` to fix)
  - `go vet ./...`
  - `golangci-lint run ./...`
  - `go test -race -v ./...`

---

# 2. Mandatory Domain-Driven Directory Layout
Organize `services/api/` into vertical domain slices under `internal/domains/` that mirror the OpenAPI domains 1:1, paired with shared HTTP/JSON helpers from *Let's Go Further* under `internal/platform/`:

```text
services/api/
├── go.mod
├── openapi.json                         # Shared contract with apps/web (must stay 100% aligned)
├── cmd/
│   └── api/
│       ├── main.go                      # Config loading, slog setup, DB/Vertex wiring, graceful shutdown
│       ├── routes.go                    # Top-level http.ServeMux registration & middleware chain
│       └── server.go                    # http.Server timeouts + SIGINT/SIGTERM graceful shutdown + wg.Wait()
├── internal/
│   ├── platform/                        # Shared infrastructure & Let's Go Further HTTP primitives
│   │   ├── jsonutil/                    # WriteJSON (envelope), ReadJSON (MaxBytesReader, DisallowUnknownFields)
│   │   ├── httperr/                     # RFC 7807 ProblemDetail responses, FailedValidationResponse, ServerErrorResponse
│   │   ├── validator/                   # Custom Validator struct with Check(), AddError(), Valid()
│   │   ├── middleware/                  # RecoverPanic, LogRequest (slog), EnableCORS, RateLimit
│   │   └── vertex/                      # Shared Google Vertex AI / GenAI client adapter
│   └── domains/
│       └── <domain_name>/               # e.g., chat/, sessions/, documents/
│           ├── handler.go               # HTTP handlers, request decoding, validator checks, WriteJSON
│           ├── dto.go                   # Request/Response structs (`json` tags) & Validator rules
│           ├── model.go                 # Core domain entities & sentinel errors (ErrRecordNotFound, etc.)
│           ├── service.go               # Pure domain business logic + consumer-defined Repository interface
│           ├── repository.go            # Concrete persistence / Vertex AI data adapter
│           └── handler_test.go          # Table-driven HTTP + service unit tests using httptest
```

### Layer Boundary Rules (Strictly Enforced)
1. **Unidirectional Dependency Flow:** `cmd/api` -> `domains/<domain>/handler.go` -> `service.go` -> `repository.go` / `internal/platform/`.
2. **`handler.go` is thin:** Decodes JSON via `jsonutil.ReadJSON`, runs `validator.New()`, calls `service.go`, and encodes responses via `jsonutil.WriteJSON`. NEVER put business rules or direct DB/Vertex calls inside `handler.go`.
3. **`service.go` is HTTP-agnostic:** NEVER import `net/http` inside `service.go`, `repository.go`, or `model.go`. Services accept `context.Context` + domain inputs and return domain structs + sentinel errors.
4. **Consumer-Defined Interfaces:** Define small repository interfaces (1–4 methods) inside `service.go` (the consumer), NEVER inside `repository.go`.
5. **No Cross-Domain Repository Access:** Domain A must NEVER import Domain B's `repository.go`. Cross-domain calls go strictly through Domain B's `Service` interface.

---

# 3. Let's Go Further HTTP, JSON & Validation Standards
- **Strict JSON Decoding (`jsonutil.ReadJSON`):**
  - Limit request body size with `http.MaxBytesReader(w, r.Body, 1_048_576)` (1 MB).
  - Configure `dec := json.NewDecoder(r.Body)` with `dec.DisallowUnknownFields()` so unexpected JSON keys fail with `400 Bad Request`.
  - Ensure only a single JSON value exists in the body (`err := dec.Decode(&struct{}{})` must return `io.EOF`).
  - Translate raw `json.SyntaxError`, `json.UnmarshalTypeError`, and `http.MaxBytesError` into clean, actionable client messages—never leak raw Go reflection errors.
- **Structured Validation (`internal/platform/validator`):**
  - Collect *all* field validation errors in a single pass using `v.Check(ok, "field", "must be provided")` rather than failing on the first field.
  - Return `422 Unprocessable Entity` with a deterministic JSON map of field errors (`{"errors": {"title": "must not be more than 120 bytes long"}}`).
- **Context & Timeouts:**
  - Every `service.go` and `repository.go` method MUST take `ctx context.Context` as its first parameter.
  - Enforce explicit `context.WithTimeout` deadlines on all database queries (e.g., 3s) and Vertex AI calls (e.g., 30s).
- **Safe Background Goroutines (`app.Background(fn)`):**
  - NEVER launch raw `go func() { ... }()`. Use a tracked background helper that increments a `sync.WaitGroup` (so `server.go` waits during graceful shutdown) and includes a `defer recover()` logging panics via `slog`.

---

# 4. Error Handling & Structured Logging (`log/slog`)
- **Explicit Error Wrapping:** NEVER ignore returned errors (`_ = ...` is BANNED except `defer resp.Body.Close()`). Always wrap errors with package/method context:
  - `fmt.Errorf("sessions.Repository.Get: %w", err)`
- **Sentinel Errors (`model.go`):**
  - Define domain sentinel errors (`var ErrRecordNotFound = errors.New("record not found")`, `var ErrEditConflict = errors.New("edit conflict")`) and inspect them in `handler.go` using `errors.Is(err, ErrRecordNotFound)`.
- **RFC 7807 / Consistent Error Responses (`httperr`):**
  - Map domain sentinel errors to matching HTTP status codes (`404 Not Found`, `409 Conflict`, `422 Unprocessable Entity`) returning consistent `ProblemDetail` JSON (`type`, `title`, `status`, `detail`, `error_code`).
  - On unexpected `500` errors, log the full wrapped error + request method/URI via `slog.Error(...)` and return a generic `500` message without internal details.
- **Cloud-Ready Logging:** Use standard library `log/slog` with `slog.NewJSONHandler(os.Stdout, nil)` so Google Cloud Logging automatically parses `level`, `msg`, and structured attributes.

---

# 5. OpenAPI / Swagger Contract Alignment
- Every Go handler route, HTTP status code, JSON field name (`snake_case` or `camelCase` matching `openapi.json`), and error status MUST match `openapi.json` verbatim.
- Annotate handlers with `swaggo/swag` comments (`@Summary`, `@ID`, `@Tags`, `@Accept json`, `@Produce json`, `@Param`, `@Success`, `@Failure`) if regenerating OpenAPI specs from Go.

---

# 6. Testing Standards (`*_test.go`)
- **Table-Driven Subtests:** Write table-driven tests (`tests := []struct{ name string ... }`) using `t.Run(tt.name, func(t *testing.T) { ... })` and `t.Parallel()`.
- **HTTP Handler Integration Tests (`handler_test.go`):**
  - Construct the domain `Handler` wired to a lightweight in-memory mock implementing the `Service` or `Repository` interface.
  - Execute real HTTP requests via `httptest.NewRecorder()` and `http.NewRequest(...)`.
- **Required Test Cases per Endpoint:**
  1. Happy path (`200`/`201`) verifying exact JSON response fields and headers.
  2. Malformed JSON / unknown field (`400`) verifying `DisallowUnknownFields` rejection.
  3. Domain validation failure (`422`) verifying `validator` error keys.
  4. Domain sentinel error (`404`/`409`) verifying `ProblemDetail` error mapping.

---

# 7. Canonical Reference Slice (Follow This Exact Pattern)

```go
// internal/domains/sessions/model.go
package sessions

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

var (
	ErrRecordNotFound = errors.New("session record not found")
)

type Session struct {
	ID        uuid.UUID
	Title     string
	CreatedAt time.Time
}
```

```go
// internal/domains/sessions/dto.go
package sessions

import (
	"time"

	"github.com/google/uuid"
	"yourmodule/internal/platform/validator"
)

type CreateSessionRequest struct {
	Title string `json:"title"`
}

func (r CreateSessionRequest) Validate(v *validator.Validator) {
	v.Check(r.Title != "", "title", "must be provided")
	v.Check(len(r.Title) <= 120, "title", "must not be more than 120 bytes long")
}

type SessionResponse struct {
	ID        uuid.UUID `json:"id"`
	Title     string    `json:"title"`
	CreatedAt time.Time `json:"created_at"`
}

func toSessionResponse(s Session) SessionResponse {
	return SessionResponse{
		ID:        s.ID,
		Title:     s.Title,
		CreatedAt: s.CreatedAt,
	}
}
```

```go
// internal/domains/sessions/service.go
package sessions

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
)

type Repository interface {
	Insert(ctx context.Context, session *Session) error
	GetByID(ctx context.Context, id uuid.UUID) (Session, error)
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func (s *Service) Create(ctx context.Context, title string) (Session, error) {
	session := Session{
		ID:        uuid.New(),
		Title:     title,
		CreatedAt: time.Now().UTC(),
	}
	if err := s.repo.Insert(ctx, &session); err != nil {
		return Session{}, fmt.Errorf("sessions.Service.Create: %w", err)
	}
	return session, nil
}

func (s *Service) GetByID(ctx context.Context, id uuid.UUID) (Session, error) {
	session, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return Session{}, fmt.Errorf("sessions.Service.GetByID: %w", err)
	}
	return session, nil
}
```

```go
// internal/domains/sessions/handler.go
package sessions

import (
	"errors"
	"net/http"

	"github.com/google/uuid"
	"yourmodule/internal/platform/httperr"
	"yourmodule/internal/platform/jsonutil"
	"yourmodule/internal/platform/validator"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}
```
