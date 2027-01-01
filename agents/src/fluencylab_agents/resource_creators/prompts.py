"""Disk-backed prompt loading for resource creator agents."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

RESOURCE_TYPE_SEGMENT_RE = re.compile(r"^[a-z][a-z0-9_]*$")


@dataclass(frozen=True, slots=True)
class CreatorPrompts:
    """Loaded system and guidelines prompt text for a resource creator."""

    system: str
    guidelines: str

    def combined(self) -> str:
        """Return system instructions and resource guidelines joined by a blank line."""
        return f"{self.system}\n\n{self.guidelines}"


def resolve_prompts_root(prompts_root: Path | None = None) -> Path:
    """Resolve the prompts root from explicit path, PROMPTS_DIR env var, or repo default."""
    if prompts_root is not None:
        return prompts_root
    env_dir = os.environ.get("PROMPTS_DIR", "").strip()
    if env_dir:
        return Path(env_dir)
    return Path(__file__).resolve().parents[3] / "prompts"


def _read_non_empty_prompt(path: Path) -> str:
    if not path.is_file():
        raise FileNotFoundError(f"Required prompt file not found: {path}")
    text = path.read_text(encoding="utf-8").strip()
    if not text:
        raise ValueError(f"Prompt file must not be empty: {path}")
    return text


def load_creator_prompts(
    resource_type: str,
    *,
    prompts_root: Path | None = None,
    prompt_dir: Path | None = None,
) -> CreatorPrompts:
    """Load system.md and guidelines.md for a validated resource_type segment."""
    if not RESOURCE_TYPE_SEGMENT_RE.fullmatch(resource_type):
        raise ValueError(
            f"Invalid resource_type segment {resource_type!r}; must match ^[a-z][a-z0-9_]*$."
        )

    resolved_dir = (
        prompt_dir
        if prompt_dir is not None
        else resolve_prompts_root(prompts_root) / "resource_creators" / resource_type
    )
    system = _read_non_empty_prompt(resolved_dir / "system.md")
    guidelines = _read_non_empty_prompt(resolved_dir / "guidelines.md")
    return CreatorPrompts(system=system, guidelines=guidelines)
