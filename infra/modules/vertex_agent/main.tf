locals {
  repository_id = "fluencylab-agent-${var.env}"
  service_name  = "fluencylab-agent-${var.env}"
  agent_image   = "${var.region}-docker.pkg.dev/${var.project_id}/${local.repository_id}/agent@${var.image_digest}"
  labels = {
    environment = var.env
    service     = "vertex-agent"
    managed_by  = "terraform"
  }
  agent_roles = toset([
    "roles/aiplatform.user",
    "roles/logging.logWriter",
    "roles/monitoring.metricWriter",
  ])
}

resource "google_service_account" "agent" {
  project      = var.project_id
  account_id   = "fluencylab-agent-sa-${var.env}"
  display_name = "FluencyLab Vertex Agent (${var.env})"
  description  = "Runtime identity for the FluencyLab Vertex AI agent Cloud Run service."
}

resource "google_project_iam_member" "agent" {
  for_each = local.agent_roles

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.agent.email}"
}

resource "google_artifact_registry_repository" "agent" {
  project       = var.project_id
  location      = var.region
  repository_id = local.repository_id
  format        = "DOCKER"
  description   = "FluencyLab Vertex AI agent container images for ${var.env}."
  labels        = local.labels
}

resource "google_cloud_run_v2_service" "agent" {
  project             = var.project_id
  name                = local.service_name
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = var.deletion_protection
  labels              = local.labels

  template {
    service_account = google_service_account.agent.email
    timeout         = "60s"

    scaling {
      min_instance_count = var.min_instance_count
      max_instance_count = var.max_instance_count
    }

    containers {
      image = local.agent_image

      ports {
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }

      env {
        name  = "APP_ENV"
        value = var.env
      }

      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }

      env {
        name  = "GCP_REGION"
        value = var.region
      }

      env {
        name  = "VERTEX_LOCATION"
        value = var.vertex_location
      }

      env {
        name  = "PROMPTS_DIR"
        value = "/app/prompts"
      }

      dynamic "env" {
        for_each = trimspace(var.gemini_model) != "" ? [trimspace(var.gemini_model)] : []

        content {
          name  = "GEMINI_MODEL"
          value = env.value
        }
      }

      startup_probe {
        http_get {
          path = "/health"
          port = 8080
        }
      }

      liveness_probe {
        http_get {
          path = "/health"
          port = 8080
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image]
  }

  depends_on = [google_artifact_registry_repository.agent]
}

resource "google_cloud_run_v2_service_iam_member" "invoker" {
  project  = var.project_id
  location = google_cloud_run_v2_service.agent.location
  name     = google_cloud_run_v2_service.agent.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.invoker_service_account_email}"
}
