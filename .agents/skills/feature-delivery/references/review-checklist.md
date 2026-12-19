# Review Checklist & Rule Lookup

Use this table during both **per-task reviews (Step 6)** and **full-feature reviews (Step 10)** to ensure every touched stack is audited against its governing rules.

## Path-to-Rule Mapping

| Changed Paths | Rule / Steering File to Read |
| :--- | :--- |
| Any change | `.agents/rules/00-monorepo-core.md`, `AGENTS.md` |
| Feature design, domain models, schemas, API contracts | `.agents/rules/05-design-principles.md`, `docs/design-principles.md` |
| `apps/web/**` | `.agents/rules/10-frontend-react.md` |
| `services/api/**/*.py`, `services/api/pyproject.toml` | `.agents/rules/20-backend-fastapi.md` |
| `services/api/**/*.go`, `services/api/go.mod` | `.agents/rules/21-backend-go.md` |
| `agents/**`, `**/vertex/**` | `.agents/rules/30-vertex-agent.md` |
| `infra/**` | `.agents/rules/40-infra-terraform.md` |

## Full-Feature Review Rubric (Step 10)

Beyond per-task correctness, the full-feature `git diff main...HEAD` review must check:

1. **Issue Completeness:** Every acceptance criterion from the GitHub issue is satisfied; no half-wired UI or dead endpoints.
2. **Cross-Service Contracts:**
   - Any `services/api` payload or route change matches `services/api/openapi.json` verbatim.
   - `apps/web/src/api/` was regenerated via `make web-api-types` and not hand-edited.
   - RFC 7807 `ProblemDetail` error codes align between backend and frontend.
3. **Architecture & Ubiquitous Language:**
   - Canonical domain names (`Module`, `Resource`, `ResourceType`, `Lexeme`, `Sense`, `StudySense`, `SessionCard`) used consistently.
   - Strict vertical-slice isolation (no cross-domain repository reach-in, no domain imports inside `apps/web/src/components/`, no `net/http` inside Go `service.go`).
4. **Security & Cloud Hygiene:**
   - No `.env` files, API keys, service account JSON keys, or hardcoded GCP project IDs/regions.
   - Strict input validation (`DisallowUnknownFields` in Go, Zod/strict Pydantic where applicable).
   - Least-privilege IAM and immutable `@sha256:` image digests in Terraform.
5. **High-Signal Tests:**
   - Real behavior and error paths tested (happy path, `400`/`422` validation, `404`/`409` sentinel errors, user interactions).
   - No snapshot bloat, trivial render smoke tests, or live-LLM network calls in unit tests.
6. **Living Docs Freshness (`docs/`):**
   - **Default to skip** for bug fixes, minor UI polish, internal refactors, or routine test changes.
   - **Update briefly only** when a living reference doc is materially affected:

     | Living Doc | Update only when... |
     | :--- | :--- |
     | `docs/project-overview.md` | A new `ResourceType`, major study tool, shared service, or top-level product capability ships |
     | `docs/design-principles.md` | A new canonical ubiquitous-language term, bounded context, or architectural invariant is introduced |
     | `docs/local-development.md` | Local setup changes (new emulator, required `.env` var, `Makefile` target, or seed step) |
     | `docs/deployments.md` | Deploy/infra workflow changes (new GCP service, secret, Terraform bootstrap, or release step) |
     | `docs/app_*.md` | An existing documented subsystem changes meaningfully, or a major new study tool warrants a concise overview |
     | `docs/antigravity-workflow.md` | `.agents/` skills, rules, or subagent workflows change |

   - Leave `docs/features/*.md` as point-in-time specs unless a linked spec's core architecture materially changed.
   - **Anti-bloat rule:** Capture high-level mental models, data flow, invariants, and setup gotchas—never duplicate OpenAPI field lists, exhaustive file trees, or low-level code walkthroughs.
