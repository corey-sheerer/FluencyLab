output "GCP_PROJECT_ID" {
  description = "GCP project id for this environment."
  value       = var.project_id
}

output "GCP_REGION" {
  description = "GCP region for this environment."
  value       = var.region
}

output "VERTEX_AGENT_ENDPOINT" {
  description = "HTTPS URL of the private Vertex AI agent Cloud Run service."
  value       = module.vertex_agent.endpoint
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

output "AGENT_ARTIFACT_REGISTRY_URL" {
  description = "Artifact Registry Docker repository for the Vertex AI agent image."
  value       = module.vertex_agent.artifact_registry_url
}

output "VITE_MEDIA_BASE_URL" {
  description = "Public HTTPS origin for vocabulary illustrations. The CDN domain when enable_media_cdn is true."
  value       = module.media_assets.media_base_url
}

output "MEDIA_BUCKET_NAME" {
  description = "GCS bucket that stores vocabulary illustrations."
  value       = module.media_assets.bucket_name
}

output "MEDIA_CDN_ADDRESS" {
  description = "Anycast address for the media CDN. Empty while CDN is off. Point media_cdn_domain at this address before the managed certificate becomes active."
  value       = module.media_assets.cdn_ip_address
}

output "GITHUB_WIF_PROVIDER" {
  description = "Full resource name of the GitHub Actions Workload Identity Pool Provider."
  value       = module.github_deploy.workload_identity_provider
}

output "GITHUB_DEPLOY_SERVICE_ACCOUNT" {
  description = "Email of the GitHub Actions deploy service account."
  value       = module.github_deploy.deploy_service_account_email
}

output "VITE_FIREBASE_API_KEY" {
  description = "Public Firebase Web App API key for the web client build."
  value       = module.auth.firebase_api_key
}

output "VITE_FIREBASE_AUTH_DOMAIN" {
  description = "Public Firebase Auth domain for the web client build."
  value       = module.auth.firebase_auth_domain
}

output "VITE_FIREBASE_PROJECT_ID" {
  description = "Public Firebase project id for the web client build."
  value       = module.auth.firebase_project_id
}

output "VITE_FIREBASE_APP_ID" {
  description = "Public Firebase Web App id for the web client build."
  value       = module.auth.firebase_app_id
}
