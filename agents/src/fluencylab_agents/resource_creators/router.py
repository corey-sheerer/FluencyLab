"""FastAPI router and RFC 7807 error mapping for pluggable resource creators."""

from __future__ import annotations

import json
import logging
from typing import Annotated, Any, cast

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, ValidationError

from fluencylab_agents.errors import AgentError, ToolFailure
from fluencylab_agents.resource_creators.contracts import (
    RESERVED_RESOURCE_TYPES,
    CreatorTurnRequest,
    CreatorTurnResponse,
)
from fluencylab_agents.resource_creators.registry import CreatorRegistry

logger = logging.getLogger(__name__)

PROBLEM_JSON_MEDIA_TYPE = "application/problem+json"
_PROBLEM_TYPE_BASE = "https://fluencylab.dev/problems"

_TOOL_FAILURE_HTTP_MAP: dict[str, tuple[int, str]] = {
    "vertex_rate_limited": (429, "Vertex AI Rate Limited"),
    "vertex_unavailable": (503, "Vertex AI Unavailable"),
    "invalid_model_output": (502, "Invalid Model Output"),
    "vertex_bad_request": (400, "Vertex AI Bad Request"),
    "vertex_auth_error": (502, "Vertex AI Authentication Error"),
    "vertex_not_found": (502, "Vertex AI Model Not Found"),
}


class ProblemDetail(BaseModel):
    """RFC 7807 Problem Details payload returned on HTTP errors."""

    model_config = ConfigDict(extra="forbid")

    type: str
    title: str
    status: int
    detail: str
    error_code: str


def _problem_response(
    *,
    status: int,
    problem_type: str,
    title: str,
    detail: str,
    error_code: str,
) -> JSONResponse:
    problem = ProblemDetail(
        type=problem_type,
        title=title,
        status=status,
        detail=detail,
        error_code=error_code,
    )
    return JSONResponse(
        status_code=status,
        content=problem.model_dump(mode="json"),
        media_type=PROBLEM_JSON_MEDIA_TYPE,
    )


def _format_validation_error(exc: ValidationError) -> str:
    parts: list[str] = []
    for err in exc.errors()[:3]:
        loc = ".".join(str(segment) for segment in err.get("loc", ()))
        msg = str(err.get("msg", "Invalid value"))
        parts.append(f"{loc}: {msg}" if loc else msg)
    summary = "; ".join(parts) if parts else "Request payload failed validation."
    if len(exc.errors()) > 3:
        summary = f"{summary} (+{len(exc.errors()) - 3} more)"
    return summary


def _tool_failure_response(failure: ToolFailure) -> JSONResponse:
    status_code, title = _TOOL_FAILURE_HTTP_MAP.get(
        failure.error_code,
        (500, "Resource Creator Error"),
    )
    slug = failure.error_code.strip().replace("_", "-") or "resource-creator-error"
    return _problem_response(
        status=status_code,
        problem_type=f"{_PROBLEM_TYPE_BASE}/{slug}",
        title=title,
        detail=failure.detail,
        error_code=failure.error_code,
    )


def _serialize_turn_response(response: CreatorTurnResponse[Any]) -> dict[str, Any]:
    payload = response.model_dump(mode="json")
    if response.draft is not None:
        if hasattr(response.draft, "to_wire_dict"):
            payload["draft"] = response.draft.to_wire_dict()
        elif isinstance(response.draft, BaseModel):
            payload["draft"] = response.draft.model_dump(mode="json", exclude_none=True)
    return payload


async def _read_request_body(request: Request) -> bytes:
    return await request.body()


def build_router(registry: CreatorRegistry) -> APIRouter:
    """Build an APIRouter exposing resource creator turn endpoints for registry."""
    router = APIRouter(tags=["resource-creators"])

    @router.post("/v1/resource-creators/{resource_type}/turns")
    def handle_creator_turn(
        resource_type: str,
        raw_body: Annotated[bytes, Depends(_read_request_body)],
    ) -> JSONResponse:
        creator = registry.get(resource_type)
        if creator is None:
            if resource_type in RESERVED_RESOURCE_TYPES:
                return _problem_response(
                    status=422,
                    problem_type=f"{_PROBLEM_TYPE_BASE}/resource-creator-unimplemented",
                    title="Resource Creator Unimplemented",
                    detail=(
                        f"Resource creator '{resource_type}' is reserved but not yet implemented."
                    ),
                    error_code="resource_creator_unimplemented",
                )
            return _problem_response(
                status=404,
                problem_type=f"{_PROBLEM_TYPE_BASE}/resource-creator-not-found",
                title="Resource Creator Not Found",
                detail=f"Unknown resource creator type '{resource_type}'.",
                error_code="resource_creator_not_found",
            )

        try:
            decoded_payload = json.loads(raw_body)
        except (UnicodeDecodeError, json.JSONDecodeError):
            return _problem_response(
                status=422,
                problem_type=f"{_PROBLEM_TYPE_BASE}/invalid-request-body",
                title="Invalid Request Body",
                detail="Request body must be valid UTF-8 JSON.",
                error_code="invalid_request_body",
            )

        if not isinstance(decoded_payload, dict):
            return _problem_response(
                status=422,
                problem_type=f"{_PROBLEM_TYPE_BASE}/invalid-request-body",
                title="Invalid Request Body",
                detail="Request body must be a JSON object.",
                error_code="invalid_request_body",
            )

        request_model = cast(
            type[CreatorTurnRequest[Any]],
            CreatorTurnRequest.__class_getitem__(creator.draft_model),
        )
        try:
            turn_request = request_model.model_validate(decoded_payload)
        except ValidationError as exc:
            return _problem_response(
                status=422,
                problem_type=f"{_PROBLEM_TYPE_BASE}/validation-error",
                title="Validation Error",
                detail=_format_validation_error(exc),
                error_code="validation_error",
            )

        try:
            result = creator.runner(turn_request)
        except AgentError as exc:
            return _tool_failure_response(exc.to_tool_failure())
        except Exception:
            logger.exception("Unhandled exception in resource creator '%s'", resource_type)
            return _problem_response(
                status=500,
                problem_type=f"{_PROBLEM_TYPE_BASE}/internal-error",
                title="Internal Server Error",
                detail="An unexpected internal error occurred while running the resource creator.",
                error_code="internal_error",
            )

        if isinstance(result, ToolFailure):
            return _tool_failure_response(result)

        return JSONResponse(status_code=200, content=_serialize_turn_response(result))

    return router
