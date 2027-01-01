"""FastAPI TestClient tests for the shared resource creator HTTP server and Dockerfile."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from google.genai import types

from fluencylab_agents.client import GenerateResult
from fluencylab_agents.errors import ToolFailure
from fluencylab_agents.resource_creators import (
    MAX_EXISTING_CANDIDATES,
    CreatorRegistry,
    CreatorTurnRequest,
    CreatorTurnResponse,
    ExistingMatch,
    ResourceCreator,
    TokenUsage,
)
from fluencylab_agents.resource_creators.router import PROBLEM_JSON_MEDIA_TYPE, ProblemDetail
from fluencylab_agents.resource_creators.vocabulary import (
    CreateVocabularyBody,
    CreateVocabularyItem,
    CreateVocabularyResourceRequest,
    CreateVocabularySense,
    SeedExample,
    register_vocabulary_creator,
)
from fluencylab_agents.server import create_app

AGENTS_ROOT = Path(__file__).resolve().parents[1]
PROMPTS_ROOT = AGENTS_ROOT / "prompts"


def _sample_usage() -> TokenUsage:
    return TokenUsage(
        model="gemini-2.5-flash",
        input_tokens=120,
        output_tokens=80,
        estimated_cost_usd=0.000236,
    )


def _sample_vocabulary_draft(*, cefr_level: Any = None) -> CreateVocabularyResourceRequest:
    return CreateVocabularyResourceRequest(
        title="Coffee Shop Basics",
        language="es-419",
        cefr_level=cefr_level,
        visual_icon="lucide:coffee",
        body=CreateVocabularyBody(
            items=[
                CreateVocabularyItem(
                    lexeme_id=None,
                    term="el café",
                    part_of_speech="noun",
                    senses=[
                        CreateVocabularySense(
                            sense_id=None,
                            context_tag="food_and_drink",
                            translation="coffee",
                            definition="A brewed beverage made from roasted coffee beans.",
                            frequency="common",
                            visual_icon="lucide:coffee",
                            seed_examples=[
                                SeedExample(
                                    target="Quiero un café con leche, por favor.",
                                    english="I would like a coffee with milk, please.",
                                )
                            ],
                        )
                    ],
                )
            ],
            subtopics=None,
        ),
    )


def _make_stub_vocab_app(
    runner_result: CreatorTurnResponse[CreateVocabularyResourceRequest] | ToolFailure,
) -> TestClient:
    registry = CreatorRegistry()
    creator = ResourceCreator[CreateVocabularyResourceRequest](
        resource_type="vocabulary",
        draft_model=CreateVocabularyResourceRequest,
        prompt_dir=PROMPTS_ROOT / "resource_creators" / "vocabulary",
        runner=lambda _req: runner_result,
    )
    registry.register(creator)
    return TestClient(create_app(registry))


def _valid_request_payload(**overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "messages": [{"role": "user", "content": "Create Spanish coffee shop vocabulary."}],
        "language": "es-419",
    }
    payload.update(overrides)
    return payload


def _assert_problem_detail(
    response: Any,
    expected_status: int,
    expected_error_code: str,
) -> ProblemDetail:
    assert response.status_code == expected_status
    assert response.headers["content-type"].startswith(PROBLEM_JSON_MEDIA_TYPE)
    problem = ProblemDetail.model_validate(response.json())
    assert problem.status == expected_status
    assert problem.error_code == expected_error_code
    assert problem.type.startswith("https://fluencylab.dev/problems/")
    assert problem.title
    assert problem.detail
    return problem


def test_health_succeeds_without_gcp_project_id(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GCP_PROJECT_ID", raising=False)
    monkeypatch.delenv("GCP_REGION", raising=False)

    client = TestClient(create_app())
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_vocabulary_turn_draft_ready_wire_format() -> None:
    draft = _sample_vocabulary_draft(cefr_level=None)
    turn_response = CreatorTurnResponse[CreateVocabularyResourceRequest](
        resource_type="vocabulary",
        intent="draft_ready",
        assistant_message="Created a starter coffee shop vocabulary set.",
        draft=draft,
        usage=_sample_usage(),
    )
    client = _make_stub_vocab_app(turn_response)

    response = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["resource_type"] == "vocabulary"
    assert body["intent"] == "draft_ready"
    assert body["assistant_message"] == "Created a starter coffee shop vocabulary set."
    assert body["existing_matches"] == []
    assert body["warnings"] == []
    assert body["usage"] == {
        "model": "gemini-2.5-flash",
        "input_tokens": 120,
        "output_tokens": 80,
        "estimated_cost_usd": 0.000236,
    }

    wire_draft = body["draft"]
    assert wire_draft["resource_type"] == "vocabulary"
    assert wire_draft["language"] == "es-419"
    assert wire_draft["visual_icon"] == "lucide:coffee"
    assert "cefr_level" not in wire_draft
    assert "subtopics" not in wire_draft["body"]
    assert "lexeme_id" not in wire_draft["body"]["items"][0]
    assert "sense_id" not in wire_draft["body"]["items"][0]["senses"][0]


def test_vocabulary_turn_clarify_and_suggest_existing_keep_explicit_null_draft() -> None:
    clarify_response = CreatorTurnResponse[CreateVocabularyResourceRequest](
        resource_type="vocabulary",
        intent="clarify",
        assistant_message="Which Spanish dialect and CEFR level would you like?",
        draft=None,
        usage=_sample_usage(),
    )
    clarify_client = _make_stub_vocab_app(clarify_response)

    res_clarify = clarify_client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(),
    )
    assert res_clarify.status_code == 200
    clarify_json = res_clarify.json()
    assert clarify_json["intent"] == "clarify"
    assert "draft" in clarify_json
    assert clarify_json["draft"] is None
    assert clarify_json["existing_matches"] == []

    suggest_response = CreatorTurnResponse[CreateVocabularyResourceRequest](
        resource_type="vocabulary",
        intent="suggest_existing",
        assistant_message="We already have a matching coffee shop set.",
        draft=None,
        existing_matches=[
            ExistingMatch(resource_id="res-cafe-a1", match_reason="Covers ordering coffee.")
        ],
        usage=_sample_usage(),
    )
    suggest_client = _make_stub_vocab_app(suggest_response)

    res_suggest = suggest_client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(),
    )
    assert res_suggest.status_code == 200
    suggest_json = res_suggest.json()
    assert suggest_json["intent"] == "suggest_existing"
    assert "draft" in suggest_json
    assert suggest_json["draft"] is None
    assert suggest_json["existing_matches"] == [
        {"resource_id": "res-cafe-a1", "match_reason": "Covers ordering coffee."}
    ]


def test_vocabulary_turn_with_registered_runner_and_fake_generate() -> None:
    llm_payload = {
        "intent": "draft_ready",
        "assistant_message": "Here is your travel vocabulary draft.",
        "draft": {
            "title": "Airport & Travel",
            "language": "es-419",
            "cefr_level": None,
            "visual_icon": "lucide:plane",
            "items": [
                {
                    "lexeme_id": None,
                    "term": "el boleto",
                    "part_of_speech": "noun",
                    "senses": [
                        {
                            "sense_id": None,
                            "context_tag": "travel",
                            "translation": "ticket",
                            "definition": "A printed or digital pass for travel.",
                            "frequency": "common",
                            "visual_icon": "lucide:ticket",
                            "seed_examples": [
                                {
                                    "target": "Necesito imprimir mi boleto de avión.",
                                    "english": "I need to print my plane ticket.",
                                }
                            ],
                        }
                    ],
                }
            ],
        },
        "existing_matches": [],
        "warnings": [],
    }

    def fake_generate(
        model: str,
        contents: str,
        config: types.GenerateContentConfig,
    ) -> GenerateResult:
        assert model
        assert "Airport travel" in contents
        assert config.temperature == 0.0
        return GenerateResult(
            text=json.dumps(llm_payload),
            model="gemini-2.5-flash",
            input_tokens=200,
            output_tokens=150,
        )

    registry = CreatorRegistry()
    register_vocabulary_creator(registry, generate_fn=fake_generate, prompts_root=PROMPTS_ROOT)
    client = TestClient(create_app(registry))

    response = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(
            messages=[{"role": "user", "content": "Airport travel"}],
        ),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["intent"] == "draft_ready"
    assert body["draft"]["language"] == "es-419"
    assert body["draft"]["visual_icon"] == "lucide:plane"
    assert "subtopics" not in body["draft"]["body"]
    assert body["usage"]["input_tokens"] == 200
    assert body["usage"]["output_tokens"] == 150


def test_unknown_resource_type_returns_404_problem_detail() -> None:
    client = TestClient(create_app())

    response = client.post(
        "/v1/resource-creators/unknown_type/turns",
        json=_valid_request_payload(),
    )

    _assert_problem_detail(response, 404, "resource_creator_not_found")


@pytest.mark.parametrize("resource_type", ["song", "recipe", "story", "lesson", "exercise_set"])
def test_reserved_unimplemented_resource_type_returns_422_problem_detail(
    resource_type: str,
) -> None:
    client = TestClient(create_app())

    response = client.post(
        f"/v1/resource-creators/{resource_type}/turns",
        json=_valid_request_payload(),
    )

    _assert_problem_detail(response, 422, "resource_creator_unimplemented")


def test_invalid_request_bodies_return_422_problem_detail() -> None:
    client = TestClient(create_app())

    # Empty messages
    res_empty = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json={"messages": []},
    )
    _assert_problem_detail(res_empty, 422, "validation_error")

    # Extra field on request
    res_extra = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(unexpected="field"),
    )
    _assert_problem_detail(res_extra, 422, "validation_error")

    # >25 existing_candidates
    too_many_candidates = [
        {
            "resource_id": f"res-{i}",
            "visibility": "global",
            "title": f"Set {i}",
            "item_count": 5,
            "sense_count": 5,
        }
        for i in range(MAX_EXISTING_CANDIDATES + 1)
    ]
    res_candidates = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(existing_candidates=too_many_candidates),
    )
    _assert_problem_detail(res_candidates, 422, "validation_error")

    # Invalid current_draft schema for vocabulary creator
    res_bad_draft = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(current_draft={"title": "Missing body"}),
    )
    _assert_problem_detail(res_bad_draft, 422, "validation_error")

    # Non-JSON body
    res_malformed = client.post(
        "/v1/resource-creators/vocabulary/turns",
        content=b"{not-valid-json",
        headers={"content-type": "application/json"},
    )
    _assert_problem_detail(res_malformed, 422, "invalid_request_body")

    # Non-object JSON body
    res_array = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=["not", "an", "object"],
    )
    _assert_problem_detail(res_array, 422, "invalid_request_body")


@pytest.mark.parametrize(
    ("error_code", "expected_status"),
    [
        ("vertex_rate_limited", 429),
        ("vertex_unavailable", 503),
        ("invalid_model_output", 502),
        ("vertex_bad_request", 400),
        ("vertex_auth_error", 502),
        ("vertex_not_found", 502),
        ("unexpected_custom_failure", 500),
    ],
)
def test_tool_failure_maps_to_problem_detail_status_and_preserves_error_code(
    error_code: str,
    expected_status: int,
) -> None:
    failure = ToolFailure(
        error_code=error_code,
        detail=f"Simulated failure for {error_code}",
        retryable=expected_status in (429, 503),
    )
    client = _make_stub_vocab_app(failure)

    response = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(),
    )

    problem = _assert_problem_detail(response, expected_status, error_code)
    assert problem.detail == f"Simulated failure for {error_code}"


def test_unhandled_runner_exception_returns_sanitized_500_problem_detail() -> None:
    registry = CreatorRegistry()

    def _exploding_runner(
        _req: CreatorTurnRequest[CreateVocabularyResourceRequest],
    ) -> CreatorTurnResponse[CreateVocabularyResourceRequest] | ToolFailure:
        raise RuntimeError("secret-internal-stack-token")

    registry.register(
        ResourceCreator[CreateVocabularyResourceRequest](
            resource_type="vocabulary",
            draft_model=CreateVocabularyResourceRequest,
            prompt_dir=PROMPTS_ROOT / "resource_creators" / "vocabulary",
            runner=_exploding_runner,
        )
    )
    client = TestClient(create_app(registry))

    response = client.post(
        "/v1/resource-creators/vocabulary/turns",
        json=_valid_request_payload(),
    )

    problem = _assert_problem_detail(response, 500, "internal_error")
    assert "secret-internal-stack-token" not in problem.detail


def test_dockerfile_and_dockerignore_security_and_runtime_conventions() -> None:
    dockerfile_text = (AGENTS_ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert ":latest" not in dockerfile_text
    assert "PROMPTS_DIR=/app/prompts" in dockerfile_text
    assert "USER 10001" in dockerfile_text or "USER appuser" in dockerfile_text
    assert "fluencylab_agents.server:app" in dockerfile_text

    dockerignore_lines = {
        line.strip()
        for line in (AGENTS_ROOT / ".dockerignore").read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    }
    for required_ignore in (".venv", "evals", "assets", "staging", ".env*", ".git*"):
        assert required_ignore in dockerignore_lines
