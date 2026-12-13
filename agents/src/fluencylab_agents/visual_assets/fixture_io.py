from __future__ import annotations

import json
from pathlib import Path
from typing import cast

from fluencylab_agents.visual_assets.models import SenseInput, VisualAssetBlock


def load_senses(fixture_path: Path) -> list[SenseInput]:
    document = json.loads(fixture_path.read_text(encoding="utf-8"))
    if not isinstance(document, dict):
        raise ValueError("fixture must be a JSON object")
    body = document.get("body")
    if not isinstance(body, dict):
        raise ValueError("fixture body must be an object")
    items = body.get("items")
    if not isinstance(items, list):
        raise ValueError("fixture body.items must be a list")
    senses: list[SenseInput] = []
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("each vocabulary item must be an object")
        term = _required_str(item, "term")
        part = _required_str(item, "part_of_speech")
        raw_senses = item.get("senses")
        if not isinstance(raw_senses, list):
            raise ValueError(f"{term} is missing senses")
        for sense in raw_senses:
            if not isinstance(sense, dict):
                raise ValueError(f"{term} has a sense that is not an object")
            examples = sense.get("seed_examples")
            example_english = _first_english(examples)
            senses.append(
                SenseInput(
                    sense_id=_required_str(sense, "sense_id"),
                    term=term,
                    part_of_speech=part,
                    translation=_required_str(sense, "translation"),
                    definition=_required_str(sense, "definition"),
                    example_english=example_english,
                )
            )
    return senses


def patch_visual_assets(fixture_path: Path, updates: dict[str, VisualAssetBlock]) -> int:
    if not updates:
        return 0
    document_raw: object = json.loads(fixture_path.read_text(encoding="utf-8"))
    if not isinstance(document_raw, dict):
        raise ValueError("fixture must be a JSON object")
    document = cast(dict[str, object], document_raw)
    body = document.get("body")
    if not isinstance(body, dict):
        raise ValueError("fixture body must be an object")
    items = body.get("items")
    if not isinstance(items, list):
        raise ValueError("fixture body.items must be a list")
    remaining = set(updates)
    for item in items:
        if not isinstance(item, dict):
            continue
        senses = item.get("senses")
        if not isinstance(senses, list):
            continue
        replaced: list[object] = []
        for sense in senses:
            if not isinstance(sense, dict):
                replaced.append(sense)
                continue
            sense_id = sense.get("sense_id")
            asset = updates.get(sense_id) if isinstance(sense_id, str) else None
            if asset is None:
                replaced.append(sense)
                continue
            replaced.append(_with_asset(sense, asset))
            remaining.discard(sense_id)
        item["senses"] = replaced
    if remaining:
        missing = ", ".join(sorted(remaining))
        raise ValueError(f"fixture is missing senses: {missing}")
    encoded = json.dumps(document, indent=2, ensure_ascii=False) + "\n"
    fixture_path.write_text(encoded, encoding="utf-8")
    return len(updates)


def _with_asset(sense: dict[str, object], asset: VisualAssetBlock) -> dict[str, object]:
    payload = asset.model_dump()
    updated: dict[str, object] = {}
    inserted = False
    for key, value in sense.items():
        if key == "visual_asset":
            continue
        if key == "seed_examples":
            updated["visual_asset"] = payload
            inserted = True
        updated[key] = value
    if not inserted:
        updated["visual_asset"] = payload
    return updated


def _required_str(obj: dict[str, object], key: str) -> str:
    value = obj.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"missing {key}")
    return value


def _first_english(examples: object) -> str | None:
    if not isinstance(examples, list) or not examples:
        return None
    first = examples[0]
    if not isinstance(first, dict):
        return None
    english = first.get("english")
    if isinstance(english, str) and english.strip():
        return english
    return None
