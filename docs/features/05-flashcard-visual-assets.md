# Feature 05: Flashcard Visual Assets (Hybrid Editorial Illustrations & Icon Fallback)

## Goal

Replace ambiguous, multi-object, and abstract UI icons on vocabulary flashcards with bespoke, style-consistent editorial illustrations tailored to each sense's concrete noun, verb, or visual adjective—while preserving validated Iconify icons as a zero-latency fallback for abstract words and newly parsed personal resources.

By the end of this feature:

1. `VocabularySense` supports an optional, environment-portable `visual_asset` alongside the existing `visual_icon` fallback.
2. Terraform provisions an immutable-cached GCS media bucket (with direct HTTPS in `dev` for near-zero idle cost and optional Cloud CDN in `prod`) and exports `VITE_MEDIA_BASE_URL` and `MEDIA_BUCKET_NAME`.
3. A repeatable batch pipeline in `agents/` generates style-locked `512×512` WebP illustrations via Vertex AI (Gemini brief + Imagen 3), produces a human review contact sheet, uploads approved assets to GCS under canonical concept keys, and patches catalog fixtures.
4. All 30 senses in the Cooking & Kitchen vocabulary fixture have reviewed, unambiguous visuals (and fixed fallback icon slugs).
5. Flashcards display illustrations in a legible editorial frame, hide the illustration on the prompt face in Spanish → English mode so recall is never spoiled, and fall back gracefully to `AppIcon` when offline or when a sense has no illustration yet.

---

## Why Hybrid Illustrations Instead of Icon-Only Mapping

Auditing `services/api/fixtures/sample_cooking/res_cooking_vocab_01.json` exposed four structural limits of stock Iconify collections (`lucide`, `tabler`, `fluent-emoji-flat`, `noto`, `phosphor`):

- **Multi-object conflation:** `tenedor` (fork) maps to `fluent-emoji-flat:fork-and-knife`, `plato` (plate) maps to `fluent-emoji-flat:plate-with-cutlery`, and `batir` (to whisk) maps to `lucide:utensils`.
- **Verbs and specific nouns lack icons:** Abstract UI symbols stand in for concrete actions and objects (`tabla de cortar` → `lucide:square`, `tapar` → `lucide:circle-dot`, `rallar` → `lucide:grip`, `retirar` → `lucide:undo-2`, `hervir` → `lucide:waves`, `cortar` → `lucide:scissors`, `pelar` → `lucide:apple`, `azúcar` → `fluent-emoji-flat:candy`).
- **Duplicate icons across distinct words:** `picar` and `cuchillo` share `fluent-emoji-flat:kitchen-knife`; `sofreír` and `calentar` share `lucide:flame`; `freír` and `sartén` share `fluent-emoji-flat:shallow-pan-of-food`.
- **Silent broken slugs:** `lucide:bowl` and `lucide:pepper` pass regex validation (`^lucide:[a-z0-9-]+$`) even though neither icon exists in Lucide, rendering blank space at runtime.

### Visual Strategy

| Content Category | Primary Visual | Fallback |
| :--- | :--- | :--- |
| Curated global concrete nouns, action verbs, visual adjectives | Bespoke `512×512` WebP editorial illustration on GCS/CDN | Validated `visual_icon` |
| Abstract global senses (e.g., `paso`, `receta`, future conjunctions/prepositions) | Validated `visual_icon` (or custom illustration only if a clear visual exists) | `lucide:sparkles` |
| Future user-parsed personal resources (Path 3: songs, recipes, stories) | Lookup existing illustration by canonical `concept_key` ($0 reuse) | Validated `visual_icon` |

This aligns directly with `docs/design-principles.md` (*"Icons render via `@iconify/react`; reserve GCS + Cloud CDN for TTS audio and custom raster artwork"*).

---

## Architecture & Core Invariants

### 1. Portable `visual_asset` Schema (Zero Hardcoded Cloud URLs)

Never store full `https://storage.googleapis.com/<bucket>/...` URLs in Firestore documents or fixtures—that couples data to one GCP project/environment and violates `AGENTS.md`.

Instead, add an **optional** `visual_asset` field to `VocabularySense` (keeping `schema_version: "1.0"` backwards-compatible and `visual_icon` required as the fallback):

```json
{
  "sense_id": "SENSE-F2CD82762544E925",
  "context_tag": "cookware",
  "translation": "fork",
  "definition": "A fork used to lift, turn, or eat food.",
  "frequency": "common",
  "visual_icon": "tabler:tools-kitchen-2",
  "visual_asset": {
    "path": "senses/editorial-v1/noun-fork-9c41e8a2.webp",
    "concept_key": "noun:fork",
    "alt": "A single silver metal fork",
    "style_version": "editorial-v1"
  },
  "seed_examples": [
    {
      "target": "Voltea el huevo con el tenedor.",
      "english": "Flip the egg with the fork."
    }
  ]
}
```

**Validation rules (`VisualAsset` Go value object in `services/api/internal/domains/catalog/model.go`):**

- `path`: required, relative content-hashed WebP path matching `^senses/[a-z0-9-]+/[a-z0-9-]+-[0-9a-f]{8}\.webp$` (no leading `/`, no `..`, no scheme or host). The first directory must equal `style_version` (`senses/<style_version>/...`).
- `concept_key`: required, normalized `<pos>:<concept_slug>` matching `^(noun|verb|adjective|adverb|other):[a-z0-9]+(?:_[a-z0-9]+)*$` so future resources and Path 3 text parsing can reuse assets across modules at $0 cost.
- `alt`: required, trimmed non-empty English visual description, max 140 characters. Do not reject alt text that contains the Spanish headword. Cognates and homographs (`panda`, `chocolate`, `pan` / bread) are legitimate English, and anti-spoiler behavior belongs to the flashcard UI (Chunk 4 omits the illustration from the DOM on unrevealed Spanish → English prompts).
- `style_version`: required, matching `^[a-z0-9-]+$` (initially `editorial-v1`), and equal to the style directory in `path`.

**URL resolution on the client (`apps/web`):**

- `apps/web/src/config/env.ts` adds optional `VITE_MEDIA_BASE_URL` (validated URL, defaulting to `""` for offline/local dev without GCS).
- `resolveMediaUrl(asset.path)` joins `VITE_MEDIA_BASE_URL` (trailing slash stripped) with `asset.path`. When `VITE_MEDIA_BASE_URL` is empty or the `<img>` fails to load, the UI falls back silently to `AppIcon` with `visual_icon`.

### 2. Concept-Level Asset Reuse

Keying assets by `concept_key` + `style_version` + 8-char content hash rather than `sense_id` gives two benefits:

1. **Cross-resource reuse:** When a later recipe or song extracts `cuchara` (`noun:spoon`) or `picar` (`verb:chop_food`), the pipeline looks up `agents/assets/manifest.json` (and later Firestore `media_assets/{style_version}_{concept_key}`) and reuses the existing WebP asset with zero extra generation cost.
2. **Immutable CDN caching:** Every regeneration produces a new 8-character content hash in `path`, allowing `Cache-Control: public, max-age=31536000, immutable` on GCS/CDN without cache-invalidation churn.

### 3. Art Direction & Prompt Rules (`editorial-v1` — Modern Clean Editorial Vector)

Illustrations use a locked **Modern Clean Editorial Vector** style tailored to FluencyLab's **Warm Editorial Paper** design system (`src/index.css`), chosen for instant silhouette readability at `96px–144px`, tight cross-module consistency (cooking, zoo/animals, travel, songs), and small WebP payloads:

- **Medium & style:** Modern mid-century editorial flat vector spot illustration—clean smooth geometric-organic shapes, bold uncluttered color blocking, minimal flat shading, soft matte finish, **no** photorealism, **no** heavy cartoon outlines, **no** 3D gloss, and **no** sketchy cross-hatching.
- **Locked palette:**
  - Background: solid flat warm cream paper (`#FAF7F2`) harmonizing with `--background` / `--card`
  - Primary accents: terracotta (`#C26D4A`), warm ochre (`#D4A359`), olive (`#5D7A52`), soft slate-steel (`#8A95A2`), and deep espresso (`#2E2620`) for dark accents
  - Human hands in verb scenes: use natural varied warm skin tones (not terracotta) so hands stay clearly distinct from terracotta cookware or ingredients
- **Composition:** Single centered subject or action, 1:1 square (`512×512` WebP, quality 85, target 10–25 KB), ~15% breathing margin on all sides so nothing clips inside rounded frames, readable at a glance at `96×96` pixels.
- **Single-object rule (nouns):** A single utensil, animal, or ingredient must appear completely alone. Prompts for `fork`, `spoon`, `knife`, or `plate` explicitly exclude other cutlery or place settings. Animal/nature nouns (e.g. a future zoo set) depict a single full-body animal in clean side profile with at most a minimal flat olive ground shape beneath its feet—no zoo fences or busy backgrounds.
- **Action-first rule (verbs):** Verbs must depict the physical motion or resulting physical state—never a static unrelated tool:
  - `picar` (to chop / mince): knife dicing onion/garlic into fine pieces on a wooden board
  - `cortar` (to cut): knife slicing a vegetable cleanly in half
  - `pelar` (to peel): hand using a vegetable peeler removing skin from a potato
  - `rallar` (to grate): hand grating a block of cheese on a metal box grater with shreds falling
  - `batir` (to whisk / beat): wire whisk actively beating eggs into a frothy mixture in a bowl
  - `mezclar` (to mix): wooden spoon stirring flour and egg together in a bowl with swirl motion
  - `sofreír` (to sauté): translucent chopped onions glistening gently in olive oil in a skillet over low flame
  - `freír` (to fry): egg sizzling with crispy edges in hot oil in a frying pan
  - `hervir` (to boil): pot of vigorously bubbling water with rising steam
  - `tapar` (to cover): hand lowering a lid onto a simmering pot
  - `verter` (to pour): pitcher/ladle pouring golden broth in a steady stream into a pot
  - `sazonar` (to season): fingers sprinkling salt and cracked pepper over food
  - `hornear` (to bake): open oven door showing a golden dish baking inside with warm glow
  - `retirar` (to remove): slotted spoon / tongs lifting cooked food out of a pan
  - `añadir` (to add): hand dropping chopped garlic into a hot pan
  - `calentar` (to heat up): skillet warming over a gentle stove flame with heat waves
- **Strict no-text rule:** Zero letters, numbers, labels, arrows, speech bubbles, or watermarks.

### 4. Flashcard Visibility & Anti-Spoiler Behavior

A clear illustration of a spoon or a whisking action communicates meaning instantly. Showing it on the front face when testing Spanish → English recall would give away the answer before the learner retrieves it.

| Setup (`spanishSide`) | Unrevealed Prompt Face | Answer / Revealed Face |
| :--- | :--- | :--- |
| **English → Spanish** (`spanishSide: "back"`) | **Show illustration** (reinforces English concept without spoiling Spanish) | **Show illustration** |
| **Spanish → English** (`spanishSide: "front"`) | **Hide illustration** (do not spoil the English translation) | **Reveal illustration** alongside the answer |

Mode-specific rules:

- **Normal:** In Spanish → English, the front hides the illustration; flipping the card reveals it on the back. In English → Spanish, it appears on both faces.
- **Write & Speak:** In Spanish → English, the illustration stays hidden until `showDetails` becomes `true` (after a graded attempt or **Show answer**). In English → Spanish, it is visible immediately on the prompt face.
- **Accessibility anti-spoiler:** On faces where the illustration is hidden, it is omitted from the DOM (not just visually hidden with CSS). When visible alongside the English translation or English prompt, render with `alt=""` (`aria-hidden="true"`) when decorative next to the explicit English text, or `alt={asset.alt}` only when it does not spoil an unrevealed answer.
- **Dark mode framing:** Warm cream spot illustrations sit inside a soft warm-paper rounded frame (`rounded-2xl border border-border bg-[oklch(0.97_0.01_85)] p-1.5`) so they stay legible and intentional in both light and dark themes rather than clashing with deep espresso dark cards.

---

## Chunk 1: Contract, Schema & Fallback Icon Hygiene (`services/api`, `apps/web`)

### Build

1. **OpenAPI contract (`services/api/openapi.json`):**
   - Add `VisualAsset` schema (`path`, `concept_key`, `alt`, `style_version`, `additionalProperties: false`).
   - Add optional `visual_asset` property (nullable/omitted when absent) to `VocabularySense`.
   - Regenerate frontend API types via `make web-api-types`.
2. **Go domain model & validation (`services/api/internal/domains/catalog/`):**
   - Add `VisualAsset` struct and `.Validate()` method in `model.go`, invoked from `VocabularySense.Validate()` when `VisualAsset != nil`.
   - Keep `MemoryRepository` and `FirestoreRepository` round-tripping `visual_asset` (`omitempty` in JSON/Firestore tags so existing documents without it remain valid).
   - Add unit tests in `model_test.go` / `service_test.go` covering valid `visual_asset`, path traversal rejection (`../`), URL rejection (`https://...`), invalid `concept_key`, and missing `alt`.
3. **Frontend catalog & study adapters (`apps/web/src/`):**
   - Extend `VocabularySense` Zod schema in `src/domains/catalog/schemas.ts` (type-checked against generated `src/api/schema.ts`).
   - Add `visualAsset: StudyVisualAsset | null` to `StudySense` (`src/domains/study/studySense.ts`) and `SessionCard` (`src/domains/study/deckBuilder.ts`), mapped in the Anti-Corruption Layer (`src/app/toStudySenses.ts`).
4. **Fix broken fallback icons in `res_cooking_vocab_01.json` & lock against regressions:**
   - Replace non-existent slugs (`lucide:bowl` → `lucide:soup`, `lucide:pepper` → `lucide:flame` or `fluent-emoji-flat:hot-pepper` / verified Iconify slug) and improve obvious fallback mismatches (`tabla de cortar`, `tapar`, `rallar`).
   - Add a Vitest check in `apps/web` (where `@iconify-json/*` is installed) ensuring every fixture `visual_icon` exists in the Iconify collection whose JSON `prefix` matches the slug. Do not run that check from `services/api`, and do not treat `phosphor:` as `@iconify-json/ph` (`ph:`).

### Verify

- `services/api`: `gofmt -s -l .`, `go vet ./...`, `golangci-lint run ./...`, `go test -race -v ./...`.
- `apps/web`: `make web-api-types`, `npm run typecheck`, `npm run lint`, `npm run test`.

---

## Chunk 2: Media Storage Infrastructure (`infra/`)

### Build

1. **Reusable module `infra/modules/media_assets/`:**
   - Provision `google_storage_bucket` (uniform bucket-level access, public read via `google_storage_bucket_iam_member` for `roles/storage.objectViewer` on `allUsers`, versioning enabled in `prod`, `force_destroy` disabled in `prod`).
   - Configure bucket CORS for `GET`/`HEAD` from `var.cors_origins` (composed from `module.web_hosting.web_origin` + local dev origins).
   - Add an optional `enable_cdn` boolean (`false` in `dev` to avoid idle Cloud Load Balancer costs of ~$18/mo; `true` when ready for `prod` global edge caching):
     - When `enable_cdn = false`, output `media_base_url = "https://storage.googleapis.com/${bucket.name}"`.
     - When `enable_cdn = true`, provision a Cloud CDN-backed HTTPS backend bucket + URL map and output the CDN HTTPS origin.
   - Grant the curator/CI principal (not the runtime Cloud Run API service account, which only needs read/metadata access) `roles/storage.objectAdmin` on this bucket only.
2. **Environment composition (`infra/envs/dev/` & `infra/envs/prod/`):**
   - Add `module "media_assets"` in both `main.tf` files (parameterized via `var.media_bucket_name` / `var.env`; zero hardcoded project IDs or bucket names).
   - Export `VITE_MEDIA_BASE_URL` and `MEDIA_BUCKET_NAME` in `infra/envs/dev/outputs.tf` and `infra/envs/prod/outputs.tf`.
   - Document `VITE_MEDIA_BASE_URL` in `docs/deployments.md` and `apps/web/.env.example` (if present) / `docs/local-development.md`.

### Verify

- `terraform fmt -check -recursive`
- `tflint --recursive`
- `terraform -chdir=infra/envs/dev init -backend=false && terraform -chdir=infra/envs/dev validate`
- `terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod validate`

---

## Chunk 3: Batch Illustration Pipeline & Cooking Pilot (`agents/`)

### Build

1. **Bootstrap `agents/` Python workspace:**
   - Add `agents/pyproject.toml` managed by `uv` with `google-genai`, `google-cloud-storage`, `pillow`, `pydantic`, plus dev tools (`ruff`, `mypy`, `pytest`).
   - Organize under `agents/src/fluencylab_agents/visual_assets/`, `agents/prompts/visual_assets/`, and `agents/evals/visual_assets/`.
2. **Two-step structured generation pipeline (`fluencylab_agents.visual_assets`):**
   - **Step 1 — Scene Brief (`brief_generator.py`):** Calls Gemini with a strict Pydantic `response_schema` (`VisualBrief`: `concrete: bool`, `concept_key: str`, `scene_prompt: str`, `avoid_elements: list[str]`, `alt_text: str`). Abstract words return `concrete = false` and skip image generation cleanly.
   - **Step 2 — Image Render (`image_generator.py`):** Calls Vertex AI Imagen 3 (`1:1` aspect ratio) combining the locked `editorial-v1` style prompt (`agents/prompts/visual_assets/editorial_v1.md`) with `scene_prompt` and negative instructions (`avoid_elements`, no text/letters/watermarks, single subject for nouns).
   - **Step 3 — Post-processing (`processor.py`):** Resizes to `512×512`, converts to WebP (`quality=85`), verifies file size (`<= 60 KB`), computes an 8-char SHA-256 prefix, and writes to a local staging directory.
   - **Step 4 — Automated QA + Human Contact Sheet (`review.py`):**
     - Runs a lightweight Gemini Vision check on each generated WebP asserting: (a) zero visible text/letters, (b) single unambiguous object for nouns or legible action for verbs, (c) matches English gloss without extra cutlery/objects. Flags failures for automatic retry (max 1 retry) or human attention.
     - Generates a self-contained local HTML contact sheet displaying every word, translation, `concept_key`, generated image (at both `144px` and `96px` preview sizes), and QA notes for fast visual sign-off.
   - **Step 5 — Publish & Manifest Sync (`publisher.py`):**
     - Uploads approved WebP files to `gs://$MEDIA_BUCKET_NAME/senses/editorial-v1/...` with `Content-Type: image/webp` and `Cache-Control: public, max-age=31536000, immutable`.
     - Updates `agents/assets/manifest.json` keyed by `(style_version, concept_key)` so subsequent runs skip already-approved concepts.
     - Patches target vocabulary fixture JSON (`res_cooking_vocab_01.json`) with `visual_asset` blocks.
3. **CLI guardrails:**
   - `uv run fluencylab-visuals generate --fixture ../services/api/fixtures/sample_cooking/res_cooking_vocab_01.json --dry-run`
   - Flags: `--dry-run`, `--only <sense_id>`, `--regenerate <concept_key>`, `--max-cost-usd <float>` (default `5.00`), `--publish`.
   - Zero hardcoded cloud IDs: reads `GCP_PROJECT_ID`, `GCP_REGION`, and `MEDIA_BUCKET_NAME` from environment variables; authenticates via ADC.
4. **Cooking module pilot:**
   - Run the pipeline against the 30 senses in `res_cooking_vocab_01.json` (estimated total cost: ~$1.00–$1.50 including any retries).
   - Review the contact sheet, regenerate any ambiguous verb or multi-utensil image, upload approved WebP assets to `dev` GCS, and republish the fixture to `dev` Firestore via `cmd/publish-catalog --apply`.

### Verify

- `agents/`:
  - `uv run ruff check .`
  - `uv run ruff format --check .`
  - `uv run mypy --strict src`
  - `uv run pytest -v` (unit tests with mocked Gemini/Imagen/GCS clients covering manifest reuse, abstract-word skip, path/hash formatting, cost-cap abort, and fixture patching)
- Visual QA: inspect the Cooking contact sheet and confirm `tenedor` shows only a fork, `cuchara` shows only a spoon, `cuchillo` shows only a knife, and action verbs (`picar`, `rallar`, `batir`, `pelar`, `tapar`, `hervir`, `sofreír`, `verter`) are unmistakably distinct.

---

## Chunk 4: Flashcard Media Frame, Anti-Spoiler Visibility & Preloading (`apps/web`)

### Build

1. **Media config & URL helper (`apps/web/src/config/env.ts`, `apps/web/src/lib/media/resolveMediaUrl.ts`):**
   - Parse optional `VITE_MEDIA_BASE_URL` in `env.ts`.
   - Export `resolveMediaUrl(path: string, baseUrl?: string): string | null` (DOM-agnostic, unit-testable).
2. **`SenseVisual` component (`apps/web/src/domains/study/components/SenseVisual.tsx`):**
   - Accepts `asset: StudyVisualAsset | null`, `icon: string`, and `size` / layout props.
   - When `asset` resolves to a valid URL, renders `<img>` (`loading="eager"`, `decoding="async"`, `rounded-2xl`, `size-24 sm:size-36`) inside a warm-paper inset frame (`border border-border bg-[oklch(0.97_0.01_85)] p-1.5`).
   - Tracks load failure per `url` in local state: on `onError`, automatically falls back to `<AppIcon icon={resolvePermissiveIcon(icon)} />` in the existing circular badge—never showing a broken image icon.
   - When `asset` is `null` or `VITE_MEDIA_BASE_URL` is unset, renders `<AppIcon />` directly.
3. **Anti-spoiler visibility in `FlashcardFace.tsx` & `FlashcardSession.tsx`:**
   - Derive `showVisual` cleanly from card direction and reveal state:
     - `card.answerLanguage === "es"` (English on front → Spanish answer): `showVisual = true` on both prompt and reveal.
     - `card.answerLanguage === "en"` (Spanish on front → English answer): `showVisual = showDetails` (hidden on front prompt; revealed on back flip in Normal and upon check/grade/Show answer in Write and Speak).
   - Keep `h-[22rem] max-w-xl` card geometry stable across mobile (`375px`) and desktop so hiding/revealing the visual does not shift outer card height or break touch targets (`>= 44px`).
4. **Next-card image preloading:**
   - Add a small injected/isolated preloader adapter (keeping domain logic DOM-agnostic per `docs/design-principles.md`) that preloads `cards[index + 1]?.visualAsset` while the current card is displayed so transitions feel instant on mobile.

### Verify

- Unit & component tests (`apps/web`):
  - `resolveMediaUrl` joins base URL + relative path safely and returns `null` when base URL is empty.
  - `SenseVisual` renders `<img>` when URL resolves, and falls back to `AppIcon` when `onError` fires or `asset` is `null`.
  - `FlashcardSession` behavioral tests:
    - In Spanish → English (`spanishSide: "front"`), the illustration is **absent** on the unflipped Normal front, ungraded Write front, and ungraded Speak front, and **appears** once flipped / checked / graded / revealed.
    - In English → Spanish (`spanishSide: "back"`), the illustration is **present** immediately on the prompt face and stays visible after reveal.
- `apps/web` quality gates:
  - `npm run typecheck`
  - `npm run lint`
  - `npm run test`
- Manual browser verification (desktop & `375px` mobile, Light & Dark mode):
  - Run a 10-card Normal, Write, and Speak session in Cooking & Kitchen with Spanish on front (verify zero spoilers before reveal, crisp illustration on reveal) and Spanish on back (verify immediate visual cue on prompt).
  - Simulate an offline/blocked media URL and confirm clean fallback to `AppIcon`.

---

## Cost & Operational Guardrails

- **Generation cost:** ~$0.02–$0.04 per image on Vertex AI Imagen 3 (~$1.00–$1.50 for the 30-word Cooking module; ~$30–$40 per 1,000 new unique concepts). Concept-key deduplication avoids paying twice for shared words across future modules, recipes, and songs.
- **Hosting cost:** 1,000 `512×512` WebP images ≈ 25 MB total (< $0.01/month GCS storage). Direct GCS HTTPS in `dev` keeps idle cost at $0; Cloud CDN is enabled in `prod` only when traffic warrants it.
- **No runtime latency or browser LLM exposure:** All generation runs offline in `agents/` batch jobs; learners only fetch static WebP files with 1-year immutable caching.

---

## Done When

1. Chunks 1 through 4 are merged in order.
2. All 30 Cooking & Kitchen senses have reviewed visuals published to `dev` GCS and Firestore, with zero broken fallback icon slugs.
3. Spanish → English sessions keep prompts spoiler-free until reveal, while English → Spanish sessions display the illustration immediately.
4. All verification checks pass across `services/api`, `apps/web`, `agents/`, and `infra/`.
