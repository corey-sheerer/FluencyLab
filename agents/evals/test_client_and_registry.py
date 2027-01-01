"""Deterministic unit tests for Vertex AI client, errors, and tool registry."""

from __future__ import annotations

from dataclasses import dataclass
from types import SimpleNamespace
from typing import Any

import pytest
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ConfigDict, Field

from fluencylab_agents import client as vertex_client
from fluencylab_agents.errors import AgentError, ToolFailure, ToolResult, ToolSuccess
from fluencylab_agents.tools.registry import ToolDefinition, ToolRegistry


@dataclass
class _FakeResponse:
    text: str | None
    usage_metadata: object | None = None


class _FakeHttpResponse:
    def __init__(self, headers: dict[str, str] | None = None) -> None:
        self.headers = headers or {}


class _FakeModels:
    def __init__(self, outcomes: list[object]) -> None:
        self._outcomes = list(outcomes)
        self.calls: list[dict[str, Any]] = []

    def generate_content(
        self,
        *,
        model: str,
        contents: str,
        config: types.GenerateContentConfig,
    ) -> object:
        self.calls.append({"model": model, "contents": contents, "config": config})
        outcome = self._outcomes.pop(0)
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome


class _FakeClient:
    def __init__(self, outcomes: list[object]) -> None:
        self._models = _FakeModels(outcomes)

    @property
    def models(self) -> _FakeModels:
        return self._models


def _make_api_error(
    status_code: int,
    message: str = "error",
    *,
    headers: dict[str, str] | None = None,
) -> genai_errors.APIError:
    response = _FakeHttpResponse(headers=headers) if headers is not None else None
    return genai_errors.APIError(
        status_code,
        {"error": {"code": status_code, "message": message, "status": "ERR"}},
        response=response,  # type: ignore[arg-type]
    )


def test_resolve_vertex_location_precedence(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VERTEX_LOCATION", raising=False)
    monkeypatch.delenv("GCP_REGION", raising=False)
    assert vertex_client.resolve_vertex_location() == "global"

    monkeypatch.setenv("GCP_REGION", "us-central1")
    assert vertex_client.resolve_vertex_location() == "us-central1"

    monkeypatch.setenv("VERTEX_LOCATION", "europe-west4")
    assert vertex_client.resolve_vertex_location() == "europe-west4"

    assert vertex_client.resolve_vertex_location("asia-northeast1") == "asia-northeast1"


def test_resolve_gemini_model_precedence(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    assert vertex_client.resolve_gemini_model() == "gemini-2.5-flash"

    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-pro")
    assert vertex_client.resolve_gemini_model() == "gemini-2.5-pro"

    assert vertex_client.resolve_gemini_model("gemini-2.5-flash-lite") == "gemini-2.5-flash-lite"


def test_create_vertex_client_requires_project_id(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GCP_PROJECT_ID", raising=False)
    with pytest.raises(ValueError, match="GCP_PROJECT_ID"):
        vertex_client.create_vertex_client()

    monkeypatch.setenv("GCP_PROJECT_ID", "   ")
    with pytest.raises(ValueError, match="GCP_PROJECT_ID"):
        vertex_client.create_vertex_client()


def test_create_vertex_client_uses_resolved_env(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, Any] = {}

    class _StubGenaiClient:
        def __init__(self, *, vertexai: bool, project: str, location: str) -> None:
            captured["vertexai"] = vertexai
            captured["project"] = project
            captured["location"] = location

    monkeypatch.setenv("GCP_PROJECT_ID", "fluencylab-dev")
    monkeypatch.setenv("VERTEX_LOCATION", "us-central1")
    monkeypatch.setattr(vertex_client.genai, "Client", _StubGenaiClient)

    client = vertex_client.create_vertex_client()
    assert isinstance(client, _StubGenaiClient)
    assert captured == {
        "vertexai": True,
        "project": "fluencylab-dev",
        "location": "us-central1",
    }


def test_generate_content_succeeds_first_attempt_and_extracts_tokens() -> None:
    usage = SimpleNamespace(prompt_token_count=123, candidates_token_count=45)
    fake_client = _FakeClient([_FakeResponse(text='{"ok": true}', usage_metadata=usage)])
    config = vertex_client.build_generate_config("System prompt")

    result = vertex_client.generate_content_with_retry(
        fake_client,
        model="gemini-2.5-flash",
        contents="Hello",
        config=config,
    )

    assert result == vertex_client.GenerateResult(
        text='{"ok": true}',
        model="gemini-2.5-flash",
        input_tokens=123,
        output_tokens=45,
    )
    assert len(fake_client.models.calls) == 1


def test_generate_content_retries_429_then_succeeds_with_delay_and_jitter() -> None:
    sleeps: list[float] = []
    usage = SimpleNamespace(prompt_token_count=10, candidates_token_count=5)
    fake_client = _FakeClient(
        [
            _make_api_error(429, "rate limited"),
            _make_api_error(429, "still rate limited"),
            _FakeResponse(text="ok", usage_metadata=usage),
        ]
    )
    config = vertex_client.build_generate_config("System prompt")

    result = vertex_client.generate_content_with_retry(
        fake_client,
        model="gemini-2.5-flash",
        contents="Hello",
        config=config,
        retry_delays=(0.3, 0.9, 2.7),
        sleep_fn=sleeps.append,
        jitter_fn=lambda delay: delay / 3.0,
    )

    assert result.text == "ok"
    assert len(fake_client.models.calls) == 3
    assert sleeps == [pytest.approx(0.4), pytest.approx(1.2)]


def test_generate_content_exhausts_503_retries_and_raises_agent_error() -> None:
    sleeps: list[float] = []
    fake_client = _FakeClient(
        [
            _make_api_error(503, "unavailable 1"),
            _make_api_error(503, "unavailable 2"),
            _make_api_error(503, "unavailable 3"),
            _make_api_error(503, "unavailable 4"),
        ]
    )
    config = vertex_client.build_generate_config("System prompt")

    with pytest.raises(AgentError) as exc_info:
        vertex_client.generate_content_with_retry(
            fake_client,
            model="gemini-2.5-flash",
            contents="Hello",
            config=config,
            retry_delays=(0.3, 0.9, 2.7),
            sleep_fn=sleeps.append,
            jitter_fn=lambda _: 0.0,
        )

    assert len(fake_client.models.calls) == 4
    assert sleeps == [0.3, 0.9, 2.7]
    assert exc_info.value.error_code == "vertex_unavailable"
    assert exc_info.value.http_status == 503
    assert exc_info.value.retryable is True


def test_generate_content_exhausts_429_retries_and_raises_rate_limited() -> None:
    sleeps: list[float] = []
    fake_client = _FakeClient([_make_api_error(429, "quota") for _ in range(4)])
    config = vertex_client.build_generate_config("System prompt")

    with pytest.raises(AgentError) as exc_info:
        vertex_client.generate_content_with_retry(
            fake_client,
            model="gemini-2.5-flash",
            contents="Hello",
            config=config,
            sleep_fn=sleeps.append,
            jitter_fn=lambda _: 0.0,
        )

    assert len(fake_client.models.calls) == 4
    assert exc_info.value.error_code == "vertex_rate_limited"
    assert exc_info.value.http_status == 429
    assert exc_info.value.retryable is True


def test_generate_content_honors_and_caps_retry_after_header() -> None:
    sleeps: list[float] = []
    fake_client = _FakeClient(
        [
            _make_api_error(429, "slow down", headers={"Retry-After": "1.5"}),
            _make_api_error(503, "busy", headers={"retry-after": "120"}),
            _FakeResponse(text="done"),
        ]
    )
    config = vertex_client.build_generate_config("System prompt")

    result = vertex_client.generate_content_with_retry(
        fake_client,
        model="gemini-2.5-flash",
        contents="Hello",
        config=config,
        sleep_fn=sleeps.append,
        jitter_fn=lambda _: 0.25,
    )

    assert result.text == "done"
    assert result.input_tokens == 0
    assert result.output_tokens == 0
    assert sleeps == [1.5, 5.0]


@pytest.mark.parametrize(
    ("status_code", "expected_error_code"),
    [
        (400, "vertex_bad_request"),
        (401, "vertex_auth_error"),
        (403, "vertex_auth_error"),
        (404, "vertex_not_found"),
    ],
)
def test_generate_content_does_not_retry_non_retryable_4xx(
    status_code: int,
    expected_error_code: str,
) -> None:
    sleeps: list[float] = []
    fake_client = _FakeClient([_make_api_error(status_code, "client failure")])
    config = vertex_client.build_generate_config("System prompt")

    with pytest.raises(AgentError) as exc_info:
        vertex_client.generate_content_with_retry(
            fake_client,
            model="gemini-2.5-flash",
            contents="Hello",
            config=config,
            sleep_fn=sleeps.append,
        )

    assert len(fake_client.models.calls) == 1
    assert sleeps == []
    assert exc_info.value.error_code == expected_error_code
    assert exc_info.value.http_status == status_code
    assert exc_info.value.retryable is False


@pytest.mark.parametrize("empty_text", [None, "", "   "])
def test_generate_content_empty_text_raises_invalid_model_output(
    empty_text: str | None,
) -> None:
    fake_client = _FakeClient([_FakeResponse(text=empty_text)])
    config = vertex_client.build_generate_config("System prompt")

    with pytest.raises(AgentError) as exc_info:
        vertex_client.generate_content_with_retry(
            fake_client,
            model="gemini-2.5-flash",
            contents="Hello",
            config=config,
        )

    assert exc_info.value.error_code == "invalid_model_output"
    assert exc_info.value.http_status == 502
    assert exc_info.value.retryable is False


def test_agent_error_to_tool_failure() -> None:
    err = AgentError("vertex_rate_limited", "Too many requests", http_status=429, retryable=True)
    assert err.to_tool_failure() == ToolFailure(
        error_code="vertex_rate_limited",
        detail="Too many requests",
        retryable=True,
    )


class _StrictEchoArgs(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")

    lemma: str = Field(min_length=1)


class _EchoData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    echoed: str


def test_tool_registry_dispatches_valid_strict_args() -> None:
    registry = ToolRegistry()

    def handler(args: _StrictEchoArgs) -> ToolResult[_EchoData]:
        return ToolSuccess(data=_EchoData(echoed=args.lemma))

    registry.register(ToolDefinition(name="echo", args_model=_StrictEchoArgs, handler=handler))

    assert registry.registered_names() == ("echo",)
    payload = registry.dispatch("echo", {"lemma": "hola"})
    assert payload == {"ok": True, "data": {"echoed": "hola"}}


@pytest.mark.parametrize(
    "bad_args",
    [
        {"lemma": "hola", "extra": "nope"},
        {"lemma": 123},
        {"lemma": ""},
    ],
)
def test_tool_registry_rejects_invalid_args_without_calling_handler(
    bad_args: dict[str, Any],
) -> None:
    registry = ToolRegistry()
    called = False

    def handler(args: _StrictEchoArgs) -> ToolResult[_EchoData]:
        nonlocal called
        called = True
        return ToolSuccess(data=_EchoData(echoed=args.lemma))

    registry.register(ToolDefinition(name="echo", args_model=_StrictEchoArgs, handler=handler))

    payload = registry.dispatch("echo", bad_args)
    assert called is False
    assert payload["ok"] is False
    assert payload["error_code"] == "INVALID_TOOL_ARGS"
    assert payload["retryable"] is False


def test_tool_registry_unknown_tool_returns_structured_failure() -> None:
    registry = ToolRegistry()

    payload = registry.dispatch("missing_tool", {"lemma": "hola"})
    assert payload == {
        "ok": False,
        "error_code": "UNKNOWN_TOOL",
        "detail": "Unknown tool: missing_tool",
        "retryable": False,
    }


def test_tool_registry_catches_unexpected_handler_exception() -> None:
    registry = ToolRegistry()

    def exploding_handler(args: _StrictEchoArgs) -> ToolResult[_EchoData]:
        raise RuntimeError(f"boom for {args.lemma}")

    registry.register(
        ToolDefinition(name="explode", args_model=_StrictEchoArgs, handler=exploding_handler)
    )

    payload = registry.dispatch("explode", {"lemma": "hola"})
    assert payload["ok"] is False
    assert payload["error_code"] == "TOOL_EXECUTION_ERROR"
    assert "boom for hola" in payload["detail"]
    assert payload["retryable"] is False


def test_tool_registry_rejects_duplicate_registration() -> None:
    registry = ToolRegistry()

    def handler(args: _StrictEchoArgs) -> ToolResult[_EchoData]:
        return ToolSuccess(data=_EchoData(echoed=args.lemma))

    definition = ToolDefinition(name="echo", args_model=_StrictEchoArgs, handler=handler)
    registry.register(definition)

    with pytest.raises(ValueError, match="already registered"):
        registry.register(definition)
