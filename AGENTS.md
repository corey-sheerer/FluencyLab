# System Architecture & Commands

## Repository Topology

Four parts. Domain behavior lives in a vertical slice. Shared code stays in platform or `components/`.

- `apps/web`: React + Vite + TypeScript. Domain UI, TanStack Query hooks, and Zustand stores live in `apps/web/src/domains/<domain>/`. Shared primitives live in `apps/web/src/components/`. Generated OpenAPI types live in `apps/web/src/api/`.
- `apps/web` UI uses `shadcn/ui` + Tailwind CSS v4. Brand colors, surfaces, radii, and type scales are CSS-first `@theme` tokens in `apps/web/src/index.css`. Layout is mobile-first: a `375px` baseline, `dvh` units, `44px` touch targets, and DOM-agnostic stores and hooks (`window`, `document`, and `localStorage` stay behind injected adapters).
- `apps/web/src/lib/http/request.ts` is the single frontend HTTP client. Domain hooks and components call that helper. They do not call `fetch` or axios.
- `services/api` (Python): FastAPI vertical slices in `services/api/src/domains/<domain>/` (`routes.py`, `schemas.py`, `service.py`, `repository.py`, `exceptions.py`).
- `services/api` (Go): the same slices in `services/api/internal/domains/<domain>/` (`handler.go`, `dto.go`, `service.go`, `repository.go`, `model.go`), using `services/api/internal/platform/{jsonutil,httperr,validator}`.
- `agents/`: Vertex tools, prompts, and evals (`agents/src/fluencylab_agents/`, `agents/prompts/`, `agents/evals/`). `services/api` is the only caller.
- `infra/`: reusable stacks in `infra/modules/`. `infra/envs/dev` and `infra/envs/prod` compose those modules.

## Cross-Service Contracts

- **API schema first:** A payload change in `services/api` updates `openapi.json` (explicit `operation_id`, RFC 7807 `ProblemDetail` responses) and the generated types in `apps/web/src/api/`. Python and Go implement that same document.
- **Zero hardcoded cloud IDs:** GCP project IDs, regions, and Vertex endpoint IDs come from environment variables. `infra/envs/*/outputs.tf` exports `GCP_PROJECT_ID`, `GCP_REGION`, `VERTEX_AGENT_ENDPOINT`, and `VITE_API_BASE_URL`.

## Verification Commands (All Must Pass)

Run the commands for every part you touch.

Frontend (`apps/web`):

```bash
npm run typecheck
npm run lint
npm run test
```

Backend, Python (`services/api`):

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy --strict src tests
uv run pytest -v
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

## Delegation

Subagent `model` values in `.cursor/agents/*.md` are fixed. Delegate by subagent name and leave that model unchanged.
