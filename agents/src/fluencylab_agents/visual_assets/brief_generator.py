from __future__ import annotations

from typing import Protocol

from fluencylab_agents.visual_assets.models import (
    SenseInput,
    VisualBrief,
    concrete_brief_error,
    normalize_alt,
)


class BriefClient(Protocol):
    def generate(self, sense: SenseInput) -> VisualBrief: ...


def brief_prompt(sense: SenseInput) -> str:
    example = sense.example_english or "none"
    return (
        "Write a visual brief for one Spanish vocabulary sense.\n"
        "Return JSON only.\n"
        f"term: {sense.term}\n"
        f"part_of_speech: {sense.part_of_speech}\n"
        f"translation: {sense.translation}\n"
        f"definition: {sense.definition}\n"
        f"example_english: {example}\n"
        "Rules:\n"
        "- concrete is false for truly abstract words (steps, conjunctions, prepositions) "
        "that have no clear drawable object or physical action. Leave scene_prompt empty then.\n"
        "- concrete is true for a drawable noun (including physical items like an open recipe "
        "card or cookbook with abstract decorative lines and zero readable text), physical verb, "
        "or visual adjective.\n"
        "- concept_key is <noun|verb|adjective|adverb|other>:<slug> using lowercase letters, "
        "digits, and underscores. Example: noun:fork or verb:chop_food.\n"
        "- scene_prompt shows one subject. Nouns are a single object with no extra utensils. "
        "Verbs show the physical action, not a static unrelated tool.\n"
        "- avoid_elements lists things the picture must not include.\n"
        "- alt_text is a trimmed English description of the picture, at most 140 characters, "
        "with no letters that would need to appear inside the image.\n"
    )


def normalize_brief(brief: VisualBrief) -> VisualBrief:
    return brief.model_copy(
        update={
            "concept_key": brief.concept_key.strip().lower(),
            "scene_prompt": brief.scene_prompt.strip(),
            "alt_text": normalize_alt(brief.alt_text),
            "avoid_elements": [item.strip() for item in brief.avoid_elements if item.strip()],
        }
    )


def brief_problem(brief: VisualBrief) -> str | None:
    if not brief.concrete:
        return None
    return concrete_brief_error(brief)
