"""Strict Pydantic v2 turn contracts for FluencyLab resource creator agents."""

from __future__ import annotations

from typing import Annotated, Any, Generic, Literal, TypeVar

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

BCP47_PATTERN = r"^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$"

CEFRLevel = Literal["A1", "A2", "B1", "B2", "C1", "C2"]
ResourceType = Literal["vocabulary", "song", "recipe", "story", "lesson", "exercise_set"]
RESERVED_RESOURCE_TYPES: frozenset[str] = frozenset(
    {"vocabulary", "song", "recipe", "story", "lesson", "exercise_set"}
)
CreatorTurnIntent = Literal["suggest_existing", "clarify", "draft_ready"]

DEFAULT_LANGUAGE = "es-419"
MAX_MESSAGES = 40
MAX_MESSAGE_LENGTH = 4000
MAX_EXISTING_CANDIDATES = 25
MAX_SAMPLE_TERMS = 20

TDraft = TypeVar("TDraft")


def _strip_text(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


TrimmedResourceId = Annotated[
    str,
    BeforeValidator(_strip_text),
    Field(min_length=1, max_length=64),
]
TrimmedTitle = Annotated[
    str,
    BeforeValidator(_strip_text),
    Field(min_length=1, max_length=120),
]
TrimmedMessageContent = Annotated[
    str,
    BeforeValidator(_strip_text),
    Field(min_length=1, max_length=MAX_MESSAGE_LENGTH),
]
TrimmedMatchReason = Annotated[
    str,
    BeforeValidator(_strip_text),
    Field(min_length=1, max_length=240),
]
TrimmedAssistantMessage = Annotated[
    str,
    BeforeValidator(_strip_text),
    Field(min_length=1, max_length=2000),
]


class CreatorMessage(BaseModel):
    """Single user or assistant turn in a resource creator conversation."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: TrimmedMessageContent


class ExistingCandidate(BaseModel):
    """Compact summary of an existing catalog or personal resource for reuse checks."""

    model_config = ConfigDict(extra="forbid")

    resource_id: TrimmedResourceId
    visibility: Literal["global", "personal"]
    title: TrimmedTitle
    cefr_level: CEFRLevel | None = None
    visual_icon: str | None = None
    item_count: int = Field(ge=0)
    sense_count: int = Field(ge=0)
    sample_terms: list[str] = Field(default_factory=list, max_length=MAX_SAMPLE_TERMS)


class ExistingMatch(BaseModel):
    """Reference to an existing resource recommended instead of creating a duplicate."""

    model_config = ConfigDict(extra="forbid")

    resource_id: TrimmedResourceId
    match_reason: TrimmedMatchReason


class TokenUsage(BaseModel):
    """Token counts and estimated USD cost for a creator turn."""

    model_config = ConfigDict(extra="forbid")

    model: Annotated[str, BeforeValidator(_strip_text), Field(min_length=1)]
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    estimated_cost_usd: float = Field(ge=0.0)


class CreatorTurnRequest(BaseModel, Generic[TDraft]):
    """Input envelope accepted by every resource creator runner."""

    model_config = ConfigDict(extra="forbid")

    messages: list[CreatorMessage] = Field(min_length=1, max_length=MAX_MESSAGES)
    current_draft: TDraft | None = None
    language: str = Field(default=DEFAULT_LANGUAGE, pattern=BCP47_PATTERN)
    cefr_level: CEFRLevel | None = None
    existing_candidates: list[ExistingCandidate] = Field(
        default_factory=list,
        max_length=MAX_EXISTING_CANDIDATES,
    )
    force_create: bool = False


class CreatorTurnResponse(BaseModel, Generic[TDraft]):
    """Validated response envelope returned by every resource creator runner."""

    model_config = ConfigDict(extra="forbid")

    resource_type: ResourceType
    intent: CreatorTurnIntent
    assistant_message: TrimmedAssistantMessage
    draft: TDraft | None = None
    existing_matches: list[ExistingMatch] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    usage: TokenUsage

    @model_validator(mode="after")
    def _validate_intent_invariants(self) -> CreatorTurnResponse[TDraft]:
        if self.intent == "draft_ready":
            if self.draft is None:
                raise ValueError("draft must be provided when intent is 'draft_ready'.")
            if len(self.existing_matches) != 0:
                raise ValueError("existing_matches must be empty when intent is 'draft_ready'.")
        elif self.intent == "suggest_existing":
            if len(self.existing_matches) < 1:
                raise ValueError(
                    "existing_matches must contain at least one match when "
                    "intent is 'suggest_existing'."
                )
            if self.draft is not None:
                raise ValueError("draft must be None when intent is 'suggest_existing'.")
        elif self.intent == "clarify":
            if self.draft is not None:
                raise ValueError("draft must be None when intent is 'clarify'.")
        return self
