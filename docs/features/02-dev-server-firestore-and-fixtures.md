# Feature 02: Go Dev Server, Firestore Emulator, Domain Schemas & Sample Fixtures

## Goal
Stand up the local backend development environment (`services/api` in Go + Google Cloud Firestore Emulator), implement the canonical `Module` and `Resource` domain structs and Firestore repository layer, establish base Terraform (`infra/`) for Firestore, and load the Cooking module + 44-word vocabulary JSON strictly as **local development sample fixtures**.

---

## Priority 1: Go API Scaffold & Local Firestore Emulator Workflow
1. **Initialize `services/api` (`go.mod`):**
   - Go `1.23+` module (`github.com/coreysheerer/hablacraft/services/api`).
   - Core packages:
     - `cloud.google.com/go/firestore` (official Firestore SDK; auto-connects when `FIRESTORE_EMULATOR_HOST` is set)
     - `github.com/danielgtaylor/huma/v2` + `github.com/go-chi/chi/v5` (typed request/response structs, automatic OpenAPI 3.1 generation, and native RFC 7807 `ProblemDetail` errors)
2. **Local Environment & `Makefile`:**
   - `services/api/.env.example`:
     ```env
     APP_ENV=local
     PORT=8000
     GCP_PROJECT_ID=hablacraft-local
     FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
     CORS_ORIGINS=http://localhost:5173
     ```
   - Root `Makefile` targets:
     - `make emulator`: `firebase emulators:start --only firestore --project hablacraft-local`
     - `make api`: `cd services/api && go run ./cmd/api`
     - `make seed-local`: `cd services/api && go run ./cmd/seed`
     - `make openapi`: exports `services/api/openapi.json`
     - `make web`: `cd apps/web && npm run dev`

---

## Priority 2: Canonical Go Domain Models & Catalog Vertical Slice (`internal/domains/catalog/`)
1. **`model.go`:**
   - `Module`: level-agnostic thematic container (`schema_version`, `id`, `slug`, `visibility`, `owner_user_id`, `language_code`, `title`, `description`, `visual_icon`, `practice_frames`, `resource_summaries`, `updated_at`).
   - `Resource`: common envelope (`schema_version`, `id`, `resource_type`, `visibility`, `owner_user_id`, `curation_status`, `cefr_level`, `title`, `visual_icon`, `updated_at`) + `json.RawMessage` / typed `Payload` (`VocabularyPayload`, `RecipePayload`, `SongLyricsPayload`, `ExerciseSetPayload`).
   - Enforce permissive zero-attribution Iconify slug validation (`^(lucide|tabler|fluent-emoji-flat|noto|phosphor):[a-z0-9-]+$`).
2. **`repository.go` & `service.go`:**
   - `Repository` interface with `FirestoreRepository` implementation:
     - `ListModules(ctx, visibility)`
     - `GetModule(ctx, moduleID)`
     - `ListResources(ctx, visibility, resourceType)`
     - `GetResource(ctx, resourceID)`
   - Keep `service.go` decoupled from HTTP and Firestore SDK types.
3. **`handler.go` Endpoints:**
   - `GET /health` -> `{ "status": "ok", "firestore_mode": "emulator" | "cloud" }`
   - `GET /v1/modules` -> returns list of `Module` items
   - `GET /v1/modules/{module_id}` -> returns single `Module`
   - `GET /v1/resources` -> supports `?visibility=global&resource_type=vocabulary`
   - `GET /v1/resources/{resource_id}` -> returns full `Resource` with `payload`

---

## Priority 3: Local Sample Fixture Seeder (`cmd/seed/main.go`)
1. Store `mod_spanish_cooking.json` and `res_cooking_vocab_01.json` (44 cooking terms) in `services/api/fixtures/sample_cooking/`.
2. `cmd/seed/main.go` checks that `FIRESTORE_EMULATOR_HOST` is non-empty (aborting immediately if unset so cloud Firestore cannot be overwritten accidentally), unmarshals and validates both JSON fixtures against `model.go` structs, and upserts them into Firestore.

---

## Priority 4: Base Firestore Terraform (`infra/`)
1. `infra/modules/firestore`: enable `firestore.googleapis.com`, provision `(default)` database in `FIRESTORE_NATIVE` mode, and create the composite index on `resources` (`visibility` ASC, `resource_type` ASC, `updated_at` DESC).
2. `infra/modules/iam` & `infra/firestore.rules`: create `hablacraft-api-sa` (`roles/datastore.user`) and security rules (read-only global collections, owner-only `users/{userId}` subcollections).

---

## Verification
- `cd services/api && go test -race ./...` and `go vet ./...` pass cleanly.
- `cd infra/envs/dev && terraform fmt -check && terraform validate` pass cleanly.
- Running `make emulator`, `make seed-local`, and `make api` serves the Cooking module and 44-word vocabulary resource at `http://localhost:8000/v1/modules` and `http://localhost:8000/v1/resources`.
