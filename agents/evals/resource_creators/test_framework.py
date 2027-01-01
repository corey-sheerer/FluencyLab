"""Deterministic tests for the shared resource_creators framework."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from pydantic import BaseModel, ConfigDict, ValidationError

from fluencylab_agents.errors import ToolFailure
from fluencylab_agents.resource_creators import (
    DEFAULT_LANGUAGE,
    MAX_EXISTING_CANDIDATES,
    MAX_MESSAGE_LENGTH,
    MAX_MESSAGES,
    MAX_SAMPLE_TERMS,
    RESERVED_RESOURCE_TYPES,
    CreatorMessage,
    CreatorPrompts,
    CreatorRegistry,
    CreatorTurnRequest,
    CreatorTurnResponse,
    ExistingCandidate,
    ExistingMatch,
    ResourceCreator,
    TokenUsage,
    estimate_token_cost,
    load_creator_prompts,
    resolve_prompts_root,
)


class _DummyDraft(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str


def _valid_usage() -> TokenUsage:
    return TokenUsage(
        model="gemini-2.5-flash",
        input_tokens=100,
        output_tokens=50,
        estimated_cost_usd=0.000155,
    )


def _valid_candidate(index: int = 1) -> ExistingCandidate:
    return ExistingCandidate(
        resource_id=f"res-{index}",
        visibility="global",
        title=f"Resource {index}",
        item_count=5,
        sense_count=5,
    )


def test_reserved_resource_types_match_canonical_set() -> None:
    assert RESERVED_RESOURCE_TYPES == frozenset(
        {"vocabulary", "song", "recipe", "story", "lesson", "exercise_set"}
    )


@pytest.mark.parametrize(
    ("model_cls", "valid_payload"),
    [
        (CreatorMessage, {"role": "user", "content": "Create a kitchen set"}),
        (
            ExistingCandidate,
            {
                "resource_id": "res-1",
                "visibility": "global",
                "title": "Kitchen Basics",
                "item_count": 10,
                "sense_count": 12,
            },
        ),
        (ExistingMatch, {"resource_id": "res-1", "match_reason": "Matches kitchen topic"}),
        (
            TokenUsage,
            {
                "model": "gemini-2.5-flash",
                "input_tokens": 10,
                "output_tokens": 20,
                "estimated_cost_usd": 0.000053,
            },
        ),
        (
            CreatorTurnRequest[_DummyDraft],
            {"messages": [{"role": "user", "content": "Create a kitchen set"}]},
        ),
        (
            CreatorTurnResponse[_DummyDraft],
            {
                "resource_type": "vocabulary",
                "intent": "clarify",
                "assistant_message": "Which CEFR level?",
                "usage": {
                    "model": "gemini-2.5-flash",
                    "input_tokens": 10,
                    "output_tokens": 20,
                    "estimated_cost_usd": 0.000053,
                },
            },
        ),
    ],
)
def test_extra_fields_rejected_on_all_contract_models(
    model_cls: type[BaseModel],
    valid_payload: dict[str, Any],
) -> None:
    payload_with_extra = {**valid_payload, "unexpected_field": "boom"}
    with pytest.raises(ValidationError):
        model_cls.model_validate(payload_with_extra)


def test_creator_message_trims_and_enforces_bounds() -> None:
    msg = CreatorMessage(role="user", content="  Hola mundo  ")
    assert msg.content == "Hola mundo"

    at_limit = CreatorMessage(role="assistant", content="  " + ("a" * MAX_MESSAGE_LENGTH) + "  ")
    assert len(at_limit.content) == MAX_MESSAGE_LENGTH

    with pytest.raises(ValidationError):
        CreatorMessage(role="user", content="   \t\n  ")

    with pytest.raises(ValidationError):
        CreatorMessage(role="user", content="a" * (MAX_MESSAGE_LENGTH + 1))


def test_existing_candidate_and_match_trim_and_enforce_bounds() -> None:
    cand = ExistingCandidate(
        resource_id="  res-42  ",
        visibility="personal",
        title="  Travel Verbs  ",
        item_count=0,
        sense_count=0,
        sample_terms=["viajar"] * MAX_SAMPLE_TERMS,
    )
    assert cand.resource_id == "res-42"
    assert cand.title == "Travel Verbs"

    match = ExistingMatch(resource_id="  res-42 ", match_reason="  Overlaps travel verbs  ")
    assert match.resource_id == "res-42"
    assert match.match_reason == "Overlaps travel verbs"

    with pytest.raises(ValidationError):
        ExistingCandidate(
            resource_id="res-1",
            visibility="global",
            title="Too many terms",
            item_count=1,
            sense_count=1,
            sample_terms=["t"] * (MAX_SAMPLE_TERMS + 1),
        )

    with pytest.raises(ValidationError):
        ExistingMatch(resource_id="   ", match_reason="Valid reason")


def test_creator_turn_request_bounds_and_language_validation() -> None:
    req = CreatorTurnRequest[_DummyDraft](
        messages=[CreatorMessage(role="user", content="Travel vocab")],
    )
    assert req.language == DEFAULT_LANGUAGE
    assert req.force_create is False

    # Empty messages rejected
    with pytest.raises(ValidationError):
        CreatorTurnRequest[_DummyDraft](messages=[])

    # >40 messages rejected
    with pytest.raises(ValidationError):
        CreatorTurnRequest[_DummyDraft](
            messages=[CreatorMessage(role="user", content="hi")] * (MAX_MESSAGES + 1),
        )

    # >25 existing_candidates rejected
    with pytest.raises(ValidationError):
        CreatorTurnRequest[_DummyDraft](
            messages=[CreatorMessage(role="user", content="hi")],
            existing_candidates=[_valid_candidate(i) for i in range(MAX_EXISTING_CANDIDATES + 1)],
        )

    # Invalid BCP-47 language rejected
    for bad_lang in ("", "English", "es_419", "e", "123", "es-"):
        with pytest.raises(ValidationError):
            CreatorTurnRequest[_DummyDraft](
                messages=[CreatorMessage(role="user", content="hi")],
                language=bad_lang,
            )


def test_creator_turn_response_intent_invariants() -> None:
    # Valid draft_ready
    draft_resp = CreatorTurnResponse[_DummyDraft](
        resource_type="vocabulary",
        intent="draft_ready",
        assistant_message="  Draft created!  ",
        draft=_DummyDraft(title="Kitchen"),
        usage=_valid_usage(),
    )
    assert draft_resp.assistant_message == "Draft created!"

    # draft_ready without draft -> rejected
    with pytest.raises(ValidationError, match="draft must be provided"):
        CreatorTurnResponse[_DummyDraft](
            resource_type="vocabulary",
            intent="draft_ready",
            assistant_message="Missing draft",
            draft=None,
            usage=_valid_usage(),
        )

    # draft_ready with existing_matches -> rejected
    with pytest.raises(ValidationError, match="existing_matches must be empty"):
        CreatorTurnResponse[_DummyDraft](
            resource_type="vocabulary",
            intent="draft_ready",
            assistant_message="Conflicting matches",
            draft=_DummyDraft(title="Kitchen"),
            existing_matches=[ExistingMatch(resource_id="res-1", match_reason="Overlap")],
            usage=_valid_usage(),
        )

    # Valid suggest_existing
    suggest_resp = CreatorTurnResponse[_DummyDraft](
        resource_type="vocabulary",
        intent="suggest_existing",
        assistant_message="Found an existing set.",
        existing_matches=[ExistingMatch(resource_id="res-1", match_reason="Overlap")],
        usage=_valid_usage(),
    )
    assert suggest_resp.draft is None

    # suggest_existing with 0 matches -> rejected
    with pytest.raises(ValidationError, match="at least one match"):
        CreatorTurnResponse[_DummyDraft](
            resource_type="vocabulary",
            intent="suggest_existing",
            assistant_message="No matches provided",
            existing_matches=[],
            usage=_valid_usage(),
        )

    # suggest_existing with draft -> rejected
    with pytest.raises(ValidationError, match="draft must be None"):
        CreatorTurnResponse[_DummyDraft](
            resource_type="vocabulary",
            intent="suggest_existing",
            assistant_message="Conflicting draft",
            draft=_DummyDraft(title="Kitchen"),
            existing_matches=[ExistingMatch(resource_id="res-1", match_reason="Overlap")],
            usage=_valid_usage(),
        )

    # Valid clarify
    clarify_resp = CreatorTurnResponse[_DummyDraft](
        resource_type="vocabulary",
        intent="clarify",
        assistant_message="What dialect do you prefer?",
        usage=_valid_usage(),
    )
    assert clarify_resp.draft is None

    # clarify with draft -> rejected
    with pytest.raises(ValidationError, match="draft must be None"):
        CreatorTurnResponse[_DummyDraft](
            resource_type="vocabulary",
            intent="clarify",
            assistant_message="Should not include draft",
            draft=_DummyDraft(title="Kitchen"),
            usage=_valid_usage(),
        )


def _write_prompt_pair(
    base_dir: Path,
    *,
    system: str | None = "System prompt.",
    guidelines: str | None = "Guidelines prompt.",
) -> Path:
    base_dir.mkdir(parents=True, exist_ok=True)
    if system is not None:
        (base_dir / "system.md").write_text(system, encoding="utf-8")
    if guidelines is not None:
        (base_dir / "guidelines.md").write_text(guidelines, encoding="utf-8")
    return base_dir


def test_prompts_load_from_explicit_root_and_env_var(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    explicit_root = tmp_path / "explicit_prompts"
    _write_prompt_pair(
        explicit_root / "resource_creators" / "vocabulary",
        system="  Explicit system  \n",
        guidelines="\n  Explicit guidelines  ",
    )

    loaded_explicit = load_creator_prompts("vocabulary", prompts_root=explicit_root)
    assert loaded_explicit == CreatorPrompts(
        system="Explicit system",
        guidelines="Explicit guidelines",
    )
    assert loaded_explicit.combined() == "Explicit system\n\nExplicit guidelines"

    env_root = tmp_path / "env_prompts"
    _write_prompt_pair(
        env_root / "resource_creators" / "song",
        system="Env system",
        guidelines="Env guidelines",
    )
    monkeypatch.setenv("PROMPTS_DIR", str(env_root))
    assert resolve_prompts_root() == env_root
    loaded_env = load_creator_prompts("song")
    assert loaded_env.system == "Env system"
    assert loaded_env.guidelines == "Env guidelines"

    # Explicit root overrides PROMPTS_DIR
    assert resolve_prompts_root(explicit_root) == explicit_root


@pytest.mark.parametrize(
    "bad_resource_type",
    ["../foo", "a/b", "", "Vocabulary", "vocab-1", "123vocab", "vocabulary\n"],
)
def test_prompts_reject_invalid_or_traversal_resource_type(
    bad_resource_type: str,
    tmp_path: Path,
) -> None:
    with pytest.raises(ValueError, match="Invalid resource_type segment"):
        load_creator_prompts(bad_resource_type, prompts_root=tmp_path)


def test_prompts_raise_file_not_found_when_missing(tmp_path: Path) -> None:
    missing_sys_dir = _write_prompt_pair(
        tmp_path / "resource_creators" / "recipe",
        system=None,
        guidelines="Guidelines only",
    )
    with pytest.raises(FileNotFoundError):
        load_creator_prompts("recipe", prompt_dir=missing_sys_dir)

    missing_guide_dir = _write_prompt_pair(
        tmp_path / "resource_creators" / "story",
        system="System only",
        guidelines=None,
    )
    with pytest.raises(FileNotFoundError):
        load_creator_prompts("story", prompt_dir=missing_guide_dir)


def test_prompts_raise_value_error_when_empty_or_whitespace(tmp_path: Path) -> None:
    empty_sys = _write_prompt_pair(
        tmp_path / "resource_creators" / "lesson",
        system="   \n\t  ",
        guidelines="Valid guidelines",
    )
    with pytest.raises(ValueError, match="must not be empty"):
        load_creator_prompts("lesson", prompt_dir=empty_sys)

    empty_guide = _write_prompt_pair(
        tmp_path / "resource_creators" / "exercise_set",
        system="Valid system",
        guidelines="",
    )
    with pytest.raises(ValueError, match="must not be empty"):
        load_creator_prompts("exercise_set", prompt_dir=empty_guide)


def test_costs_calculate_known_and_unknown_models() -> None:
    flash_usage = estimate_token_cost(
        "gemini-2.5-flash", input_tokens=1_000_000, output_tokens=500_000
    )
    assert flash_usage == TokenUsage(
        model="gemini-2.5-flash",
        input_tokens=1_000_000,
        output_tokens=500_000,
        estimated_cost_usd=1.55,
    )

    pro_usage = estimate_token_cost("gemini-2.5-pro", input_tokens=2_000, output_tokens=1_000)
    # 2000 * 1.25 / 1e6 + 1000 * 10.00 / 1e6 = 0.0025 + 0.01 = 0.0125
    assert pro_usage.estimated_cost_usd == pytest.approx(0.0125)

    custom_usage = estimate_token_cost(
        "projects/123/endpoints/custom", input_tokens=500, output_tokens=250
    )
    assert custom_usage == TokenUsage(
        model="projects/123/endpoints/custom",
        input_tokens=500,
        output_tokens=250,
        estimated_cost_usd=0.0,
    )

    with pytest.raises(ValueError, match="non-negative"):
        estimate_token_cost("gemini-2.5-flash", input_tokens=-1, output_tokens=0)

    with pytest.raises(ValueError, match="non-negative"):
        estimate_token_cost("gemini-2.5-flash", input_tokens=0, output_tokens=-5)


def test_creator_registry_register_fetch_list_and_duplicate_guard(tmp_path: Path) -> None:
    registry = CreatorRegistry()

    def _dummy_runner(
        request: CreatorTurnRequest[_DummyDraft],
    ) -> CreatorTurnResponse[_DummyDraft] | ToolFailure:
        return CreatorTurnResponse[_DummyDraft](
            resource_type="vocabulary",
            intent="clarify",
            assistant_message=f"Echo: {request.messages[0].content}",
            usage=_valid_usage(),
        )

    vocab_creator = ResourceCreator(
        resource_type="vocabulary",
        draft_model=_DummyDraft,
        prompt_dir=tmp_path / "vocabulary",
        runner=_dummy_runner,
    )
    song_creator = ResourceCreator(
        resource_type="song",
        draft_model=_DummyDraft,
        prompt_dir=tmp_path / "song",
        runner=_dummy_runner,
    )

    registry.register(vocab_creator)
    registry.register(song_creator)

    assert registry.get("vocabulary") is vocab_creator
    assert registry.get("song") is song_creator
    assert registry.get("recipe") is None
    assert registry.registered_types() == ("song", "vocabulary")

    with pytest.raises(ValueError, match="already registered"):
        registry.register(vocab_creator)
