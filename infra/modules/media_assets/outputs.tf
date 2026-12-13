output "bucket_name" {
  description = "GCS bucket that stores vocabulary illustrations."
  value       = google_storage_bucket.media.name
}

output "media_base_url" {
  description = "HTTPS origin joined with a relative illustration path. Direct GCS when CDN is off."
  value       = var.enable_cdn ? "https://${var.cdn_domain}" : "https://storage.googleapis.com/${google_storage_bucket.media.name}"
}

output "cdn_ip_address" {
  description = "Anycast address for the media CDN. Empty when CDN is off."
  value       = try(google_compute_global_address.media[0].address, "")
}
