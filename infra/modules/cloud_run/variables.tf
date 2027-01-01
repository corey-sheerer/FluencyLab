variable "project_id" {
  type        = string
  description = "GCP project id. Passed in by the environment; never hardcoded."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "project_id must be a 6-30 character GCP project id."
  }
}

variable "region" {
  type        = string
  description = "GCP region for Artifact Registry and Cloud Run."

  validation {
    condition     = can(regex("^[a-z]+-[a-z0-9]+[0-9]$", var.region))
    error_message = "region must be a GCP region such as us-central1."
  }
}

variable "env" {
  type        = string
  description = "Environment name appended to resource ids so dev and prod can share one project."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,11}$", var.env))
    error_message = "env must be 1-12 lowercase characters."
  }
}

variable "firestore_database_id" {
  type        = string
  description = "Firestore database id passed to the API as FIRESTORE_DATABASE_ID."

  validation {
    condition     = var.firestore_database_id == "(default)" || can(regex("^[a-z][a-z0-9-]{0,61}[a-z0-9]$", var.firestore_database_id))
    error_message = "firestore_database_id must be (default) or a lowercase database id."
  }
}

variable "image_digest" {
  type        = string
  description = "Immutable API image digest, sha256 and 64 lowercase hex characters."

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must look like sha256:<64 hex>."
  }
}

variable "cors_origins" {
  type        = list(string)
  description = "Browser origins allowed to call the API. The environment appends the web hosting origin."

  validation {
    condition     = length(var.cors_origins) > 0 && alltrue([for origin in var.cors_origins : can(regex("^https?://[^\\s,]+$", origin))])
    error_message = "cors_origins must be a non-empty list of http(s) origins."
  }
}

variable "min_instance_count" {
  type        = number
  description = "Minimum Cloud Run instances. Use 0 in dev so the service scales to zero."

  validation {
    condition     = var.min_instance_count >= 0
    error_message = "min_instance_count must be zero or greater."
  }
}

variable "max_instance_count" {
  type        = number
  description = "Maximum Cloud Run instances."

  validation {
    condition     = var.max_instance_count >= var.min_instance_count && var.max_instance_count > 0
    error_message = "max_instance_count must be greater than zero and at least min_instance_count."
  }
}

variable "service_account_email" {
  type        = string
  description = "Runtime service account email from the iam module."

  validation {
    condition     = can(regex("^[^\\s@]+@[^\\s@]+\\.iam\\.gserviceaccount\\.com$", var.service_account_email))
    error_message = "service_account_email must be a GCP service account email."
  }
}

variable "deletion_protection" {
  type        = bool
  description = "When true, Terraform will not destroy the Cloud Run service."
}

variable "vertex_agent_endpoint" {
  type        = string
  description = "HTTPS base URL of the private Vertex AI agent Cloud Run service passed as VERTEX_AGENT_ENDPOINT."
  default     = ""

  validation {
    condition     = var.vertex_agent_endpoint == "" || can(regex("^https://[^\\s]+$", var.vertex_agent_endpoint))
    error_message = "vertex_agent_endpoint must be empty or an https:// URL without whitespace."
  }
}

variable "resource_creator_provider" {
  type        = string
  description = "Resource creator backend provider passed to the API as RESOURCE_CREATOR_PROVIDER."
  default     = "vertex"

  validation {
    condition     = contains(["vertex", "disabled"], var.resource_creator_provider)
    error_message = "resource_creator_provider must be \"vertex\" or \"disabled\"."
  }
}
