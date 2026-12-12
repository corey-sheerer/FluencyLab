resource "google_storage_bucket" "media" {
  project                     = var.project_id
  name                        = var.bucket_name
  location                    = var.region
  uniform_bucket_level_access = true
  force_destroy               = var.env != "prod"
  public_access_prevention    = "inherited"

  versioning {
    enabled = var.env == "prod"
  }

  cors {
    origin          = var.cors_origins
    method          = ["GET", "HEAD"]
    response_header = ["Content-Type", "Cache-Control"]
    max_age_seconds = 3600
  }
}

resource "google_storage_bucket_iam_member" "public_read" {
  bucket = google_storage_bucket.media.name
  role   = "roles/storage.objectViewer"
  member = "allUsers"
}

resource "google_storage_bucket_iam_member" "curator" {
  bucket = google_storage_bucket.media.name
  role   = "roles/storage.objectAdmin"
  member = var.curator_principal
}

resource "google_project_service" "compute" {
  count = var.enable_cdn ? 1 : 0

  project            = var.project_id
  service            = "compute.googleapis.com"
  disable_on_destroy = false
}

resource "google_compute_global_address" "media" {
  count = var.enable_cdn ? 1 : 0

  project = var.project_id
  name    = "fluencylab-media-${var.env}"

  depends_on = [google_project_service.compute]
}

resource "google_compute_managed_ssl_certificate" "media" {
  count = var.enable_cdn ? 1 : 0

  project = var.project_id
  # The provider has no name_prefix. A domain suffix lets the replacement exist
  # before the certificate still attached to the HTTPS proxy is deleted.
  name = "fluencylab-media-${var.env}-${substr(sha256(var.cdn_domain), 0, 8)}"

  managed {
    domains = [var.cdn_domain]
  }

  lifecycle {
    create_before_destroy = true
  }

  depends_on = [google_project_service.compute]
}

resource "google_compute_backend_bucket" "media" {
  count = var.enable_cdn ? 1 : 0

  project     = var.project_id
  name        = "fluencylab-media-${var.env}"
  bucket_name = google_storage_bucket.media.name
  enable_cdn  = true

  cdn_policy {
    cache_mode  = "CACHE_ALL_STATIC"
    client_ttl  = 31536000
    default_ttl = 31536000
    max_ttl     = 31536000
  }

  depends_on = [google_project_service.compute]
}

resource "google_compute_url_map" "media" {
  count = var.enable_cdn ? 1 : 0

  project         = var.project_id
  name            = "fluencylab-media-${var.env}"
  default_service = google_compute_backend_bucket.media[0].id

  depends_on = [google_project_service.compute]
}

resource "google_compute_target_https_proxy" "media" {
  count = var.enable_cdn ? 1 : 0

  project          = var.project_id
  name             = "fluencylab-media-${var.env}"
  url_map          = google_compute_url_map.media[0].id
  ssl_certificates = [google_compute_managed_ssl_certificate.media[0].id]

  depends_on = [google_project_service.compute]
}

resource "google_compute_global_forwarding_rule" "media" {
  count = var.enable_cdn ? 1 : 0

  project               = var.project_id
  name                  = "fluencylab-media-${var.env}"
  ip_address            = google_compute_global_address.media[0].address
  port_range            = "443"
  target                = google_compute_target_https_proxy.media[0].id
  load_balancing_scheme = "EXTERNAL_MANAGED"

  depends_on = [google_project_service.compute]
}
