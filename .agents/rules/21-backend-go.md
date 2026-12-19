---
trigger: glob
globs: "**/services/api/**/*.go, **/services/api/go.mod"
description: "Domain-Driven Design (DDD), modular Go architecture, Let's Go Further HTTP/JSON patterns, OpenAPI contract alignment, error handling, and high-signal testing standards for services/api"
---

# 1. Tooling, Linting & Quality Gates
- **Go Version & Dependencies:** Use modern Go (1.25+) with standard library `net/http` method+path routing (`GET /v1/resources/{resource_id}`). Keep third-party dependencies minimal—prefer stdlib over frameworks.
- **Quality Gates (Must pass before completing any task):**
  - `gofmt -s -l .` (must return empty output; run `gofmt -s -w .` to fix)
  - `go vet ./...`
  - `golangci-lint run ./...`
  - `go test -race -v ./...`

---

# 2. Domain-Driven Directory Layout & Layer Boundaries
Organize `services/api/` into vertical domain slices under `internal/domains/` that align with `openapi.json`, backed by shared HTTP/config primitives under `internal/platform/`:

```text
services/api/
├── go.mod
├── openapi.json                     # Single source of truth for API contracts (shared with apps/web)
├── fixtures/                        # Validated sample JSON fixtures for local dev & contract tests
├── cmd/
│   ├── api/
│   │   ├── main.go                  # Config loading, slog setup, dependency wiring, graceful shutdown
│   │   ├── routes.go                # Top-level http.ServeMux mounting domain Register() + middleware
│   │   └── server.go                # http.Server timeouts + SIGINT/SIGTERM graceful shutdown + wg.Wait()
│   ├── seed/                        # Local emulator seeder (refuses to run without FIRESTORE_EMULATOR_HOST)
│   └── publish-catalog/             # Catalog publishing CLI
└── internal/
    ├── platform/                    # Shared infrastructure & Let's Go Further HTTP primitives
    │   ├── config/                  # Typed environment config loading & validation
    │   ├── jsonutil/                # WriteJSON, ReadJSON / ReadJSONLimit (MaxBytesReader, DisallowUnknownFields)
    │   ├── httperr/                 # RFC 7807 ProblemDetail responses (BadRequest, Validation, NotFound, etc.)
    │   ├── validator/               # Multi-error Validator (Check, AddError, Valid)
    │   └── middleware/              # RecoverPanic, LogRequest (slog), EnableCORS, RateLimit, auth
    └── domains/
        └── <domain_name>/           # e.g., catalog/, speech/, users/, parsing/
            ├── handler.go           # Self-registering HTTP handlers (Register(mux)), decode, validate, WriteJSON
            ├── model.go             # Core entities, shared envelopes, Value Objects, sentinel/typed errors
            ├── decode.go            # Optional: request/fixture decoding & polymorphic body parsers
            ├── service.go           # Pure domain business logic + consumer-defined port interfaces
            ├── repository.go        # Concrete Firestore persistence adapter (translates SDK/gRPC errors)
            ├── provider.go          # External SDK adapter when domain calls a provider (Speech, Vertex AI, etc.)
            ├── memory_repository.go # In-memory adapter for fast, zero-network unit & HTTP tests
            └── *_test.go            # Table-driven model, service, adapter, and httptest handler tests
```

### Layer Boundary Rules (Strictly Enforced)
1. **Unidirectional Dependency Flow:** `cmd/api` → `domains/<domain>/handler.go` → `service.go` → `repository.go` / `provider.go` / `internal/platform/`.
2. **Self-Registering Thin Handlers:** Every domain `Handler` exposes `Register(mux *http.ServeMux)` mounted from `cmd/api/routes.go`. Handlers only decode input, validate request syntax/query keys, call `service.go`, and write JSON or `httperr` responses—NEVER put business rules or direct DB/SDK calls in `handler.go`.
3. **HTTP- & SDK-Agnostic Domain Core:** NEVER import `net/http`, Firestore SDKs, or cloud provider SDKs inside `service.go` or `model.go`. Services accept `context.Context` + domain inputs and return domain values + domain errors.
4. **Consumer-Defined Port Interfaces:** Define small, cohesive port interfaces (`Repository`, `Transcriber`, `TokenVerifier`, `AgentClient`) in the consuming domain (`service.go`), NEVER inside the concrete adapter.
5. **No Cross-Domain Persistence Reach-In:** Domain A MUST NEVER import Domain B's `repository.go` or Firestore collections directly. Cross-domain coordination goes through an explicit `Service` interface.

---

# 3. Modularity, Rich Domain Modeling & Extensibility
Structure Go packages so new `ResourceType`s, endpoints, and providers extend cleanly without bloated files:
- **Decompose by Cohesion:** Do not let `model.go`, `handler.go`, or `repository.go` grow into catch-all monoliths. Split focused files inside the domain package as it grows (e.g., `decode.go` for request/polymorphic JSON parsing, `memory_repository.go` for test doubles, `provider.go` for cloud clients, or per-resource-type files like `vocabulary.go` / `song.go`). Keep handlers and service methods short and single-purpose.
- **Shared Envelopes & Value Objects:**
  - Embed shared structs (e.g., `Envelope`) for common metadata and validation rather than duplicating fields across models.
  - Model bounded invariants (`Visibility`, `ResourceType`, `CurationStatus`, `CEFRLevel`, `IconSlug`) as named Value Object types with `.Valid()` / `.Validate()` methods reused consistently across `model.go`, `decode.go`, and `handler.go`.
- **Domain Methods & Aggregate Consistency:**
  - Express lifecycle transitions (ownership checks, curation promotion, attaching resources) as explicit domain/service methods rather than mutating raw fields in handlers.
  - Keep cross-aggregate references (e.g., `Module.resources` ↔ `Resource`) consistent explicitly in the service layer when adding write/delete endpoints.
- **Authorization in the Domain/Service Layer:** Enforce ownership (`owner_user_id`), visibility (`global` vs. `personal`), and entitlement checks inside `service.go`—not solely in HTTP middleware—so rules hold regardless of caller.
- **Deterministic Dependencies:** Inject `clock func() time.Time` or ID generators (`PREFIX-XXXXXXXXXXXXXXXX`) into services when domain behavior depends on timestamps or generated IDs so unit tests stay deterministic.

---

# 4. HTTP, JSON, Validation & Concurrency Standards
- **Strict JSON Decoding (`jsonutil.ReadJSON` / `ReadJSONLimit`):**
  - Enforce request body size limits with `http.MaxBytesReader` (default 1 MB; explicit tighter/route-specific caps via `ReadJSONLimit` for audio/upload routes).
  - Always set `dec.DisallowUnknownFields()` and verify only a single JSON value exists (`io.EOF` check).
  - Translate `json.SyntaxError`, `json.UnmarshalTypeError`, and `http.MaxBytesError` into clean `400` / `413` `ProblemDetail` messages—never leak raw Go reflection errors.
- **Strict Query & Input Validation (`internal/platform/validator`):**
  - Reject unknown query parameters explicitly so misspelled filters fail with `400` instead of silently returning unfiltered results.
  - Collect *all* field validation failures in one pass with `v.Check(...)` and return `422 Unprocessable Entity` with a deterministic field error map.
- **Never Serialize `nil` Slices as JSON `null`:** Normalize empty slices to `[]T{}` before returning from services/handlers so JSON arrays always match `openapi.json`.
- **Context & Timeouts:**
  - Every `service.go`, `repository.go`, and `provider.go` method MUST accept `ctx context.Context` as its first parameter.
  - Apply explicit `context.WithTimeout` deadlines on Firestore queries (e.g., 3s) and external provider / Vertex AI calls (e.g., 15–30s).
- **Safe Background Goroutines:**
  - NEVER launch untracked `go func() { ... }()`. Use a tracked `app.Background(fn)` helper with `sync.WaitGroup` (awaited on graceful shutdown in `server.go`) and `defer recover()` logging panics via `slog`.

---

# 5. Error Handling, Provider Translation & Structured Logging (`log/slog`)
- **Explicit Error Wrapping:** NEVER silently discard errors (`_ = ...` is banned except `defer resp.Body.Close()`). Always wrap with package/method context:
  - `fmt.Errorf("catalog.Service.GetResource: %w", err)`
- **Translate SDK Errors at the Boundary:** Convert Firestore, gRPC (`codes.NotFound`, `codes.DeadlineExceeded`), and third-party provider errors into domain sentinel or typed errors (`ErrRecordNotFound`, `ErrEditConflict`, `ErrUnavailable`, `*ValidationError`) inside `repository.go` / `provider.go` so callers inspect them cleanly with `errors.Is` / `errors.As`.
- **RFC 7807 Error Responses (`internal/platform/httperr`):**
  - Map domain errors to consistent `ProblemDetail` JSON (`type`, `title`, `status`, `detail`, `error_code`, optional `errors`).
  - On unexpected `500` errors, log the full wrapped error with structured request attributes via `slog.Error` and return a generic `500` `ProblemDetail` with zero internal details.
- **Cloud-Ready Logging & Hygiene:** Use stdlib `log/slog` with `slog.NewJSONHandler(os.Stdout, nil)`. NEVER log bearer tokens, secrets, raw audio payloads, or unredacted PII.

---

# 6. OpenAPI Contract Alignment
- `services/api/openapi.json` is the **single source of truth** (do NOT add `swaggo/swag` annotations).
- Every handler route, HTTP status code, JSON field name, discriminated `Resource` body, and RFC 7807 error status MUST match `services/api/openapi.json` verbatim.
- Whenever `openapi.json` changes, regenerate frontend types via `make web-api-types` in the same feature delivery.

---

# 7. High-Signal Testing Standards (`*_test.go`)
- **Table-Driven Subtests:** Use `tests := []struct{ name string ... }` with `t.Run(tt.name, func(t *testing.T) { ... })` and `t.Parallel()` where safe.
- **Zero Live-Network / Zero Emulator Unit Tests:** Wire handlers and services to `memory_repository.go` or fake provider adapters so `go test -race ./...` runs fast and deterministically anywhere.
- **Test Every Layer Appropriately:**
  1. **Model & Fixture Locks (`model_test.go`):** Validate Value Objects, domain invariants, polymorphic decoding, and every sample fixture in `services/api/fixtures/`.
  2. **Service & Adapter Tests (`service_test.go`, `provider_test.go`, `memory_repository_test.go`):** Cover business rules, `nil`-slice normalization, ownership/filtering edge cases, and SDK-to-sentinel error translation.
  3. **HTTP Handler Integration Tests (`handler_test.go`):** Execute real requests through `Register(mux)` using `httptest.NewRecorder()` covering:
     - Happy path (`200`/`201`) verifying exact JSON fields and `Content-Type`.
     - Malformed JSON / unknown field / unknown query param / oversized body (`400`/`413`).
     - Validation failure (`422`) verifying `ProblemDetail` field error keys.
     - Domain sentinel errors (`404`/`409`/`503`) verifying RFC 7807 mapping.
  4. **Route & Middleware Wiring (`cmd/api/routes_test.go`):** Verify registered routes, rate limits, CORS, and panic recovery stay wired end-to-end.
