output "endpoint" {
  description = "HTTPS URL of the private Vertex AI agent Cloud Run service."
  value       = google_cloud_run_v2_service.agent.uri
}

output "service_name" {
  description = "Name of the Vertex AI agent Cloud Run service."
  value       = google_cloud_run_v2_service.agent.name
}

output "artifact_registry_url" {
  description = "Docker registry host and repository for the Vertex AI agent image."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.agent.repository_id}"
}

output "service_account_email" {
  description = "Email of the Vertex AI agent Cloud Run runtime service account."
  value       = google_service_account.agent.email
}

output "service_account_name" {
  description = "Full resource name of the Vertex AI agent Cloud Run runtime service account."
  value       = google_service_account.agent.name
}
