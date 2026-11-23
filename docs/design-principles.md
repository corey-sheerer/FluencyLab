# System & Product Design Principles

This document defines the non-negotiable architectural invariants across `apps/web`, `services/api`, `agents/`, and `infra/`. Every new feature, schema, or agent must satisfy these principles.

---

## 1. Content & Domain Modeling Principles

- **Decouple Content from Study Modes:** Learning content `LearningObject` JSONs: `vocabulary`, `recipe`, `song_lyrics`, `exercise_set`) must remain completely agnostic to how it is practiced. Study modes `Flashcards`, `ShortStoryBuilder`, `ClozeDrill`, `TutorChat`) consume typed `LearningObject` schemas rather than maintaining mode-specific content copies.

- **Module-Scoped Portability (No Monolithic Master Dictionary):** Modules group ordered `object_ids` into self-contained, portable units. Cross-module learner progress `SRS` mastery) tracks against stable `sense_id` keys `sense_<lemma>_<pos>_<meaning>`), never array indexes or module-local IDs.

- **Disambiguate Words by Sense & Weight by Frequency:** A single word `lexeme_id`) can have multiple distinct meanings `sense_id`) within the same module. Conjugation/morphology metadata lives once on the lexeme; translations, icons, example sentences, and a 3-tier `frequency` tag `common`, `standard`, `rare`) live on each sense so flashcard sessions can weight high-utility meanings or filter out rare terms for beginners.

- **Separate Word Morphology from Module Practice Frames:** Store inherent grammatical traits (irregularities, gender, common tenses) on the vocabulary `lexeme`, while storing contextual sentence/conjugation patterns `practice_frames`, such as *tú imperatives* or *"tienes que + infinitive"* for cooking) on the `LearningModule` or `LearningObject` so AI card generators produce context-appropriate drills.

- **Global vs. Personal Content Lifecycle:** Every `LearningObject` declares `visibility` `global` | `personal`), `owner_user_id`, and `curation_status` `private` | `pending_review` | `approved`). Users can immediately import and study personal objects (custom songs, recipes, word lists) privately; promoting an object to `global` requires passing an automated Vertex AI **Content Quality Gate Agent** check for grammatical clarity, common vocabulary density, and appropriate slang/CEFR tagging.

- **Schema Versioning:** Every persisted `LearningObject` and `LearningModule` JSON carries an explicit `schema_version` `"1.0"`) so schemas can evolve safely without breaking older clients.

---

## 2. Backend & API Contract Principles

- **Vertical Domain Slices:** Organize backend features by business domain `modules`, `learning_objects`, `study`, `billing`, `users`), never horizontal technical folders at the top level.

- **OpenAPI as the Single Source of Truth:** Backend schemas `Pydantic v2` in Python, `dto.go` in Go) generate `openapi.json`, which generates `apps/web/src/api/`. Hand-written duplicate API types on the frontend are prohibited.

- **Uniform RFC 7807 Errors:** Every non-2xx API error—whether from FastAPI, Go, or a Vertex AI upstream failure—serializes as a deterministic `ProblemDetail` payload `status`, `error_code`, `title`, `detail`, `errors`).

- **FastAPI-to-Go Portability:** Keep Python `service.py` layers free of FastAPI/HTTP imports and raw dictionaries so any domain can be ported 1:1 to Go `handler.go` -> `service.go` -> `repository.go`) without altering wire contracts.

---

## 3. Vertex AI & Pedagogical Quality Principles

- **Specialized Agents Over Monolithic Prompts:** Never route distinct pedagogical tasks through a single generic LLM prompt. Use dedicated Vertex AI agents `PhraseEnrichmentAgent`, `GradedStoryAgent`, `GrammarCoachAgent`, `ContentQualityGateAgent`) with isolated prompts, tools, and evaluation suites.

- **Structured Outputs Everywhere:** Every agent call returning data to the UI or database must enforce a strict Pydantic `response_schema`. Free-form markdown is permitted only for conversational tutor turns.

- **Graceful Degradation:** If a Vertex AI call times out or hits `429` rate limits, the learner must still be able to study static `seed_examples` and cached flashcards without a broken screen.

---

## 4. Frontend, Visual & Mobile-First Principles

- **Mobile-First Ergonomics:** Design every screen for a `375px` mobile viewport first `dvh` units, `safe-area-inset-`* padding, `44px` minimum touch targets, `16px` minimum input font size) before expanding to desktop breakpoints.

- **DOM-Free State & Logic:** Keep TanStack Query hooks, Zustand stores, and spaced-repetition logic free of direct `window`, `document`, or `localStorage` calls so domain logic is portable to Capacitor or React Native.

- **Resilient Networking:** All frontend HTTP traffic flows through the centralized request sheet `src/lib/http/request.ts`) with exponential backoff retries on transient `4295xx` failures and immediate failure on `4xx` validation errors.

- **Semantic Theme & Permissive Icon Allowlist:**

  - UI colors use semantic CSS tokens `src/index.css`)—never hardcoded hex literals.

  - Icons use Iconify `prefix:name` strings) restricted strictly to zero-attribution permissive collections `lucide:*` [ISC], `tabler:*` [MIT], `fluent-emoji-flat:*` [MIT], `noto:*` [Apache-2.0], `phosphor:*` [MIT]). Never use `CC BY` icon sets `twemoji:*`, `game-icons:*`).

  - Icons are served via `@iconify/react` (browser-cached or static JSON collection bundled with `apps/web` for offline mobile use)—never uploaded individually to blob storage. Reserve GCS + Cloud CDN strictly for TTS audio pronunciations and custom raster module artwork.

---

## 5. Monetization & Security Principles

- **Provider-Agnostic Entitlements:** Gate features against an internal `Entitlement` model `plan_tier`, `status`, `ai_credits_remaining`), never directly against Stripe or Google Play SDK objects.

- **Predictable AI Unit Economics:** Meter every Vertex AI invocation in a `usage_ledger` (model, input/output tokens, estimated cost, user ID) against the user's monthly subscription credit allowance.

- **Zero-Secret Codebase & Least Privilege:** Authenticate GCP services exclusively via Application Default Credentials (ADC) and Workload Identity; provision dedicated per-service IAM accounts in Terraform with zero static JSON keys.