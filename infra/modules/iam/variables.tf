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
    error_message = "env must be 1-12 lowercase characters so fluencylab-api-sa-<env> stays within the 30-character service account limit."
  }
}
