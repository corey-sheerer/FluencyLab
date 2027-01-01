"""Pure Vertex AI runner and registry integration for the vocabulary resource creator."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Protocol

from google.genai import types
from pydantic import ValidationError

from fluencylab_agents.client import (
    GenerateResult,
    build_generate_config,
    create_vertex_client,
    generate_content_with_retry,
    resolve_gemini_model,
)
from fluencylab_agents.errors import AgentError, ToolFailure
from fluencylab_agents.resource_creators.contracts import (
    CreatorTurnRequest,
    CreatorTurnResponse,
)
from fluencylab_agents.resource_creators.costs import estimate_token_cost
from fluencylab_agents.resource_creators.prompts import (
    load_creator_prompts,
    resolve_prompts_root,
)
from fluencylab_agents.resource_creators.registry import CreatorRegistry, ResourceCreator
from fluencylab_agents.resource_creators.vocabulary.models import (
    CreateVocabularyResourceRequest,
    VocabularyTurnLLMOutput,
)
from fluencylab_agents.resource_creators.vocabulary.normalizer import normalize_vocabulary_turn


class GenerateFn(Protocol):
    """Callable port executing a single Vertex AI generation request."""

    def __call__(
        self,
        model: str,
        contents: str,
        config: types.GenerateContentConfig,
    ) -> GenerateResult: ...


def _default_generate_fn(
    model: str,
    contents: str,
    config: types.GenerateContentConfig,
) -> GenerateResult:
    try:
        client = create_vertex_client()
    except ValueError as exc:
        raise AgentError(
            "vertex_configuration_error",
            str(exc),
            http_status=500,
            retryable=False,
        ) from exc
    return generate_content_with_retry(client, model, contents, config)


def build_vocabulary_turn_payload(
    request: CreatorTurnRequest[CreateVocabularyResourceRequest],
) -> str:
    """Serialize bounded turn context into clean JSON for the model prompt."""
    payload: dict[str, Any] = {
        "messages": [message.model_dump(mode="json") for message in request.messages],
        "language": request.language,
        "cefr_level": request.cefr_level,
        "force_create": request.force_create,
        "existing_candidates": [
            candidate.model_dump(mode="json") for candidate in request.existing_candidates
        ],
        "current_draft": (
            request.current_draft.to_wire_dict() if request.current_draft is not None else None
        ),
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def run_vocabulary_turn(
    request: CreatorTurnRequest[CreateVocabularyResourceRequest],
    *,
    generate_fn: GenerateFn | None = None,
    prompt_dir: Path | None = None,
    prompts_root: Path | None = None,
    model: str | None = None,
) -> CreatorTurnResponse[CreateVocabularyResourceRequest] | ToolFailure:
    """Execute one vocabulary creator turn using disk prompts and structured JSON output."""
    try:
        prompts = load_creator_prompts(
            "vocabulary",
            prompts_root=prompts_root,
            prompt_dir=prompt_dir,
        )
    except (FileNotFoundError, ValueError) as exc:
        return ToolFailure(
            error_code="prompt_load_error",
            detail=str(exc),
            retryable=False,
        )

    resolved_model = resolve_gemini_model(model)
    config = build_generate_config(
        system_instruction=prompts.combined(),
        response_schema=VocabularyTurnLLMOutput,
        response_mime_type="application/json",
        temperature=0.0,
        candidate_count=1,
    )
    payload = build_vocabulary_turn_payload(request)
    effective_generate = generate_fn if generate_fn is not None else _default_generate_fn

    try:
        result = effective_generate(resolved_model, payload, config)
    except AgentError as exc:
        return exc.to_tool_failure()

    try:
        raw_output = VocabularyTurnLLMOutput.model_validate_json(result.text)
    except (ValidationError, ValueError) as exc:
        return ToolFailure(
            error_code="invalid_model_output",
            detail=f"Model output failed structured JSON parsing: {exc}",
            retryable=False,
        )

    usage = estimate_token_cost(result.model, result.input_tokens, result.output_tokens)
    return normalize_vocabulary_turn(raw_output, request, usage)


def _validate_vocabulary_draft(raw: Any) -> CreateVocabularyResourceRequest:
    return CreateVocabularyResourceRequest.model_validate(raw)


def register_vocabulary_creator(
    registry: CreatorRegistry,
    *,
    generate_fn: GenerateFn | None = None,
    prompt_dir: Path | None = None,
    prompts_root: Path | None = None,
    model: str | None = None,
) -> ResourceCreator[CreateVocabularyResourceRequest]:
    """Register the vocabulary creator in registry and return its descriptor."""
    resolved_prompt_dir = (
        prompt_dir
        if prompt_dir is not None
        else resolve_prompts_root(prompts_root) / "resource_creators" / "vocabulary"
    )

    def _runner(
        request: CreatorTurnRequest[CreateVocabularyResourceRequest],
    ) -> CreatorTurnResponse[CreateVocabularyResourceRequest] | ToolFailure:
        return run_vocabulary_turn(
            request,
            generate_fn=generate_fn,
            prompt_dir=resolved_prompt_dir,
            model=model,
        )

    creator = ResourceCreator[CreateVocabularyResourceRequest](
        resource_type="vocabulary",
        draft_model=CreateVocabularyResourceRequest,
        prompt_dir=resolved_prompt_dir,
        runner=_runner,
        normalizer=_validate_vocabulary_draft,
    )
    registry.register(creator)
    return creator
