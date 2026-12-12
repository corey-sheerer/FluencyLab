output "web_origin" {
  description = "HTTPS origin of the Firebase Hosting site."
  value       = google_firebase_hosting_site.web.default_url
}
