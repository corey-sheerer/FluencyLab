output "enabled_services" {
  description = "API services enabled for this environment."
  value       = sort([for service in google_project_service.this : service.service])
}
