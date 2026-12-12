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
  description = "GCS bucket location."

  validation {
    condition     = can(regex("^[a-z]+-[a-z0-9]+[0-9]$", var.region))
    error_message = "region must be a GCP region such as us-central1."
  }
}

variable "env" {
  type        = string
  description = "Environment name. Prod enables object versioning and refuses force_destroy."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,11}$", var.env))
    error_message = "env must be 1-12 lowercase characters."
  }
}

variable "bucket_name" {
  type        = string
  description = "Globally unique GCS bucket name for vocabulary illustrations."

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.bucket_name))
    error_message = "bucket_name must be a 3-63 character lowercase DNS label."
  }
}

variable "cors_origins" {
  type        = list(string)
  description = "Browser origins allowed to GET and HEAD illustration objects."

  validation {
    condition     = length(var.cors_origins) > 0 && alltrue([for origin in var.cors_origins : can(regex("^https?://[^\\s,]+$", origin))])
    error_message = "cors_origins must be a non-empty list of http(s) origins."
  }
}

variable "curator_principal" {
  type        = string
  description = "CI or curator member granted roles/storage.objectAdmin on this bucket only. Not the Cloud Run runtime service account."

  validation {
    condition     = can(regex("^(user|group|serviceAccount):[^\\s]+$", var.curator_principal))
    error_message = "curator_principal must be a user, group, or serviceAccount member."
  }
}

variable "enable_cdn" {
  type        = bool
  description = "Provision a Cloud CDN HTTPS load balancer. Leave false in dev to avoid idle load-balancer cost."
  default     = false
}

variable "cdn_domain" {
  type        = string
  description = "DNS name for the CDN certificate and media origin. Required when enable_cdn is true."
  default     = ""

  validation {
    condition     = var.cdn_domain == "" || can(regex("^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,}$", var.cdn_domain))
    error_message = "cdn_domain must be empty or a lowercase DNS name."
  }

  validation {
    condition     = !var.enable_cdn || var.cdn_domain != ""
    error_message = "cdn_domain is required when enable_cdn is true."
  }
}
