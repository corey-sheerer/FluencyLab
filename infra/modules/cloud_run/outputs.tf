output "service_url" {
  description = "HTTPS URL of the Cloud Run API service."
  value       = google_cloud_run_v2_service.api.uri
}

output "artifact_registry_url" {
  description = "Docker registry host and repository for the API image."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${local.repository_id}"
}
