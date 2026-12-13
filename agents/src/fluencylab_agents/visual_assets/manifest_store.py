from __future__ import annotations

import json
from pathlib import Path

from fluencylab_agents.visual_assets.models import Manifest


def load_manifest(path: Path) -> Manifest:
    if not path.exists():
        return Manifest()
    return Manifest.model_validate(json.loads(path.read_text(encoding="utf-8")))


def save_manifest(path: Path, manifest: Manifest) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(manifest.model_dump_json(indent=2) + "\n", encoding="utf-8")
