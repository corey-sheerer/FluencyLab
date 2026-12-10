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
  description = "Firestore location id. Use the same region as Cloud Run when that region is a Firestore location."

  validation {
    condition     = can(regex("^[a-z]+-[a-z0-9]+[0-9]$", var.region))
    error_message = "region must be a Firestore location such as us-central1."
  }
}

variable "firestore_database_id" {
  type        = string
  description = "Firestore database id. Dev uses a named database. Prod uses (default)."
  default     = "(default)"

  validation {
    condition     = var.firestore_database_id == "(default)" || can(regex("^[a-z][a-z0-9-]{0,61}[a-z0-9]$", var.firestore_database_id))
    error_message = "firestore_database_id must be (default) or a lowercase database id."
  }
}

variable "delete_protection" {
  type        = bool
  description = "When true, Cloud Firestore refuses to delete this database."
}
