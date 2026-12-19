output "workload_identity_provider" {
  description = "Full resource name of the GitHub Actions Workload Identity Pool Provider. Empty when enable_github_deploy is false."
  value       = try(google_iam_workload_identity_pool_provider.github[0].name, "")
}

output "deploy_service_account_email" {
  description = "Email of the GitHub Actions deploy service account. Empty when enable_github_deploy is false."
  value       = try(google_service_account.deploy[0].email, "")
}

output "workload_identity_pool_id" {
  description = "ID of the GitHub Actions Workload Identity Pool. Empty when enable_github_deploy is false."
  value       = try(google_iam_workload_identity_pool.github[0].workload_identity_pool_id, "")
}
