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
    condition     = can(regex("^[a-z][a-z0-9-]{0,9}$", var.env))
    error_message = "env must be 1-10 lowercase characters so fluencylab-agent-sa-<env> fits within GCP's 30-character service account id limit."
  }
}

variable "image_digest" {
  type        = string
  description = "Immutable Vertex agent image digest, sha256 and 64 lowercase hex characters."

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must look like sha256:<64 hex>."
  }
}

variable "invoker_service_account_email" {
  type        = string
  description = "Service account email permitted to invoke the private Vertex agent Cloud Run service."

  validation {
    condition     = can(regex("^[^\\s@]+@[^\\s@]+\\.iam\\.gserviceaccount\\.com$", var.invoker_service_account_email))
    error_message = "invoker_service_account_email must be a GCP service account email."
  }
}

variable "min_instance_count" {
  type        = number
  default     = 0
  description = "Minimum Cloud Run instances. Defaults to 0 so the agent service scales to zero."

  validation {
    condition     = var.min_instance_count >= 0
    error_message = "min_instance_count must be zero or greater."
  }
}

variable "max_instance_count" {
  type        = number
  default     = 2
  description = "Maximum Cloud Run instances."

  validation {
    condition     = var.max_instance_count >= 1 && var.max_instance_count >= var.min_instance_count
    error_message = "max_instance_count must be at least 1 and at least min_instance_count."
  }
}

variable "deletion_protection" {
  type        = bool
  default     = false
  description = "When true, Terraform will not destroy the Cloud Run service."
}

variable "vertex_location" {
  type        = string
  default     = "global"
  description = "Vertex AI endpoint location passed to the agent runtime as VERTEX_LOCATION."

  validation {
    condition     = length(trimspace(var.vertex_location)) > 0
    error_message = "vertex_location must be a non-empty string."
  }
}

variable "gemini_model" {
  type        = string
  default     = ""
  description = "Optional Gemini model override passed as GEMINI_MODEL when non-empty."
}
