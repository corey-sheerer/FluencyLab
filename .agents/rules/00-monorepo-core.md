---
trigger: always_on
description: "Core monorepo boundaries, contract hygiene, security baselines, and subagent delegation"
---

# Monorepo Guardrails
- Respect service boundaries: `apps/web` must never import directly from `services/api` or `agents/`.
- Never commit `.env` files, GCP service account JSON keys, or hardcoded secrets. Use GCP Secret Manager references in Terraform and local `.env.example` templates.
- When modifying API endpoints, update `services/api/openapi.json` and regenerate frontend types via `make web-api-types` so frontend types stay synchronized.
- Use the specialized subagents in `.agents/agents/` (`feature-designer`, `architect`, `developer`, `verifier`, `reviewer`, `scout`, `log-triage`) according to their defined roles and model tiers. Only the primary orchestrator creates commits, pushes branches, or mutates GitHub issues/projects.
