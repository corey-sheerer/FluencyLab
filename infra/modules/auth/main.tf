locals {
  display_name = var.display_name != "" ? var.display_name : "FluencyLab (${var.env})"

  raw_authorized_domains = concat(
    [
      "localhost",
      var.web_origin,
      data.google_firebase_web_app_config.this.auth_domain,
    ],
    var.extra_authorized_domains,
  )

  authorized_domains = distinct(compact([
    for domain in local.raw_authorized_domains :
    replace(split("/", replace(trimspace(domain), "/^https?:///", ""))[0], "/:[0-9]+$/", "")
  ]))
}

resource "google_firebase_web_app" "this" {
  provider = google-beta

  project         = var.project_id
  display_name    = local.display_name
  deletion_policy = "ABANDON"
}

data "google_firebase_web_app_config" "this" {
  provider = google-beta

  project    = var.project_id
  web_app_id = google_firebase_web_app.this.app_id
}

# Project-singleton Identity Platform config. Only one Terraform state per GCP
# project should set manage_identity_platform_config = true; OAuth IdP secret
# configuration stays out of Terraform in the one-time Console bootstrap.
resource "google_identity_platform_config" "this" {
  count = var.manage_identity_platform_config ? 1 : 0

  project                    = var.project_id
  autodelete_anonymous_users = false
  authorized_domains         = local.authorized_domains
}
