# Project Steering Document: FluencyLab

> **Purpose:** Blueprint and engineering guardrails for building **FluencyLab**—a modular, multi-tenant language learning platform on Google Cloud.

---

## Vision Statement

**FluencyLab** is an extensible, AI-assisted language learning platform designed to help learners build real-world fluency through content they actually care about. It evolves directly from **Trial 1 (*Vocabulario Latino*)**—keeping the proven master-vocabulary deduplication, topic grouping, dynamic verb conjugation, and contextual sentence practice that worked well in Trial 1, while rebuilding the foundation for scale, multi-tenancy, subscriptions, and long-term extensibility.

At its core, FluencyLab is built around **modularization at every layer**:
1. **Composable Learning Objects:** Continuously introduce new, self-contained learning object types into a polymorphic NoSQL schema—starting with **vocabulary topics**, **parsed song lyrics**, and **interactive exercises**, and expanding seamlessly to **recipes**, **dialogues**, **short stories**, and **audio drills**.
2. **Thematic Modules (Bundles):** Down the road, group multiple learning objects together into cohesive **Modules** (for example, a *Cooking* module that combines authentic recipes, kitchen vocabulary, imperative/verb exercises, and cultural notes into a single guided experience).
3. **Progression, Mastery & Ranking:** Over time, layer longitudinal **progress tracking**, **spaced-repetition (SRS) mastery**, **streaks**, and **community/personal rankings** across learning objects and modules.
4. **Dialect & Language Extensibility:** Launch with **Latin American Spanish (`es-419`)**, while parameterizing locale/dialect from day one to expand smoothly into **Spain Spanish (`es-ES`)** and additional languages.

### Underlying Technology Stack
- **Frontend:** React + TypeScript + **Vite**, styled with **Ant Design (`antd`)** for application shell/CRUD workflows and **Tailwind CSS + `motion`** for interactive study surfaces, hosted globally on **Firebase Hosting**.
- **Backend API:** **Go** HTTP service running on **Cloud Run** (handling Firebase Auth verification, Firestore caching, Stripe subscriptions/webhooks, quota metering, and job orchestration).
- **AI & Agents:** Specialized **Vertex AI Agents (Python ADK)** and Gemini structured-output pipelines, decoupled via **Cloud Tasks** for asynchronous processing (e.g., Lyrics Parser, Topic Curator, Exercise Generator, Adaptive Tutor).
- **Data & Media:** **Cloud Firestore** (polymorphic NoSQL learning objects, user vocab/SRS, sessions, global AI cache) + **Cloud Storage / CDN** (shared visual/icon/audio assets).
- **Infrastructure & Delivery:** **Terraform** IaC and **GitHub Actions** CI/CD inside a single monorepo (`fluencylab`).

---

## 1. Core Architectural Principles

1. **Decouple Content from Practice ("Content × Mode"):**
   - **Content (`materials`)** is stored as polymorphic learning objects in Firestore (`topic`, `song`, future: `recipe`, `dialogue`, `story`) and can later be grouped into composite **Modules**.
   - **Practice Modes** (Flashcards, Lyric Reader, Lyric Cloze, Conjugation Sprint, Adaptive Review) register against supported content kinds rather than hardcoding views.
2. **Locale & Dialect-Aware from Day One (Starting with `es-419`):**
   - Launch with **Latin American Spanish (`es-419`)** as the default locale (e.g., *ustedes* instead of *vosotros*, Latin American vocabulary and song slang).
   - Parameterize `dialect` / BCP-47 `locale` across user preferences, materials, AI prompts, language configs (pronouns, tenses, POS types), and `ai_cache` keys so expanding to **Spain Spanish (`es-ES`)** or entirely new languages (`pt-BR`, `fr-FR`, etc.) requires configuration/content—not a schema or backend rewrite.
3. **Server-Authoritative AI, Billing & Quotas:**
   - No LLM keys or direct Gemini calls in the browser.
   - All AI operations pass through the **Go API** (auth verification → subscription/quota check → global cache lookup → Vertex AI invocation/queueing).
4. **Cache-First AI Economics:**
   - Conjugations, example sentences, and parsed public songs are cached globally (`ai_cache`) so repeat practices load instantaneously and cost $0 in incremental tokens.
5. **Async-First for Heavy Agent Work:**
   - Multi-step tasks (parsing full song lyrics, curating a 50-word topic) run asynchronously via Cloud Tasks and stream status (`processing` → `ready`) to the React UI via Firestore `onSnapshot`.

---

## 2. Repository Setup (Monorepo)

Recommended single GitHub repository layout:

```text
fluencylab/
├── apps/
│   └── web/                        # React + Vite + TypeScript + Ant Design + Tailwind CSS
│       ├── src/
│       │   ├── theme/              # Ant Design ConfigProvider tokens & palette
│       │   ├── modules/            # Pluggable Practice Modules (flashcards, lyrics, etc.)
│       │   ├── features/           # Auth, Vocab, Billing, Materials
│       │   └── generated/          # TS types generated from /schemas
│       ├── vite.config.ts          # Vite bundler, /api proxy to :8080, vendor chunking
│       └── package.json
├── services/
│   └── api/                        # Go HTTP service (Cloud Run)
│       ├── cmd/server/main.go
│       ├── internal/
│       │   ├── auth/               # Firebase ID token verification middleware
│       │   ├── billing/            # Stripe Checkout, Portal, Webhook verification
│       │   ├── quota/              # Firestore transactional usage metering
│       │   ├── cache/              # Global ai_cache lookup/write
│       │   ├── handlers/           # REST handlers (/v1/materials, /v1/practice, etc.)
│       │   ├── agents/             # Client to Vertex AI Agent Engine / Gemini + Cloud Tasks
│       │   └── models/             # Go structs generated from /schemas
│       ├── Dockerfile
│       └── go.mod
├── agents/                         # Specialized Vertex AI Agents (Python ADK)
│   ├── lyrics_parser/              # Song line segmentation, natural translation, idiom & vocab extraction
│   ├── topic_curator/              # Theme refinement, deduplicated JSON topic generation
│   ├── exercise_generator/         # Conjugations & contextual cloze generation
│   └── adaptive_tutor/             # Cross-material weak-spot curation
├── schemas/                        # Single source of truth (JSON Schema / OpenAPI)
│   ├── openapi.yaml
│   └── materials/
│       ├── topic.schema.json
│       └── song.schema.json
├── firebase/
│   ├── firebase.json               # Hosting rewrites (/api/** -> Cloud Run)
│   ├── firestore.rules
│   └── firestore.indexes.json
├── infra/
│   └── terraform/
│       ├── main.tf
│       ├── variables.tf
│       ├── apis.tf                 # Enable Run, Firestore, AI Platform, Cloud Tasks, Secret Manager
│       ├── iam.tf                  # Least-privilege SAs + GitHub Workload Identity Federation
│       ├── firestore.tf            # Firestore DB + indexes
│       ├── cloud_run.tf            # Go API service + worker service
│       ├── queues.tf               # Cloud Tasks queues for async agent jobs
│       ├── secrets.tf              # Secret Manager shells (Stripe keys, webhook secrets)
│       └── storage.tf              # GCS bucket for Vertex AI agent staging/artifacts
└── .github/
    └── workflows/
        ├── ci.yml                  # Lint, Go tests, React build, Schema codegen check
        └── deploy.yml              # Terraform plan/apply, Cloud Run deploy, Firebase Hosting deploy
```

### Local Development Setup
- **Firebase Emulator Suite** (`auth`, `firestore`, `hosting`) for offline/local persistence testing.
- **Go API** running on `:8080` pointing at Firestore emulator + dev GCP project (or mock/dev Gemini adapter).
- **React Vite** dev server on `:3000` proxying `/api` to `:8080`.
- **Stripe CLI** (`stripe listen --forward-to localhost:8080/v1/webhooks/stripe`) for local subscription testing.

---

## 3. Deployment Architecture

```text
                       ┌────────────────────────────┐
                       │      Firebase Hosting      │
                       │  (React SPA + Global CDN)  │
                       └─────────────┬──────────────┘
                                     │ /api/** rewrite
                                     ▼
                       ┌────────────────────────────┐
                       │     Cloud Run (Go API)     │
                       │ • Firebase Auth Middleware │
                       │ • Stripe Billing/Webhooks  │
                       │ • Quota & Cache Checks     │
                       └──┬──────────┬───────────┬──┘
                          │          │           │
         sync CRUD/cache  │          │ async job │ direct/fast AI
                          ▼          ▼           ▼
                ┌─────────────┐ ┌─────────┐ ┌────────────────────────┐
                │  Firestore  │ │  Cloud  │ │  Vertex AI / Gemini    │
                │  (NoSQL DB) │ │  Tasks  │ │  • Conjugation/Cloze   │
                └──────▲──────┘ └────┬────┘ └────────────────────────┘
                       │             │
                       │             ▼
                       │   ┌──────────────────────────────────┐
                       │   │ Vertex AI Agent Engine (Python)  │
                       │   │ • Lyrics Parser & Idiom Agent    │
                       └───┤ • Topic Curator Agent            │
                  writes   │ • Adaptive Tutor Agent           │
                  results  └──────────────────────────────────┘
```

### Responsibility Split
- **Firebase Hosting:** Serves static React assets globally with zero container cost; rewrites `/api/**` to Cloud Run.
- **Go Service (Cloud Run):** Verifies Firebase ID tokens, enforces subscription tiers & monthly usage limits, handles Stripe webhooks, reads/writes Firestore cache, and enqueues heavy AI jobs.
- **Cloud Tasks:** Decouples slow multi-step AI jobs (5–20s) from HTTP timeouts; handles retries and rate limiting.
- **Vertex AI Agents (Python ADK):** Isolated, testable agents with structured JSON output contracts.
- **Firestore:** Primary NoSQL database + real-time sync (`onSnapshot`) to notify the client when async jobs finish.

---

## 4. Database Models (Extensible Firestore Schema)

Move away from top-level `words` + `topics` with `wordIds[]` arrays (which hit Firestore's 500-item rule/document limits and lack progress tracking) to a **user-scoped, polymorphic model**.

### 4.1 User Profile (`users/{uid}`)
```json
{
  "email": "user@example.com",
  "displayName": "Corey",
  "targetDialect": "es-419",
  "supportedDialects": ["es-419"],
  "createdAt": "TIMESTAMP"
}
```
*(Expandable to `"es-ES"` or country locales like `"es-MX"` / `"es-AR"`.)*

### 4.2 Master Vocabulary + SRS (`users/{uid}/vocab/{vocabId}`)
Replaces v1 `words`. Stores canonical dictionary entries plus Spaced Repetition (SRS) mastery metrics.
```json
{
  "original": "jugar",
  "lemma": "jugar",
  "translation": "to play",
  "type": "verbo",
  "dialect": "common",
  "tags": ["sports", "beginner-verbs"],
  "notes": "Stem-changing (u -> ue)",
  "dialectVariants": {
    "es-419": { "notes": "Common across LatAm" },
    "es-ES": { "notes": "Optional Spain-specific usage/synonym" }
  },
  "visual": {
    "icon": "apple",
    "imageUrl": "https://cdn.example.com/vocab/la-manzana.webp",
    "source": "curated | generated | icon"
  },
  "srs": {
    "correctCount": 12,
    "missedCount": 2,
    "streak": 4,
    "easeFactor": 2.5,
    "nextReviewAt": "TIMESTAMP",
    "lastReviewedAt": "TIMESTAMP"
  },
  "createdAt": "TIMESTAMP"
}
```

### 4.3 Polymorphic Study Materials (`users/{uid}/materials/{materialId}`)
Unified collection for **Topics**, **Songs**, and future types (`dialogue`, `story`).

#### Variant A: `kind: "topic"`
```json
{
  "kind": "topic",
  "status": "ready",
  "dialect": "es-419",
  "title": "Sports",
  "description": "Common nouns, verbs, and positions for soccer, padel, and basketball.",
  "visual": { "icon": "trophy", "accentColor": "emerald" },
  "schemaVersion": 1,
  "payload": {
    "sections": [
      { "name": "Actions & Verbs", "vocabIds": ["v_patear", "v_tirar", "v_anotar"] },
      { "name": "Positions", "vocabIds": ["v_portero", "v_delantero", "v_defensa"] }
    ],
    "vocabIds": ["v_patear", "v_tirar", "v_anotar", "v_portero", "v_delantero", "v_defensa"]
  },
  "createdAt": "TIMESTAMP",
  "updatedAt": "TIMESTAMP"
}
```
*(Note: If a topic exceeds ~300 items, store items in a subcollection `materials/{materialId}/items/{itemId}` instead of an array.)*

#### Variant B: `kind: "song"` (Lyrics Parser Output)
```json
{
  "kind": "song",
  "status": "ready",
  "dialect": "es-419",
  "title": "Vivir Mi Vida",
  "description": "Marc Anthony — Salsa",
  "schemaVersion": 1,
  "payload": {
    "artist": "Marc Anthony",
    "region": "Latin America",
    "rawLyrics": "Voy a reír, voy a bailar...",
    "lines": [
      {
        "index": 0,
        "spanish": "Voy a reír, voy a bailar",
        "english": "I'm going to laugh, I'm going to dance",
        "idiomNote": "'ir a + infinitive' expresses near future ('going to').",
        "tokens": [
          { "surface": "Voy", "lemma": "ir", "type": "verbo", "tense": "Presente", "vocabId": "v_ir" },
          { "surface": "reír", "lemma": "reír", "type": "verbo", "tense": "Infinitivo", "vocabId": "v_reir" },
          { "surface": "bailar", "lemma": "bailar", "type": "verbo", "tense": "Infinitivo", "vocabId": "v_bailar" }
        ]
      }
    ],
    "extractedVocabIds": ["v_ir", "v_reir", "v_bailar"]
  },
  "createdAt": "TIMESTAMP",
  "updatedAt": "TIMESTAMP"
}
```

### 4.4 Practice Sessions (`users/{uid}/sessions/{sessionId}`)
Persists session outcomes (currently discarded in v1 `FlashcardSession.tsx`).
```json
{
  "materialId": "mat_sports_01",
  "materialKind": "topic",
  "mode": "flashcards",
  "config": {
    "conjugateVerbs": true,
    "tenses": ["Presente", "Pretérito Perfecto"],
    "useSentences": true,
    "frontSide": "mixed"
  },
  "stats": { "correct": 12, "missed": 2, "skipped": 1 },
  "missedVocabIds": ["v_tirar", "v_defensa"],
  "completedAt": "TIMESTAMP"
}
```

### 4.5 Billing & Usage Metering (Server-Write-Only)
- **`users/{uid}/billing/subscription`**
  ```json
  {
    "tier": "pro",
    "status": "active",
    "stripeCustomerId": "cus_...",
    "stripeSubscriptionId": "sub_...",
    "currentPeriodEnd": "TIMESTAMP"
  }
  ```
- **`users/{uid}/usage/{YYYY-MM}`**
  ```json
  {
    "songParses": 4,
    "topicGenerations": 2,
    "aiExercises": 35
  }
  ```

### 4.6 Shared Public Catalog & AI Cache (Cost Control)
- **`catalog_materials/{materialId}`:** Pre-built curated topics (e.g., *Beginner Verbs*, *Sports*) and public sample songs, read-only for all signed-in users.
- **`ai_cache/{cacheKey}`:**
  - Always namespace by `{dialect}` so `es-419` and `es-ES` outputs never collide:
    - Conjugation key: `conj_{dialect}_{lemma}_{tense}_{pronoun}`
    - Sentence key: `sent_{dialect}_{lemma}_{type}_{topicSlug}_{tense}`
    - Song key: `song_{dialect}_{sha256(normalizedLyrics)}`
  - Go API checks `ai_cache` before calling Vertex AI, cutting repeat token costs to zero.

### 4.7 Firestore Security Rules Invariants
- `users/{uid}/vocab`, `materials`, `sessions`: `allow read, write: if request.auth != null && request.auth.uid == uid;`
- `users/{uid}/billing`, `users/{uid}/usage`: `allow read: if request.auth.uid == uid; allow write: if false;` *(Only Go Backend / Admin SDK writes).*
- `catalog_materials`: `allow read: if request.auth != null; allow write: if false;`
- `ai_cache`: `allow read, write: if false;` *(Backend-only via Go API).*

---

## 5. Future Functionality & Agent Specifications

### 5.1 Modular Practice Registry (Frontend)
```ts
export interface PracticeModule<TConfig = unknown> {
  id: string;
  title: string;
  description: string;
  supportedKinds: MaterialKind[]; // e.g., ['topic'] or ['song'] or ['topic', 'song']
  SetupComponent: React.FC<{ material: Material; onStart: (cfg: TConfig) => void }>;
  RunnerComponent: React.FC<{ material: Material; config: TConfig; onComplete: (result: SessionResult) => void }>;
}
```
Planned modules:
1. **Flashcards (v1 upgraded):** Word, Conjugation, and Sentence Cloze with persisted SRS updates.
2. **Interactive Lyric Reader:** Line-by-line Spanish/English toggle, inline idiom notes, tap any highlighted word to inspect conjugation/lemma and **Save to Master Vocab** (deduplicating automatically).
3. **Lyric Cloze Drill:** Blanks out verbs/vocabulary inside real song lines; user types or selects the conjugated form in context.
4. **Adaptive Review:** Auto-generated session pulling due SRS cards (`nextReviewAt <= now`) and `missedVocabIds` across all topics and songs.

### 5.2 Specialized Vertex AI Agents
1. **Lyrics Parser & Cultural Agent (`agents/lyrics_parser`)**
   - *Input:* Raw lyrics + optional title/artist.
   - *Behavior:* Splits into clean lines, translates idiomatically (not word-for-word), annotates slang/grammar, lemmatizes key verbs/nouns, and reconciles against the user's existing `vocab` list.
2. **Topic Curator Agent (`agents/topic_curator`)**
   - *Input:* Natural language prompt (e.g., *"Sports: soccer, padel, basketball, include positions and 'to shoot'"*).
   - *Behavior:* Replaces v1's manual CSV copy-paste workflow; outputs structured `kind: "topic"` JSON grouped by sub-sections, flags duplicates already in `vocab`, and supports iterative chat refinement before saving.
3. **Exercise & Conjugation Cache Agent (`agents/exercise_generator`)**
   - *Behavior:* Generates conjugations and cloze sentences and persists them into `ai_cache` / `vocab`.
4. **Adaptive Tutor Agent (`agents/adaptive_tutor`)**
   - *Behavior:* Analyzes `sessions` history to diagnose weak tenses/pronouns and assemble targeted mixed practice decks.

### 5.3 Subscription & Monetization Plan (Stripe)
- **Flow:** React triggers `POST /v1/billing/checkout` → Go creates Stripe Checkout Session (`client_reference_id = uid`) → Stripe sends `checkout.session.completed` & `customer.subscription.*` to `POST /v1/webhooks/stripe` → Go verifies signature and updates `users/{uid}/billing/subscription`.
- **Suggested Tiers:**
  - **Free:** Unlimited access to public `catalog_materials`, manual vocab/topics, cached flashcards, 1–2 AI lyric parses/month.
  - **Pro:** High monthly allowance for new AI lyric parses & Topic Curator runs, Adaptive Review, full sentence/conjugation generation.

### 5.4 Visual Vocab: Images & Icons (Planned Improvement)
- **Icon & Image Mapping for Concrete Nouns:** Automatically attach icons or clean illustrations to concrete vocabulary categories (e.g., *Food & Drink*, *Sports Gear*, *Animals*, *Home & Travel*) as well as cover icons for Topics and Songs.
- **Image-First Flashcard Mode:** Allow learners to practice concrete nouns (like *la manzana*, *el aguacate*, *el balón*) with the **image/icon on the front** instead of the English word—building direct visual-to-Spanish recall without translating through English.
- **Shared Media Cache (Cost Control):** Store generated or curated images once in **Cloud Storage + CDN** keyed by canonical lemma/concept (`vocab_media/{conceptSlug}.webp`), so multiple users studying the same food or sports noun share the asset at zero extra AI cost.

---

## 6. Themes, Domain Rules & Snippets from Current Code (v1)

Preserve these proven domain definitions, UX behaviors, and visual tokens when building v2.

### 6.1 Domain Constants (`src/constants.ts`)
```ts
export const WORD_TYPES = [
  { id: 'verbo', label: 'Verbo' },
  { id: 'sustantivo', label: 'Sustantivo' },
  { id: 'adjetivo', label: 'Adjetivo' },
  { id: 'adverbio', label: 'Adverbio' },
  { id: 'otro', label: 'Otro' }
];

export const TENSES = [
  'Presente',
  'Pretérito Perfecto',
  'Pretérito Imperfecto',
  'Futuro',
  'Condicional',
  'Subjuntivo Presente',
  'Infinitivo'
];

export const PRONOUNS_BY_DIALECT = {
  'es-419': [
    'yo',
    'tú',
    'él/ella/usted',
    'nosotros/nosotras',
    'ustedes',
    'ellos/ellas'
  ],
  // Ready to enable when expanding to Spain Spanish:
  'es-ES': [
    'yo',
    'tú',
    'él/ella/usted',
    'nosotros/nosotras',
    'vosotros/vosotras',
    'ustedes',
    'ellos/ellas'
  ]
} as const;
```

### 6.2 Tense Reference Helper (`src/components/practice/SessionSetup.tsx`)
Helpful beginner reference shown in the session setup popover:
```ts
export const TENSE_EXAMPLES: Record<string, string> = {
  'Presente': 'I eat',
  'Pretérito Perfecto': 'I ate',
  'Pretérito Imperfecto': 'I was eating / I used to eat',
  'Futuro': 'I will eat',
  'Condicional': 'I would eat',
  'Subjuntivo Presente': '(that) I eat',
  'Infinitivo': 'to eat'
};
```

### 6.3 Core AI Prompt Contracts (`src/services/geminiService.ts`)
Carry these exact behavioral rules into the v2 Go/Vertex AI structured-output schemas, adding `dialect` (defaulting to `'es-419'`):
- **Conjugation:** Given `(verb, tense, pronoun, dialect = 'es-419')`, return `{ conjugated, pronoun, tense, dialect, translation }` (e.g., `"Yo como"` ↔ `"I eat"`).
- **Contextual Sentence Cloze:** Given `(word, type, topic, dialect = 'es-419', tense?)`, return `{ spanish, english, targetWord }` where `targetWord` is the exact inflected substring in `spanish` so the UI can blank it out:
  ```tsx
  aiData.sentence.spanish.split(aiData.sentence.targetWord).map((part, i, arr) => (
    <React.Fragment key={i}>
      {part}
      {i < arr.length - 1 && (
        <span className="inline-block min-w-[100px] border-b-4 border-indigo-200 mx-2" />
      )}
    </React.Fragment>
  ))
  ```

### 6.4 Master Vocab Deduplication & Topic Linking Rule (Learned from v1 `src/pages/Words.tsx`)
When importing words (whether via CSV, JSON, Topic Curator, or Lyrics "Save to Vocab"):
- Normalize by `original.toLowerCase().trim()`.
- **Never duplicate** a word in the master `vocab` collection if it already exists.
- **Always link** the existing `vocabId` to the target `material` (`topic` or `song`) if not already linked.

### 6.5 Frontend Stack: Vite + Ant Design + Visual Theme

#### Vite Setup (`apps/web/vite.config.ts`)
- **Dev Server & Proxy:** Runs on `:3000` and proxies `/api` requests to the local Go service on `:8080` so auth cookies/headers work without CORS friction.
- **Production Builds:** Split `antd` and `@ant-design/icons` via `rollupOptions.output.manualChunks` so app code updates don't invalidate the design-system vendor cache.
  ```ts
  import { defineConfig } from 'vite';
  import react from '@vitejs/plugin-react';
  import tailwindcss from '@tailwindcss/vite';

  export default defineConfig({
    plugins: [react(), tailwindcss()],
    server: {
      port: 3000,
      proxy: {
        '/api': { target: 'http://localhost:8080', changeOrigin: true },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            antd: ['antd', '@ant-design/icons'],
          },
        },
      },
    },
  });
  ```

#### Ant Design (`antd`) + Tailwind CSS Division of Responsibility
- **Use Ant Design for App Shell & CRUD Workflows:** `Layout`, `Menu`, `Table` (sortable/filterable Master Vocab list), `Form`, `Modal`/`Drawer` (Topic Curator & Lyric Importer), `Select`, `Segmented`, `Tabs`, `Statistic`, `Tag`, and `App` notifications/messages.
- **Use Tailwind CSS + `motion` for Interactive Study Surfaces:** Keep the custom 3D Flashcard flip, Lyric Reader line-by-line highlighting, and Lyric Cloze fill-in-the-blank UI bespoke in Tailwind so study sessions stay playful and distraction-free.
- **CSS Layering Note:** With Tailwind v4 + Ant Design v5+, Ant Design uses CSS-in-JS and supports `StyleProvider layer` (`@ant-design/cssinjs`) if needed so Tailwind utility classes cleanly override component spacing/margins without specificity wars.

#### Visual Theme & `ConfigProvider` Tokens (Preserving v1 Palette)
Map FluencyLab's v1 Indigo / Slate / Emerald / Rose palette directly into Ant Design's `ConfigProvider` (`apps/web/src/theme/antdTheme.ts`):
```ts
import type { ThemeConfig } from 'antd';

export const fluencyLabTheme: ThemeConfig = {
  token: {
    colorPrimary: '#4f46e5',   // indigo-600
    colorSuccess: '#059669',   // emerald-600 ("Got it" / Practice)
    colorError: '#e11d48',     // rose-600 ("Missed")
    colorBgLayout: '#f8fafc',  // slate-50 canvas
    colorBorderSecondary: '#e2e8f0', // slate-200
    borderRadius: 16,
    borderRadiusLG: 24,        // rounded-3xl card feel
  },
};
```
- **3D Card Flip Utilities (`src/index.css`):**
  ```css
  @import "tailwindcss";

  @layer utilities {
    .perspective-1000 { perspective: 1000px; }
    .preserve-3d { transform-style: preserve-3d; }
    .backface-hidden { backface-visibility: hidden; }
    .rotate-y-180 { transform: rotateY(180deg); }
  }
  ```

---

## 7. Build Roadmap (Milestones)

- **M0 — Repo & Infra Bootstrap:** Set up monorepo, `/schemas` codegen (Go + TS), Firebase project + Terraform skeleton (`apis.tf`, `iam.tf`, `firestore.tf`, `cloud_run.tf`), and GitHub Actions CI.
- **M1 — Go Core API + Data Migration:** Implement Firebase Auth middleware, Firestore CRUD for `vocab` and `materials`, and a one-time migration script moving v1 `words` + `topics` into the v2 schema.
- **M2 — Modular Flashcards + AI Cache:** Port v1 `FlashcardSession` & `SessionSetup` into the new Practice Module Registry, backed by Go `/v1/exercises` + `ai_cache` + persisted `sessions` and SRS updates.
- **M3 — Lyrics Parser Agent + Song Modes:** Deploy `lyrics_parser` agent (async via Cloud Tasks), build Lyric Import UI, Interactive Lyric Reader (with one-click Save to Vocab), and Lyric Cloze mode.
- **M4 — Subscriptions + Topic Curator Agent:** Integrate Stripe Checkout/Webhooks + monthly usage quotas, and launch the in-app Topic Curator agent to replace manual CSV imports.
- **M5 — Visual Vocab & Media Enrichment:** Add icon/image assets for concrete nouns (food, sports, everyday objects) via Cloud Storage + shared cache, plus Image-First flashcard mode and topic cover icons.
