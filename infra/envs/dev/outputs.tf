output "GCP_PROJECT_ID" {
  description = "GCP project id for this environment."
  value       = var.project_id
}

output "GCP_REGION" {
  description = "GCP region for this environment."
  value       = var.region
}

output "VERTEX_AGENT_ENDPOINT" {
  description = "Vertex agent endpoint. Empty until the agent stack is deployed."
  value       = ""
}

output "VITE_API_BASE_URL" {
  description = "Public HTTPS base URL of the Cloud Run API."
  value       = module.cloud_run.service_url
}

output "WEB_APP_URL" {
  description = "HTTPS origin of the static web app."
  value       = module.web_hosting.web_origin
}

output "ARTIFACT_REGISTRY_URL" {
  description = "Artifact Registry Docker repository for the API image."
  value       = module.cloud_run.artifact_registry_url
}
