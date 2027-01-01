"""Deterministic normalization and invariant enforcement for vocabulary creator turns."""

from __future__ import annotations

import re
from typing import Any

from pydantic import ValidationError

from fluencylab_agents.errors import ToolFailure
from fluencylab_agents.resource_creators.contracts import (
    CreatorTurnRequest,
    CreatorTurnResponse,
    ExistingMatch,
    TokenUsage,
)
from fluencylab_agents.resource_creators.vocabulary.models import (
    DEFAULT_RESOURCE_VISUAL_ICON,
    DEFAULT_SENSE_VISUAL_ICON,
    MAX_VOCAB_ITEMS,
    SOFT_MAX_ITEMS,
    SOFT_MIN_ITEMS,
    CreateVocabularyResourceRequest,
    LLMVocabularyDraft,
    VocabularyTurnLLMOutput,
)


def _invalid_output(detail: str) -> ToolFailure:
    return ToolFailure(
        error_code="invalid_model_output",
        detail=detail,
        retryable=False,
    )


def _clean_optional_str(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def _clean_warnings(raw_warnings: list[str]) -> list[str]:
    cleaned: list[str] = []
    for warning in raw_warnings:
        stripped = warning.strip()
        if stripped:
            cleaned.append(stripped)
    return cleaned


_SIZE_CONTEXT_UNDER_RE = re.compile(r"\b(?:word|words|item|items|set|sets|range|size|minimum)\b")
_UNDER_MIN_CUE_RE = re.compile(
    r"\b(?:fewer than 10|under 10|below 10|less than 10|at least 10|"
    r"10\s*[–-]\s*50|10\b|small(?:er)?\s+(?:set|list|deck)|"
    r"short(?:er)?\s+(?:set|list|deck)|minimum)\b"
)
_SIZE_CONTEXT_OVER_RE = re.compile(r"\b(?:word|words|item|items|set|sets|range|size|cap|limit)\b")
_OVER_MAX_CUE_RE = re.compile(
    r"\b(?:over 50|above 50|more than 50|"
    r"exceed\w*\s+(?:the\s+)?(?:recommended\s+)?(?:50|10\s*[–-]\s*50|range)|"
    r"10\s*[–-]\s*50|50\b|large(?:r)?\s+(?:set|list|deck)|"
    r"split(?:ting)?\s+(?:(?:into|this|the)\s+)?(?:(?:two|multiple|smaller)\s+)?"
    r"(?:set|sets|deck|decks|list|lists))\b"
)


def _has_size_warning(warnings: list[str], *, under_min: bool) -> bool:
    for warning in warnings:
        lowered = warning.lower()
        if under_min:
            if _SIZE_CONTEXT_UNDER_RE.search(lowered) and _UNDER_MIN_CUE_RE.search(lowered):
                return True
        else:
            if _SIZE_CONTEXT_OVER_RE.search(lowered) and _OVER_MAX_CUE_RE.search(lowered):
                return True
    return False


def _build_canonical_draft(
    raw_draft: LLMVocabularyDraft,
    request: CreatorTurnRequest[CreateVocabularyResourceRequest],
) -> CreateVocabularyResourceRequest:
    language = _clean_optional_str(raw_draft.language) or request.language
    cefr_level = _clean_optional_str(raw_draft.cefr_level)
    if cefr_level is None:
        cefr_level = request.cefr_level
    visual_icon = _clean_optional_str(raw_draft.visual_icon) or DEFAULT_RESOURCE_VISUAL_ICON

    items_payload: list[dict[str, Any]] = []
    for raw_item in raw_draft.items:
        senses_payload: list[dict[str, Any]] = []
        for raw_sense in raw_item.senses:
            senses_payload.append(
                {
                    "sense_id": _clean_optional_str(raw_sense.sense_id),
                    "context_tag": _clean_optional_str(raw_sense.context_tag) or "general",
                    "translation": raw_sense.translation,
                    "definition": raw_sense.definition,
                    "frequency": _clean_optional_str(raw_sense.frequency) or "standard",
                    "visual_icon": (
                        _clean_optional_str(raw_sense.visual_icon) or DEFAULT_SENSE_VISUAL_ICON
                    ),
                    "seed_examples": [
                        {"target": ex.target, "english": ex.english}
                        for ex in raw_sense.seed_examples
                    ],
                }
            )

        items_payload.append(
            {
                "lexeme_id": _clean_optional_str(raw_item.lexeme_id),
                "term": raw_item.term,
                "part_of_speech": raw_item.part_of_speech.strip(),
                "senses": senses_payload,
            }
        )

    return CreateVocabularyResourceRequest.model_validate(
        {
            "resource_type": "vocabulary",
            "title": raw_draft.title,
            "language": language,
            "cefr_level": cefr_level,
            "visual_icon": visual_icon,
            "body": {
                "items": items_payload,
            },
        }
    )


def normalize_vocabulary_turn(
    raw_output: VocabularyTurnLLMOutput,
    request: CreatorTurnRequest[CreateVocabularyResourceRequest],
    usage: TokenUsage,
) -> CreatorTurnResponse[CreateVocabularyResourceRequest] | ToolFailure:
    """Deterministically validate and normalize model output into CreatorTurnResponse."""
    warnings = _clean_warnings(raw_output.warnings)

    if raw_output.intent == "suggest_existing":
        if request.force_create:
            return _invalid_output("Model returned 'suggest_existing' when force_create is True.")
        if request.current_draft is not None:
            return _invalid_output(
                "Model returned 'suggest_existing' while refining an existing current_draft."
            )
        if raw_output.draft is not None:
            return _invalid_output("draft must be None when intent is 'suggest_existing'.")
        if not raw_output.existing_matches:
            return _invalid_output(
                "existing_matches must not be empty when intent is 'suggest_existing'."
            )

        allowed_ids = {candidate.resource_id for candidate in request.existing_candidates}
        seen_ids: set[str] = set()
        matches: list[ExistingMatch] = []
        for match in raw_output.existing_matches:
            candidate_id = match.resource_id.strip()
            if candidate_id not in allowed_ids:
                return _invalid_output(
                    f"existing_matches referenced unknown resource_id {match.resource_id!r}."
                )
            if candidate_id in seen_ids:
                continue
            seen_ids.add(candidate_id)
            try:
                matches.append(
                    ExistingMatch(
                        resource_id=candidate_id,
                        match_reason=match.match_reason,
                    )
                )
            except (ValidationError, ValueError) as exc:
                return _invalid_output(f"Invalid existing match entry: {exc}")

        try:
            return CreatorTurnResponse[CreateVocabularyResourceRequest](
                resource_type="vocabulary",
                intent="suggest_existing",
                assistant_message=raw_output.assistant_message,
                draft=None,
                existing_matches=matches,
                warnings=warnings,
                usage=usage,
            )
        except (ValidationError, ValueError) as exc:
            return _invalid_output(f"Invalid response envelope: {exc}")

    if raw_output.intent == "clarify":
        if raw_output.draft is not None:
            return _invalid_output("draft must be None when intent is 'clarify'.")
        if raw_output.existing_matches:
            return _invalid_output("existing_matches must be empty when intent is 'clarify'.")

        try:
            return CreatorTurnResponse[CreateVocabularyResourceRequest](
                resource_type="vocabulary",
                intent="clarify",
                assistant_message=raw_output.assistant_message,
                draft=None,
                existing_matches=[],
                warnings=warnings,
                usage=usage,
            )
        except (ValidationError, ValueError) as exc:
            return _invalid_output(f"Invalid response envelope: {exc}")

    # intent == "draft_ready"
    if raw_output.draft is None:
        return _invalid_output("draft must be provided when intent is 'draft_ready'.")
    if raw_output.existing_matches:
        return _invalid_output("existing_matches must be empty when intent is 'draft_ready'.")

    item_count = len(raw_output.draft.items)
    if item_count < 1:
        return _invalid_output("draft.items must contain at least 1 item.")
    if item_count > MAX_VOCAB_ITEMS:
        return _invalid_output(
            f"draft.items exceeded hard cap of {MAX_VOCAB_ITEMS} items (received {item_count})."
        )

    try:
        canonical_draft = _build_canonical_draft(raw_output.draft, request)
    except (ValidationError, ValueError) as exc:
        return _invalid_output(f"Draft failed canonical vocabulary validation: {exc}")

    if 1 <= item_count < SOFT_MIN_ITEMS and not _has_size_warning(warnings, under_min=True):
        warnings.append(
            f"This set has {item_count} words; sets of {SOFT_MIN_ITEMS}–{SOFT_MAX_ITEMS} words "
            "are typically ideal for study retention."
        )
    elif SOFT_MAX_ITEMS < item_count <= MAX_VOCAB_ITEMS and not _has_size_warning(
        warnings, under_min=False
    ):
        warnings.append(
            f"This set has {item_count} words, which exceeds the recommended "
            f"{SOFT_MIN_ITEMS}–{SOFT_MAX_ITEMS} word range; "
            "consider splitting it for easier review."
        )

    try:
        return CreatorTurnResponse[CreateVocabularyResourceRequest](
            resource_type="vocabulary",
            intent="draft_ready",
            assistant_message=raw_output.assistant_message,
            draft=canonical_draft,
            existing_matches=[],
            warnings=warnings,
            usage=usage,
        )
    except (ValidationError, ValueError) as exc:
        return _invalid_output(f"Invalid response envelope: {exc}")
