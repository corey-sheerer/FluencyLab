"""Typed error and tool result models for FluencyLab Vertex AI agents."""

from __future__ import annotations

from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field

T = TypeVar("T")


class ToolFailure(BaseModel):
    """Structured JSON failure payload returned by deterministic tools."""

    model_config = ConfigDict(extra="forbid")

    ok: Literal[False] = False
    error_code: str = Field(min_length=1)
    detail: str
    retryable: bool = False


class ToolSuccess(BaseModel, Generic[T]):
    """Structured JSON success payload returned by deterministic tools."""

    model_config = ConfigDict(extra="forbid")

    ok: Literal[True] = True
    data: T


ToolResult = ToolSuccess[T] | ToolFailure


class AgentError(Exception):
    """Typed internal exception raised by the Vertex runtime and adapters."""

    def __init__(
        self,
        error_code: str,
        detail: str,
        http_status: int = 500,
        retryable: bool = False,
    ) -> None:
        super().__init__(f"{error_code}: {detail}")
        self.error_code = error_code
        self.detail = detail
        self.http_status = http_status
        self.retryable = retryable

    def to_tool_failure(self) -> ToolFailure:
        """Convert this error into a structured ToolFailure payload."""
        return ToolFailure(
            error_code=self.error_code,
            detail=self.detail,
            retryable=self.retryable,
        )
