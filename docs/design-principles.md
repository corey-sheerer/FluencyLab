# System & Product Design Principles

This document defines the non-negotiable architectural invariants across `apps/web`, `services/api`, `agents/`, and `infra/`. Every new feature, schema, refactor, or agent must satisfy these principles.

---

## 1. Domain-Driven Design (DDD), Bounded Contexts & DRY

- **Ubiquitous Language:** Use one canonical name for each concept across docs, OpenAPI, Go, TypeScript, and UI. Do not invent synonyms (`LearningObject`, `Material`, etc.).

  | Term | Meaning |
  | :--- | :--- |
  | `Module` | Thematic container relating ordered `ResourceRef` entries; never copies resource bodies. |
  | `Resource` | Versioned learning document (`schema_version`, envelope metadata, and typed content body). |
  | `ResourceType` | Canonical enum: `vocabulary`, `song`, `recipe`, `story`, `lesson`, `exercise_set`. Only `vocabulary` has a modeled `body` today. |
  | `Lexeme` | One target-language headword/entry with inherent part of speech and morphology. |
  | `Sense` | One disambiguated meaning of a lexeme with translation, definition, `frequency`, fallback icon, optional portable `visual_asset`, and seed examples. |
  | `StudySense` | Normalized study-domain input mapped from any `Resource` that can feed shared study tools. |
  | `SessionCard` | Concrete prompt/answer card materialized for an active study session configuration. |

- **Strict Bounded Contexts & Import Direction:** Organize code by business domain (`catalog`, `study`, `language`, `parsing`, `home`, `billing`, `users`), never horizontal technical folders at the top level.
  - Domains **never** import another domain's components, hooks, stores, or wire schemas directly (no `catalog` ↔ `study` cycles).
  - Cross-domain composition happens at the app/router layer (e.g., a **Study Tool Registry**).
  - Cross-domain data crosses through an explicit **Anti-Corruption Layer (adapter)** (for example, mapping a `catalog` `VocabularyResource` into `study`'s `StudySense[]`).

- **DRY Within Boundaries, Decoupled Across Them:**
  - **Eliminate duplication** inside a context and across shared platform code: embed shared Go envelope structs, reuse `internal/platform/{validator,jsonutil,httperr}`, generate frontend API types from `openapi.json`, and extract repeated UI primitives (option-card groups, query load/error states, shared card shells) once used twice.
  - **Allow intentional boundary types** between bounded contexts so changes in `catalog` storage do not ripple through every study tool.
  - **One domain capability per module:** Keep reusable linguistic logic (conjugation/morphology), answer evaluation, and session/deck assembly in separate modules so flashcards, cloze drills, exercises, and quizzes share the same core logic.

---

## 2. Content & Domain Modeling Principles

- **Decouple Content from Study Modes:** Learning `Resource` documents remain agnostic to how they are practiced. Shared study tools (`Flashcards`, `ShortStory`, `ClozeDrill`, `Quiz`) consume typed `StudySense` or prompt inputs via adapters rather than storing mode-specific copies of content.

- **Module-Scoped Portability (No Monolithic Master Dictionary):** Modules group ordered `ResourceRef` entries into self-contained, portable units. Cross-module learner progress (SRS mastery) attaches to opaque, stable IDs (`PREFIX-XXXXXXXXXXXXXXXX`, e.g. `MOD-…`, `VOCAB-…`, `LEX-…`, `SENSE-…`), never array indexes or mutable slugs.

- **Disambiguate Words by Sense & Weight by Frequency:** A single `Lexeme` can hold multiple `Sense` entries within a resource. Inherent grammatical traits live once on the lexeme; translations, fallback icons, optional editorial `visual_asset` illustrations, seed examples, and a 3-tier `frequency` tag (`common`, `standard`, `rare`) live on each sense so study sessions can weight high-utility meanings without hiding rare ones.

- **Global vs. Personal Content Lifecycle:** Every `Module` and `Resource` declares `visibility` (`global` | `personal`), `owner_user_id`, and `curation_status` (`private` | `pending_review` | `approved`). Learners can parse and study personal resources immediately; promoting a resource to `global` requires an explicit curation step passing the Vertex AI **Content Quality Gate**.

- **Schema Versioning & Polymorphic Bodies:** Every persisted `Module` and `Resource` carries `schema_version` (`"1.0"`). Every `Resource` shares one envelope and uses a `resource_type`-discriminated body modeled explicitly in `openapi.json`.

- **Explicit Aggregate Boundaries:** `Module` and `Resource` are separate Firestore aggregates. When write/delete endpoints are added, cross-aggregate references (`Module.resources`) must be kept consistent explicitly in the application/domain layer—never left silently dangling.

- **Dialect & Locale Parameterization:** Default to Latin American Spanish (`es-419`), while parameterizing BCP-47 locale/dialect (`es-419`, `es-ES`, and future languages) and grammatical person across user preferences, conjugation, speech recognition, and AI cache keys. Never hardcode `es-ES` or `tú` inside reusable adapters or services.

---

## 3. Go Backend & API Contract Principles (`services/api`)

- **OpenAPI as the Single Source of Truth:** `services/api/openapi.json` defines every route (with explicit `operationId`), discriminated resource schema, and RFC 7807 `ProblemDetail` response. Generate `apps/web/src/api/` from `openapi.json`; hand-written duplicate API types on the frontend are prohibited (frontend Zod schemas must type-check against the generated types).

- **Vertical Slices & Clean Dependency Direction:** Each slice in `services/api/internal/domains/<domain>/` follows `handler.go` -> `service.go` -> `repository.go` (port interface owned by the domain, with a Firestore adapter and an in-memory test repository). `service.go` stays free of `net/http` and Firestore SDK types.

- **Value Objects, Shared Envelopes & Rich Domain Methods:**
  - Embed a shared `Envelope` struct for common `Module`/`Resource` metadata and validation rather than repeating envelope fields across structs and mappers.
  - Represent bounded domain invariants (`Visibility`, `ResourceType`, `CurationStatus`, `CEFRLevel`, `IconSlug`, `VisualAsset`) as named Go Value Object types with `.Valid()` / `.Validate()` methods reused across `model.go` and `handler.go`.
  - Model lifecycle transitions (e.g., curation approval, ownership checks, attaching resources) as explicit domain methods rather than mutating raw fields in handlers.

- **Self-Registering Handlers & Uniform Errors:** Each domain handler exposes `Register(mux *http.ServeMux)` and `cmd/api/routes.go` mounts domains through `Register`. Every non-2xx response serializes as RFC 7807 `ProblemDetail` (`type`, `title`, `status`, `detail`, `error_code`, optional `errors`) via `internal/platform/httperr`.

- **Strict I/O & Safe Local Tooling:** Decode JSON via `internal/platform/jsonutil` (body size cap, `DisallowUnknownFields`, single JSON value). Local seeders must refuse to run unless `FIRESTORE_EMULATOR_HOST` is set.

---

## 4. Vertex AI & Pedagogical Quality Principles (`agents/`)

- **Specialized Task Workers Over Monolithic Prompts:** Each agent owns one narrow job with isolated prompts, tools, and evals:
  - *Verb conjugator*, *Example sentence*, *Short story*, *Spanish text analysis* (Path 3 parser), *Answer coach*, and *Content quality gate*.
- **Server-Authoritative Invocation:** `services/api` is the sole caller of Vertex AI. The browser never holds LLM keys or invokes models directly.
- **Structured Outputs Everywhere:** Every agent call returning data to the UI or Firestore must enforce a strict typed `response_schema`. Free-form text is permitted only for conversational tutor turns.
- **Cache-First & Graceful Degradation:** Namespace global AI cache keys by `{dialect}` to eliminate repeat token spend. If a Vertex AI call times out or hits `429`, learners must still be able to study static `seed_examples` and cached cards without a broken screen.

---

## 5. Frontend, Visual & Mobile-First Principles (`apps/web`)

- **URL-First Navigation & Study Tool Registry:** App navigation uses URL routes (supporting deep links and browser Back), never nested `useState` view flags. Study tools register declaratively against supported resource types instead of hardcoded `if (launchId === ...)` branches.

- **Component & State Decomposition Guardrails:**
  - Keep React components focused on a single responsibility (~250 lines soft ceiling).
  - When a feature has multiple interaction modes (e.g., `normal`, `write`, `speak`), separate the shared card/session shell, a pure `useReducer` state controller, mode-specific control components, and dedicated side-effect hooks.
  - Never suppress `react-hooks/exhaustive-deps` to coordinate async callbacks or mutable refs—refactor to a reducer or dedicated hook.

- **Complete Browser-API & DOM Isolation:** Keep TanStack Query hooks, Zustand stores, reducers, and domain logic free of direct `window`, `document`, `localStorage`, `navigator`, `SpeechRecognition`, or raw timer calls. Browser APIs (`setTimeout`, dark-mode class toggling, microphone/speech, storage) live behind injected adapters so domain logic stays portable to Capacitor or React Native.

- **Mobile-First Ergonomics:** Design every screen for a `375px` mobile viewport first (`dvh` units, `env(safe-area-inset-*)` padding, `44px` minimum touch targets, `16px` minimum input font size, reduced-motion support) before expanding to desktop breakpoints.

- **Resilient Networking:** All frontend HTTP traffic flows through `src/lib/http/request.ts` with Zod response validation, `AbortSignal.timeout`, exponential backoff retries on transient `408`/`429`/`5xx` failures, and immediate failure on `4xx` errors normalized to `ApiRequestError`.

- **Semantic Theme & Permissive Icon Allowlist:**
  - UI colors use semantic CSS `@theme` OKLCH tokens in `src/index.css`—never hardcoded hex literals.
  - Icons use Iconify `prefix:name` strings restricted strictly to zero-attribution permissive collections (`lucide:*` [ISC], `tabler:*` [MIT], `fluent-emoji-flat:*` [MIT], `noto:*` [Apache-2.0], `phosphor:*` [MIT]) enforced in Go validation, `src/components/ui/icon-allowlist.ts`, and `src/domains/catalog/fixtureIcons.test.ts` (existence check against installed Iconify collections). Never use `CC BY` icon sets (`twemoji:*`, `game-icons:*`).
  - Icons render via `@iconify/react` as UI primitives and vocabulary fallbacks; bespoke `editorial-v1` vocabulary illustrations (`visual_asset`) live as content-hashed WebPs in GCS (with optional Cloud CDN in `prod`), referenced by portable relative paths resolved against `VITE_MEDIA_BASE_URL` and never committed as binaries in git.

---

## 6. Monetization & Security Principles

- **Provider-Agnostic Entitlements:** Gate features against an internal `Entitlement` model (`plan_tier`, `status`, `current_period_end`), never directly against Stripe, Play Billing, or StoreKit SDK objects.
- **Per-User AI Cost Ledger:** Record every Vertex AI invocation in a server-written `usage_ledger` (task, model, input/output tokens, estimated cost, user ID) so unit economics stay transparent whether pricing is flat or usage-based.
- **Zero-Secret Codebase & Least Privilege:** Authenticate GCP services exclusively via Application Default Credentials (ADC) and Workload Identity; provision dedicated per-service IAM accounts in Terraform with zero static JSON keys or hardcoded cloud IDs.

---

## 7. Testing & Verification Principles

- **Deterministic, Isolated Domain Tests:** Inject `random`, clocks/timers, and IO adapters (`MemoryRepository`, `SpeechListener`, MSW) so domain unit tests run fast with zero network or Firestore dependencies.
- **Behavioral Over Structural Assertions:** Test user-observable behavior (Testing Library roles/labels, HTTP status + RFC 7807 `ProblemDetail` bodies) rather than snapshots or internal implementation details.
- **Contract & Fixture Locks:** Every new API route or `ResourceType` must include tests verifying `services/api/openapi.json` coverage and validating its sample fixture against the Go domain model.
- **Zero-Warning Quality Gates:** All checks in `AGENTS.md` (`typecheck`, `lint`, `test` for `apps/web`; `gofmt`, `go vet`, `go test -race` for `services/api`; `ruff`, `mypy --strict`, `pytest` for `agents/`; `terraform fmt`/`tflint`/`validate` for `infra/`) must pass before merging.
