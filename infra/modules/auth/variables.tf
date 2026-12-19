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
  description = "Environment name appended to the Firebase Web App display name."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,11}$", var.env))
    error_message = "env must be 1-12 lowercase characters."
  }
}

variable "display_name" {
  type        = string
  description = "Optional display name for the Firebase Web App. Defaults to FluencyLab (<env>)."
  default     = ""
}

variable "web_origin" {
  type        = string
  description = "HTTPS origin of the Firebase Hosting site from web_hosting."

  validation {
    condition     = can(regex("^https?://[^\\s,]+$", var.web_origin))
    error_message = "web_origin must be an http(s) origin."
  }
}

variable "manage_identity_platform_config" {
  type        = bool
  description = "Manage the project-singleton Identity Platform config from this state. Enable on at most one Terraform state per GCP project."
  default     = false
}

variable "extra_authorized_domains" {
  type        = list(string)
  description = "Additional hostnames or origins added to Identity Platform authorized_domains."
  default     = []

  validation {
    condition     = alltrue([for domain in var.extra_authorized_domains : can(regex("^[^\\s,]+$", domain))])
    error_message = "extra_authorized_domains entries must not be empty or contain whitespace or commas."
  }
}
