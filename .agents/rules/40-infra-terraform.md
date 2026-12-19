---
trigger: glob
globs: "**/infra/**/*.tf, **/infra/**/*.tfvars"
description: "Terraform modules vs envs, pinned providers, API enablement, least-privilege IAM, Cloud Run ingress, immutable images, and fmt/validate/tflint gates"
---

# 1. Tooling & Quality Gates
- **Terraform:** 1.10+ with `hashicorp/google` and `hashicorp/google-beta` version pins in `versions.tf`. Remote state is a GCS backend with locking. `.terraform/` and `*.tfstate*` stay untracked.
- **Lint:** Pin `github.com/terraform-linters/tflint-ruleset-google` in `infra/.tflint.hcl`.
- **Quality Gates (Must pass before completing any task):**
  - `terraform fmt -check -recursive` from `infra/`
  - `terraform validate` in the env that changed (`infra/envs/dev` or `infra/envs/prod`) after `terraform init`
  - `tflint --recursive` from `infra/`
- `fmt` rewrites files; the check gate is `fmt -check`. A dirty fmt diff fails the task.

---

# 2. Mandatory Directory Layout
Reusable resources live in modules. Environments only pass variables and read outputs.

```text
infra/
├── .tflint.hcl                          # pinned google ruleset
├── modules/
│   ├── project_services/
│   │   ├── main.tf                      # google_project_service, disable_on_destroy = false
│   │   ├── variables.tf
│   │   └── outputs.tf
│   ├── iam/
│   │   ├── main.tf                      # one service account per workload, granular roles
│   │   ├── variables.tf
│   │   └── outputs.tf
│   ├── cloud_run/
│   │   ├── main.tf                      # ingress + run.invoker binding + digest image
│   │   ├── variables.tf                 # image variable rejects :latest
│   │   └── outputs.tf                   # uri
│   └── vertex_agent/
│       ├── main.tf
│       ├── variables.tf
│       └── outputs.tf                   # endpoint
└── envs/
    ├── dev/
    │   ├── backend.tf                   # GCS backend, prefix envs/dev
    │   ├── versions.tf
    │   ├── main.tf                      # module blocks only
    │   ├── variables.tf
    │   └── outputs.tf                   # the four .env.example names
    └── prod/
        └── (same files, prefix envs/prod)
```

### Boundary Rules (Strictly Enforced)
1. **`envs/{dev,prod}/main.tf` is composition.** It contains `module` blocks only. `resource` and `data` blocks belong in `infra/modules/`.
2. **Dev and prod use the same modules.** Environment differences are variables (project, region, image digest, invoker member), not forked HCL.
3. **Project and region are variables.** No GCP project id, project number, or region literal in module `main.tf`.

---

# 3. API Enablement, IAM & Cloud Run
- **API enablement.** Declare every required API with `google_project_service` (`run`, `aiplatform`, `iam`, `secretmanager`, `artifactregistry`). Set `disable_on_destroy = false` on each resource. Dependent resources `depends_on` those services. The provider default (`true`) is not acceptable.
- **Least privilege.** One dedicated service account per workload (`sa-api`, `sa-vertex-agent`). Bind the narrowest role that workload needs (`roles/aiplatform.user`, `roles/secretmanager.secretAccessor`, `roles/run.invoker`). Cloud Run `template.service_account` is that account's email. Workload Identity Federation for CI. No exported keys.
- **Ingress and invoker IAM.** Every `google_cloud_run_v2_service` sets `ingress` explicitly (`INGRESS_TRAFFIC_ALL`, `INGRESS_TRAFFIC_INTERNAL_ONLY`, or `INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER`). Every service has a `google_cloud_run_v2_service_iam_member` for `roles/run.invoker` whose `member` is a `serviceAccount:` variable.
- **Labels.** Every stateful and compute resource sets `environment`, `service`, and `managed_by = "terraform"`.

---

# 4. Immutable Images & `outputs.tf`
- **Images.** `google_cloud_run_v2_service` `image` is a digest: `REGION-docker.pkg.dev/PROJECT/REPO/NAME@sha256:<64 hex>`. The variable `validation` block rejects any value containing `:latest` and any value without `@sha256:`.
- **Outputs match `.env.example`.** Each env `outputs.tf` exports these names and no others:
  - `GCP_PROJECT_ID`
  - `GCP_REGION`
  - `VERTEX_AGENT_ENDPOINT` (Vertex agent module endpoint)
  - `VITE_API_BASE_URL` (Cloud Run URI)
- A missing or renamed output is a broken contract with local env files and deploy wiring.

---

# 5. Banned Anti-Patterns
- `roles/editor`, `roles/owner`, and primitive basic roles on project IAM bindings.
- `google_service_account_key` and any JSON key written to disk or Secret Manager.
- `member = "allUsers"` or `"allAuthenticatedUsers"` on `roles/run.invoker`.
- `:latest`, floating channel tags (`:stable`, `:main`, `:dev`), and untagged images.
- `disable_on_destroy = true`, or a `google_project_service` that omits `disable_on_destroy`.
- A local backend, a committed `.tfstate`, or a hardcoded bucket that embeds a project id.
- `resource` blocks inside `infra/envs/**`.
- Provider blocks without `version`, and modules copied between `dev` and `prod` instead of shared.

---

# 6. Gate Commands (Run From the Touched Env)
```bash
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
tflint --recursive
```
`fmt -check` runs from `infra/`. `validate` runs in `infra/envs/dev` and `infra/envs/prod` when a shared module changes, and in the single env when only that env's variables change. `tflint` must load the pinned google ruleset. Quoting a plan diff is not a substitute for these three gates.

---

# 7. Canonical Reference Slice (Follow This Exact Pattern)

```hcl
# infra/modules/project_services/main.tf
resource "google_project_service" "required" {
  for_each           = toset(var.services)
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}
```

```hcl
# infra/modules/iam/main.tf
resource "google_service_account" "api" {
  project      = var.project_id
  account_id   = "sa-api"
  display_name = "FluencyLab API runtime"
}

resource "google_project_iam_member" "api_vertex" {
  project = var.project_id
  role    = "roles/aiplatform.user"
  member  = "serviceAccount:${google_service_account.api.email}"
}
```

```hcl
# infra/modules/cloud_run/variables.tf
variable "api_image" {
  type        = string
  description = "Immutable Artifact Registry digest."

  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.api_image)) && !strcontains(var.api_image, ":latest")
    error_message = "api_image must be an image@sha256:<64 hex> digest. :latest is forbidden."
  }
}
```

```hcl
# infra/modules/cloud_run/main.tf
resource "google_cloud_run_v2_service" "api" {
  name     = "fluencylab-api"
  location = var.region
  ingress  = var.ingress

  template {
    service_account = var.api_service_account_email
    containers {
      image = var.api_image
    }
    labels = {
      environment = var.environment
      service     = "api"
      managed_by  = "terraform"
    }
  }
}

# Callers in envs/{dev,prod}/main.tf order the module after API enablement:
#   depends_on = [module.project_services]

resource "google_cloud_run_v2_service_iam_member" "invoker" {
  project  = var.project_id
  location = google_cloud_run_v2_service.api.location
  name     = google_cloud_run_v2_service.api.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}
```

```hcl
# infra/envs/dev/outputs.tf
output "GCP_PROJECT_ID" {
  value = var.project_id
}

output "GCP_REGION" {
  value = var.region
}

output "VERTEX_AGENT_ENDPOINT" {
  value = module.vertex_agent.endpoint
}

output "VITE_API_BASE_URL" {
  value = module.cloud_run.uri
}
```
