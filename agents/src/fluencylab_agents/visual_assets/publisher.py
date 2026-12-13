from __future__ import annotations

import json
from pathlib import Path
from typing import Protocol

from fluencylab_agents.visual_assets.fixture_io import patch_visual_assets
from fluencylab_agents.visual_assets.manifest_store import load_manifest, save_manifest
from fluencylab_agents.visual_assets.models import (
    Manifest,
    ManifestAsset,
    OutcomeStatus,
    SenseOutcome,
    VisualAssetBlock,
)

CACHE_CONTROL = "public, max-age=31536000, immutable"
STAGED_NAME = "staged.json"


class ObjectStorage(Protocol):
    def upload_webp(self, object_path: str, data: bytes) -> None: ...


def approved_assets(outcomes: list[SenseOutcome]) -> dict[str, VisualAssetBlock]:
    updates: dict[str, VisualAssetBlock] = {}
    for outcome in outcomes:
        if outcome.asset is not None and outcome.status in {
            OutcomeStatus.REUSED,
            OutcomeStatus.GENERATED,
        }:
            updates[outcome.sense_id] = outcome.asset
    return updates


def save_staged(staging_dir: Path, outcomes: list[SenseOutcome]) -> None:
    destination = staging_dir / STAGED_NAME
    destination.parent.mkdir(parents=True, exist_ok=True)
    payload = [outcome.model_dump(mode="json") for outcome in outcomes]
    encoded = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    destination.write_text(encoded, encoding="utf-8")


def load_staged(staging_dir: Path) -> list[SenseOutcome]:
    raw = json.loads((staging_dir / STAGED_NAME).read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise ValueError("staged.json must be a list of sense outcomes")
    return [SenseOutcome.model_validate(item) for item in raw]


def publish_from_staging(
    *,
    staging_dir: Path,
    manifest_path: Path,
    fixture_path: Path,
    storage: ObjectStorage,
) -> int:
    return publish_approved(
        outcomes=load_staged(staging_dir),
        manifest=load_manifest(manifest_path),
        manifest_path=manifest_path,
        fixture_path=fixture_path,
        storage=storage,
    )


def publish_approved(
    *,
    outcomes: list[SenseOutcome],
    manifest: Manifest,
    manifest_path: Path,
    fixture_path: Path,
    storage: ObjectStorage,
) -> int:
    pending = _generated_payloads(outcomes)
    for asset, data in pending:
        storage.upload_webp(asset.path, data)
    for asset, _data in pending:
        manifest.upsert(_manifest_asset(asset))
    save_manifest(manifest_path, manifest)
    return patch_visual_assets(fixture_path, approved_assets(outcomes))


def _generated_payloads(outcomes: list[SenseOutcome]) -> list[tuple[VisualAssetBlock, bytes]]:
    pending: list[tuple[VisualAssetBlock, bytes]] = []
    for outcome in outcomes:
        asset = outcome.asset
        local_webp = outcome.local_webp
        if outcome.status != OutcomeStatus.GENERATED or asset is None or local_webp is None:
            continue
        pending.append((asset, Path(local_webp).read_bytes()))
    return pending


def _manifest_asset(asset: VisualAssetBlock) -> ManifestAsset:
    return ManifestAsset(
        style_version=asset.style_version,
        concept_key=asset.concept_key,
        path=asset.path,
        alt=asset.alt,
        content_hash=asset.path.rsplit("-", 1)[-1].removesuffix(".webp"),
    )
