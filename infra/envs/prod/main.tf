module "project_services" {
  source = "../../modules/project_services"

  project_id = var.project_id
}

module "iam" {
  source = "../../modules/iam"

  project_id = var.project_id
  env        = var.env

  depends_on = [module.project_services]
}

module "firestore" {
  source = "../../modules/firestore"

  project_id            = var.project_id
  region                = var.region
  firestore_database_id = var.firestore_database_id
  delete_protection     = var.delete_protection

  depends_on = [module.project_services]
}

module "web_hosting" {
  source = "../../modules/web_hosting"

  project_id = var.project_id
  env        = var.env

  depends_on = [module.project_services]
}

module "auth" {
  source = "../../modules/auth"

  project_id                      = var.project_id
  env                             = var.env
  web_origin                      = module.web_hosting.web_origin
  manage_identity_platform_config = var.manage_identity_platform_config
  extra_authorized_domains        = var.extra_authorized_domains

  depends_on = [module.project_services, module.web_hosting]
}

module "media_assets" {
  source = "../../modules/media_assets"

  project_id        = var.project_id
  region            = var.region
  env               = var.env
  bucket_name       = var.media_bucket_name
  cors_origins      = distinct(concat(var.cors_origins, [module.web_hosting.web_origin]))
  curator_principal = var.media_curator_principal
  enable_cdn        = var.enable_media_cdn
  cdn_domain        = var.media_cdn_domain

  depends_on = [module.project_services]
}

module "vertex_agent" {
  source = "../../modules/vertex_agent"

  project_id                    = var.project_id
  region                        = var.region
  env                           = var.env
  image_digest                  = var.agent_image_digest
  invoker_service_account_email = module.iam.service_account_email
  min_instance_count            = var.agent_min_instance_count
  max_instance_count            = var.agent_max_instance_count
  deletion_protection           = var.delete_protection
  vertex_location               = var.vertex_location
  gemini_model                  = var.agent_gemini_model

  depends_on = [module.project_services]
}

module "cloud_run" {
  source = "../../modules/cloud_run"

  project_id                = var.project_id
  region                    = var.region
  env                       = var.env
  firestore_database_id     = var.firestore_database_id
  image_digest              = var.image_digest
  cors_origins              = distinct(concat(var.cors_origins, [module.web_hosting.web_origin]))
  min_instance_count        = var.min_instance_count
  max_instance_count        = var.max_instance_count
  service_account_email     = module.iam.service_account_email
  deletion_protection       = var.delete_protection
  vertex_agent_endpoint     = module.vertex_agent.endpoint
  resource_creator_provider = var.resource_creator_provider

  depends_on = [module.project_services]
}

module "github_deploy" {
  source = "../../modules/github_deploy"

  project_id                 = var.project_id
  env                        = var.env
  enable_github_deploy       = var.enable_github_deploy
  github_repository          = var.github_repository
  github_environment         = var.github_environment
  tf_state_bucket            = var.tf_state_bucket
  runtime_service_account_id = module.iam.service_account_name
  agent_service_account_id   = module.vertex_agent.service_account_name

  depends_on = [module.project_services]
}
