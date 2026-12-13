from __future__ import annotations

import json
from pathlib import Path

from PIL import Image

from fluencylab_agents.visual_assets.models import (
    ASSET_PATH_PATTERN,
    BRIEF_COST_USD,
    IMAGE_COST_USD,
    QA_COST_USD,
    CostCapExceeded,
    Manifest,
    ManifestAsset,
    OutcomeStatus,
    SenseInput,
    VisionReport,
    VisualBrief,
)
from fluencylab_agents.visual_assets.pipeline import (
    GenerateConfig,
    PipelineClients,
    generate_assets,
)
from fluencylab_agents.visual_assets.processor import process_webp
from fluencylab_agents.visual_assets.publisher import publish_from_staging

STYLE = "Flat cream editorial illustration."


class ScriptedBriefs:
    def __init__(self, brief: VisualBrief | list[VisualBrief]) -> None:
        self.briefs = brief if isinstance(brief, list) else [brief]
        self.calls = 0

    def generate(self, sense: SenseInput) -> VisualBrief:
        chosen = self.briefs[min(self.calls, len(self.briefs) - 1)]
        self.calls += 1
        return chosen


class ScriptedImages:
    def __init__(self, payload: bytes) -> None:
        self.payload = payload
        self.calls = 0

    def generate(self, prompt: str) -> bytes:
        self.calls += 1
        return self.payload


class ScriptedVision:
    def __init__(self, reports: list[VisionReport]) -> None:
        self.reports = reports
        self.calls = 0

    def review(self, image: bytes, sense: SenseInput, brief: VisualBrief) -> VisionReport:
        report = self.reports[self.calls]
        self.calls += 1
        return report


class RecordingStorage:
    def __init__(self) -> None:
        self.uploads: list[tuple[str, bytes]] = []

    def upload_webp(self, object_path: str, data: bytes) -> None:
        self.uploads.append((object_path, data))


def test_processor_hashes_a_square_webp(tmp_path: Path) -> None:
    image = Image.new("RGB", (64, 40), (196, 109, 74))
    buffer = Path(tmp_path / "source.png")
    image.save(buffer, format="PNG")
    object_path, digest, encoded = process_webp(
        buffer.read_bytes(),
        style_version="editorial-v1",
        concept_key="noun:fork",
        staging_dir=tmp_path / "staging",
    )
    assert ASSET_PATH_PATTERN.fullmatch(object_path)
    assert object_path == f"senses/editorial-v1/noun-fork-{digest}.webp"
    assert object_path.startswith("senses/editorial-v1/")
    assert len(encoded) <= 60 * 1024
    saved = Image.open(tmp_path / "staging" / object_path)
    assert saved.size == (512, 512)


def test_dry_run_does_not_call_models_or_patch_the_fixture(tmp_path: Path) -> None:
    fixture = _write_fixture(tmp_path)
    before = fixture.read_text(encoding="utf-8")
    briefs = ScriptedBriefs(_fork_brief())
    images = ScriptedImages(b"png")
    outcomes = generate_assets(
        _config(tmp_path, fixture, dry_run=True),
        PipelineClients(briefs, images, ScriptedVision([_pass()]), RecordingStorage()),
    )
    assert outcomes[0].status is OutcomeStatus.DRY_RUN
    assert briefs.calls == 0
    assert images.calls == 0
    assert fixture.read_text(encoding="utf-8") == before


def test_abstract_word_skips_image_generation(tmp_path: Path) -> None:
    fixture = _write_fixture(tmp_path)
    images = ScriptedImages(b"png")
    brief = VisualBrief(
        concrete=False,
        concept_key="other:recipe",
        scene_prompt="",
        avoid_elements=[],
        alt_text="",
    )
    outcomes = generate_assets(
        _config(tmp_path, fixture, publish=True),
        PipelineClients(
            ScriptedBriefs(brief),
            images,
            ScriptedVision([_pass()]),
            RecordingStorage(),
        ),
    )
    assert outcomes[0].status is OutcomeStatus.SKIPPED_ABSTRACT
    assert images.calls == 0
    assert "visual_asset" not in fixture.read_text(encoding="utf-8")


def test_manifest_reuse_skips_imagen_and_patches_fixture(tmp_path: Path) -> None:
    fixture = _write_fixture(tmp_path)
    manifest_path = tmp_path / "manifest.json"
    manifest = Manifest(
        assets=[
            ManifestAsset(
                style_version="editorial-v1",
                concept_key="noun:fork",
                path="senses/editorial-v1/noun-fork-9c41e8a2.webp",
                alt="A single silver metal fork",
                content_hash="9c41e8a2",
            )
        ]
    )
    manifest_path.write_text(manifest.model_dump_json(), encoding="utf-8")
    images = ScriptedImages(b"png")
    storage = RecordingStorage()
    outcomes = generate_assets(
        _config(tmp_path, fixture, publish=True, manifest_path=manifest_path),
        PipelineClients(ScriptedBriefs(_fork_brief()), images, ScriptedVision([_pass()]), storage),
    )
    assert outcomes[0].status is OutcomeStatus.REUSED
    assert images.calls == 0
    assert storage.uploads == []
    patched = json.loads(fixture.read_text(encoding="utf-8"))
    asset = patched["body"]["items"][0]["senses"][0]["visual_asset"]
    assert asset["path"] == "senses/editorial-v1/noun-fork-9c41e8a2.webp"
    assert asset["concept_key"] == "noun:fork"
    assert asset["style_version"] == "editorial-v1"


def test_cost_cap_aborts_before_the_model_call(tmp_path: Path) -> None:
    fixture = _write_fixture(tmp_path)
    briefs = ScriptedBriefs(_fork_brief())
    try:
        generate_assets(
            _config(tmp_path, fixture, max_cost_usd=0),
            PipelineClients(
                briefs,
                ScriptedImages(b"png"),
                ScriptedVision([_pass()]),
                RecordingStorage(),
            ),
        )
    except CostCapExceeded:
        assert briefs.calls == 0
        return
    raise AssertionError("expected the cost cap to abort")


def test_publish_uploads_generated_webp_and_patches_fixture(tmp_path: Path) -> None:
    fixture = _write_fixture(tmp_path)
    image = Image.new("RGB", (32, 32), (212, 163, 89))
    source = tmp_path / "raw.png"
    image.save(source, format="PNG")
    storage = RecordingStorage()
    outcomes = generate_assets(
        _config(tmp_path, fixture, publish=True),
        PipelineClients(
            ScriptedBriefs(_fork_brief()),
            ScriptedImages(source.read_bytes()),
            ScriptedVision([_pass()]),
            storage,
        ),
    )
    assert outcomes[0].status is OutcomeStatus.GENERATED
    assert outcomes[0].asset is not None
    assert ASSET_PATH_PATTERN.fullmatch(outcomes[0].asset.path)
    assert len(storage.uploads) == 1
    assert storage.uploads[0][0] == outcomes[0].asset.path
    patched = json.loads(fixture.read_text(encoding="utf-8"))
    asset_path = patched["body"]["items"][0]["senses"][0]["visual_asset"]["path"]
    assert asset_path == outcomes[0].asset.path
    assert (tmp_path / "staging" / "contact-sheet.html").exists()


def test_generate_leaves_manifest_until_publish(tmp_path: Path) -> None:
    fixture = _write_fixture(tmp_path)
    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text('{"assets": []}\n', encoding="utf-8")
    before = manifest_path.read_text(encoding="utf-8")
    storage = RecordingStorage()
    image = _png_bytes(tmp_path)
    outcomes = generate_assets(
        _config(tmp_path, fixture, manifest_path=manifest_path),
        PipelineClients(
            ScriptedBriefs(_fork_brief()),
            ScriptedImages(image),
            ScriptedVision([_pass()]),
            storage,
        ),
    )
    assert outcomes[0].status is OutcomeStatus.GENERATED
    assert manifest_path.read_text(encoding="utf-8") == before
    assert "visual_asset" not in fixture.read_text(encoding="utf-8")
    assert storage.uploads == []
    staged = json.loads((tmp_path / "staging" / "staged.json").read_text(encoding="utf-8"))
    assert staged[0]["status"] == "generated"
    assert staged[0]["local_webp"]
    publish_from_staging(
        staging_dir=tmp_path / "staging",
        manifest_path=manifest_path,
        fixture_path=fixture,
        storage=storage,
    )
    assert outcomes[0].asset is not None
    assert len(storage.uploads) == 1
    assert storage.uploads[0][0] == outcomes[0].asset.path
    saved = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert saved["assets"][0]["concept_key"] == "noun:fork"
    assert saved["assets"][0]["path"] == storage.uploads[0][0]
    patched = json.loads(fixture.read_text(encoding="utf-8"))
    assert patched["body"]["items"][0]["senses"][0]["visual_asset"]["path"] == storage.uploads[0][0]


def test_duplicate_concept_in_one_run_calls_imagen_once(tmp_path: Path) -> None:
    fixture = _write_fixture(
        tmp_path,
        [
            _item("tazón", "SENSE-BOWL-1", "bowl"),
            _item("bol", "SENSE-BOWL-2", "bowl"),
        ],
    )
    images = ScriptedImages(_png_bytes(tmp_path))
    vision = ScriptedVision([_pass()])
    outcomes = generate_assets(
        _config(tmp_path, fixture),
        PipelineClients(ScriptedBriefs(_bowl_brief()), images, vision, RecordingStorage()),
    )
    assert images.calls == 1
    assert vision.calls == 1
    assert outcomes[0].status is OutcomeStatus.GENERATED
    assert outcomes[1].status is OutcomeStatus.REUSED
    assert outcomes[0].asset is not None
    assert outcomes[1].asset is not None
    assert outcomes[1].asset.path == outcomes[0].asset.path
    assert outcomes[1].local_webp == outcomes[0].local_webp
    sheet = (tmp_path / "staging" / "contact-sheet.html").read_text(encoding="utf-8")
    assert "tazón" in sheet
    assert "bol" in sheet
    assert sheet.count("<img ") == 4


def test_cost_cap_keeps_completed_senses(tmp_path: Path) -> None:
    fixture = _write_fixture(
        tmp_path,
        [
            _item("tenedor", "SENSE-FORK", "fork"),
            _item("cuchara", "SENSE-SPOON", "spoon"),
        ],
    )
    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text('{"assets": []}\n', encoding="utf-8")
    before = manifest_path.read_text(encoding="utf-8")
    images = ScriptedImages(_png_bytes(tmp_path))
    briefs = ScriptedBriefs([_fork_brief(), _spoon_brief()])
    try:
        generate_assets(
            _config(
                tmp_path,
                fixture,
                manifest_path=manifest_path,
                max_cost_usd=BRIEF_COST_USD + IMAGE_COST_USD + QA_COST_USD,
            ),
            PipelineClients(
                briefs,
                images,
                ScriptedVision([_pass(), _pass()]),
                RecordingStorage(),
            ),
        )
    except CostCapExceeded:
        sheet = (tmp_path / "staging" / "contact-sheet.html").read_text(encoding="utf-8")
        staged = json.loads((tmp_path / "staging" / "staged.json").read_text(encoding="utf-8"))
        assert images.calls == 1
        assert briefs.calls == 1
        assert len(staged) == 1
        assert staged[0]["sense_id"] == "SENSE-FORK"
        assert staged[0]["status"] == "generated"
        assert "tenedor" in sheet
        assert "<img " in sheet
        assert manifest_path.read_text(encoding="utf-8") == before
        return
    raise AssertionError("expected the cost cap to abort")


def _config(
    tmp_path: Path,
    fixture: Path,
    *,
    dry_run: bool = False,
    publish: bool = False,
    max_cost_usd: float = 5,
    manifest_path: Path | None = None,
) -> GenerateConfig:
    return GenerateConfig(
        fixture_path=fixture,
        staging_dir=tmp_path / "staging",
        manifest_path=manifest_path or tmp_path / "manifest.json",
        style_prompt=STYLE,
        dry_run=dry_run,
        publish=publish,
        max_cost_usd=max_cost_usd,
    )


def _bowl_brief() -> VisualBrief:
    return VisualBrief(
        concrete=True,
        concept_key="noun:bowl",
        scene_prompt="A single empty ceramic bowl centered on cream paper.",
        avoid_elements=["spoon", "plate"],
        alt_text="A single empty ceramic bowl",
    )


def _spoon_brief() -> VisualBrief:
    return VisualBrief(
        concrete=True,
        concept_key="noun:spoon",
        scene_prompt="A single metal spoon centered on cream paper.",
        avoid_elements=["fork", "plate"],
        alt_text="A single metal spoon",
    )


def _png_bytes(tmp_path: Path) -> bytes:
    image = Image.new("RGB", (32, 32), (212, 163, 89))
    source = tmp_path / "raw.png"
    image.save(source, format="PNG")
    return source.read_bytes()


def _item(term: str, sense_id: str, translation: str) -> dict[str, object]:
    return {
        "term": term,
        "part_of_speech": "noun",
        "senses": [
            {
                "sense_id": sense_id,
                "translation": translation,
                "definition": f"A {translation}.",
                "seed_examples": [{"target": term, "english": f"Use the {translation}."}],
            }
        ],
    }


def _fork_brief() -> VisualBrief:
    return VisualBrief(
        concrete=True,
        concept_key="noun:fork",
        scene_prompt="A single silver fork centered on cream paper.",
        avoid_elements=["knife", "plate"],
        alt_text="A single silver metal fork",
    )


def _pass() -> VisionReport:
    return VisionReport(
        no_text=True,
        single_subject_or_legible_action=True,
        matches_gloss=True,
        notes="ok",
    )


def _write_fixture(tmp_path: Path, items: list[dict[str, object]] | None = None) -> Path:
    fixture = tmp_path / "vocab.json"
    fixture.write_text(
        json.dumps({"body": {"items": items or [_item("tenedor", "SENSE-FORK", "fork")]}}),
        encoding="utf-8",
    )
    return fixture
