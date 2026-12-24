locals {
  indexes = {
    modules_visibility = {
      collection  = "modules"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "visibility", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    modules_language = {
      collection  = "modules"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    modules_visibility_language = {
      collection  = "modules"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "visibility", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    modules_language_curation = {
      collection  = "modules"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "language", order = "ASCENDING" },
        { field_path = "curation_status", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    modules_owner_language = {
      collection  = "modules"
      query_scope = "COLLECTION_GROUP"
      fields = [
        { field_path = "owner_user_id", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_visibility = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "visibility", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_type = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_language = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_visibility_type = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "visibility", order = "ASCENDING" },
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_visibility_language = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "visibility", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_type_language = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_visibility_type_language = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "visibility", order = "ASCENDING" },
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_language_type_curation = {
      collection  = "resources"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "language", order = "ASCENDING" },
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "curation_status", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_owner = {
      collection  = "resources"
      query_scope = "COLLECTION_GROUP"
      fields = [
        { field_path = "owner_user_id", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_owner_language = {
      collection  = "resources"
      query_scope = "COLLECTION_GROUP"
      fields = [
        { field_path = "owner_user_id", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_owner_type = {
      collection  = "resources"
      query_scope = "COLLECTION_GROUP"
      fields = [
        { field_path = "owner_user_id", order = "ASCENDING" },
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
    resources_owner_language_type = {
      collection  = "resources"
      query_scope = "COLLECTION_GROUP"
      fields = [
        { field_path = "owner_user_id", order = "ASCENDING" },
        { field_path = "language", order = "ASCENDING" },
        { field_path = "resource_type", order = "ASCENDING" },
        { field_path = "updated_at", order = "DESCENDING" },
      ]
    }
  }
}

resource "google_firestore_index" "catalog" {
  for_each = local.indexes

  project     = var.project_id
  database    = google_firestore_database.this.name
  collection  = each.value.collection
  query_scope = each.value.query_scope

  dynamic "fields" {
    for_each = each.value.fields
    content {
      field_path = fields.value.field_path
      order      = fields.value.order
    }
  }
}

locals {
  media_indexes = {
    media_assets_style_status_aliases = {
      collection  = "media_assets"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "style_version", order = "ASCENDING", array_config = null },
        { field_path = "status", order = "ASCENDING", array_config = null },
        { field_path = "aliases", order = null, array_config = "CONTAINS" },
      ]
    }
    media_assets_style_status_updated = {
      collection  = "media_assets"
      query_scope = "COLLECTION"
      fields = [
        { field_path = "style_version", order = "ASCENDING", array_config = null },
        { field_path = "status", order = "ASCENDING", array_config = null },
        { field_path = "updated_at", order = "DESCENDING", array_config = null },
      ]
    }
  }
}

resource "google_firestore_index" "media_assets" {
  for_each = local.media_indexes

  project     = var.project_id
  database    = google_firestore_database.this.name
  collection  = each.value.collection
  query_scope = each.value.query_scope

  dynamic "fields" {
    for_each = each.value.fields
    content {
      field_path   = fields.value.field_path
      order        = fields.value.order
      array_config = fields.value.array_config
    }
  }
}
