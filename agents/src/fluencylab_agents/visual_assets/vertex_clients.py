from __future__ import annotations

import os
from typing import Protocol, cast

from google import genai
from google.genai import types

from fluencylab_agents.visual_assets.brief_generator import brief_prompt
from fluencylab_agents.visual_assets.models import SenseInput, VisionReport, VisualBrief
from fluencylab_agents.visual_assets.review import qa_prompt

DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_IMAGEN_MODEL = "imagen-3.0-generate-002"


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
    region = os.environ["GCP_REGION"]
    gemini_model = os.environ.get("GEMINI_MODEL", DEFAULT_GEMINI_MODEL)
    imagen_model = os.environ.get("IMAGEN_MODEL", DEFAULT_IMAGEN_MODEL)
    return VertexClients(project_id, region, gemini_model, imagen_model)


class _ModelApi(Protocol):
    def generate_content(self, **kwargs: object) -> object: ...

    def generate_images(self, **kwargs: object) -> object: ...


def _models(client: object) -> _ModelApi:
    models_name = "models"
    return cast(_ModelApi, getattr(client, models_name))


def _generate_content(client: object, **kwargs: object) -> object:
    return _models(client).generate_content(**kwargs)


def _generate_images(client: object, **kwargs: object) -> object:
    return _models(client).generate_images(**kwargs)


def _response_text(response: object) -> str:
    text = getattr(response, "text", None)
    if not isinstance(text, str) or not text.strip():
        raise RuntimeError("Gemini returned an empty structured response")
    return text


def _image_bytes(response: object) -> bytes:
    images = getattr(response, "generated_images", None)
    if not isinstance(images, list) or not images:
        raise RuntimeError("Imagen returned no images")
    image = getattr(images[0], "image", None)
    payload = getattr(image, "image_bytes", None)
    if not isinstance(payload, bytes) or not payload:
        raise RuntimeError("Imagen returned no image bytes")
    return payload
