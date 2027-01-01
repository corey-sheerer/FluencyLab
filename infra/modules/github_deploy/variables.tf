variable "project_id" {
  type        = string
  description = "GCP project id. Passed in by the environment; never hardcoded."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "project_id must be a 6-30 character GCP project id."
  }
}

variable "env" {
  type        = string
  description = "Environment name appended to resource ids so dev and prod can share one project."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,11}$", var.env))
    error_message = "env must be 1-12 lowercase characters so fluencylab-deploy-<env> stays within the 30-character service account limit."
  }
}

variable "enable_github_deploy" {
  type        = bool
  description = "Provision Workload Identity Federation and the deploy service account for GitHub Actions."
  default     = false
}

variable "github_repository" {
  type        = string
  description = "GitHub repository in owner/repo format allowed to authenticate via OIDC. Required when enable_github_deploy is true."
  default     = ""

  validation {
    condition     = can(regex("^$|^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "github_repository must be empty or in owner/repo format."
  }
}

variable "github_environment" {
  type        = string
  description = "GitHub Actions deployment environment name allowed to authenticate via OIDC. Required when enable_github_deploy is true."
  default     = ""

  validation {
    condition     = can(regex("^$|^[A-Za-z0-9_.-]+$", var.github_environment))
    error_message = "github_environment must be empty or contain only letters, numbers, underscores, periods, and hyphens."
  }
}

variable "tf_state_bucket" {
  type        = string
  description = "GCS bucket storing Terraform remote state for this environment. Required when enable_github_deploy is true."
  default     = ""

  validation {
    condition     = can(regex("^$|^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$", var.tf_state_bucket))
    error_message = "tf_state_bucket must be empty or a 3-63 character lowercase GCS bucket name."
  }
}

variable "runtime_service_account_id" {
  type        = string
  description = "Full resource name of the Cloud Run runtime service account (projects/.../serviceAccounts/...)."

  validation {
    condition     = can(regex("^projects/[^/\\s]+/serviceAccounts/[^\\s@]+@[^\\s@]+\\.iam\\.gserviceaccount\\.com$", var.runtime_service_account_id))
    error_message = "runtime_service_account_id must be a full service account resource name (projects/.../serviceAccounts/...)."
  }
}

variable "agent_service_account_id" {
  type        = string
  description = "Full resource name of the Vertex AI agent Cloud Run runtime service account (projects/.../serviceAccounts/...)."

  validation {
    condition     = can(regex("^projects/[^/\\s]+/serviceAccounts/[^\\s@]+@[^\\s@]+\\.iam\\.gserviceaccount\\.com$", var.agent_service_account_id))
    error_message = "agent_service_account_id must be a full service account resource name (projects/.../serviceAccounts/...)."
  }
}
