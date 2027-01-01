"""Strict canonical and Gemini-facing Pydantic v2 models for the vocabulary creator."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

from fluencylab_agents.resource_creators.contracts import (
    BCP47_PATTERN,
    DEFAULT_LANGUAGE,
    CEFRLevel,
    CreatorTurnIntent,
    TrimmedTitle,
)

SOFT_MIN_ITEMS = 10
SOFT_MAX_ITEMS = 50
MAX_VOCAB_ITEMS = 80

DEFAULT_RESOURCE_VISUAL_ICON = "lucide:library"
DEFAULT_SENSE_VISUAL_ICON = "lucide:book-open"

ICONIFY_PATTERN = r"^(?:lucide|tabler|fluent-emoji-flat|noto|phosphor):[a-z0-9]+(?:-[a-z0-9]+)*$"
CONTEXT_TAG_PATTERN = r"^[a-z]+(?:_[a-z]+)*$"
LEXEME_ID_PATTERN = r"^LEX-[0-9A-F]{16}$"
SENSE_ID_PATTERN = r"^SENSE-[0-9A-F]{16}$"
SUBTOPIC_ID_PATTERN = r"^SUB-[0-9A-F]{16}$"

PartOfSpeech = Literal["noun", "verb", "adjective", "adverb", "other"]
SenseFrequency = Literal["common", "standard", "rare"]


def _strip_text(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


TrimmedNonEmptyStr = Annotated[str, BeforeValidator(_strip_text), Field(min_length=1)]
TrimmedLanguage = Annotated[str, BeforeValidator(_strip_text), Field(pattern=BCP47_PATTERN)]
TrimmedIconSlug = Annotated[str, BeforeValidator(_strip_text), Field(pattern=ICONIFY_PATTERN)]
TrimmedContextTag = Annotated[str, BeforeValidator(_strip_text), Field(pattern=CONTEXT_TAG_PATTERN)]
TrimmedLexemeId = Annotated[str, BeforeValidator(_strip_text), Field(pattern=LEXEME_ID_PATTERN)]
TrimmedSenseId = Annotated[str, BeforeValidator(_strip_text), Field(pattern=SENSE_ID_PATTERN)]
TrimmedSubtopicId = Annotated[str, BeforeValidator(_strip_text), Field(pattern=SUBTOPIC_ID_PATTERN)]


class SeedExample(BaseModel):
    """Natural example sentence pair in the target language and English."""

    model_config = ConfigDict(extra="forbid")

    target: TrimmedNonEmptyStr
    english: TrimmedNonEmptyStr


class CreateVocabularySense(BaseModel):
    """Canonical disambiguated sense matching Go's CreateVocabularySenseInput."""

    model_config = ConfigDict(extra="forbid")

    sense_id: TrimmedSenseId | None = None
    context_tag: TrimmedContextTag = "general"
    translation: TrimmedNonEmptyStr
    definition: TrimmedNonEmptyStr
    frequency: SenseFrequency = "standard"
    visual_icon: TrimmedIconSlug = DEFAULT_SENSE_VISUAL_ICON
    seed_examples: list[SeedExample] = Field(default_factory=list)


class CreateVocabularyItem(BaseModel):
    """Canonical lexeme entry matching Go's CreateVocabularyItemInput."""

    model_config = ConfigDict(extra="forbid")

    lexeme_id: TrimmedLexemeId | None = None
    term: TrimmedNonEmptyStr
    part_of_speech: PartOfSpeech
    senses: list[CreateVocabularySense] = Field(min_length=1)


class CreateVocabularySubtopic(BaseModel):
    """Optional thematic grouping referencing explicit sense_ids."""

    model_config = ConfigDict(extra="forbid")

    subtopic_id: TrimmedSubtopicId | None = None
    title: TrimmedNonEmptyStr
    sense_ids: list[TrimmedSenseId] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_unique_sense_ids(self) -> CreateVocabularySubtopic:
        seen: set[str] = set()
        for sid in self.sense_ids:
            if sid in seen:
                raise ValueError(f"Duplicate sense_id {sid!r} in subtopic.")
            seen.add(sid)
        return self


class CreateVocabularyBody(BaseModel):
    """Canonical vocabulary body matching Go's CreateVocabularyBodyInput."""

    model_config = ConfigDict(extra="forbid")

    items: list[CreateVocabularyItem] = Field(min_length=1, max_length=MAX_VOCAB_ITEMS)
    subtopics: list[CreateVocabularySubtopic] | None = None

    @model_validator(mode="after")
    def _validate_cross_references(self) -> CreateVocabularyBody:
        used_lexemes: set[str] = set()
        used_senses: set[str] = set()
        for item in self.items:
            if item.lexeme_id is not None:
                if item.lexeme_id in used_lexemes:
                    raise ValueError(f"Duplicate lexeme_id {item.lexeme_id!r} in body.items.")
                used_lexemes.add(item.lexeme_id)
            for sense in item.senses:
                if sense.sense_id is not None:
                    if sense.sense_id in used_senses:
                        raise ValueError(f"Duplicate sense_id {sense.sense_id!r} in body.items.")
                    used_senses.add(sense.sense_id)

        if self.subtopics is not None:
            used_subtopics: set[str] = set()
            for sub in self.subtopics:
                if sub.subtopic_id is not None:
                    if sub.subtopic_id in used_subtopics:
                        raise ValueError(
                            f"Duplicate subtopic_id {sub.subtopic_id!r} in body.subtopics."
                        )
                    used_subtopics.add(sub.subtopic_id)
                for sid in sub.sense_ids:
                    if sid not in used_senses:
                        raise ValueError(
                            f"Subtopic sense_id {sid!r} must reference an explicit "
                            "sense_id defined on body.items."
                        )
        return self


class CreateVocabularyResourceRequest(BaseModel):
    """Canonical POST /v1/resources payload for a vocabulary resource."""

    model_config = ConfigDict(extra="forbid")

    resource_type: Literal["vocabulary"] = "vocabulary"
    title: TrimmedTitle
    language: TrimmedLanguage = DEFAULT_LANGUAGE
    cefr_level: CEFRLevel | None = None
    visual_icon: TrimmedIconSlug = DEFAULT_RESOURCE_VISUAL_ICON
    body: CreateVocabularyBody

    def to_wire_dict(self) -> dict[str, Any]:
        """Serialize to Go-compatible wire JSON omitting null optional fields."""
        return self.model_dump(mode="json", exclude_none=True)


class LLMVocabularySeedExample(BaseModel):
    """Gemini-friendly seed example pair without regex constraints."""

    model_config = ConfigDict(extra="forbid")

    target: str
    english: str


class LLMVocabularySense(BaseModel):
    """Gemini-friendly sense schema validated deterministically by normalizer.py."""

    model_config = ConfigDict(extra="forbid")

    sense_id: str | None = None
    context_tag: str | None = None
    translation: str
    definition: str
    frequency: str | None = None
    visual_icon: str | None = None
    seed_examples: list[LLMVocabularySeedExample] = Field(default_factory=list)


class LLMVocabularyItem(BaseModel):
    """Gemini-friendly lexeme item schema validated deterministically by normalizer.py."""

    model_config = ConfigDict(extra="forbid")

    lexeme_id: str | None = None
    term: str
    part_of_speech: str
    senses: list[LLMVocabularySense]


class LLMVocabularyDraft(BaseModel):
    """Gemini-friendly draft schema converted into CreateVocabularyResourceRequest."""

    model_config = ConfigDict(extra="forbid")

    title: str
    language: str | None = None
    cefr_level: str | None = None
    visual_icon: str | None = None
    items: list[LLMVocabularyItem]


class LLMExistingMatch(BaseModel):
    """Gemini-friendly existing match reference."""

    model_config = ConfigDict(extra="forbid")

    resource_id: str
    match_reason: str


class VocabularyTurnLLMOutput(BaseModel):
    """Structured JSON schema passed to Vertex AI GenerateContentConfig."""

    model_config = ConfigDict(extra="forbid")

    intent: CreatorTurnIntent
    assistant_message: str
    draft: LLMVocabularyDraft | None = None
    existing_matches: list[LLMExistingMatch] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
