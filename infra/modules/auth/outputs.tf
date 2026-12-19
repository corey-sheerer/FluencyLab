output "firebase_api_key" {
  description = "Public Firebase Web App API key."
  value       = data.google_firebase_web_app_config.this.api_key
}

output "firebase_auth_domain" {
  description = "Public Firebase Auth domain."
  value       = data.google_firebase_web_app_config.this.auth_domain
}

output "firebase_project_id" {
  description = "GCP / Firebase project id for the Web App."
  value       = google_firebase_web_app.this.project
}

output "firebase_app_id" {
  description = "Public Firebase Web App id."
  value       = google_firebase_web_app.this.app_id
}
