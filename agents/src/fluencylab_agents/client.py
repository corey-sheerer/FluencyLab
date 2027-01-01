"""Shared Vertex AI google-genai client, configuration builders, and retry policy."""

from __future__ import annotations

import math
import os
import random
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, Protocol

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel

from fluencylab_agents.errors import AgentError

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_VERTEX_LOCATION = "global"
RETRYABLE_STATUS_CODES: frozenset[int] = frozenset({429, 503})
DEFAULT_RETRY_DELAYS_SECONDS: tuple[float, ...] = (0.3, 0.9, 2.7)
MAX_RETRY_AFTER_SECONDS: float = 5.0


class ModelsProtocol(Protocol):
    """Minimal protocol for the google-genai client.models namespace."""

    def generate_content(
        self,
        *,
        model: str,
        contents: str,
        config: types.GenerateContentConfig,
    ) -> Any: ...


class VertexClientProtocol(Protocol):
    """Minimal protocol allowing real genai.Client or test doubles."""

    @property
    def models(self) -> ModelsProtocol: ...


@dataclass(frozen=True, slots=True)
class GenerateResult:
    """Normalized model output returned across the Vertex client boundary."""

    text: str
    model: str
    input_tokens: int
    output_tokens: int


def _clean_value(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def resolve_vertex_location(location: str | None = None) -> str:
    """Resolve Vertex AI location from explicit arg, env vars, or default."""
    return (
        _clean_value(location)
        or _clean_value(os.environ.get("VERTEX_LOCATION"))
        or _clean_value(os.environ.get("GCP_REGION"))
        or DEFAULT_VERTEX_LOCATION
    )


def resolve_gemini_model(model: str | None = None) -> str:
    """Resolve Gemini model from explicit arg, GEMINI_MODEL env var, or default."""
    return (
        _clean_value(model) or _clean_value(os.environ.get("GEMINI_MODEL")) or DEFAULT_GEMINI_MODEL
    )


def create_vertex_client(
    project_id: str | None = None,
    location: str | None = None,
) -> genai.Client:
    """Create a Vertex AI google-genai client using Application Default Credentials."""
    resolved_project = _clean_value(project_id) or _clean_value(os.environ.get("GCP_PROJECT_ID"))
    if resolved_project is None:
        raise ValueError("GCP_PROJECT_ID is required to initialize the Vertex AI client.")
    resolved_location = resolve_vertex_location(location)
    return genai.Client(vertexai=True, project=resolved_project, location=resolved_location)


def build_generate_config(
    system_instruction: str,
    *,
    response_schema: type[BaseModel] | None = None,
    response_mime_type: str | None = None,
    tools: list[types.Tool] | None = None,
    temperature: float = 0.0,
    candidate_count: int = 1,
) -> types.GenerateContentConfig:
    """Build a deterministic GenerateContentConfig for Vertex AI calls."""
    resolved_tools: list[Any] | None = list(tools) if tools is not None else None
    return types.GenerateContentConfig(
        system_instruction=system_instruction,
        response_schema=response_schema,
        response_mime_type=response_mime_type,
        tools=resolved_tools,
        temperature=temperature,
        candidate_count=candidate_count,
    )


def _format_api_error_detail(exc: genai_errors.APIError) -> str:
    message = getattr(exc, "message", None)
    if isinstance(message, str) and message.strip():
        return message.strip()
    text = str(exc).strip()
    return text if text else "Vertex AI request failed."


def _map_non_retryable_error(exc: genai_errors.APIError, status_code: int | None) -> AgentError:
    detail = _format_api_error_detail(exc)
    if status_code == 400:
        return AgentError("vertex_bad_request", detail, http_status=400, retryable=False)
    if status_code in (401, 403):
        return AgentError("vertex_auth_error", detail, http_status=status_code, retryable=False)
    if status_code == 404:
        return AgentError("vertex_not_found", detail, http_status=404, retryable=False)
    http_status = status_code if isinstance(status_code, int) and 400 <= status_code < 600 else 502
    return AgentError("vertex_api_error", detail, http_status=http_status, retryable=False)


def _map_exhausted_retry_error(exc: genai_errors.APIError, status_code: int) -> AgentError:
    detail = _format_api_error_detail(exc)
    if status_code == 429:
        return AgentError("vertex_rate_limited", detail, http_status=429, retryable=True)
    return AgentError("vertex_unavailable", detail, http_status=503, retryable=True)


def _parse_retry_after_seconds(exc: genai_errors.APIError) -> float | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    if headers is None:
        return None

    raw_value: object = None
    if isinstance(headers, Mapping):
        for key, value in headers.items():
            if isinstance(key, str) and key.lower() == "retry-after":
                raw_value = value
                break
    elif hasattr(headers, "get"):
        raw_value = headers.get("Retry-After")
        if raw_value is None:
            raw_value = headers.get("retry-after")

    if raw_value is None:
        return None

    try:
        parsed = float(str(raw_value).strip())
    except (TypeError, ValueError):
        return None

    if not math.isfinite(parsed) or parsed < 0.0:
        return None

    return min(parsed, MAX_RETRY_AFTER_SECONDS)


def _safe_token_count(value: object) -> int:
    if isinstance(value, bool):
        return 0
    if isinstance(value, int) and value >= 0:
        return value
    return 0


def generate_content_with_retry(
    client: VertexClientProtocol,
    model: str,
    contents: str,
    config: types.GenerateContentConfig,
    *,
    retry_delays: tuple[float, ...] = DEFAULT_RETRY_DELAYS_SECONDS,
    sleep_fn: Callable[[float], None] = time.sleep,
    jitter_fn: Callable[[float], float] | None = None,
) -> GenerateResult:
    """Invoke generate_content with bounded retries on 429/503 only."""
    effective_jitter: Callable[[float], float] = (
        jitter_fn if jitter_fn is not None else lambda delay: random.uniform(0.0, delay / 3.0)
    )

    response: Any = None
    for attempt in range(len(retry_delays) + 1):
        try:
            response = client.models.generate_content(
                model=model,
                contents=contents,
                config=config,
            )
            break
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None)
            if not isinstance(status_code, int) or status_code not in RETRYABLE_STATUS_CODES:
                raise _map_non_retryable_error(exc, status_code) from exc

            if attempt >= len(retry_delays):
                raise _map_exhausted_retry_error(exc, status_code) from exc

            retry_after = _parse_retry_after_seconds(exc)
            if retry_after is not None:
                sleep_seconds = retry_after
            else:
                base_delay = retry_delays[attempt]
                sleep_seconds = base_delay + max(0.0, float(effective_jitter(base_delay)))
            sleep_fn(sleep_seconds)

    text = getattr(response, "text", None)
    if not isinstance(text, str) or not text.strip():
        raise AgentError(
            "invalid_model_output",
            "Vertex AI returned an empty response.",
            http_status=502,
            retryable=False,
        )

    usage = getattr(response, "usage_metadata", None)
    input_tokens = _safe_token_count(getattr(usage, "prompt_token_count", None))
    output_tokens = _safe_token_count(getattr(usage, "candidates_token_count", None))

    return GenerateResult(
        text=text,
        model=model,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
    )
