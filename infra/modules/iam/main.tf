locals {
  roles = toset([
    "roles/datastore.user",
    "roles/logging.logWriter",
    "roles/monitoring.metricWriter",
    "roles/speech.client",
  ])
}

resource "google_service_account" "api" {
  project      = var.project_id
  account_id   = "fluencylab-api-sa-${var.env}"
  display_name = "FluencyLab API (${var.env})"
  description  = "Runtime identity for the FluencyLab API Cloud Run service."
}

resource "google_project_iam_member" "api" {
  for_each = local.roles

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.api.email}"
}
