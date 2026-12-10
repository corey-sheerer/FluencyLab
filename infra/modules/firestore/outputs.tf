output "database_id" {
  description = "Firestore database id used by this environment."
  value       = google_firestore_database.this.name
}
