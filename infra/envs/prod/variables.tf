variable "project_id" {
  type        = string
  description = "GCP project id. Set this in a gitignored terraform.tfvars file."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "project_id must be a 6-30 character GCP project id."
  }
}

variable "region" {
  type        = string
  description = "GCP region for Cloud Run, Artifact Registry, and Firestore."

  validation {
    condition     = can(regex("^[a-z]+-[a-z0-9]+[0-9]$", var.region))
    error_message = "region must be a GCP region such as us-central1."
  }
}

variable "env" {
  type        = string
  description = "Environment name suffixed onto resource ids."

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,11}$", var.env))
    error_message = "env must be 1-12 lowercase characters."
  }
}

variable "firestore_database_id" {
  type        = string
  description = "Firestore database id for this environment."

  validation {
    condition     = var.firestore_database_id == "(default)" || can(regex("^[a-z][a-z0-9-]{0,61}[a-z0-9]$", var.firestore_database_id))
    error_message = "firestore_database_id must be (default) or a lowercase database id."
  }
}

variable "image_digest" {
  type        = string
  description = "API image digest, sha256 and 64 lowercase hex characters."

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.image_digest))
    error_message = "image_digest must look like sha256:<64 hex>."
  }
}

variable "agent_image_digest" {
  type        = string
  description = "Vertex agent image digest, sha256 and 64 lowercase hex characters."

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.agent_image_digest))
    error_message = "agent_image_digest must look like sha256:<64 hex>."
  }
}

variable "vertex_location" {
  type        = string
  description = "Vertex AI endpoint location passed to the agent runtime as VERTEX_LOCATION."
  default     = "global"

  validation {
    condition     = length(trimspace(var.vertex_location)) > 0
    error_message = "vertex_location must be a non-empty string."
  }
}

variable "agent_gemini_model" {
  type        = string
  description = "Optional Gemini model override passed to the agent runtime as GEMINI_MODEL when non-empty."
  default     = ""
}

variable "agent_min_instance_count" {
  type        = number
  description = "Minimum Cloud Run instances for the Vertex agent service."
  default     = 0

  validation {
    condition     = var.agent_min_instance_count >= 0
    error_message = "agent_min_instance_count must be zero or greater."
  }
}

variable "agent_max_instance_count" {
  type        = number
  description = "Maximum Cloud Run instances for the Vertex agent service."
  default     = 2

  validation {
    condition     = var.agent_max_instance_count >= 1 && var.agent_max_instance_count >= var.agent_min_instance_count
    error_message = "agent_max_instance_count must be at least 1 and at least agent_min_instance_count."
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

variable "cors_origins" {
  type        = list(string)
  description = "Extra browser origins allowed to call the API. The Firebase Hosting origin is added automatically."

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

variable "delete_protection" {
  type        = bool
  description = "Protect Firestore and Cloud Run from Terraform destroy. Enable in prod."
}

variable "media_bucket_name" {
  type        = string
  description = "Globally unique GCS bucket name for vocabulary illustrations."

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.media_bucket_name))
    error_message = "media_bucket_name must be a 3-63 character lowercase DNS label."
  }
}

variable "media_curator_principal" {
  type        = string
  description = "CI or curator member granted object admin on the media bucket only."

  validation {
    condition     = can(regex("^(user|group|serviceAccount):[^\\s]+$", var.media_curator_principal))
    error_message = "media_curator_principal must be a user, group, or serviceAccount member."
  }
}

variable "enable_media_cdn" {
  type        = bool
  description = "Provision Cloud CDN for illustrations. Leave false until a DNS name is ready; the load balancer has an idle cost."
  default     = false
}

variable "media_cdn_domain" {
  type        = string
  description = "DNS name served by the media CDN. Required when enable_media_cdn is true."
  default     = ""

  validation {
    condition     = var.media_cdn_domain == "" || can(regex("^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,}$", var.media_cdn_domain))
    error_message = "media_cdn_domain must be empty or a lowercase DNS name."
  }

  validation {
    condition     = !var.enable_media_cdn || var.media_cdn_domain != ""
    error_message = "media_cdn_domain is required when enable_media_cdn is true."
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

variable "manage_identity_platform_config" {
  type        = bool
  description = "Manage the project-singleton Identity Platform config from this state. Enable on at most one environment per shared GCP project."
  default     = false
}

variable "extra_authorized_domains" {
  type        = list(string)
  description = "Additional hostnames or origins added to Identity Platform authorized_domains when manage_identity_platform_config is true."
  default     = []

  validation {
    condition     = alltrue([for domain in var.extra_authorized_domains : can(regex("^[^\\s,]+$", domain))])
    error_message = "extra_authorized_domains entries must not be empty or contain whitespace or commas."
  }
}
