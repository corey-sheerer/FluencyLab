from __future__ import annotations

from typing import Protocol

from fluencylab_agents.visual_assets.models import SenseInput, VisualBrief


class ImageClient(Protocol):
    def generate(self, prompt: str) -> bytes: ...


def render_prompts(
    *,
    style_prompt: str,
    sense: SenseInput,
    brief: VisualBrief,
    extra_negative: str = "",
) -> str:
    subject_rule = (
        "Depict exactly one object, completely alone."
        if sense.part_of_speech == "noun"
        else "Depict the physical action itself, not a static unrelated tool."
    )
    banned = [
        *brief.avoid_elements,
        "letters",
        "numbers",
        "words",
        "labels",
        "logos",
        "watermarks",
        "speech bubbles",
        "arrows",
    ]
    if sense.part_of_speech == "noun":
        banned.append("extra utensils or a place setting")
    if extra_negative.strip():
        banned.append(extra_negative.strip())
    exclusions = ", ".join(dict.fromkeys(item.strip() for item in banned if item.strip()))
    return "\n\n".join(
        part
        for part in (
            style_prompt.strip(),
            subject_rule,
            f"Scene: {brief.scene_prompt.strip()}",
            f"Do not include: {exclusions}.",
        )
        if part
    )
