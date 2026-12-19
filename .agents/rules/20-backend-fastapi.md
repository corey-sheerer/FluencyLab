---
trigger: glob
globs: "**/services/api/**/*.py, **/services/api/pyproject.toml"
description: "Comprehensive Domain-Driven Design (DDD), strict typing, Pydantic v2, OpenAPI/Swagger, error handling, and testing standards for services/api in Python/FastAPI"
---

# 1. Tooling, Linting & Static Analysis
- **Package Manager:** Use `uv` exclusively (`uv run`, `uv add`, `uv sync`). NEVER suggest `pip`, `poetry`, or `conda`.
- **Quality Gates (Must pass before completing any task):**
  - `uv run ruff check --fix .` and `uv run ruff format .`
  - `uv run mypy --strict src tests`
  - `uv run pytest -v`
- **Minimum `pyproject.toml` Enforcement:**
  - `mypy` must run with `strict = true` and `plugins = ["pydantic.mypy"]`.
  - `ruff` must enforce import sorting (`I`), pyupgrade (`UP`), bugbear (`B`), async rules (`ASYNC`), and annotation checks (`ANN`).

---

# 2. Mandatory Domain-Driven Directory Layout
Every feature belongs to a self-contained vertical domain slice under `src/domains/<domain>/`. Anyone opening a domain folder must immediately see its routes, contracts, business logic, external adapters, and errors without hunting across the repo.

```text
services/api/
├── pyproject.toml
├── openapi.json                         # Exported deterministic OpenAPI spec for apps/web codegen
├── src/
│   ├── main.py                          # FastAPI app factory, lifespan, middleware, global exception handlers
│   ├── core/                            # Cross-cutting infrastructure ONLY (zero domain business logic)
│   │   ├── config.py                    # pydantic-settings BaseSettings (validated on startup)
│   │   ├── logging.py                   # Structured JSON logging (Cloud Logging compatible)
│   │   ├── errors.py                    # Base DomainError & RFC 7807 ProblemDetail schema
│   │   └── dependencies.py              # Shared FastAPI dependencies (auth, request ID, Vertex client)
│   ├── services/                        # Shared technical clients/adapters used across domains
│   │   └── vertex_client.py             # Typed wrapper around google-genai Vertex AI SDK
│   └── domains/
│       └── <domain_name>/               # e.g., chat/, sessions/, documents/
│           ├── __init__.py              # Exports router & public domain exceptions ONLY
│           ├── routes.py                # FastAPI APIRouter: HTTP parsing, status codes, Swagger docs
│           ├── schemas.py               # Pydantic v2 Request, Response, Query & internal DTO models
│           ├── service.py               # Domain business logic & orchestration (purely typed)
│           ├── repository.py            # Persistence / external data adapter for this domain
│           ├── dependencies.py          # Domain-specific Depends() factories wiring repo -> service
│           └── exceptions.py            # Domain-specific subclasses of core.errors.DomainError
└── tests/
    ├── conftest.py                      # AsyncClient fixture, dependency overrides, mock factories
    └── domains/
        └── test_<domain_name>.py        # Route integration tests + service unit tests
```

### Layer Boundary Rules (Strictly Enforced)
1. **Unidirectional Dependency Flow:** `routes.py` -> `service.py` -> `repository.py` / `src/services/`.
2. **`routes.py` is thin:** No business conditionals, no direct database/Vertex SDK calls, and no `try/except` blocks for domain errors. It validates HTTP input via `schemas.py`, calls `service.py`, and returns a `schemas.py` response model.
3. **`service.py` is HTTP-agnostic:** NEVER import `fastapi` (`Request`, `Response`, `HTTPException`, `status`) inside `service.py`, `repository.py`, or `src/services/`. Services accept and return typed Pydantic DTOs or domain primitives, raising subclasses of `DomainError`.
4. **No cross-domain database reach-in:** Domain A must NEVER import Domain B's `repository.py`. If Domain A needs data from Domain B, it must call Domain B's `service.py` interface.

---

# 3. Strict Typing & Pydantic v2 Rules
- **100% Type Coverage:** Every function, method, generator, decorator, and pytest fixture MUST declare explicit parameter types and return types (`-> None` when returning nothing).
- **Banned Types:**
  - `typing.Any` is BANNED (except inside `field_validator` `cls` or raw JSON boundary parsers before validation).
  - Unparameterized generics (`list`, `dict`, `tuple`) are BANNED—always specify inner types (`list[str]`, `dict[str, int]`).
  - Legacy `typing.List`, `typing.Dict`, `typing.Optional`, and `typing.Union` are BANNED—use PEP 585/604 syntax (`list[T]`, `T | None`).
- **Pydantic v2 Schema Standards (`schemas.py`):**
  - Separate **Request**, **Response**, and **Internal DTO** classes explicitly (e.g., `CreateChatRequest`, `ChatMessageResponse`, `ChatTurnDTO`). Never reuse the same model for input and output.
  - All Request models MUST set `model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)` so unexpected or coerced payloads fail fast with `422`.
  - All Response models MUST set `model_config = ConfigDict(from_attributes=True)`.
  - Use `Annotated[str, Field(...)]` or `Field(...)` with explicit constraints (`min_length`, `max_length`, `ge`, `le`, `pattern`) and `description="..."` on every field.
  - NEVER pass untyped `dict[str, object]` between `routes.py`, `service.py`, and `repository.py`. Convert raw external payloads into typed Pydantic DTOs immediately inside `repository.py` or `src/services/`.

---

# 4. Swagger / OpenAPI Documentation Standards
Because `openapi.json` generates the TypeScript client for `apps/web`, every endpoint must produce a clean, self-documenting OpenAPI 3.1 spec:
- **Router Metadata:** Every `APIRouter` must define `prefix="/<domain>"` and `tags=["<Domain Title>"]`.
- **Route Decorator Requirements:** Every `@router.<method>` MUST explicitly declare:
  - `response_model=<ResponseSchema>`
  - `status_code=status.HTTP_...`
  - `summary="..."` (short title shown in Swagger UI)
  - `operation_id="<domain>_<action>"` (produces clean, predictable function names in generated TS clients, e.g., `sessions_create`)
  - `responses={...}` documenting non-2xx `ProblemDetail` error schemas (`400`, `404`, `422`, `502`).
- **Schema Examples:** Every Request and Response `BaseModel` must include `json_schema_extra={"examples": [...]}` inside `model_config` so Swagger UI renders realistic, copy-pasteable payloads.

---

# 5. Error Handling (RFC 7807 Problem Details)
- **Domain Exceptions (`exceptions.py`):**
  - Inherit from `core.errors.DomainError`, carrying `status_code: int`, `error_code: str`, `title: str`, and `detail: str`.
  - Example: `SessionNotFoundError(DomainError)` sets `status_code = 404`, `error_code = "SESSION_NOT_FOUND"`.
- **Global Exception Handlers (`main.py`):**
  - Register a single handler for `DomainError` that serializes a `ProblemDetail` Pydantic response (`application/problem+json`) with `type`, `title`, `status`, `detail`, `error_code`, and `trace_id`.
  - Register a catch-all handler for unhandled `Exception` that logs the full traceback with `trace_id` and returns a sanitized `500` `ProblemDetail` without leaking internal stack traces.

---

# 6. Testing Standards (`tests/`)
- **Mirror the domain layout:** Place tests in `tests/domains/test_<domain>.py`.
- **Async HTTP Integration Tests:** Test endpoints through `httpx.AsyncClient(transport=ASGITransport(app=app), base_url="http://test")` rather than calling route functions directly, so Pydantic validation, dependency injection, and RFC 7807 error handlers are exercised end-to-end.
- **Dependency Overrides:** Mock external boundaries (`VertexClient` or `Repository`) via `app.dependency_overrides[get_repository] = ...` in fixtures—never monkeypatch internal service methods.
- **Required Test Cases per Endpoint:**
  1. Happy path (`200`/`201`) asserting exact response schema fields.
  2. Validation failure (`422`) when extra fields or invalid types are sent.
  3. Domain failure (`404`/`400`/`502`) asserting RFC 7807 `ProblemDetail` `error_code`.

---

# 7. Canonical Reference Slice (Follow This Exact Pattern)

```python
# src/core/errors.py
from pydantic import BaseModel, Field

class ProblemDetail(BaseModel):
    type: str = Field(default="about:blank", description="URI reference identifying the problem type")
    title: str = Field(description="Short human-readable summary")
    status: int = Field(description="HTTP status code")
    detail: str = Field(description="Specific explanation for this occurrence")
    error_code: str = Field(description="Machine-readable domain error code")

class DomainError(Exception):
    status_code: int = 400
    error_code: str = "DOMAIN_ERROR"
    title: str = "Domain rule violation"

    def __init__(self, detail: str) -> None:
        self.detail = detail
        super().__init__(detail)
```

```python
# src/domains/sessions/exceptions.py
from src.core.errors import DomainError

class SessionNotFoundError(DomainError):
    status_code = 404
    error_code = "SESSION_NOT_FOUND"
    title = "Session not found"
```

```python
# src/domains/sessions/schemas.py
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field

class CreateSessionRequest(BaseModel):
    model_config = ConfigDict(
        strict=True,
        extra="forbid",
        str_strip_whitespace=True,
        json_schema_extra={"examples": [{"title": "Grid Outage Analysis"}]},
    )
    title: str = Field(min_length=1, max_length=120, description="Display title for the session")

class SessionResponse(BaseModel):
    model_config = ConfigDict(
        from_attributes=True,
        json_schema_extra={
            "examples": [
                {
                    "id": "123e4567-e89b-12d3-a456-426614174000",
                    "title": "Grid Outage Analysis",
                    "created_at": "2026-11-22T15:00:00Z",
                }
            ]
        },
    )
    id: UUID = Field(description="Unique session identifier")
    title: str = Field(description="Display title for the session")
    created_at: datetime = Field(description="Creation timestamp in UTC")
```
