# Feature 04: GCP Deployment, Terraform Foundation & Firestore Partitioning

## Goal

Stand up the base GCP deployment pipeline and Terraform infrastructure (`infra/`) before adding cloud media or AI features, and lock the Cloud Firestore partitioning model so future resource types (`song`, `recipe`, `story`, `lesson`, `exercise_set`), multiple target languages, and user-created personal/global content scale cleanly without data migrations.

By the end of this feature, `services/api` (Cloud Run), Cloud Firestore (with composite indexes and security rules), least-privilege IAM, and `apps/web` static hosting are reproducible via Terraform for `dev` and `prod`, and the Cooking module is live in `dev`.

---

## Firestore Partitioning Design

Unlike DynamoDB or Cosmos DB, **Cloud Firestore does not use a single manual partition key pair (`PK`/`SK`) for horizontal scaling**. Firestore shards automatically across full document paths and indexes. Instead, clean Firestore partitioning combines **two layers**:

1. **Structural (path) partitioning** for security boundaries, tenant isolation, and aggregate separation.
2. **Logical (composite-index) partitioning** for `language`, `resource_type`, and creator (`owner_user_id`) queries without breaking direct ID lookups.

### Answering the 4 Core Partitioning Questions

#### 1. Do `modules` and `resources` belong in the same collection?
**No—keep them in separate collections.**
- A `Module` is a small thematic container (< 2 KB) holding ordered `ResourceRef` pointers (`id`, `resource_type`, `title`).
- A `Resource` (`vocabulary`, `song`, `recipe`, `story`, `lesson`, `exercise_set`) holds the full content `body` (30–200 KB).
- Keeping `resources` separate (neither embedded inside a module nor nested under `modules/{moduleId}/resources`):
  - Keeps `GET /v1/resources/{resource_id}` an O(1) single-document read without requiring `module_id`.
  - Allows standalone user-created resources (e.g., a parsed song before it belongs to any module) and lets one resource be referenced by multiple modules.
  - Keeps catalog module listing fast and cheap (never downloads resource bodies).

#### 2. How should Global vs. User-Created objects be partitioned?
Use **identical collection names** (`modules`, `resources`) across two path scopes:

```text
# Global curated catalog (visibility == "global", read-heavy, shared by all learners)
modules/{moduleId}
resources/{resourceId}

# Per-user workspace (visibility == "personal", strictly tenant-isolated by userId)
users/{userId}/modules/{moduleId}
users/{userId}/resources/{resourceId}

# Reserved per-user subcollections (later phases, same tenant root)
users/{userId}/progress/{senseId}
users/{userId}/usage_ledger/{entryId}
users/{userId}/entitlements/{entitlementId}

# Reserved shared AI cache (later phases)
ai_cache/{dialect}_{task}_{hash}
```

**Why this handles user-created global content cleanly:**
- When a user creates a personal song/vocab/recipe, it writes to `users/{userId}/resources/{resourceId}` with `visibility: "personal"`, `owner_user_id: userId`, `curation_status: "private"`.
- When that resource is promoted to the global catalog (`curation_status: "approved"`), an immutable approved snapshot is written to top-level `resources/{globalResourceId}` with `visibility: "global"` while **preserving `owner_user_id: userId`** (and optionally `source_resource_id` so subsequent edits to the user's personal draft never break the live global catalog).
- Because both scopes use the exact collection ID `resources`:
  - **Browse global catalog:** query top-level `resources` (never scans personal docs).
  - **Browse my personal drafts:** query `users/{userId}/resources` (strictly scoped to one user).
  - **See all global song lyrics I created:** query top-level `resources` filtered by `owner_user_id == uid`, `resource_type == "song"`.
  - **See everything I created (personal + promoted global together):** run one `CollectionGroup("resources")` query filtered by `owner_user_id == uid` (optionally narrowed by `language` and/or `resource_type`).

#### 3. How should Resource Type (`vocabulary`, `song`, `recipe`, `exercise_set`, ...) be partitioned?
Keep all resource types inside `resources` and partition them via **composite indexes on `resource_type`** (not separate collections like `songs/`, `recipes/`):
- Preserves polymorphic `GET /v1/resources/{resource_id}` and `GET /v1/resources?visibility=global` in a single query.
- Querying one type (`?resource_type=song`) uses a composite index (`language`, `resource_type`, `curation_status`, `updated_at DESC`), scanning **only** matching song documents.
- Querying "all objects this user created across every type" stays a single query instead of fan-out across 6 collections.

#### 4. How should Target Language (`es`, `es-419`, `fr`, ...) be partitioned?
Partition by **`language` in composite indexes**, not in the document path:
- Every `Module` and `Resource` envelope already carries a validated BCP-47 `language` field.
- Leading every catalog list index with `language` (e.g., `(language, curation_status, updated_at DESC)` on `modules` and `(language, resource_type, curation_status, updated_at DESC)` on `resources`) gives strict language partitioning at query time while keeping `GET /v1/modules/{id}` and `GET /v1/resources/{id}` path-independent.
- Note: Existing opaque IDs (`MOD-<16 hex>`, `VOCAB-<16 hex>`, `SENSE-<16 hex>`) already distribute evenly across Firestore tablets (avoiding sequential hot-spotting).

#### 5. Environment Partitioning (`dev` vs. `prod`)
- **Single-project compatible from day 1, multi-project ready later:**
  - Every resource name in Terraform is suffixed with `var.env` (`fluencylab-api-dev`, `fluencylab-api-sa-dev`, Artifact Registry repo `fluencylab-api-dev`, etc.) and every Firestore database ID is passed via `var.firestore_database_id` (and `FIRESTORE_DATABASE_ID` in `services/api`).
  - When targeting **one GCP project** initially: use a named Firestore database `fluencylab-dev` (4–63 chars) for `infra/envs/dev` and `(default)` for `infra/envs/prod` (Cloud Firestore grants its always-free tier to `(default)`, keeping prod cheap while isolating dev completely), with separate GCS remote-state prefixes (`env/dev` vs. `env/prod`).
  - If you later split `prod` into a second GCP project, only `terraform.tfvars` changes—zero Terraform module or Go code changes are required.
  - Per `AGENTS.md`, never hardcode GCP project IDs or numbers in committed files; pass them via gitignored `*.tfvars` (`!*.tfvars.example`), `-var`, or `-backend-config`.

---

## Required Firestore Composite Indexes (Managed in Terraform)

The Firestore Emulator executes multi-field queries without composite indexes; **Cloud Firestore rejects them with `FAILED_PRECONDITION`**. Provision these `google_firestore_index` resources in `infra/modules/firestore` (covering every exact `Where` + `OrderBy("updated_at", Desc)` combination in `FirestoreRepository`):

| Collection | Query Scope | Fields (in order) | Supports |
| :--- | :--- | :--- | :--- |
| `modules` | `COLLECTION` | `visibility` ASC, `updated_at` DESC | `GET /v1/modules?visibility=global` |
| `modules` | `COLLECTION` | `language` ASC, `updated_at` DESC | `GET /v1/modules?language=es` |
| `modules` | `COLLECTION` | `visibility` ASC, `language` ASC, `updated_at` DESC | `GET /v1/modules?visibility=global&language=es` (smoke test) |
| `modules` | `COLLECTION` | `language` ASC, `curation_status` ASC, `updated_at` DESC | Approved global modules for a target language |
| `modules` | `COLLECTION_GROUP` | `owner_user_id` ASC, `language` ASC, `updated_at` DESC | All modules created by a user (personal + global) |
| `resources` | `COLLECTION` | `visibility` ASC, `updated_at` DESC | `GET /v1/resources?visibility=global` |
| `resources` | `COLLECTION` | `resource_type` ASC, `updated_at` DESC | `GET /v1/resources?resource_type=vocabulary` |
| `resources` | `COLLECTION` | `language` ASC, `updated_at` DESC | `GET /v1/resources?language=es` |
| `resources` | `COLLECTION` | `visibility` ASC, `resource_type` ASC, `updated_at` DESC | `GET /v1/resources?visibility=global&resource_type=vocabulary` |
| `resources` | `COLLECTION` | `visibility` ASC, `language` ASC, `updated_at` DESC | `GET /v1/resources?visibility=global&language=es` |
| `resources` | `COLLECTION` | `resource_type` ASC, `language` ASC, `updated_at` DESC | `GET /v1/resources?resource_type=vocabulary&language=es` |
| `resources` | `COLLECTION` | `visibility` ASC, `resource_type` ASC, `language` ASC, `updated_at` DESC | `GET /v1/resources?visibility=global&resource_type=vocabulary&language=es` |
| `resources` | `COLLECTION` | `language` ASC, `resource_type` ASC, `curation_status` ASC, `updated_at` DESC | Approved global resources by language + type |
| `resources` | `COLLECTION_GROUP` | `owner_user_id` ASC, `updated_at` DESC | `ListResourcesByOwner` (all user-created resources) |
| `resources` | `COLLECTION_GROUP` | `owner_user_id` ASC, `language` ASC, `updated_at` DESC | `ListResourcesByOwner` filtered by language |
| `resources` | `COLLECTION_GROUP` | `owner_user_id` ASC, `resource_type` ASC, `updated_at` DESC | `ListResourcesByOwner` filtered by resource type (e.g., my song lyrics) |
| `resources` | `COLLECTION_GROUP` | `owner_user_id` ASC, `language` ASC, `resource_type` ASC, `updated_at` DESC | `ListResourcesByOwner` filtered by language + resource type |

---

## Chunk 1: API Partitioning Alignment, Containerization & Safe Catalog Publish (`services/api`)

### 1. Config & Database ID (`services/api/internal/platform/config/config.go`, `cmd/api/main.go`)
- Add optional `FIRESTORE_DATABASE_ID` (default `(default)`).
- Use `firestore.NewClientWithDatabase(ctx, cfg.GCPProjectID, cfg.FirestoreDatabaseID)` in `cmd/api/main.go` and `cmd/seed/main.go`.
- Update `services/api/.env.example` with `FIRESTORE_DATABASE_ID=(default)`.

### 2. Repository & OpenAPI Query Filters (`services/api/openapi.json`, `internal/domains/catalog/`)
- Add optional `language` query parameter (BCP-47 validated) to `GET /v1/modules` and `GET /v1/resources` in `services/api/openapi.json`; regenerate frontend types with `make web-api-types`.
- Update `FirestoreRepository` (`repository.go`) and `MemoryRepository` (`memory_repository.go`):
  - Push `OrderBy("updated_at", firestore.Desc)` into Firestore queries (matching the Terraform composite indexes) instead of sorting full collections in memory.
  - Enforce the structural partition boundary: top-level `modules` and `resources` store `visibility == "global"` records; add path helpers for `users/{userId}/modules` and `users/{userId}/resources`, plus `ListResourcesByOwner(ctx, ownerUserID, filter)` backed by `CollectionGroup("resources")`.
  - Keep unit tests fast and deterministic with `MemoryRepository` covering language filtering, resource-type filtering, and owner-scoped listing across global + personal items.

### 3. Production Container (`services/api/Dockerfile`)
- Multi-stage Go build (`golang:1.24-alpine` builder → `gcr.io/distroless/static-debian12:nonroot` runtime).
- Expose `$PORT` (default `8080` in Cloud Run), zero `.env` files baked into the image, `.dockerignore` excluding `.env`, fixtures/logs, and test artifacts.

### 4. Global Catalog Publisher (`services/api/cmd/publish-catalog/`)
- Keep `services/api/cmd/seed` strictly emulator-only (must continue aborting when `FIRESTORE_EMULATOR_HOST` is unset).
- Add a separate `cmd/publish-catalog` CLI for promoting validated global JSON fixtures into Cloud Firestore:
  - Validates every file against `catalog.Module` / `catalog.Resource` domain rules (`visibility == "global"`, `curation_status == "approved"`).
  - Requires explicit `--project <id>` matching `GCP_PROJECT_ID` and supports `--dry-run` (default `true` unless `--apply` is passed).
  - Uses Application Default Credentials (ADC); zero static JSON keys.

---

## Chunk 2: Reusable Terraform Modules (`infra/modules/`)

All modules follow `AGENTS.md` (zero hardcoded GCP project IDs, regions, or secrets; `terraform fmt` + `tflint` clean).

### 1. `infra/modules/firestore/`
- Enable `firestore.googleapis.com` and `firebaserules.googleapis.com`.
- Provision `google_firestore_database` (Native mode, configurable `database_id` defaulting to `(default)`, `location_id`, `delete_protection_state` enabled in `prod` and disabled in `dev`).
- Provision all `google_firestore_index` composite indexes from the table above.
- Deploy `infra/firestore.rules` via `google_firebaserules_ruleset` + `google_firebaserules_release`:
  - Deny direct unauthenticated client writes everywhere (all mutations flow through Go API validation/curation).
  - Allow read-only access to global `modules` and `resources` (or deny all direct client access if web/mobile read exclusively through `services/api`—recommended default: **deny direct client access** so the Go API remains the single enforced boundary).

### 2. `infra/modules/iam/`
- Create dedicated `fluencylab-api-sa` service account for Cloud Run.
- Grant least-privilege IAM bindings:
  - `roles/datastore.user` on the project (Firestore read/write)
  - `roles/logging.logWriter` and `roles/monitoring.metricWriter`
- Optional GitHub Actions / CI Workload Identity Federation pool + deploy service account (zero static JSON keys).

### 3. `infra/modules/cloud_run/`
- Enable `run.googleapis.com` and `artifactregistry.googleapis.com`.
- Provision Docker Artifact Registry repository (`fluencylab-api`).
- Provision `google_cloud_run_v2_service` for `services/api`:
  - Runs as `fluencylab-api-sa`.
  - Environment variables: `APP_ENV`, `GCP_PROJECT_ID`, `FIRESTORE_DATABASE_ID`, `CORS_ORIGINS`.
  - Scaling: `min_instance_count = 0` in `dev` (scale-to-zero cost control), configurable `max_instance_count`, startup/liveness HTTP probe on `/health`.
  - Public invoker binding (`roles/run.invoker` for `allUsers`) so browsers can reach the REST API over HTTPS.
- Output `service_url` (mapped to `VITE_API_BASE_URL`).

### 4. `infra/modules/web_hosting/`
- Static SPA hosting for `apps/web/dist` (Firebase Hosting or GCS bucket + Cloud CDN with SPA fallback to `index.html` and HTTPS).
- Output `web_origin` (fed into Cloud Run `CORS_ORIGINS` so CORS is never hardcoded).

---

## Chunk 3: Environment Composition (`infra/envs/dev/` & `infra/envs/prod/`)

- Add `*.tfvars` and `!*.tfvars.example` to root `.gitignore` so real project IDs are never committed.
- Compose `project_services`, `firestore`, `iam`, `cloud_run`, and `web_hosting` modules in both `infra/envs/dev` and `infra/envs/prod` (environment `main.tf` files contain module blocks only).
- Configure GCS remote Terraform state (`backend "gcs"`) with distinct state prefixes (`env/dev` and `env/prod`, bucket name passed via `-backend-config` so no cloud IDs are hardcoded).
- Commit `terraform.tfvars.example` in each env; parameterize `project_id`, `region`, `env`, `firestore_database_id` (`fluencylab-dev` in `dev`, `(default)` in `prod`), `image_digest`, and `cors_origins`.
- Required `outputs.tf` exports in both `dev` and `prod` (per `AGENTS.md`):
  - `GCP_PROJECT_ID`
  - `GCP_REGION`
  - `VITE_API_BASE_URL`
  - `VERTEX_AGENT_ENDPOINT` (empty string placeholder until Vertex agent deployment lands)
  - `WEB_APP_URL`
  - `ARTIFACT_REGISTRY_URL`

---

## Chunk 4: Local Dev vs. First GCP `dev` Deploy Runbook

### Local Development (Unchanged, Zero Cloud Dependency)
```bash
make emulator      # Firestore Emulator on 127.0.0.1:8080
make seed-local    # Seeds fixtures into emulator only
make api           # Go API on http://localhost:8000
make web           # Vite dev server on http://localhost:5173
```

### Deploying to GCP `dev`
1. Authenticate locally with ADC: `gcloud auth application-default login` (target the `dev` project).
2. Create the one-time Terraform state GCS bucket in the `dev` project.
3. Build and push the initial `services/api` container image to Artifact Registry (or apply Artifact Registry first, push image, then apply full `dev` stack).
4. Run `terraform -chdir=infra/envs/dev init && terraform -chdir=infra/envs/dev plan && terraform -chdir=infra/envs/dev apply`.
5. Publish the global Cooking module & vocabulary resource into `dev` Firestore:
   ```bash
   cd services/api && go run ./cmd/publish-catalog --project "$GCP_PROJECT_ID" --database "$FIRESTORE_DATABASE_ID" --dir ./fixtures/sample_cooking --dry-run
   cd services/api && go run ./cmd/publish-catalog --project "$GCP_PROJECT_ID" --database "$FIRESTORE_DATABASE_ID" --dir ./fixtures/sample_cooking --apply
   ```
6. Build and deploy `apps/web` with `VITE_API_BASE_URL` from `terraform -chdir=infra/envs/dev output -raw VITE_API_BASE_URL`.
7. Smoke test:
   - `GET $VITE_API_BASE_URL/health` → `{ "status": "ok", "firestore_mode": "cloud" }`
   - `GET $VITE_API_BASE_URL/v1/modules?visibility=global&language=es` → returns Cooking module
   - Open `WEB_APP_URL` on desktop and mobile (`375px`), navigate to Cooking → Flashcards, and complete a session.

---

## Verification (All Must Pass)

- **Backend (`services/api`):**
  - `gofmt -s -l .`
  - `go vet ./...`
  - `golangci-lint run ./...`
  - `go test -race -v ./...`
  - `docker build -f services/api/Dockerfile services/api` succeeds cleanly
- **Frontend (`apps/web`):**
  - `make web-api-types` (if `openapi.json` query params changed)
  - `npm run typecheck`
  - `npm run lint`
  - `npm run test`
- **Terraform (`infra/`):**
  - `terraform fmt -check -recursive`
  - `tflint --recursive`
  - `terraform -chdir=infra/envs/dev init -backend=false && terraform -chdir=infra/envs/dev validate`
  - `terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod validate`
