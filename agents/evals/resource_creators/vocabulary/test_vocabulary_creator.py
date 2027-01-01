"""Deterministic, zero-network eval suite for the Vocabulary Creator Agent."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from google.genai import errors as genai_errors
from google.genai import types

from fluencylab_agents.client import GenerateResult, generate_content_with_retry
from fluencylab_agents.errors import ToolFailure
from fluencylab_agents.resource_creators import (
    CreatorMessage,
    CreatorRegistry,
    CreatorTurnRequest,
    CreatorTurnResponse,
    ExistingCandidate,
    ExistingMatch,
    TokenUsage,
    load_creator_prompts,
)
from fluencylab_agents.resource_creators.vocabulary import (
    MAX_VOCAB_ITEMS,
    CreateVocabularyResourceRequest,
    VocabularyTurnLLMOutput,
    register_vocabulary_creator,
    run_vocabulary_turn,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures"
PROMPTS_ROOT = Path(__file__).resolve().parents[3] / "prompts"


def _load_fixture_text(filename: str) -> str:
    return (FIXTURES_DIR / filename).read_text(encoding="utf-8")


def _load_fixture_json(filename: str) -> dict[str, Any]:
    return json.loads(_load_fixture_text(filename))  # type: ignore[no-any-return]


def _make_request(
    content: str = "Ordering coffee and pastries in Spanish",
    *,
    language: str = "es-419",
    cefr_level: Any = "A1",
    existing_candidates: list[ExistingCandidate] | None = None,
    force_create: bool = False,
    current_draft: CreateVocabularyResourceRequest | None = None,
) -> CreatorTurnRequest[CreateVocabularyResourceRequest]:
    return CreatorTurnRequest[CreateVocabularyResourceRequest](
        messages=[CreatorMessage(role="user", content=content)],
        language=language,
        cefr_level=cefr_level,
        existing_candidates=existing_candidates or [],
        force_create=force_create,
        current_draft=current_draft,
    )


def _cafe_candidate() -> ExistingCandidate:
    return ExistingCandidate(
        resource_id="res-cafe-a1",
        visibility="global",
        title="Café Basics in Spanish",
        cefr_level="A1",
        visual_icon="lucide:coffee",
        item_count=15,
        sense_count=16,
        sample_terms=["el café", "pedir", "la cuenta"],
    )


def _build_numbered_items(count: int) -> list[dict[str, Any]]:
    return [
        {
            "lexeme_id": None,
            "term": f"palabra_{i}",
            "part_of_speech": "noun",
            "senses": [
                {
                    "sense_id": None,
                    "context_tag": "general",
                    "translation": f"word {i}",
                    "definition": f"Definition for test vocabulary item {i}.",
                    "frequency": "standard",
                    "visual_icon": "lucide:book-open",
                    "seed_examples": [
                        {
                            "target": f"Ejemplo número {i} en español.",
                            "english": f"Example number {i} in English.",
                        }
                    ],
                }
            ],
        }
        for i in range(1, count + 1)
    ]


def _build_draft_output_json(
    item_count: int,
    *,
    warnings: list[str] | None = None,
    title: str = "Generated Test Set",
    visual_icon: str | None = "lucide:library",
    context_tag: str = "general",
) -> str:
    items = _build_numbered_items(item_count)
    if items:
        items[0]["senses"][0]["context_tag"] = context_tag
    payload = {
        "intent": "draft_ready",
        "assistant_message": f"Created a {item_count}-word vocabulary set.",
        "draft": {
            "title": title,
            "language": "es-419",
            "cefr_level": "A1",
            "visual_icon": visual_icon,
            "items": items,
        },
        "existing_matches": [],
        "warnings": warnings if warnings is not None else [],
    }
    return json.dumps(payload, ensure_ascii=False)


class _RecordingGenerateFn:
    def __init__(self, response_text: str, *, model: str = "gemini-2.5-flash") -> None:
        self.response_text = response_text
        self.model = model
        self.calls: list[dict[str, Any]] = []

    def __call__(
        self,
        model: str,
        contents: str,
        config: types.GenerateContentConfig,
    ) -> GenerateResult:
        self.calls.append({"model": model, "contents": contents, "config": config})
        return GenerateResult(
            text=self.response_text,
            model=self.model,
            input_tokens=1200,
            output_tokens=600,
        )


@dataclass
class _FakeResponse:
    text: str | None
    usage_metadata: object | None = None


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


class _FakeVertexClient:
    def __init__(self, outcomes: list[object]) -> None:
        self._models = _FakeModels(outcomes)

    @property
    def models(self) -> _FakeModels:
        return self._models


def _make_api_error(status_code: int, message: str = "error") -> genai_errors.APIError:
    return genai_errors.APIError(
        status_code,
        {"error": {"code": status_code, "message": message, "status": "ERR"}},
        response=None,
    )


# ---------------------------------------------------------------------------
# 1. Vague/overbroad idea (clarify) + disk prompt & config checks
# ---------------------------------------------------------------------------


def test_clarify_vague_idea_uses_disk_prompts_and_deterministic_config() -> None:
    recorder = _RecordingGenerateFn(_load_fixture_text("clarify_vague_idea.json"))
    request = _make_request("Spanish", cefr_level=None)

    result = run_vocabulary_turn(
        request,
        generate_fn=recorder,
        prompts_root=PROMPTS_ROOT,
        model="gemini-2.5-flash",
    )

    assert isinstance(result, CreatorTurnResponse)
    assert result.resource_type == "vocabulary"
    assert result.intent == "clarify"
    assert result.draft is None
    assert result.existing_matches == []
    assert result.assistant_message.strip() != ""

    assert len(recorder.calls) == 1
    config = recorder.calls[0]["config"]
    expected_prompts = load_creator_prompts("vocabulary", prompts_root=PROMPTS_ROOT)
    assert config.system_instruction == expected_prompts.combined()
    assert "Vocabulary Creator Agent" in config.system_instruction
    assert "Iconify" in config.system_instruction
    assert config.temperature == 0.0
    assert config.candidate_count == 1
    assert config.response_mime_type == "application/json"
    assert config.response_schema is VocabularyTurnLLMOutput


# ---------------------------------------------------------------------------
# 2. Duplicate candidate suggestion (suggest_existing) + deduplication
# ---------------------------------------------------------------------------


def test_suggest_existing_returns_grounded_matches_and_deduplicates_ids() -> None:
    candidate = _cafe_candidate()
    request = _make_request(
        "Ordering coffee in Spanish",
        existing_candidates=[candidate],
        force_create=False,
    )

    result = run_vocabulary_turn(
        request,
        generate_fn=_RecordingGenerateFn(_load_fixture_text("suggest_existing_match.json")),
        prompts_root=PROMPTS_ROOT,
    )

    assert isinstance(result, CreatorTurnResponse)
    assert result.intent == "suggest_existing"
    assert result.draft is None
    assert result.existing_matches == [
        ExistingMatch(
            resource_id="res-cafe-a1",
            match_reason=(
                "Matches your goal of ordering coffee, pastries, and paying the bill "
                "at an A1 level."
            ),
        )
    ]

    # Duplicate resource_id entries returned by the model are deduplicated deterministically.
    duplicated_payload = _load_fixture_json("suggest_existing_match.json")
    duplicated_payload["existing_matches"].append(
        {
            "resource_id": "  res-cafe-a1  ",
            "match_reason": "Duplicate suggestion should be dropped.",
        }
    )
    dedup_result = run_vocabulary_turn(
        request,
        generate_fn=_RecordingGenerateFn(json.dumps(duplicated_payload)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(dedup_result, CreatorTurnResponse)
    assert len(dedup_result.existing_matches) == 1
    assert dedup_result.existing_matches[0].resource_id == "res-cafe-a1"


# ---------------------------------------------------------------------------
# 3. force_create=True override & current_draft suggest_existing guards
# ---------------------------------------------------------------------------


def test_force_create_override_allows_draft_and_rejects_suggest_existing() -> None:
    candidate = _cafe_candidate()
    force_request = _make_request(
        "Ordering coffee in Spanish",
        existing_candidates=[candidate],
        force_create=True,
    )

    draft_result = run_vocabulary_turn(
        force_request,
        generate_fn=_RecordingGenerateFn(_load_fixture_text("draft_initial_cafe.json")),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(draft_result, CreatorTurnResponse)
    assert draft_result.intent == "draft_ready"
    assert draft_result.draft is not None

    rejected_force = run_vocabulary_turn(
        force_request,
        generate_fn=_RecordingGenerateFn(_load_fixture_text("suggest_existing_match.json")),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(rejected_force, ToolFailure)
    assert rejected_force.error_code == "invalid_model_output"
    assert rejected_force.retryable is False

    # suggest_existing is also rejected when refining an existing current_draft.
    assert draft_result.draft is not None
    refining_request = _make_request(
        "Change level to A2",
        existing_candidates=[candidate],
        force_create=False,
        current_draft=draft_result.draft,
    )
    rejected_refine = run_vocabulary_turn(
        refining_request,
        generate_fn=_RecordingGenerateFn(_load_fixture_text("suggest_existing_match.json")),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(rejected_refine, ToolFailure)
    assert rejected_refine.error_code == "invalid_model_output"
    assert rejected_refine.retryable is False


# ---------------------------------------------------------------------------
# 4. Anti-hallucination candidate ID grounding
# ---------------------------------------------------------------------------


def test_unknown_candidate_id_in_existing_matches_is_rejected() -> None:
    request = _make_request(
        "Ordering coffee in Spanish",
        existing_candidates=[_cafe_candidate()],
        force_create=False,
    )
    hallucinated_payload = _load_fixture_json("suggest_existing_match.json")
    hallucinated_payload["existing_matches"].append(
        {
            "resource_id": "res-invented-999",
            "match_reason": "Fabricated candidate ID.",
        }
    )

    result = run_vocabulary_turn(
        request,
        generate_fn=_RecordingGenerateFn(json.dumps(hallucinated_payload)),
        prompts_root=PROMPTS_ROOT,
    )

    assert isinstance(result, ToolFailure)
    assert result.error_code == "invalid_model_output"
    assert result.retryable is False
    assert "res-invented-999" in result.detail


# ---------------------------------------------------------------------------
# 5. Canonical CreateVocabularyResourceRequest wire contract
# ---------------------------------------------------------------------------


def test_canonical_draft_and_to_wire_dict_contract() -> None:
    result = run_vocabulary_turn(
        _make_request("Ordering coffee and pastries in Spanish"),
        generate_fn=_RecordingGenerateFn(_load_fixture_text("draft_initial_cafe.json")),
        prompts_root=PROMPTS_ROOT,
    )

    assert isinstance(result, CreatorTurnResponse)
    assert result.intent == "draft_ready"
    assert result.existing_matches == []
    assert result.warnings == []

    # TokenUsage is populated with positive cost
    assert isinstance(result.usage, TokenUsage)
    assert result.usage.model == "gemini-2.5-flash"
    assert result.usage.input_tokens == 1200
    assert result.usage.output_tokens == 600
    assert result.usage.estimated_cost_usd > 0.0

    draft = result.draft
    assert isinstance(draft, CreateVocabularyResourceRequest)
    assert draft.resource_type == "vocabulary"
    assert draft.language == "es-419"
    assert draft.cefr_level == "A1"
    assert draft.visual_icon == "lucide:coffee"
    assert len(draft.body.items) == 12

    cafe_item = draft.body.items[0]
    assert cafe_item.term == "el café"
    assert cafe_item.part_of_speech == "noun"
    assert len(cafe_item.senses) == 2
    assert cafe_item.senses[0].context_tag == "cafe_ordering"
    assert cafe_item.senses[0].frequency == "common"
    assert cafe_item.senses[0].visual_icon == "lucide:coffee"
    assert len(cafe_item.senses[0].seed_examples) == 1

    wire = draft.to_wire_dict()
    assert wire["resource_type"] == "vocabulary"
    assert wire["language"] == "es-419"
    assert wire["visual_icon"] == "lucide:coffee"
    assert "subtopics" not in wire["body"]
    assert "lexeme_id" not in wire["body"]["items"][0]
    assert "sense_id" not in wire["body"]["items"][0]["senses"][0]

    # When cefr_level/language/visual_icon are null from the model, language & visual_icon
    # still default to non-null wire fields while null cefr_level is omitted.
    small_result = run_vocabulary_turn(
        _make_request("5 quick Spanish greetings", cefr_level=None),
        generate_fn=_RecordingGenerateFn(_load_fixture_text("draft_small_set.json")),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(small_result, CreatorTurnResponse)
    assert small_result.draft is not None
    small_wire = small_result.draft.to_wire_dict()
    assert small_wire["language"] == "es-419"
    assert small_wire["visual_icon"] == "lucide:library"
    assert "cefr_level" not in small_wire


# ---------------------------------------------------------------------------
# 6. Iterative refinement with current_draft
# ---------------------------------------------------------------------------


def test_iterative_refinement_serializes_current_draft_and_preserves_ids() -> None:
    initial_payload = _load_fixture_json("draft_initial_cafe.json")["draft"]
    sense_counter = 1
    for item_idx, item in enumerate(initial_payload["items"], start=1):
        item["lexeme_id"] = f"LEX-{item_idx:016X}"
        for sense in item["senses"]:
            sense["sense_id"] = f"SENSE-{sense_counter:016X}"
            sense_counter += 1

    current_draft = CreateVocabularyResourceRequest.model_validate(
        {
            "resource_type": "vocabulary",
            "title": initial_payload["title"],
            "language": initial_payload["language"],
            "cefr_level": initial_payload["cefr_level"],
            "visual_icon": initial_payload["visual_icon"],
            "body": {"items": initial_payload["items"]},
        }
    )

    recorder = _RecordingGenerateFn(_load_fixture_text("draft_refined_cafe.json"))
    request = _make_request(
        "Update to A2, remove despacio, refine la cuenta, and add el recibo and descafeinado",
        cefr_level="A2",
        current_draft=current_draft,
    )

    result = run_vocabulary_turn(
        request,
        generate_fn=recorder,
        prompts_root=PROMPTS_ROOT,
    )

    # Confirm current_draft was serialized in the prompt payload sent to Vertex AI
    sent_payload = json.loads(recorder.calls[0]["contents"])
    assert sent_payload["current_draft"] == current_draft.to_wire_dict()

    assert isinstance(result, CreatorTurnResponse)
    assert result.intent == "draft_ready"
    refined = result.draft
    assert refined is not None
    assert refined.cefr_level == "A2"

    by_term = {item.term: item for item in refined.body.items}
    assert "despacio" not in by_term
    assert by_term["el café"].lexeme_id == "LEX-0000000000000001"
    assert [s.sense_id for s in by_term["el café"].senses] == [
        "SENSE-0000000000000001",
        "SENSE-0000000000000002",
    ]
    assert by_term["la cuenta"].lexeme_id == "LEX-0000000000000003"
    assert by_term["la cuenta"].senses[0].sense_id == "SENSE-0000000000000004"
    assert "separado" in by_term["la cuenta"].senses[0].seed_examples[0].target
    assert by_term["el recibo"].lexeme_id is None
    assert by_term["el recibo"].senses[0].sense_id is None
    assert by_term["descafeinado"].lexeme_id is None
    assert by_term["descafeinado"].senses[0].sense_id is None


# ---------------------------------------------------------------------------
# 7. Soft word-count warnings (<10 and 51–80 words)
# ---------------------------------------------------------------------------


def test_soft_warnings_for_under_10_and_over_50_sets() -> None:
    # 5-item draft emits deterministic <10 warning without mutating items
    small_resp = run_vocabulary_turn(
        _make_request("Give me 5 quick greetings"),
        generate_fn=_RecordingGenerateFn(_load_fixture_text("draft_small_set.json")),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(small_resp, CreatorTurnResponse)
    assert small_resp.draft is not None
    assert len(small_resp.draft.body.items) == 5
    assert len(small_resp.warnings) == 1
    assert "5 words" in small_resp.warnings[0]
    assert "10–50" in small_resp.warnings[0]

    # 55-item draft emits deterministic 51–80 warning without mutating items
    large_resp = run_vocabulary_turn(
        _make_request("Give me 55 words"),
        generate_fn=_RecordingGenerateFn(_build_draft_output_json(55)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(large_resp, CreatorTurnResponse)
    assert large_resp.draft is not None
    assert len(large_resp.draft.body.items) == 55
    assert len(large_resp.warnings) == 1
    assert "55 words" in large_resp.warnings[0]
    assert "10–50" in large_resp.warnings[0]

    # 20-item draft emits NO automatic size warning
    ideal_resp = run_vocabulary_turn(
        _make_request("Give me 20 words"),
        generate_fn=_RecordingGenerateFn(_build_draft_output_json(20)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(ideal_resp, CreatorTurnResponse)
    assert ideal_resp.draft is not None
    assert len(ideal_resp.draft.body.items) == 20
    assert ideal_resp.warnings == []


def test_non_size_warnings_do_not_suppress_size_warning_and_no_duplicates() -> None:
    non_size_warnings = [
        "100% Latin American Spanish",
        "small talk phrasing",
        "Recommended dialect: es-419",
    ]

    # Small set (<10) with non-size warnings still gets the deterministic size warning
    small_payload = _load_fixture_json("draft_small_set.json")
    small_payload["warnings"] = list(non_size_warnings)
    small_resp = run_vocabulary_turn(
        _make_request("5 greetings"),
        generate_fn=_RecordingGenerateFn(json.dumps(small_payload)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(small_resp, CreatorTurnResponse)
    assert len(small_resp.warnings) == 4
    assert small_resp.warnings[:3] == non_size_warnings
    assert "5 words" in small_resp.warnings[3]

    # Large set (55) with non-size warnings still gets the deterministic size warning
    large_resp = run_vocabulary_turn(
        _make_request("55 words"),
        generate_fn=_RecordingGenerateFn(_build_draft_output_json(55, warnings=non_size_warnings)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(large_resp, CreatorTurnResponse)
    assert len(large_resp.warnings) == 4
    assert large_resp.warnings[:3] == non_size_warnings
    assert "55 words" in large_resp.warnings[3]

    # Genuine size warning from model is NOT duplicated
    small_with_model_warning = _load_fixture_json("draft_small_set.json")
    small_with_model_warning["warnings"] = ["This small set has fewer than 10 words."]
    dedup_small = run_vocabulary_turn(
        _make_request("5 greetings"),
        generate_fn=_RecordingGenerateFn(json.dumps(small_with_model_warning)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(dedup_small, CreatorTurnResponse)
    assert dedup_small.warnings == ["This small set has fewer than 10 words."]

    large_with_model_warning = run_vocabulary_turn(
        _make_request("55 words"),
        generate_fn=_RecordingGenerateFn(
            _build_draft_output_json(
                55,
                warnings=["This large set has over 50 words; consider splitting."],
            )
        ),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(large_with_model_warning, CreatorTurnResponse)
    assert large_with_model_warning.warnings == [
        "This large set has over 50 words; consider splitting."
    ]


# ---------------------------------------------------------------------------
# 8. 80-word hard cap & 0-item rejection
# ---------------------------------------------------------------------------


def test_hard_cap_80_items_boundary_and_zero_items_rejection() -> None:
    # Exactly 80 items succeeds with >50 soft warning
    resp_80 = run_vocabulary_turn(
        _make_request("Create 80 words"),
        generate_fn=_RecordingGenerateFn(_build_draft_output_json(MAX_VOCAB_ITEMS)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_80, CreatorTurnResponse)
    assert resp_80.intent == "draft_ready"
    assert resp_80.draft is not None
    assert len(resp_80.draft.body.items) == 80
    assert len(resp_80.warnings) == 1
    assert "80 words" in resp_80.warnings[0]

    # 81 items is REJECTED (no silent truncation)
    resp_81 = run_vocabulary_turn(
        _make_request("Create 81 words"),
        generate_fn=_RecordingGenerateFn(_build_draft_output_json(MAX_VOCAB_ITEMS + 1)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_81, ToolFailure)
    assert resp_81.error_code == "invalid_model_output"
    assert resp_81.retryable is False

    # 0 items is REJECTED
    resp_0 = run_vocabulary_turn(
        _make_request("Create 0 words"),
        generate_fn=_RecordingGenerateFn(_build_draft_output_json(0)),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_0, ToolFailure)
    assert resp_0.error_code == "invalid_model_output"
    assert resp_0.retryable is False


# ---------------------------------------------------------------------------
# 9. Malformed LLM output rejection
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "raw_json",
    [
        _load_fixture_text("malformed_extra_field.json"),
        _load_fixture_text("malformed_bad_icon.json"),
        _build_draft_output_json(1, visual_icon="game-icons:sword"),
        _load_fixture_text("malformed_bad_context_tag.json"),
        '{"intent": "clarify", "assistant_message": "truncated',
    ],
)
def test_malformed_llm_output_returns_invalid_model_output(raw_json: str) -> None:
    result = run_vocabulary_turn(
        _make_request("Café vocabulary"),
        generate_fn=_RecordingGenerateFn(raw_json),
        prompts_root=PROMPTS_ROOT,
    )

    assert isinstance(result, ToolFailure)
    assert result.error_code == "invalid_model_output"
    assert result.retryable is False


# ---------------------------------------------------------------------------
# 10. End-to-end runner + generate_content_with_retry transport tests
# ---------------------------------------------------------------------------


def test_runner_retries_429_and_503_then_succeeds() -> None:
    usage = SimpleNamespace(prompt_token_count=900, candidates_token_count=450)

    # 429 -> valid draft_initial_cafe.json
    sleeps_429: list[float] = []
    client_429 = _FakeVertexClient(
        [
            _make_api_error(429, "rate limited"),
            _FakeResponse(text=_load_fixture_text("draft_initial_cafe.json"), usage_metadata=usage),
        ]
    )
    resp_429 = run_vocabulary_turn(
        _make_request("Café vocabulary"),
        generate_fn=lambda m, c, cfg: generate_content_with_retry(
            client_429,
            m,
            c,
            cfg,
            retry_delays=(0.1, 0.2, 0.4),
            sleep_fn=sleeps_429.append,
            jitter_fn=lambda _: 0.0,
        ),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_429, CreatorTurnResponse)
    assert resp_429.intent == "draft_ready"
    assert len(client_429.models.calls) == 2
    assert sleeps_429 == [0.1]

    # 503 -> valid clarify_vague_idea.json
    sleeps_503: list[float] = []
    client_503 = _FakeVertexClient(
        [
            _make_api_error(503, "temporarily unavailable"),
            _FakeResponse(text=_load_fixture_text("clarify_vague_idea.json"), usage_metadata=usage),
        ]
    )
    resp_503 = run_vocabulary_turn(
        _make_request("Spanish"),
        generate_fn=lambda m, c, cfg: generate_content_with_retry(
            client_503,
            m,
            c,
            cfg,
            retry_delays=(0.1, 0.2, 0.4),
            sleep_fn=sleeps_503.append,
            jitter_fn=lambda _: 0.0,
        ),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_503, CreatorTurnResponse)
    assert resp_503.intent == "clarify"
    assert len(client_503.models.calls) == 2
    assert sleeps_503 == [0.1]


def test_runner_fails_immediately_on_400_and_returns_tool_failure_on_429_exhaustion() -> None:
    sleeps_400: list[float] = []
    client_400 = _FakeVertexClient([_make_api_error(400, "invalid schema")])
    resp_400 = run_vocabulary_turn(
        _make_request("Café vocabulary"),
        generate_fn=lambda m, c, cfg: generate_content_with_retry(
            client_400,
            m,
            c,
            cfg,
            retry_delays=(0.1, 0.2, 0.4),
            sleep_fn=sleeps_400.append,
            jitter_fn=lambda _: 0.0,
        ),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_400, ToolFailure)
    assert resp_400.error_code == "vertex_bad_request"
    assert resp_400.retryable is False
    assert len(client_400.models.calls) == 1
    assert sleeps_400 == []

    sleeps_429: list[float] = []
    client_429_exhausted = _FakeVertexClient([_make_api_error(429, "quota") for _ in range(4)])
    resp_429_exhausted = run_vocabulary_turn(
        _make_request("Café vocabulary"),
        generate_fn=lambda m, c, cfg: generate_content_with_retry(
            client_429_exhausted,
            m,
            c,
            cfg,
            retry_delays=(0.1, 0.2, 0.4),
            sleep_fn=sleeps_429.append,
            jitter_fn=lambda _: 0.0,
        ),
        prompts_root=PROMPTS_ROOT,
    )
    assert isinstance(resp_429_exhausted, ToolFailure)
    assert resp_429_exhausted.error_code == "vertex_rate_limited"
    assert resp_429_exhausted.retryable is True
    assert len(client_429_exhausted.models.calls) == 4
    assert sleeps_429 == [0.1, 0.2, 0.4]


# ---------------------------------------------------------------------------
# 11. register_vocabulary_creator integration
# ---------------------------------------------------------------------------


def test_register_vocabulary_creator_registers_and_dispatches() -> None:
    registry = CreatorRegistry()
    registered = register_vocabulary_creator(
        registry,
        generate_fn=_RecordingGenerateFn(_load_fixture_text("draft_initial_cafe.json")),
        prompts_root=PROMPTS_ROOT,
        model="gemini-2.5-flash",
    )

    assert registry.registered_types() == ("vocabulary",)
    creator = registry.get("vocabulary")
    assert creator is registered
    assert creator is not None
    assert creator.resource_type == "vocabulary"
    assert creator.draft_model is CreateVocabularyResourceRequest
    assert creator.prompt_dir == PROMPTS_ROOT / "resource_creators" / "vocabulary"

    assert registry.get("song") is None
    assert registry.get("unknown_type") is None

    dispatched = creator.runner(_make_request("Café vocabulary"))
    assert isinstance(dispatched, CreatorTurnResponse)
    assert dispatched.intent == "draft_ready"
    assert dispatched.draft is not None
    assert creator.normalizer is not None
    revalidated = creator.normalizer(dispatched.draft.to_wire_dict())
    assert isinstance(revalidated, CreateVocabularyResourceRequest)
    assert len(revalidated.body.items) == 12
