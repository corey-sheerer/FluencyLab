from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from fluencylab_agents.visual_assets.brief_generator import (
    BriefClient,
    brief_problem,
    normalize_brief,
)
from fluencylab_agents.visual_assets.costs import CostLedger
from fluencylab_agents.visual_assets.fixture_io import load_senses
from fluencylab_agents.visual_assets.image_generator import ImageClient, render_prompts
from fluencylab_agents.visual_assets.manifest_store import load_manifest
from fluencylab_agents.visual_assets.models import (
    BRIEF_COST_USD,
    IMAGE_COST_USD,
    QA_COST_USD,
    STYLE_VERSION,
    CostCapExceeded,
    Manifest,
    OutcomeStatus,
    SenseInput,
    SenseOutcome,
    VisionReport,
    VisualAssetBlock,
    VisualBrief,
)
from fluencylab_agents.visual_assets.processor import ImageProcessingError, process_webp
from fluencylab_agents.visual_assets.publisher import (
    STAGED_NAME,
    ObjectStorage,
    load_staged,
    publish_approved,
    save_staged,
)
from fluencylab_agents.visual_assets.review import VisionClient, write_contact_sheet


@dataclass(frozen=True)
class GenerateConfig:
    fixture_path: Path
    staging_dir: Path
    manifest_path: Path
    style_prompt: str
    dry_run: bool = False
    publish: bool = False
    only_sense_id: str | None = None
    regenerate_concept_key: str | None = None
    max_cost_usd: float = 5.0
    style_version: str = STYLE_VERSION


@dataclass(frozen=True)
class PipelineClients:
    briefs: BriefClient
    images: ImageClient
    vision: VisionClient
    storage: ObjectStorage


def generate_assets(config: GenerateConfig, clients: PipelineClients) -> list[SenseOutcome]:
    senses = load_senses(config.fixture_path)
    if config.only_sense_id:
        senses = [sense for sense in senses if sense.sense_id == config.only_sense_id]
        if not senses:
            raise ValueError(f"fixture has no sense {config.only_sense_id}")
    if config.dry_run:
        return [
            SenseOutcome(
                sense_id=sense.sense_id,
                term=sense.term,
                translation=sense.translation,
                status=OutcomeStatus.DRY_RUN,
                notes="dry-run; no model calls",
            )
            for sense in senses
        ]

    manifest = load_manifest(config.manifest_path)
    prior_staged = _load_resumable_stage(config)
    ledger = CostLedger(config.max_cost_usd)
    outcomes: list[SenseOutcome] = []
    fresh: dict[str, SenseOutcome] = {}
    for outcome in prior_staged.values():
        if outcome.status is OutcomeStatus.GENERATED and outcome.concept_key:
            fresh[outcome.concept_key] = outcome
    try:
        for sense in senses:
            resumed = _resumable_outcome(prior_staged.get(sense.sense_id), config)
            if resumed is not None:
                outcomes.append(resumed)
                continue
            outcome = _one_sense(config, clients, manifest, ledger, sense, fresh)
            outcomes.append(outcome)
            if outcome.status is OutcomeStatus.GENERATED and outcome.concept_key:
                fresh[outcome.concept_key] = outcome
            _flush_stage(config, _merge_stage(outcomes, prior_staged))
    except CostCapExceeded:
        _flush_stage(config, _merge_stage(outcomes, prior_staged))
        raise
    except Exception:
        if outcomes:
            _flush_stage(config, _merge_stage(outcomes, prior_staged))
        raise
    _flush_stage(config, outcomes)
    if config.publish:
        publish_approved(
            outcomes=outcomes,
            manifest=manifest,
            manifest_path=config.manifest_path,
            fixture_path=config.fixture_path,
            storage=clients.storage,
        )
    return outcomes


def _load_resumable_stage(config: GenerateConfig) -> dict[str, SenseOutcome]:
    staged_file = config.staging_dir / STAGED_NAME
    if config.only_sense_id or not staged_file.exists():
        return {}
    return {outcome.sense_id: outcome for outcome in load_staged(config.staging_dir)}


def _resumable_outcome(
    existing: SenseOutcome | None,
    config: GenerateConfig,
) -> SenseOutcome | None:
    if existing is None:
        return None
    if config.regenerate_concept_key and existing.concept_key == config.regenerate_concept_key:
        return None
    if existing.status is OutcomeStatus.SKIPPED_ABSTRACT:
        return existing
    if existing.status in {OutcomeStatus.GENERATED, OutcomeStatus.REUSED} and existing.asset:
        if existing.local_webp is None or Path(existing.local_webp).exists():
            return existing
    return None


def _one_sense(
    config: GenerateConfig,
    clients: PipelineClients,
    manifest: Manifest,
    ledger: CostLedger,
    sense: SenseInput,
    fresh: dict[str, SenseOutcome],
) -> SenseOutcome:
    ledger.charge(BRIEF_COST_USD, f"brief {sense.sense_id}")
    brief = normalize_brief(clients.briefs.generate(sense))
    if not brief.concrete:
        return _outcome(
            sense,
            OutcomeStatus.SKIPPED_ABSTRACT,
            brief.concept_key,
            "abstract; no illustration",
        )
    problem = brief_problem(brief)
    if problem:
        return _outcome(sense, OutcomeStatus.NEEDS_REVIEW, brief.concept_key, problem)

    prior = fresh.get(brief.concept_key)
    if prior is not None and prior.asset is not None:
        return SenseOutcome(
            sense_id=sense.sense_id,
            term=sense.term,
            translation=sense.translation,
            status=OutcomeStatus.REUSED,
            concept_key=brief.concept_key,
            asset=prior.asset,
            notes="reused concept generated earlier in this run",
            local_webp=prior.local_webp,
        )

    cached = manifest.find(config.style_version, brief.concept_key)
    regenerate = config.regenerate_concept_key == brief.concept_key
    if cached is not None and not regenerate:
        reused = VisualAssetBlock(
            path=cached.path,
            concept_key=cached.concept_key,
            alt=cached.alt,
            style_version=cached.style_version,
        )
        return SenseOutcome(
            sense_id=sense.sense_id,
            term=sense.term,
            translation=sense.translation,
            status=OutcomeStatus.REUSED,
            concept_key=brief.concept_key,
            asset=reused,
            notes="reused approved concept",
        )

    local_webp: str | None = None
    notes = ""
    passed = False
    created: VisualAssetBlock | None = None
    extra_negative = ""
    for attempt in range(2):
        prompt = render_prompts(
            style_prompt=config.style_prompt,
            sense=sense,
            brief=brief,
            extra_negative=extra_negative,
        )
        try:
            rendered = _render(config, clients, ledger, sense, brief, prompt)
        except ImageProcessingError as exc:
            return _outcome(sense, OutcomeStatus.NEEDS_REVIEW, brief.concept_key, str(exc))
        local_webp = str(config.staging_dir / rendered.path)
        notes = rendered.report.notes
        if rendered.report.passed:
            passed = True
            created = VisualAssetBlock(
                path=rendered.path,
                concept_key=brief.concept_key,
                alt=brief.alt_text,
                style_version=config.style_version,
            )
            break
        if attempt == 0:
            extra_negative = rendered.report.notes or "previous image failed visual QA"
    status = OutcomeStatus.GENERATED if passed else OutcomeStatus.NEEDS_REVIEW
    if not passed and not notes:
        notes = "visual QA failed"
    return SenseOutcome(
        sense_id=sense.sense_id,
        term=sense.term,
        translation=sense.translation,
        status=status,
        concept_key=brief.concept_key,
        asset=created,
        notes=notes,
        local_webp=local_webp,
    )


@dataclass(frozen=True)
class Rendered:
    path: str
    report: VisionReport


def _merge_stage(
    outcomes: list[SenseOutcome],
    prior_staged: dict[str, SenseOutcome],
) -> list[SenseOutcome]:
    seen = {outcome.sense_id for outcome in outcomes}
    tail = [outcome for sense_id, outcome in prior_staged.items() if sense_id not in seen]
    return [*outcomes, *tail]


def _flush_stage(config: GenerateConfig, outcomes: list[SenseOutcome]) -> None:
    write_contact_sheet(outcomes, config.staging_dir / "contact-sheet.html")
    save_staged(config.staging_dir, outcomes)


def _render(
    config: GenerateConfig,
    clients: PipelineClients,
    ledger: CostLedger,
    sense: SenseInput,
    brief: VisualBrief,
    prompt: str,
) -> Rendered:
    ledger.charge(IMAGE_COST_USD, f"image {sense.sense_id}")
    raw = clients.images.generate(prompt)
    object_path, _digest, encoded = process_webp(
        raw,
        style_version=config.style_version,
        concept_key=brief.concept_key,
        staging_dir=config.staging_dir,
    )
    ledger.charge(QA_COST_USD, f"qa {sense.sense_id}")
    report = clients.vision.review(encoded, sense, brief)
    return Rendered(path=object_path, report=report)


def _outcome(
    sense: SenseInput,
    status: OutcomeStatus,
    concept_key: str,
    notes: str,
) -> SenseOutcome:
    return SenseOutcome(
        sense_id=sense.sense_id,
        term=sense.term,
        translation=sense.translation,
        status=status,
        concept_key=concept_key or None,
        notes=notes,
    )
