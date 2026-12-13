from __future__ import annotations

import hashlib
import io
from pathlib import Path

from PIL import Image, ImageOps

from fluencylab_agents.visual_assets.models import build_asset_path

WEBP_MAX_BYTES = 60 * 1024
CANVAS = (512, 512)
CREAM = (250, 247, 242, 255)


class ImageProcessingError(ValueError):
    """The rendered image could not be stored as a small square WebP."""


def process_webp(
    image_bytes: bytes,
    *,
    style_version: str,
    concept_key: str,
    staging_dir: Path,
) -> tuple[str, str, bytes]:
    image = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    flat = _on_cream_square(image).convert("RGB")
    encoded = _encode_under_limit(flat)
    digest = hashlib.sha256(encoded).hexdigest()[:8]
    object_path = build_asset_path(style_version, concept_key, digest)
    destination = staging_dir / object_path
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(encoded)
    return object_path, digest, encoded


def _on_cream_square(image: Image.Image) -> Image.Image:
    contained = ImageOps.contain(image, CANVAS, Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", CANVAS, CREAM)
    offset = ((CANVAS[0] - contained.width) // 2, (CANVAS[1] - contained.height) // 2)
    canvas.paste(contained, offset, contained)
    return canvas


def _encode_under_limit(image: Image.Image) -> bytes:
    for quality in range(85, 39, -5):
        buffer = io.BytesIO()
        image.save(buffer, format="WEBP", quality=quality, method=6)
        payload = buffer.getvalue()
        if len(payload) <= WEBP_MAX_BYTES:
            return payload
    raise ImageProcessingError(f"WebP stayed above {WEBP_MAX_BYTES} bytes")
