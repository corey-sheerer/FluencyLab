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
  description = "Environment name appended to the Firebase Hosting site id."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,11}$", var.env))
    error_message = "env must be 1-12 lowercase characters."
  }
}

variable "site_id" {
  type        = string
  description = "Firebase Hosting site id. Empty uses <project_id>-<env>, which must be a DNS label of 4-63 characters."
  default     = ""

  validation {
    condition     = var.site_id == "" || can(regex("^[a-z0-9][a-z0-9-]{2,61}[a-z0-9]$", var.site_id))
    error_message = "site_id must be empty or a 4-63 character DNS label."
  }
}
