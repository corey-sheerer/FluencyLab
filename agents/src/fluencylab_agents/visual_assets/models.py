from __future__ import annotations

import re
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

CONCEPT_KEY_PATTERN = re.compile(r"^(noun|verb|adjective|adverb|other):[a-z0-9]+(?:_[a-z0-9]+)*$")
ASSET_PATH_PATTERN = re.compile(r"^senses/[a-z0-9-]+/[a-z0-9-]+-[0-9a-f]{8}\.webp$")
STYLE_VERSION_PATTERN = re.compile(r"^[a-z0-9-]+$")
ALT_MAX_CHARS = 140

STYLE_VERSION = "editorial-v1"
BRIEF_COST_USD = 0.002
IMAGE_COST_USD = 0.04
QA_COST_USD = 0.002


class VisualBrief(BaseModel):
    model_config = ConfigDict(extra="forbid")

    concrete: bool
    concept_key: str
    scene_prompt: str
    avoid_elements: list[str]
    alt_text: str


class VisionReport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    no_text: bool
    single_subject_or_legible_action: bool
    matches_gloss: bool
    notes: str = ""

    @property
    def passed(self) -> bool:
        return self.no_text and self.single_subject_or_legible_action and self.matches_gloss


class VisualAssetBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str
    concept_key: str
    alt: str
    style_version: str


class ManifestAsset(BaseModel):
    model_config = ConfigDict(extra="forbid")

    style_version: str
    concept_key: str
    path: str
    alt: str
    content_hash: str


class Manifest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assets: list[ManifestAsset] = Field(default_factory=list)

    def find(self, style_version: str, concept_key: str) -> ManifestAsset | None:
        for asset in self.assets:
            if asset.style_version == style_version and asset.concept_key == concept_key:
                return asset
        return None

    def upsert(self, asset: ManifestAsset) -> None:
        self.assets = [
            item
            for item in self.assets
            if item.style_version != asset.style_version or item.concept_key != asset.concept_key
        ]
        self.assets.append(asset)
        self.assets.sort(key=lambda item: (item.style_version, item.concept_key))


class SenseInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sense_id: str
    term: str
    part_of_speech: str
    translation: str
    definition: str
    example_english: str | None = None


class OutcomeStatus(StrEnum):
    DRY_RUN = "dry_run"
    SKIPPED_ABSTRACT = "skipped_abstract"
    REUSED = "reused"
    GENERATED = "generated"
    NEEDS_REVIEW = "needs_review"


class SenseOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sense_id: str
    term: str
    translation: str
    status: OutcomeStatus
    concept_key: str | None = None
    asset: VisualAssetBlock | None = None
    notes: str = ""
    local_webp: str | None = None


class CostCapExceeded(RuntimeError):
    """Raised before a model call that would exceed the run's dollar cap."""


def normalize_alt(text: str) -> str:
    return " ".join(text.split())


def concept_slug(concept_key: str) -> str:
    return concept_key.replace(":", "-").replace("_", "-")


def build_asset_path(style_version: str, concept_key: str, content_hash: str) -> str:
    if not STYLE_VERSION_PATTERN.fullmatch(style_version):
        raise ValueError(f"invalid style_version {style_version!r}")
    if not CONCEPT_KEY_PATTERN.fullmatch(concept_key):
        raise ValueError(f"invalid concept_key {concept_key!r}")
    if not re.fullmatch(r"[0-9a-f]{8}", content_hash):
        raise ValueError(f"content hash must be 8 hex chars, got {content_hash!r}")
    path = f"senses/{style_version}/{concept_slug(concept_key)}-{content_hash}.webp"
    if not ASSET_PATH_PATTERN.fullmatch(path) or not path.startswith(f"senses/{style_version}/"):
        raise ValueError(f"path {path!r} is not a portable visual asset path")
    return path


def concrete_brief_error(brief: VisualBrief) -> str | None:
    key = brief.concept_key.strip().lower()
    if not CONCEPT_KEY_PATTERN.fullmatch(key):
        return "concept_key must be pos:slug"
    alt = normalize_alt(brief.alt_text)
    if not alt:
        return "alt_text must be a non-empty English description"
    if len(alt) > ALT_MAX_CHARS:
        return "alt_text must be at most 140 characters"
    if not brief.scene_prompt.strip():
        return "scene_prompt must describe the illustration"
    return None
