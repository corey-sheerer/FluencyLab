from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from fluencylab_agents.visual_assets.gcs import GcsWebpStorage
from fluencylab_agents.visual_assets.models import (
    CostCapExceeded,
    SenseInput,
    VisionReport,
    VisualBrief,
)
from fluencylab_agents.visual_assets.pipeline import (
    GenerateConfig,
    PipelineClients,
    generate_assets,
)
from fluencylab_agents.visual_assets.publisher import publish_from_staging
from fluencylab_agents.visual_assets.vertex_clients import VertexImageAdapter, clients_from_env

_AGENTS_ROOT = Path(__file__).resolve().parents[3]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="fluencylab-visuals")
    subparsers = parser.add_subparsers(dest="command", required=True)
    generate = subparsers.add_parser("generate")
    generate.add_argument("--fixture", type=Path, required=True)
    generate.add_argument("--dry-run", action="store_true")
    generate.add_argument("--only", dest="only_sense_id", default=None)
    generate.add_argument("--regenerate", dest="regenerate_concept_key", default=None)
    generate.add_argument("--max-cost-usd", type=float, default=5.0)
    generate.add_argument("--publish", action="store_true")
    generate.add_argument("--staging", type=Path, default=_AGENTS_ROOT / "staging")
    generate.add_argument(
        "--manifest",
        type=Path,
        default=_AGENTS_ROOT / "assets" / "manifest.json",
    )
    generate.add_argument(
        "--style-prompt",
        type=Path,
        default=_AGENTS_ROOT / "prompts" / "visual_assets" / "editorial_v1.md",
    )
    publish = subparsers.add_parser("publish")
    publish.add_argument("--fixture", type=Path, required=True)
    publish.add_argument("--staging", type=Path, default=_AGENTS_ROOT / "staging")
    publish.add_argument(
        "--manifest",
        type=Path,
        default=_AGENTS_ROOT / "assets" / "manifest.json",
    )
    args = parser.parse_args(argv)
    if args.command == "publish":
        return _publish(args)
    if args.command == "generate":
        return _generate(args)
    parser.error(f"unknown command {args.command}")
    return 2


def _generate(args: argparse.Namespace) -> int:
    try:
        outcomes = generate_assets(_config_from_args(args), _clients(args.dry_run, args.publish))
    except CostCapExceeded as exc:
        print(exc, file=sys.stderr)
        return 2
    except (OSError, ValueError, RuntimeError) as exc:
        print(exc, file=sys.stderr)
        return 1
    for outcome in outcomes:
        concept = outcome.concept_key or "-"
        print(f"{outcome.status.value}\t{outcome.sense_id}\t{concept}\t{outcome.term}")
    return 0


def _publish(args: argparse.Namespace) -> int:
    fixture = _as_path(args.fixture)
    staging = _as_path(args.staging)
    manifest = _as_path(args.manifest)
    try:
        count = publish_from_staging(
            staging_dir=staging,
            manifest_path=manifest,
            fixture_path=fixture,
            storage=GcsWebpStorage(os.environ["GCP_PROJECT_ID"], os.environ["MEDIA_BUCKET_NAME"]),
        )
    except (OSError, ValueError, RuntimeError, KeyError) as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"published {count} senses")
    return 0


def _as_path(value: object) -> Path:
    if isinstance(value, Path):
        return value
    return Path(str(value))


def _config_from_args(args: argparse.Namespace) -> GenerateConfig:
    fixture = args.fixture if isinstance(args.fixture, Path) else Path(str(args.fixture))
    staging = args.staging if isinstance(args.staging, Path) else Path(str(args.staging))
    manifest = args.manifest if isinstance(args.manifest, Path) else Path(str(args.manifest))
    if isinstance(args.style_prompt, Path):
        style_path = args.style_prompt
    else:
        style_path = Path(str(args.style_prompt))
    only = args.only_sense_id if isinstance(args.only_sense_id, str) else None
    raw_regenerate = args.regenerate_concept_key
    regenerate = raw_regenerate if isinstance(raw_regenerate, str) else None
    return GenerateConfig(
        fixture_path=fixture,
        staging_dir=staging,
        manifest_path=manifest,
        style_prompt=style_path.read_text(encoding="utf-8"),
        dry_run=bool(args.dry_run),
        publish=bool(args.publish),
        only_sense_id=only,
        regenerate_concept_key=regenerate,
        max_cost_usd=float(args.max_cost_usd),
    )


def _clients(dry_run: bool, publish: bool) -> PipelineClients:
    if dry_run:
        return PipelineClients(_UnusedBriefs(), _UnusedImages(), _UnusedVision(), _UnusedStorage())
    vertex = clients_from_env()
    bucket = os.environ["MEDIA_BUCKET_NAME"] if publish else os.environ.get("MEDIA_BUCKET_NAME", "")
    storage: _UnusedStorage | GcsWebpStorage
    if publish:
        storage = GcsWebpStorage(os.environ["GCP_PROJECT_ID"], bucket)
    else:
        storage = _UnusedStorage()
    return PipelineClients(vertex, VertexImageAdapter(vertex), vertex, storage)


class _UnusedBriefs:
    def generate(self, sense: SenseInput) -> VisualBrief:
        raise RuntimeError("dry-run does not call Gemini")


class _UnusedImages:
    def generate(self, prompt: str) -> bytes:
        raise RuntimeError("dry-run does not call Imagen")


class _UnusedVision:
    def review(self, image: bytes, sense: SenseInput, brief: VisualBrief) -> VisionReport:
        raise RuntimeError("dry-run does not call Gemini vision")


class _UnusedStorage:
    def upload_webp(self, object_path: str, data: bytes) -> None:
        raise RuntimeError("upload requires --publish")


if __name__ == "__main__":
    raise SystemExit(main())
