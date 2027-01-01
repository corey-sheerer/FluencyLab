locals {
  deploy_roles = toset([
    "roles/serviceusage.serviceUsageAdmin",
    "roles/iam.serviceAccountAdmin",
    "roles/iam.workloadIdentityPoolAdmin",
    "roles/resourcemanager.projectIamAdmin",
    "roles/datastore.owner",
    "roles/firebaserules.admin",
    "roles/firebasehosting.admin",
    "roles/firebase.admin",
    "roles/firebase.viewer",
    "roles/identityplatform.admin",
    "roles/storage.admin",
    "roles/artifactregistry.admin",
    "roles/run.admin",
  ])
}

resource "google_iam_workload_identity_pool" "github" {
  count = var.enable_github_deploy ? 1 : 0

  project                   = var.project_id
  workload_identity_pool_id = "fluencylab-gh-${var.env}"
  display_name              = "FluencyLab GitHub Actions (${var.env})"
  description               = "GitHub Actions OIDC pool for FluencyLab ${var.env} deployments"

  lifecycle {
    precondition {
      condition     = !var.enable_github_deploy || var.github_repository != ""
      error_message = "github_repository must be non-empty when enable_github_deploy is true."
    }

    precondition {
      condition     = !var.enable_github_deploy || var.github_environment != ""
      error_message = "github_environment must be non-empty when enable_github_deploy is true."
    }

    precondition {
      condition     = !var.enable_github_deploy || var.tf_state_bucket != ""
      error_message = "tf_state_bucket must be non-empty when enable_github_deploy is true."
    }
  }
}

resource "google_iam_workload_identity_pool_provider" "github" {
  count = var.enable_github_deploy ? 1 : 0

  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github[0].workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub Actions OIDC"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.actor"         = "assertion.actor"
    "attribute.repository"    = "assertion.repository"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.ref"           = "assertion.ref"
    "attribute.environment"   = "assertion.environment"
  }

  attribute_condition = "assertion.repository == \"${var.github_repository}\" && assertion.environment == \"${var.github_environment}\""
}

resource "google_service_account" "deploy" {
  count = var.enable_github_deploy ? 1 : 0

  project      = var.project_id
  account_id   = "fluencylab-deploy-${var.env}"
  display_name = "FluencyLab GitHub Deploy (${var.env})"
}

resource "google_service_account_iam_member" "workload_identity_user" {
  count = var.enable_github_deploy ? 1 : 0

  service_account_id = google_service_account.deploy[0].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github[0].name}/attribute.repository/${var.github_repository}"
}

resource "google_project_iam_member" "deploy" {
  for_each = var.enable_github_deploy ? local.deploy_roles : toset([])

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.deploy[0].email}"
}

resource "google_storage_bucket_iam_member" "tf_state" {
  count = var.enable_github_deploy ? 1 : 0

  bucket = var.tf_state_bucket
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.deploy[0].email}"
}

resource "google_service_account_iam_member" "runtime_sa_user" {
  count = var.enable_github_deploy ? 1 : 0

  service_account_id = var.runtime_service_account_id
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deploy[0].email}"
}

resource "google_service_account_iam_member" "agent_sa_user" {
  count = var.enable_github_deploy ? 1 : 0

  service_account_id = var.agent_service_account_id
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deploy[0].email}"
}
