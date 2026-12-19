---
trigger: model_decision
description: "System and product design principles, ubiquitous language (Module, Resource, Lexeme, Sense, StudySense, SessionCard), bounded contexts, and architectural invariants for FluencyLab. Activate when designing features, data schemas, refactors, or reviewing architecture."
---

# FluencyLab Steering Documents & Design Principles

Before designing new features, data models, API contracts, or architectural refactors—and during full-feature code reviews—read the authoritative steering documents in `docs/`:

- **`docs/design-principles.md`** — Non-negotiable architectural invariants across `apps/web`, `services/api`, `agents/`, and `infra/`.
- **`docs/project-overview.md`** — Product vision, the three development paths (catalog resources, study tools, shared services), and roadmap context.
- **`docs/features/`** — Feature-specific design specifications (`03-flashcard-sessions.md`, `04-gcp-deployment-and-firestore-partitioning.md`, `05-flashcard-visual-assets.md`, `06-speak-audio-pipeline.md`, etc.).
- **`docs/local-development.md`** and **`docs/deployments.md`** — Local setup, emulators, and deployment procedures.

## Ubiquitous Language (Always Enforce)
Use one canonical name across docs, OpenAPI, Go, TypeScript, and UI (do not invent synonyms like `LearningObject` or `Material`):
- `Module`: Thematic container relating ordered `ResourceRef` entries; never copies resource bodies.
- `Resource`: Versioned learning document (`schema_version`, envelope metadata, and typed content body).
- `ResourceType`: Canonical enum (`vocabulary`, `song`, `recipe`, `story`, `lesson`, `exercise_set`).
- `Lexeme`: One target-language headword/entry with inherent part of speech and morphology.
- `Sense`: One disambiguated meaning of a lexeme (translation, definition, `frequency`, fallback icon, optional `visual_asset`, seed examples).
- `StudySense`: Normalized study-domain input mapped from any `Resource` that can feed shared study tools.
- `SessionCard`: Concrete prompt/answer card materialized for an active study session configuration.
