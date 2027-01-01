"""Shared typed tool registry and dispatcher."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, ValidationError

from fluencylab_agents.errors import ToolFailure, ToolResult

TArgs = TypeVar("TArgs", bound=BaseModel)


@dataclass(frozen=True, slots=True)
class ToolDefinition(Generic[TArgs]):
    """Registration entry pairing a tool name with its strict args schema and handler."""

    name: str
    args_model: type[TArgs]
    handler: Callable[[TArgs], ToolResult[Any]]

    def __post_init__(self) -> None:
        if not self.name.strip():
            raise ValueError("Tool name must be non-empty.")


class ToolRegistry:
    """Central registry validating tool args and returning structured JSON payloads."""

    def __init__(self) -> None:
        self._tools: dict[str, ToolDefinition[Any]] = {}

    def register(self, definition: ToolDefinition[Any]) -> None:
        """Register a tool definition, rejecting duplicate tool names."""
        if definition.name in self._tools:
            raise ValueError(f"Tool '{definition.name}' is already registered.")
        self._tools[definition.name] = definition

    def dispatch(self, name: str, raw_args: Mapping[str, Any]) -> dict[str, Any]:
        """Validate arguments and execute a registered tool without raising."""
        definition = self._tools.get(name)
        if definition is None:
            return ToolFailure(
                error_code="UNKNOWN_TOOL",
                detail=f"Unknown tool: {name}",
                retryable=False,
            ).model_dump(mode="json")

        try:
            validated_args = definition.args_model.model_validate(raw_args)
        except ValidationError as exc:
            return ToolFailure(
                error_code="INVALID_TOOL_ARGS",
                detail=str(exc),
                retryable=False,
            ).model_dump(mode="json")

        try:
            result = definition.handler(validated_args)
        except Exception as exc:
            return ToolFailure(
                error_code="TOOL_EXECUTION_ERROR",
                detail=f"Tool '{name}' failed: {exc}",
                retryable=False,
            ).model_dump(mode="json")

        return result.model_dump(mode="json")

    def registered_names(self) -> tuple[str, ...]:
        """Return all registered tool names in registration order."""
        return tuple(self._tools.keys())
