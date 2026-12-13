from __future__ import annotations

import base64
import html
from pathlib import Path
from typing import Protocol

from fluencylab_agents.visual_assets.models import (
    SenseInput,
    SenseOutcome,
    VisionReport,
    VisualBrief,
)


class VisionClient(Protocol):
    def review(self, image: bytes, sense: SenseInput, brief: VisualBrief) -> VisionReport: ...


def qa_prompt(sense: SenseInput, brief: VisualBrief) -> str:
    return (
        "Check this flashcard illustration.\n"
        f"Spanish term: {sense.term}\n"
        f"English: {sense.translation}\n"
        f"Definition: {sense.definition}\n"
        f"Part of speech: {sense.part_of_speech}\n"
        f"Intended scene: {brief.scene_prompt}\n"
        "Set no_text true only when there are zero letters, numbers, or logos.\n"
        "Set single_subject_or_legible_action true for one unambiguous noun "
        "or one legible verb action.\n"
        "Set matches_gloss true when the picture matches the English gloss "
        "without extra cutlery or unrelated objects.\n"
        "notes explains any failure in one sentence.\n"
    )


def write_contact_sheet(outcomes: list[SenseOutcome], destination: Path) -> None:
    cards: list[str] = []
    for outcome in outcomes:
        image_html = "<p>No illustration</p>"
        if outcome.local_webp:
            payload = Path(outcome.local_webp).read_bytes()
            encoded = base64.b64encode(payload).decode("ascii")
            image_html = (
                f'<img class="large" alt="" src="data:image/webp;base64,{encoded}">'
                f'<img class="small" alt="" src="data:image/webp;base64,{encoded}">'
            )
        cards.append(
            "<article>"
            f"<h2>{html.escape(outcome.term)}</h2>"
            f"<p>{html.escape(outcome.translation)}</p>"
            f"<p><code>{html.escape(outcome.concept_key or '')}</code></p>"
            f"<p>{html.escape(outcome.status.value)}</p>"
            f"{image_html}"
            f"<p>{html.escape(outcome.notes)}</p>"
            "</article>"
        )
    document = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>FluencyLab visual review</title>
<style>
  body {{ font-family: Georgia, serif; background: #faf7f2; color: #2e2620; margin: 24px; }}
  section {{
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 16px;
  }}
  article {{ background: white; border: 1px solid #ddd; padding: 12px; }}
  img.large {{ width: 144px; height: 144px; object-fit: contain; background: #faf7f2; }}
  img.small {{ width: 96px; height: 96px; object-fit: contain; background: #faf7f2; }}
  code {{ font-size: 12px; }}
</style>
</head>
<body>
<h1>Visual asset contact sheet</h1>
<section>
{"".join(cards)}
</section>
</body>
</html>
"""
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(document, encoding="utf-8")
