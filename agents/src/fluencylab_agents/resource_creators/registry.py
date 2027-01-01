"""Registry and dispatch contracts for pluggable resource creators."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Generic, TypeVar

from fluencylab_agents.errors import ToolFailure
from fluencylab_agents.resource_creators.contracts import (
    CreatorTurnRequest,
    CreatorTurnResponse,
    ResourceType,
)

TDraft = TypeVar("TDraft")

CreatorRunner = Callable[
    [CreatorTurnRequest[TDraft]],
    CreatorTurnResponse[TDraft] | ToolFailure,
]
DraftNormalizer = Callable[[Any], TDraft]


@dataclass(frozen=True, slots=True)
class ResourceCreator(Generic[TDraft]):
    """Registration descriptor binding a ResourceType to its draft schema, prompts, and runner."""

    resource_type: ResourceType
    draft_model: type[TDraft]
    prompt_dir: Path
    runner: CreatorRunner[TDraft]
    normalizer: DraftNormalizer[TDraft] | None = None


class CreatorRegistry:
    """Central registry mapping ResourceType strings to ResourceCreator descriptors."""

    def __init__(self) -> None:
        self._creators: dict[str, ResourceCreator[Any]] = {}

    def register(self, creator: ResourceCreator[Any]) -> None:
        """Register a resource creator, rejecting duplicate resource_type entries."""
        if creator.resource_type in self._creators:
            raise ValueError(f"Resource creator '{creator.resource_type}' is already registered.")
        self._creators[creator.resource_type] = creator

    def get(self, resource_type: str) -> ResourceCreator[Any] | None:
        """Return the registered ResourceCreator for resource_type, or None if absent."""
        return self._creators.get(resource_type)

    def registered_types(self) -> tuple[str, ...]:
        """Return sorted registered resource_type identifiers."""
        return tuple(sorted(self._creators.keys()))
