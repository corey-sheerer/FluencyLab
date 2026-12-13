from __future__ import annotations

import os
import time
from collections.abc import Callable
from typing import Protocol, TypeVar, cast

from google import genai
from google.genai import errors as genai_errors
from google.genai import types

from fluencylab_agents.visual_assets.brief_generator import brief_prompt
from fluencylab_agents.visual_assets.models import SenseInput, VisionReport, VisualBrief
from fluencylab_agents.visual_assets.review import qa_prompt

DEFAULT_GEMINI_MODEL = "gemini-3.8-flash"
DEFAULT_IMAGEN_MODEL = "gemini-3.1-flash-image"
DEFAULT_VERTEX_LOCATION = "global"
_RETRY_DELAYS_SECONDS = (10.0, 20.0, 35.0, 50.0, 65.0)
_T = TypeVar("_T")


class VertexClients:
    def __init__(self, project_id: str, region: str, gemini_model: str, imagen_model: str) -> None:
        self._client = genai.Client(vertexai=True, project=project_id, location=region)
        self._gemini = gemini_model
        self._imagen = imagen_model

    def generate(self, sense: SenseInput) -> VisualBrief:
        response = _generate_content(
            self._client,
            model=self._gemini,
            contents=brief_prompt(sense),
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json",
                response_schema=VisualBrief,
            ),
        )
        text = _response_text(response)
        return VisualBrief.model_validate_json(text)

    def generate_image(self, prompt: str) -> bytes:
        if self._imagen.startswith("gemini-"):
            response = _generate_content(
                self._client,
                model=self._imagen,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_modalities=["IMAGE"],
                    image_config=types.ImageConfig(aspect_ratio="1:1"),
                ),
            )
            return _inline_image_bytes(response)
        response = _generate_images(
            self._client,
            model=self._imagen,
            prompt=prompt,
            config=types.GenerateImagesConfig(
                number_of_images=1,
                aspect_ratio="1:1",
            ),
        )
        return _image_bytes(response)

    def review(self, image: bytes, sense: SenseInput, brief: VisualBrief) -> VisionReport:
        response = _generate_content(
            self._client,
            model=self._gemini,
            contents=[
                types.Part.from_bytes(data=image, mime_type="image/webp"),
                qa_prompt(sense, brief),
            ],
            config=types.GenerateContentConfig(
                temperature=0,
                response_mime_type="application/json",
                response_schema=VisionReport,
            ),
        )
        return VisionReport.model_validate_json(_response_text(response))


class VertexImageAdapter:
    def __init__(self, clients: VertexClients) -> None:
        self._clients = clients

    def generate(self, prompt: str) -> bytes:
        return self._clients.generate_image(prompt)


def clients_from_env() -> VertexClients:
    project_id = os.environ["GCP_PROJECT_ID"]
    region = os.environ.get("VERTEX_LOCATION") or DEFAULT_VERTEX_LOCATION
    gemini_model = os.environ.get("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
    imagen_model = os.environ.get(
        "IMAGE_MODEL", os.environ.get("IMAGEN_MODEL", DEFAULT_IMAGEN_MODEL)
    )
    return VertexClients(project_id, region, gemini_model, imagen_model)


class _ModelApi(Protocol):
    def generate_content(self, **kwargs: object) -> object: ...

    def generate_images(self, **kwargs: object) -> object: ...


def _models(client: object) -> _ModelApi:
    models_name = "models"
    return cast(_ModelApi, getattr(client, models_name))


def _generate_content(client: object, **kwargs: object) -> object:
    return _with_backoff(lambda: _models(client).generate_content(**kwargs))


def _generate_images(client: object, **kwargs: object) -> object:
    return _with_backoff(lambda: _models(client).generate_images(**kwargs))


def _with_backoff(call: Callable[[], _T]) -> _T:
    for delay in (*_RETRY_DELAYS_SECONDS, None):
        try:
            return call()
        except genai_errors.APIError as exc:
            code = getattr(exc, "code", None)
            if code not in {429, 503} or delay is None:
                raise
            time.sleep(delay)
    raise RuntimeError("unreachable retry state")


def _response_text(response: object) -> str:
    text = getattr(response, "text", None)
    if not isinstance(text, str) or not text.strip():
        raise RuntimeError("Gemini returned an empty structured response")
    return text


def _inline_image_bytes(response: object) -> bytes:
    parts = getattr(response, "parts", None)
    if isinstance(parts, list):
        for part in parts:
            inline = getattr(part, "inline_data", None)
            payload = getattr(inline, "data", None)
            if isinstance(payload, bytes) and payload:
                return payload
    raise RuntimeError("Gemini image model returned no image bytes")


def _image_bytes(response: object) -> bytes:
    images = getattr(response, "generated_images", None)
    if not isinstance(images, list) or not images:
        raise RuntimeError("Imagen returned no images")
    image = getattr(images[0], "image", None)
    payload = getattr(image, "image_bytes", None)
    if not isinstance(payload, bytes) or not payload:
        raise RuntimeError("Imagen returned no image bytes")
    return payload
