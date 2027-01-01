# Deployments

Run all commands from the repository root. Never commit `infra/envs/*/terraform.tfvars` or hardcode GCP project IDs, Cloud Run URLs, or secrets in tracked files.

## Prerequisites

- A GCP project with billing enabled and set as the active `gcloud` project (`gcloud config set project <your-project-id>`).
- Installed tools:
  - `gcloud`
  - `terraform` (`>= 1.6.0, < 2.0.0`)
  - `podman` (or `docker`—commands below use `podman`; substitute `docker` if preferred)
  - `firebase` CLI
  - `go` (`1.25+`)
  - `node` and `npm`
  - `uv` (Python `3.11+`, required when running the offline `agents/` visual-asset batch pipeline)

### One-time authentication

Run once per machine (interactive browser login):

```bash
export GCP_PROJECT_ID=$(gcloud config get-value project)

gcloud auth login
gcloud auth application-default login
gcloud auth application-default set-quota-project "$GCP_PROJECT_ID"
firebase login
```

## Environment Variables

Set these in your shell before running deployment commands. For `dev`, use a named Firestore database (`fluencylab-dev`). For `prod`, use `(default)` so prod uses the Firestore free tier.

```bash
export ENV="dev"                                         # "dev" or "prod"
export GCP_PROJECT_ID=$(gcloud config get-value project)
export GCP_REGION="us-central1"
export TF_STATE_BUCKET="${GCP_PROJECT_ID}-tfstate"
export FIRESTORE_DATABASE_ID="fluencylab-dev"            # use "(default)" for prod
export ARTIFACT_REGISTRY_URL="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/fluencylab-api-${ENV}"
export AGENT_ARTIFACT_REGISTRY_URL="${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/fluencylab-agent-${ENV}"
```

---

## First Deploy (One-Time Environment Bootstrap)

Follow this sequence the first time you stand up `dev` (or a new `prod` project). Because Cloud Run pins both the API and Vertex AI agent images by immutable `sha256:` digests, Artifact Registry must be created and populated before the full Terraform stack can apply.

### 1. Create the remote Terraform state bucket

Only needed once per GCP project (shared by `env/dev` and `env/prod` state prefixes):

```bash
gcloud storage buckets create "gs://${TF_STATE_BUCKET}" \
  --project="$GCP_PROJECT_ID" \
  --location="$GCP_REGION" \
  --uniform-bucket-level-access

gcloud storage buckets update "gs://${TF_STATE_BUCKET}" --versioning
```

### 2. Create gitignored `terraform.tfvars`

Copy the environment example and populate your real `project_id` and `region` (keep the placeholder `image_digest` and `agent_image_digest` until step 4):

```bash
cp "infra/envs/${ENV}/terraform.tfvars.example" "infra/envs/${ENV}/terraform.tfvars"
```

Edit `infra/envs/${ENV}/terraform.tfvars` so `project_id`, `region`, `env`, and `firestore_database_id` match your environment. Set `media_bucket_name` to a globally unique bucket name and `media_curator_principal` to the CI or curator member (`user:`, `group:`, or `serviceAccount:`) that may upload illustrations. That principal receives `roles/storage.objectAdmin` on the media bucket only. The Cloud Run runtime service account does not. Leave `enable_media_cdn` false until you are ready to pay for a prod load balancer. Dev always serves illustrations from `https://storage.googleapis.com/<media_bucket_name>`. When prod sets `enable_media_cdn` and `media_cdn_domain`, create an A record for that domain at `MEDIA_CDN_ADDRESS` before the managed certificate becomes active. `VITE_MEDIA_BASE_URL` is then `https://<media_cdn_domain>`.

For Identity Platform (`google_identity_platform_config`, a GCP project singleton), set `manage_identity_platform_config = true` in **only one** Terraform environment state (`dev` or `prod`) when both environments share a GCP project, and pass the sibling environment's bare Firebase Hosting hostname via `extra_authorized_domains` (for example `["<gcp-project>-prod.web.app"]` — no `https://`).

### 3. Initialize Terraform and bootstrap APIs + Artifact Registry

This targeted apply enables required GCP APIs (including `aiplatform.googleapis.com`) and creates both the API and agent Artifact Registry repositories:

```bash
terraform -chdir="infra/envs/${ENV}" init -backend-config="bucket=${TF_STATE_BUCKET}"

terraform -chdir="infra/envs/${ENV}" apply \
  -target=module.project_services \
  -target=module.cloud_run.google_artifact_registry_repository.api \
  -target=module.vertex_agent.google_artifact_registry_repository.agent
```

### 4. Build, push the initial API & agent images, and pin their digests

Cloud Run requires `linux/amd64` images:

```bash
gcloud auth print-access-token | podman login -u oauth2accesstoken --password-stdin "${GCP_REGION}-docker.pkg.dev"

# API image
podman build --platform linux/amd64 \
  -t "${ARTIFACT_REGISTRY_URL}/api:initial" \
  -f services/api/Dockerfile \
  services/api

podman push "${ARTIFACT_REGISTRY_URL}/api:initial"

IMAGE_DIGEST=$(gcloud artifacts docker images describe \
  "${ARTIFACT_REGISTRY_URL}/api:initial" \
  --format="value(image_summary.digest)")
echo "API digest: $IMAGE_DIGEST"

# Vertex AI agent image
podman build --platform linux/amd64 \
  -t "${AGENT_ARTIFACT_REGISTRY_URL}/agent:initial" \
  -f agents/Dockerfile \
  agents

podman push "${AGENT_ARTIFACT_REGISTRY_URL}/agent:initial"

AGENT_IMAGE_DIGEST=$(gcloud artifacts docker images describe \
  "${AGENT_ARTIFACT_REGISTRY_URL}/agent:initial" \
  --format="value(image_summary.digest)")
echo "Agent digest: $AGENT_IMAGE_DIGEST"
```

Update `image_digest` and `agent_image_digest` in your local gitignored `infra/envs/${ENV}/terraform.tfvars` with the printed `sha256:<64 hex>` values.

### 5. Apply the full Terraform stack

Run the full local `terraform apply` **before** `deploy-nonprod.yml` runs on `infra/**`:

```bash
terraform -chdir="infra/envs/${ENV}" plan
terraform -chdir="infra/envs/${ENV}" apply
```

This creates `fluencylab-agent-${ENV}` (private IAM-only, with `roles/run.invoker` granted exclusively to `fluencylab-api-sa-${ENV}`), wires `VERTEX_AGENT_ENDPOINT` and `RESOURCE_CREATOR_PROVIDER` into `fluencylab-api-${ENV}`, and (once `enable_github_deploy = true`) grants `roles/iam.serviceAccountUser` on `fluencylab-agent-sa-${ENV}` to `fluencylab-deploy-${ENV}`.

> First apply typically takes 5–10 minutes while Cloud Firestore builds all 19 composite indexes.

#### One-time Auth Console bootstrap (required before testing `/login`)

Terraform provisions the Firebase Web App and Identity Platform authorized domains, but keeps the Google OAuth `client_secret` out of Terraform state. Before testing `/login` on `dev` or `prod`:

1. Configure the **Google Auth Platform / OAuth Consent Screen** in GCP Console for `$GCP_PROJECT_ID`.
2. In Firebase Console (**Authentication → Sign-in method**) or Identity Platform Console (**Providers**), enable the **Google** sign-in provider and ensure the OAuth client's authorized redirect URI is `https://<authDomain>/__/auth/handler` (where `<authDomain>` is the `VITE_FIREBASE_AUTH_DOMAIN` Terraform output).

### 6. Publish the initial global catalog to Cloud Firestore

See [Adding or Updating Objects in Cloud Firestore](#adding-or-updating-objects-in-cloud-firestore) for full details on `cmd/publish-catalog`.

```bash
unset FIRESTORE_EMULATOR_HOST

(cd services/api && go run ./cmd/publish-catalog \
  --project "$GCP_PROJECT_ID" \
  --database "$FIRESTORE_DATABASE_ID" \
  --dir ./fixtures/sample_cooking \
  --dry-run)

(cd services/api && go run ./cmd/publish-catalog \
  --project "$GCP_PROJECT_ID" \
  --database "$FIRESTORE_DATABASE_ID" \
  --dir ./fixtures/sample_cooking \
  --apply)
```

### 7. Build and deploy `apps/web` to Firebase Hosting

Terraform creates an environment-scoped Firebase Hosting site (`${GCP_PROJECT_ID}-${ENV}`) and automatically adds its origin to Cloud Run `CORS_ORIGINS`. Generate a temporary hosting config pointing at that site so tracked `firebase.json` and `.firebaserc` stay free of real project IDs:

```bash
export VITE_API_BASE_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_API_BASE_URL)
export VITE_MEDIA_BASE_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_MEDIA_BASE_URL)
export VITE_FIREBASE_API_KEY=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_API_KEY)
export VITE_FIREBASE_AUTH_DOMAIN=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_AUTH_DOMAIN)
export VITE_FIREBASE_PROJECT_ID=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_PROJECT_ID)
export VITE_FIREBASE_APP_ID=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_APP_ID)
export WEB_APP_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw WEB_APP_URL)

# Override repo-root .env so cloud builds never target the local Auth emulator (env.ts coerces "" to undefined).
(cd apps/web && npm ci && VITE_FIREBASE_AUTH_EMULATOR_URL="" npm run build)

node -e '
  const fs = require("fs");
  const cfg = JSON.parse(fs.readFileSync("firebase.json", "utf8"));
  cfg.hosting.site = process.env.GCP_PROJECT_ID + "-" + process.env.ENV;
  cfg.hosting.public = process.cwd() + "/apps/web/dist";
  fs.writeFileSync("/tmp/firebase-deploy.json", JSON.stringify(cfg, null, 2));
'

firebase deploy --only hosting \
  --project "$GCP_PROJECT_ID" \
  --config /tmp/firebase-deploy.json
```

### 8. Smoke test

```bash
curl -fsS "${VITE_API_BASE_URL}/health"
# Expect: {"firestore_mode":"cloud","status":"ok"}

curl -fsSi -H "Origin: ${WEB_APP_URL}" \
  "${VITE_API_BASE_URL}/v1/modules?visibility=global&language=es"
# Expect: HTTP 200, access-control-allow-origin matching $WEB_APP_URL, and the Cooking module

curl -fsSI "${WEB_APP_URL}"
# Expect: HTTP 200

curl -fsSI "${VITE_MEDIA_BASE_URL}/senses/editorial-v1/noun-spoon-17a8aa1a.webp" | grep -iE "HTTP/|content-type|cache-control"
# Expect: HTTP 200, content-type: image/webp, cache-control: public, max-age=31536000, immutable

curl -sSi -H "Origin: ${WEB_APP_URL}" "${VITE_API_BASE_URL}/v1/me"
curl -sSi -H "Origin: ${WEB_APP_URL}" "${VITE_API_BASE_URL}/v1/resources"
# Expect: HTTP 401 and RFC 7807 body with "error_code":"unauthorized"
```

Open `$WEB_APP_URL` in a browser (desktop and mobile `375px` viewport) and verify **Cooking & Kitchen → Flashcards** works end-to-end.

> **Note on `prod` in the same GCP project:** If `prod` shares the same GCP project as `dev`, `google_firebase_project.this` in `infra/modules/web_hosting` and `google_identity_platform_config.this` in `infra/modules/auth` are project-level singletons. Before running `apply` in `infra/envs/prod`, import `google_firebase_project.this` (`terraform -chdir=infra/envs/prod import module.web_hosting.google_firebase_project.this "projects/${GCP_PROJECT_ID}"`), keep `manage_identity_platform_config = false` in `prod` (if `dev` already manages it), and add `prod`'s bare hosting hostname to `dev`'s `extra_authorized_domains`—or use a separate GCP project for `prod`.

---

## Continuous Deployment (Routine Updates)

After the first deploy, only redeploy the layer(s) you changed. For full-stack releases that touch all layers, deploy in this order: **Infrastructure → Agent & API → Catalog data → Web**.

For `dev`, merges to `main` are automated via [`.github/workflows/deploy-nonprod.yml`](../.github/workflows/deploy-nonprod.yml) (using the `nonprod` GitHub Environment to deploy the `infra/envs/dev` GCP stack). The manual layer procedures below remain the fallback for `dev` and the primary workflow for `prod`.

### Automated `dev` Deployment (GitHub Actions, `nonprod` Environment)

`Deploy Nonprod` uses GitHub Actions OpenID Connect (OIDC) and GCP Workload Identity Federation (WIF) under the `nonprod` GitHub Environment to deploy the `infra/envs/dev` GCP stack—no long-lived JSON service account keys or `FIREBASE_TOKEN` secrets are stored in GitHub.

#### 1. One-time WIF bootstrap (local operator run)

After the initial `dev` environment bootstrap above is complete, enable the `github_deploy` module in your local, gitignored `infra/envs/dev/terraform.tfvars`:

```hcl
enable_github_deploy = true
github_repository    = "corey-sheerer/FluencyLab"
github_environment   = "nonprod"
tf_state_bucket      = "<your-tfstate-bucket>"
```

Re-initialize with the remote backend, apply, and capture the WIF outputs:

```bash
terraform -chdir=infra/envs/dev init -reconfigure -backend-config="bucket=${TF_STATE_BUCKET}"
terraform -chdir=infra/envs/dev plan
terraform -chdir=infra/envs/dev apply

terraform -chdir=infra/envs/dev output -raw GITHUB_WIF_PROVIDER
terraform -chdir=infra/envs/dev output -raw GITHUB_DEPLOY_SERVICE_ACCOUNT
```

> **30-day soft-delete caveat:** GCP retains deleted Workload Identity Pool IDs (`fluencylab-gh-<env>`) in a soft-deleted state for 30 days, blocking recreation with the same ID. Do not casually destroy and recreate the pool; leave `enable_github_deploy = true` once bootstrapped.
>
> **Operator IAM bootstrap for new deploy roles:** Whenever a feature adds new GCP roles to `infra/modules/github_deploy` (for example `roles/firebase.admin` and `roles/identityplatform.admin` for `module.auth`), an operator must run `terraform -chdir="infra/envs/${ENV}" apply` locally **before** CI applies the new infrastructure, so `fluencylab-deploy-<env>` holds the new roles before CI runs.

#### 2. GitHub Environment `nonprod` setup

In the GitHub repository under **Settings → Environments**, create an environment named `nonprod` (this GitHub Environment deploys the `infra/envs/dev` GCP stack):

- **Deployment branches and tags:** Set to **Selected branches** and restrict to `main`. *(During initial feature-branch validation, you can temporarily add the feature branch to `nonprod` and remove it as soon as validation is green.)*

Add all **11 required Environment Variables** (plus any optional Auth singleton or Vertex agent overrides) and **1 Environment Secret** to the `nonprod` environment:

**Environment Variables (`vars.*`)**

| Name | Example / Value Source | Notes |
| --- | --- | --- |
| `WIF_PROVIDER` | Output of `GITHUB_WIF_PROVIDER` | Full WIF provider resource path (`projects/.../providers/github-oidc`) |
| `DEPLOY_SERVICE_ACCOUNT` | Output of `GITHUB_DEPLOY_SERVICE_ACCOUNT` | Deploy SA email (`fluencylab-deploy-dev@...`) |
| `GCP_PROJECT_ID` | `<your-gcp-project-id>` | Matches `project_id` in `infra/envs/dev/terraform.tfvars` |
| `GCP_REGION` | `us-central1` | Matches `region` in `infra/envs/dev/terraform.tfvars` |
| `TF_STATE_BUCKET` | `<your-tfstate-bucket>` | GCS bucket storing Terraform remote state |
| `FIRESTORE_DATABASE_ID` | `fluencylab-dev` | Matches `firestore_database_id` in `infra/envs/dev/terraform.tfvars` |
| `CORS_ORIGINS` | `["http://localhost:5173"]` | Must use JSON/HCL list syntax |
| `MIN_INSTANCE_COUNT` | `0` | Matches `min_instance_count` in `infra/envs/dev/terraform.tfvars` |
| `MAX_INSTANCE_COUNT` | `2` | Matches `max_instance_count` in `infra/envs/dev/terraform.tfvars` |
| `DELETE_PROTECTION` | `false` | Matches `delete_protection` in `infra/envs/dev/terraform.tfvars` |
| `MEDIA_BUCKET_NAME` | `<your-dev-media-bucket>` | Matches `media_bucket_name` in `infra/envs/dev/terraform.tfvars` |
| `MANAGE_IDENTITY_PLATFORM_CONFIG` *(optional)* | `true` (or `false`) | Set only on the single owning state (`dev` or `prod`); matches `manage_identity_platform_config` |
| `EXTRA_AUTHORIZED_DOMAINS` *(optional)* | `["<other-env-site>.web.app"]` | JSON/HCL list of bare hostnames; matches `extra_authorized_domains` |
| `VERTEX_LOCATION` *(optional)* | `global` | Passed to the agent runtime as `VERTEX_LOCATION`; matches `vertex_location` |
| `AGENT_GEMINI_MODEL` *(optional)* | `gemini-2.5-flash` | Passed to the agent runtime as `GEMINI_MODEL` when non-empty; matches `agent_gemini_model` |
| `AGENT_MIN_INSTANCE_COUNT` *(optional)* | `0` | Matches `agent_min_instance_count` |
| `AGENT_MAX_INSTANCE_COUNT` *(optional)* | `2` | Matches `agent_max_instance_count` |
| `RESOURCE_CREATOR_PROVIDER` *(optional)* | `vertex` | Passed to the API as `RESOURCE_CREATOR_PROVIDER`; matches `resource_creator_provider` |

**Environment Secret (`secrets.*`)**

| Name | Example / Value Source | Notes |
| --- | --- | --- |
| `MEDIA_CURATOR_PRINCIPAL` | `user:<curator-email>` (or `group:` / `serviceAccount:`) | Matches `media_curator_principal` in `infra/envs/dev/terraform.tfvars` |

Important details:
- `WIF_PROVIDER` and `DEPLOY_SERVICE_ACCOUNT` intentionally omit the `GITHUB_` prefix because GitHub Actions reserves `GITHUB_*` for built-in variables and secrets; their values come directly from the `GITHUB_WIF_PROVIDER` and `GITHUB_DEPLOY_SERVICE_ACCOUNT` Terraform outputs.
- `AGENT_ARTIFACT_REGISTRY_URL` and `VERTEX_AGENT_ENDPOINT` are Terraform outputs exported by `_deploy-infra.yml` (and `.github/actions/tf-outputs`); `_deploy-agent.yml` consumes `AGENT_ARTIFACT_REGISTRY_URL` to push and roll out `fluencylab-agent-dev`.
- `CORS_ORIGINS` must use JSON/HCL list syntax (for example `["http://localhost:5173"]`), and every variable/secret value must match your local `infra/envs/dev/terraform.tfvars` so the first CI `terraform plan` is a clean no-op.
- Zero static GCP service account JSON keys or `FIREBASE_TOKEN` secrets are used. `google-github-actions/auth@v2` writes Application Default Credentials (ADC) that authenticate `terraform`, `gcloud`, and `firebase deploy --only hosting`.

#### 3. How automated deploys work

- **Modular reusable workflows:** [`.github/workflows/deploy-nonprod.yml`](../.github/workflows/deploy-nonprod.yml) acts as a thin orchestrator calling reusable `workflow_call` workflows ([`_verify.yml`](../.github/workflows/_verify.yml), [`_deploy-infra.yml`](../.github/workflows/_deploy-infra.yml), [`_deploy-agent.yml`](../.github/workflows/_deploy-agent.yml), [`_deploy-api.yml`](../.github/workflows/_deploy-api.yml), [`_deploy-web.yml`](../.github/workflows/_deploy-web.yml), and [`_smoke-test.yml`](../.github/workflows/_smoke-test.yml)) plus the shared [`.github/actions/tf-outputs/action.yml`](../.github/actions/tf-outputs/action.yml) composite action. Future `prod` release and PR verification workflows can call these same reusable workflows with `prod` environment inputs (and optionally pass a pre-built `image_digest` to `_deploy-api.yml` or `_deploy-agent.yml`).
- **Triggers & path filtering:** On push/merge to `main`, `Deploy Nonprod` runs when changes touch `infra/**`, `agents/**`, `services/api/**` (excluding `services/api/fixtures/**` and `services/api/**/*.md`), `apps/web/**`, or `firebase.json`. Documentation-only and fixture-only merges skip deployment.
- **Pre-auth verification & ordering:** Affected layers run the `AGENTS.md` verification gates (`verify-infra`, `verify-agents`, `verify-api`, `verify-web` inside `_verify.yml`) **before** requesting GCP OIDC credentials. Deployments then execute in dependency order (`infra` → `agent` & `api` → `web`); changes to `services/api/openapi.json` automatically couple `api` and `web` so both redeploy together.
- **Smoke tests & summary:** After `infra`, `api`, or `web` deploys succeed, `smoke-test` ([`_smoke-test.yml`](../.github/workflows/_smoke-test.yml)) verifies public `/health`, `/v1/modules?visibility=global&language=es` (with CORS `Access-Control-Allow-Origin`), the Firebase Hosting web origin, and a sample GCS media asset, plus unauthenticated `401` (`error_code: "unauthorized"` + CORS) on `/v1/me` and `/v1/resources`. `_smoke-test.yml` intentionally skips `fluencylab-agent-<env>`: it is a private IAM-only service whose `roles/run.invoker` is granted exclusively to `fluencylab-api-sa-<env>`, so unauthenticated callers receive `403`. A separate `summary` job (`if: always()`) writes the run summary (including `VERTEX_AGENT_ENDPOINT`) to `$GITHUB_STEP_SUMMARY`.
- **Concurrency:** The workflow uses `concurrency: { group: deploy-nonprod, cancel-in-progress: false }` so overlapping merges to `main` queue cleanly instead of canceling an in-progress Terraform or Cloud Run rollout.

#### 4. Manual triggers & rollbacks (`workflow_dispatch`)

You can run **Actions → Deploy Nonprod → Run workflow** manually against `main` using either:
- `full_deploy: true` to verify and deploy all four layers (`infra`, `agent`, `api`, `web`), or
- Individual layer flags (`deploy_infra`, `deploy_agent`, `deploy_api`, `deploy_web`) to target specific layers.

To roll back the `dev` Cloud Run API or Vertex AI agent to a previously deployed immutable `sha256:` image digest (listed in previous `Deploy Nonprod` summaries or Artifact Registry):

```bash
gcloud run services update fluencylab-api-dev \
  --project="$GCP_PROJECT_ID" \
  --region="$GCP_REGION" \
  --image="${ARTIFACT_REGISTRY_URL}/api@sha256:<previous-64-hex-digest>"

gcloud run services update fluencylab-agent-dev \
  --project="$GCP_PROJECT_ID" \
  --region="$GCP_REGION" \
  --image="${AGENT_ARTIFACT_REGISTRY_URL}/agent@sha256:<previous-64-hex-digest>"
```

#### 5. What stays manual & future maintenance

- **Manual operations:** Publishing global catalog fixtures (`services/api/fixtures/**` via `cmd/publish-catalog`) and generating/publishing visual assets (`agents/**` via `fluencylab-visuals`) remain manual operator workflows; ongoing content creation lives inside the app.
- **Future maintenance:** Whenever a new feature adds GCP APIs or Terraform-managed resources, add the API to `infra/modules/project_services`, grant the corresponding granular IAM role in `infra/modules/github_deploy`, and wire any new `VITE_*` build environment variables into the `Build web app` step of [`.github/workflows/_deploy-web.yml`](../.github/workflows/_deploy-web.yml) (plus [`.github/actions/tf-outputs/action.yml`](../.github/actions/tf-outputs/action.yml) and [`.github/workflows/_deploy-infra.yml`](../.github/workflows/_deploy-infra.yml) if exporting new Terraform outputs).

### Deploying Vertex AI agent changes (`agents/`)

1. Run agent verification checks:
   ```bash
   (cd agents && uv run ruff check . && uv run ruff format --check . && uv run mypy --strict src && uv run pytest -v)
   ```

2. Build, push, and roll out the immutable `linux/amd64` digest (`infra/modules/vertex_agent/main.tf` ignores image drift after bootstrap via `lifecycle.ignore_changes`):
   ```bash
   export TAG=$(git rev-parse --short HEAD)
   gcloud auth print-access-token | podman login -u oauth2accesstoken --password-stdin "${GCP_REGION}-docker.pkg.dev"

   podman build --platform linux/amd64 -t "${AGENT_ARTIFACT_REGISTRY_URL}/agent:${TAG}" -f agents/Dockerfile agents
   podman push "${AGENT_ARTIFACT_REGISTRY_URL}/agent:${TAG}"

   AGENT_IMAGE_DIGEST=$(gcloud artifacts docker images describe "${AGENT_ARTIFACT_REGISTRY_URL}/agent:${TAG}" --format="value(image_summary.digest)")
   gcloud run services update "fluencylab-agent-${ENV}" \
     --project="$GCP_PROJECT_ID" \
     --region="$GCP_REGION" \
     --image="${AGENT_ARTIFACT_REGISTRY_URL}/agent@${AGENT_IMAGE_DIGEST}"
   ```

### Deploying API changes (`services/api`)

1. Run backend verification checks:
   ```bash
   (cd services/api && gofmt -s -l . && go vet ./... && golangci-lint run ./... && go test -race -v ./...)
   ```
   *(If `services/api/openapi.json` changed, also run `make web-api-types` and redeploy the web app.)*

2. Build and push a new image tagged with the current git SHA:
   ```bash
   export TAG=$(git rev-parse --short HEAD)

   gcloud auth print-access-token | podman login -u oauth2accesstoken --password-stdin "${GCP_REGION}-docker.pkg.dev"

   podman build --platform linux/amd64 \
     -t "${ARTIFACT_REGISTRY_URL}/api:${TAG}" \
     -f services/api/Dockerfile \
     services/api

   podman push "${ARTIFACT_REGISTRY_URL}/api:${TAG}"

   IMAGE_DIGEST=$(gcloud artifacts docker images describe \
     "${ARTIFACT_REGISTRY_URL}/api:${TAG}" \
     --format="value(image_summary.digest)")
   echo "$IMAGE_DIGEST"
   ```

3. Roll out the new image digest directly to Cloud Run. Because `infra/modules/cloud_run/main.tf` ignores live container image drift after initial bootstrap (`lifecycle.ignore_changes`), routine API rollouts do not require a Terraform apply unless `infra/` changed:
   ```bash
   gcloud run services update "fluencylab-api-${ENV}" \
     --project="$GCP_PROJECT_ID" \
     --region="$GCP_REGION" \
     --image="${ARTIFACT_REGISTRY_URL}/api@${IMAGE_DIGEST}"
   ```
   *(If `infra/` changed—for example, Speak transcription requirements where Terraform enables `speech.googleapis.com`, grants the API runtime service account `roles/speech.client`, and sets Cloud Run `GCP_REGION` from `var.region`—also run `terraform -chdir="infra/envs/${ENV}" plan` and `apply`. The API calls `<GCP_REGION>-speech.googleapis.com` with the wildcard recognizer `_` and model `chirp_2` (`SPEECH_MODEL`). No recognizer resource is created. Local runs without Application Default Credentials, or with `SPEECH_PROVIDER=disabled`, return `503` `speech_unavailable`, and the web app falls back to the browser recognizer.)*

4. Verify health:
   ```bash
   VITE_API_BASE_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_API_BASE_URL)
   curl -fsS "${VITE_API_BASE_URL}/health"
   ```

### Deploying web app changes (`apps/web`)

1. Run frontend verification checks:
   ```bash
   (cd apps/web && npm run typecheck && npm run lint && npm run test)
   ```

2. Build with the target environment's API, media, and Firebase Auth config and deploy to Firebase Hosting:
   ```bash
   export VITE_API_BASE_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_API_BASE_URL)
   export VITE_MEDIA_BASE_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_MEDIA_BASE_URL)
   export VITE_FIREBASE_API_KEY=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_API_KEY)
   export VITE_FIREBASE_AUTH_DOMAIN=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_AUTH_DOMAIN)
   export VITE_FIREBASE_PROJECT_ID=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_PROJECT_ID)
   export VITE_FIREBASE_APP_ID=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_FIREBASE_APP_ID)

   # Override repo-root .env so cloud builds never target the local Auth emulator (env.ts coerces "" to undefined).
   (cd apps/web && VITE_FIREBASE_AUTH_EMULATOR_URL="" npm run build)

   node -e '
     const fs = require("fs");
     const cfg = JSON.parse(fs.readFileSync("firebase.json", "utf8"));
     cfg.hosting.site = process.env.GCP_PROJECT_ID + "-" + process.env.ENV;
     cfg.hosting.public = process.cwd() + "/apps/web/dist";
     fs.writeFileSync("/tmp/firebase-deploy.json", JSON.stringify(cfg, null, 2));
   '

   firebase deploy --only hosting \
     --project "$GCP_PROJECT_ID" \
     --config /tmp/firebase-deploy.json
   ```

### Deploying Terraform / Firestore index / security rule changes (`infra/`)

1. Run Terraform verification checks:
   ```bash
   (cd infra && terraform fmt -check -recursive && tflint --recursive)
   terraform -chdir=infra/envs/dev init -backend=false && terraform -chdir=infra/envs/dev validate
   terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod validate
   ```

2. Re-initialize with the remote backend (if you ran `-backend=false` above) and apply:
   ```bash
   terraform -chdir="infra/envs/${ENV}" init -reconfigure -backend-config="bucket=${TF_STATE_BUCKET}"
   terraform -chdir="infra/envs/${ENV}" plan
   terraform -chdir="infra/envs/${ENV}" apply
   ```

---

## Adding or Updating Objects in Cloud Firestore

Direct client writes to Cloud Firestore are blocked by `infra/firestore.rules`, and `services/api/cmd/seed` is strictly emulator-only. To publish new global modules or learning resources to Cloud Firestore (or update existing ones), use `services/api/cmd/publish-catalog`.

### Document structure & validation rules

Global catalog documents live in two top-level collections:
- `modules/{moduleId}` — small thematic containers pointing to resources via `resources[]`
- `resources/{resourceId}` — full content bodies (`vocabulary` is currently the only validated `resource_type` body schema; `song`, `recipe`, `story`, `lesson`, and `exercise_set` are reserved)

Every `.json` file in the directory passed to `--dir` must decode as **either** one `Module` **or** one `Resource` (dotfiles such as `.gitkeep` are skipped; non-`.json` files fail the run) and must satisfy:

- `schema_version`: `"1.0"`
- `id`: opaque identifier matching `PREFIX-XXXXXXXXXXXXXXXX` (16 uppercase hex characters), e.g.:
  - Module: `MOD-<16 HEX>`
  - Vocabulary resource: `VOCAB-<16 HEX>`
  - Lexeme: `LEX-<16 HEX>`
  - Sense: `SENSE-<16 HEX>`
- `language`: valid BCP-47 tag (e.g. `es`, `es-419`, `fr`)
- `visibility`: `"global"`
- `curation_status`: `"approved"`
- `owner_user_id`: `null`
- `updated_at`: RFC 3339 UTC timestamp (e.g. `"2026-12-12T18:00:00Z"`)
- `visual_icon`: valid, existing Iconify slug in an allowlisted collection (e.g. `lucide:cooking-pot`, `tabler:vocabulary`, `fluent-emoji-flat:spoon`), locked by `apps/web/src/domains/catalog/fixtureIcons.test.ts`
- `visual_asset` *(optional on vocabulary senses)*: portable relative WebP descriptor (`path`, `concept_key`, `alt`, `style_version`), never a full cloud URL

Helper to generate opaque IDs:

```bash
python3 -c 'import secrets; print("MOD-" + secrets.token_hex(8).upper())'
python3 -c 'import secrets; print("VOCAB-" + secrets.token_hex(8).upper())'
```

Use `services/api/fixtures/sample_cooking/mod_spanish_cooking.json` and `services/api/fixtures/sample_cooking/res_cooking_vocab_01.json` as templates.

### Publishing workflow

1. Place the new or updated `.json` files in a fixture directory (for example `services/api/fixtures/<topic_name>/`).
2. Validate locally with `--dry-run` (default behavior—writes nothing to Firestore):
   ```bash
   unset FIRESTORE_EMULATOR_HOST

   (cd services/api && go run ./cmd/publish-catalog \
     --project "$GCP_PROJECT_ID" \
     --database "$FIRESTORE_DATABASE_ID" \
     --dir ./fixtures/<topic_name> \
     --dry-run)
   ```
   `publish-catalog` does not read `services/api/.env`. It requires `GCP_PROJECT_ID` in your shell environment to exactly match `--project` (and if `FIRESTORE_DATABASE_ID` is set, it must match `--database`).

3. Write the validated documents to Cloud Firestore:
   ```bash
   (cd services/api && go run ./cmd/publish-catalog \
     --project "$GCP_PROJECT_ID" \
     --database "$FIRESTORE_DATABASE_ID" \
     --dir ./fixtures/<topic_name> \
     --apply)
   ```
   - Writes are **upserts by document `id`** (safe to re-run when updating an existing module or resource).
   - `publish-catalog` never deletes documents; removing an obsolete document must be done explicitly in Cloud Console or via `gcloud firestore`.

4. Verify the new object through the live API:
   ```bash
   VITE_API_BASE_URL=$(terraform -chdir="infra/envs/${ENV}" output -raw VITE_API_BASE_URL)

   curl -fsS "${VITE_API_BASE_URL}/v1/modules?visibility=global&language=es"
   # GET /v1/resources/{resource_id} requires an authenticated Firebase ID token (returns 401 without one):
   curl -fsS -H "Authorization: Bearer <id-token>" "${VITE_API_BASE_URL}/v1/resources/<RESOURCE-ID>"
   ```

### Syncing the curated media manifest (`media_assets`)

To sync `agents/assets/manifest.json` into Cloud Firestore's `media_assets` collection (for example after publishing new illustrations or bootstrapping an environment), use `services/api/cmd/publish-media-manifest`. `infra/firestore.rules` denies all direct client reads and writes to Cloud Firestore, and Terraform (`infra/modules/firestore/indexes.tf`) must be applied **before** runtime queries run against `media_assets`.

```bash
unset FIRESTORE_EMULATOR_HOST

# Dry-run validation (--dry-run is the default; writes nothing)
(cd services/api && go run ./cmd/publish-media-manifest \
  --project "$GCP_PROJECT_ID" \
  --database "$FIRESTORE_DATABASE_ID" \
  --manifest ../../agents/assets/manifest.json \
  --dry-run)

# Apply upserts to Cloud Firestore
(cd services/api && go run ./cmd/publish-media-manifest \
  --project "$GCP_PROJECT_ID" \
  --database "$FIRESTORE_DATABASE_ID" \
  --apply)
```

Flags and guardrails:
- `--project` is required and must match `GCP_PROJECT_ID` in your shell environment.
- `--database` is optional (defaults to `FIRESTORE_DATABASE_ID` if set, otherwise `(default)`); if `FIRESTORE_DATABASE_ID` is set, `--database` must match it.
- `--manifest` is optional (defaults to `../../agents/assets/manifest.json` relative to `services/api`).
- `--dry-run` is the default (`true`); writes require `--apply`.
- Uses Application Default Credentials (ADC) only and ignores `services/api/.env`.
- Refuses `FIRESTORE_EMULATOR_HOST` when `--apply` is passed (`cmd/seed` is the emulator writer).

### Adding new query filters (composite indexes)

The local Firestore emulator runs multi-field queries without indexes, but Cloud Firestore rejects them with `FAILED_PRECONDITION`. Whenever a new API query combines `Where` filters with `OrderBy`, add the matching index to `infra/modules/firestore/indexes.tf` and apply Terraform **before** deploying the API change.

---

## Generating & Publishing Vocabulary Illustrations (`agents/`)

Curated concrete nouns, verbs, and visual adjectives use bespoke `512×512` WebP illustrations in the locked `editorial-v1` (Modern Clean Editorial Vector) style stored in the environment's GCS media bucket. Generated binaries stay in gitignored `agents/staging/` and GCS—never commit `.webp` files to git.

### 1. One-time Vertex AI API enablement

```bash
gcloud services enable aiplatform.googleapis.com --project="$GCP_PROJECT_ID"
```

### 2. Generate and review locally (no GCS upload yet)

`fluencylab-visuals generate` uses Vertex AI on the `global` endpoint (`gemini-3.8-flash` for structured scene briefs + Vision QA, `gemini-3.1-flash-image` for `1:1` image generation), checkpoints progress after every sense into `agents/staging/staged.json` (auto-resuming on rerun), handles `429`/`503` backoff, and writes `agents/staging/contact-sheet.html`:

```bash
# Optional free dry-run to count senses
(cd agents && uv run fluencylab-visuals generate \
  --fixture ../services/api/fixtures/<topic_name>/<vocab_file>.json \
  --dry-run)

# Live generation (default $5.00 safety cap; writes only to agents/staging/)
(cd agents && GCP_PROJECT_ID="$GCP_PROJECT_ID" GCP_REGION="$GCP_REGION" \
  uv run fluencylab-visuals generate \
  --fixture ../services/api/fixtures/<topic_name>/<vocab_file>.json)
```

Open `agents/staging/contact-sheet.html` in a browser to inspect every card at `144px` and `96px`. To retry any individual concept without re-running the whole fixture:

```bash
(cd agents && GCP_PROJECT_ID="$GCP_PROJECT_ID" GCP_REGION="$GCP_REGION" \
  uv run fluencylab-visuals generate \
  --fixture ../services/api/fixtures/<topic_name>/<vocab_file>.json \
  --regenerate <pos:concept_slug>)
```

### 3. Publish WebPs to GCS and patch the fixture

`fluencylab-visuals publish` reads `agents/staging/staged.json`, uploads approved WebPs to `gs://$MEDIA_BUCKET_NAME/senses/editorial-v1/...` with `Cache-Control: public, max-age=31536000, immutable`, updates `agents/assets/manifest.json` (for $0 concept reuse across future modules), and patches the fixture JSON with zero additional model calls:

```bash
export MEDIA_BUCKET_NAME=$(terraform -chdir="infra/envs/${ENV}" output -raw MEDIA_BUCKET_NAME)

(cd agents && GCP_PROJECT_ID="$GCP_PROJECT_ID" MEDIA_BUCKET_NAME="$MEDIA_BUCKET_NAME" \
  uv run fluencylab-visuals publish \
  --fixture ../services/api/fixtures/<topic_name>/<vocab_file>.json)
```

Finally, run the Go and web checks (`TestCookingVocabularyFixture` + `fixtureIcons.test.ts`), publish the patched fixture to Cloud Firestore using `cmd/publish-catalog --dry-run` and `--apply` above, and sync `agents/assets/manifest.json` into `media_assets` via [Syncing the curated media manifest (`media_assets`)](#syncing-the-curated-media-manifest-media_assets).
