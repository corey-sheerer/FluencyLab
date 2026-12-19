output "service_account_email" {
  description = "Email of the Cloud Run runtime service account."
  value       = google_service_account.api.email
}

output "service_account_name" {
  description = "Full resource name of the Cloud Run runtime service account."
  value       = google_service_account.api.name
}
