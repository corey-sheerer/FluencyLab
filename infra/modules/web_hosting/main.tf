locals {
  site_id = var.site_id != "" ? var.site_id : "${var.project_id}-${var.env}"
}

resource "google_firebase_project" "this" {
  provider = google-beta
  project  = var.project_id
}

resource "google_firebase_hosting_site" "web" {
  provider = google-beta
  project  = var.project_id
  site_id  = local.site_id

  lifecycle {
    precondition {
      condition     = can(regex("^[a-z0-9][a-z0-9-]{2,61}[a-z0-9]$", local.site_id))
      error_message = "Firebase Hosting site_id \"${local.site_id}\" must be a 4-63 character DNS label. Set site_id when <project_id>-<env> is too long."
    }
  }

  depends_on = [google_firebase_project.this]
}
