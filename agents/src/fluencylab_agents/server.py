"""Shared FastAPI HTTP entrypoint for the FluencyLab Vertex AI agent runtime."""

from __future__ import annotations

from fastapi import FastAPI

from fluencylab_agents.resource_creators.registry import CreatorRegistry
from fluencylab_agents.resource_creators.router import build_router
from fluencylab_agents.resource_creators.vocabulary import register_vocabulary_creator


def build_default_registry() -> CreatorRegistry:
    """Build the default CreatorRegistry with lazy creator registrations."""
    registry = CreatorRegistry()
    register_vocabulary_creator(registry)
    return registry


def create_app(registry: CreatorRegistry | None = None) -> FastAPI:
    """Create the shared FastAPI application for FluencyLab Vertex AI agents."""
    application = FastAPI(
        title="FluencyLab Vertex AI Agent Runtime",
        version="0.1.0",
    )

    @application.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        """Liveness probe that does not initialize Vertex AI."""
        return {"status": "ok"}

    active_registry = registry if registry is not None else build_default_registry()
    application.include_router(build_router(active_registry))

    # Extension seam (#12): mount visual_assets/router.py on this shared FastAPI app.

    return application


app = create_app()
