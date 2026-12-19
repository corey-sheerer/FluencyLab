# System Architecture & Commands

## Repository Topology

Four parts. Domain behavior lives in a vertical slice. Shared code stays in platform or `components/`.

- `apps/web`: React + Vite + TypeScript. Domain UI, TanStack Query hooks, and Zustand stores live in `apps/web/src/domains/<domain>/`. Shared primitives live in `apps/web/src/components/`. Generated OpenAPI types live in `apps/web/src/api/`.
- `apps/web` UI uses `shadcn/ui` + Tailwind CSS v4. Brand colors, surfaces, radii, and type scales are CSS-first `@theme` tokens in `apps/web/src/index.css`. Layout is mobile-first: a `375px` baseline, `dvh` units, `44px` touch targets, and DOM-agnostic stores and hooks (`window`, `document`, and `localStorage` stay behind injected adapters).
- `apps/web/src/lib/http/request.ts` is the single frontend HTTP client. Domain hooks and components call that helper. They do not call `fetch` or axios.
- `services/api` (Go): vertical slices in `services/api/internal/domains/<domain>/` (`handler.go`, `service.go`, `repository.go`, `model.go`), using `services/api/internal/platform/{jsonutil,httperr,validator}`.
- `agents/`: Vertex tools, prompts, and evals (`agents/src/fluencylab_agents/`, `agents/prompts/`, `agents/evals/`). `services/api` is the only caller.
- `infra/`: reusable stacks in `infra/modules/`. `infra/envs/dev` and `infra/envs/prod` compose those modules.

## Cross-Service Contracts

- **API schema first:** A payload change in `services/api` updates `openapi.json` (explicit `operation_id`, RFC 7807 `ProblemDetail` responses) and the generated types in `apps/web/src/api/`. The Go API implements that document. Generate web types with `make web-api-types`.
- **Zero hardcoded cloud IDs:** GCP project IDs, regions, and Vertex endpoint IDs come from environment variables. `infra/envs/*/outputs.tf` exports `GCP_PROJECT_ID`, `GCP_REGION`, `VERTEX_AGENT_ENDPOINT`, and `VITE_API_BASE_URL`.

## Verification Commands (All Must Pass)

Run the commands for every part you touch.

Frontend (`apps/web`):

```bash
npm run typecheck
npm run lint
npm run test
```

Backend, Go (`services/api`):

```bash
gofmt -s -l .
go vet ./...
golangci-lint run ./...
go test -race -v ./...
```

Vertex (`agents/`):

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy --strict src
uv run pytest -v
```

Terraform (`infra/`):

```bash
terraform fmt -check -recursive
tflint --recursive
```

`terraform validate` runs in the environment that changed, after init:

```bash
terraform -chdir=infra/envs/dev init -backend=false && terraform -chdir=infra/envs/dev validate
terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod validate
```

A shared module change validates both `dev` and `prod`.

## Steering Documents

Read the relevant steering docs in `docs/` before designing features, schemas, or cross-service refactors:

- `docs/design-principles.md`: non-negotiable architectural invariants and canonical ubiquitous language (`Module`, `Resource`, `ResourceType`, `Lexeme`, `Sense`, `StudySense`, `SessionCard`).
- `docs/project-overview.md`: product aim and the three development paths (catalog resources, study tools, shared services).
- `docs/features/`: feature-level design specs.
- `docs/local-development.md` & `docs/deployments.md`: local emulators and GCP deployment procedures.

## Antigravity Customizations & Delegation

- **Stack Rules (`.agents/rules/`):** Glob-scoped and always-on standards for monorepo boundaries, design principles, React/TypeScript (`apps/web`), Go & FastAPI (`services/api`), Vertex AI (`agents/`), and Terraform (`infra/`). Both implementation and review must follow the rule files matching every touched stack.
- **Playbook Skills (`.agents/skills/`):**
  - **`feature-planning` (`.agents/skills/feature-planning/SKILL.md`):** Use when designing a new feature/bug from an idea through UX & codebase-fit analysis (`feature-designer` + `architect`), user approval, creating GitHub issue(s) in `corey-sheerer/FluencyLab`, pinning to Project `#1` (*FluencyLab Features and Bugs*), and linking native `blocked_by` dependencies.
  - **`feature-delivery` (`.agents/skills/feature-delivery/SKILL.md`):** Use when implementing an issue or Project `#1` card end-to-end (fetch issue -> refresh `main` -> feature branch -> `architect` plan with user approval -> per-task `developer` / `verifier` / `reviewer` loop with scoped commits -> full-feature review -> push).
- **Subagents (`.agents/agents/`) & Model Tiers:**
  - `feature-designer` (`Model: "pro"`): read-only product, learner UX, mobile-first ergonomics, and efficiency designer.
  - `architect` (`Model: "pro"`): read-only cross-service planning, dependency mapping, and task breakdown.
  - `developer` (`Model: "flash"`): scoped task implementation and addressing review feedback (never commits or pushes).
  - `verifier` (`Model: "flash"`): runs the verification commands above plus the frontend design-system scan.
  - `reviewer` (`Model: "pro"`): read-only per-task approval gate and full-feature diff review.
  - `scout` (`Model: "flash_lite"`): fast read-only symbol and call-path tracing.
  - `log-triage` (`Model: "flash"`): read-only failure log root-cause summary.
- Only the primary orchestrator runs mutating git/GitHub commands (`checkout`, `pull`, `commit`, `push`, `gh issue create`, `gh project item-add/edit`, `gh api` dependency writes).
