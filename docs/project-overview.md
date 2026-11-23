# Project Overview: Modular Language Learning Platform

## 1. Origin & Evolution

This project began as a Google AI Studio proof-of-concept built to solve a specific problem: standard flashcard apps rely on static, repetitive cards that fail to teach real language usage. The initial prototype used Gemini to dynamically conjugate Spanish verbs and generate contextual practice phrases on the fly.

This repository re-architects that prototype into a **scalable, mobile-first, subscription-ready learning platform** with:

- **Structured, schema-driven learning content** organized into reusable modules and typed learning objects.

- **Specialized Vertex AI agents** replacing ad-hoc single-prompt Gemini calls for higher pedagogical accuracy, structured outputs, and tool use.

- **Hardened polyglot architecture** (React + TypeScript frontend, Python FastAPI $\rightarrow$ Go API backend, Vertex AI agents, and Terraform on GCP).

- **Subscription & usage-metered billing** supporting Google Pay checkout and predictable AI usage limits.

---

## 2. Core Domain Model: Modules, Learning Objects & Study Modes

To make content infinitely expandable across languages and topics without rewriting UI or backend logic, content is decoupled into three layers:

```text

LearningModule (e.g., "Cooking & Kitchen", "Travel & Transit", "Colombian Slang")

 └── LearningObject[] (Typed JSON schemas stored & validated against strict contracts)

      ├── VocabListObject      (terms, parts of speech, gender, verb conjugation tables, example phrases)

      ├── RecipeObject         (ingredients, imperative verb steps, cultural notes, audio timestamps)

      ├── SongLyricsObject     (stanzas, line-by-line translations, idioms, grammar callouts)

      └── ExerciseSetObject    (cloze deletions, conjugation drills, sentence reordering)

           │

           ▼ Consumed by multiple interactive UI & AI study modes:

      StudyModes

      ├── Dynamic Flashcards   (spaced repetition + AI-generated fresh example sentences)

      ├── Short Story Builder  (Vertex agent weaves target module vocab into a graded short story)

      ├── Interactive Drills   (fill-in-the-blank, conjugation typing, listening comprehension)

      └── Contextual AI Tutor  (roleplay & grammar feedback scoped to the active module)

```

### Design Principle: Schema Once, Render Everywhere

A `VocabListObject` uses the exact same JSON schema whether it belongs to the **Cooking** module or the **Travel** module. Any UI component or Vertex AI agent built to consume `VocabListObject` automatically works across all current and future modules.

---

## 3. Specialized Vertex AI Agent Architecture

Rather than routing every AI feature through one generic prompt, `agents/` decomposes intelligence into purpose-built Vertex AI agents `google-genai` SDK) with strict Pydantic input/output contracts:

1. **Flashcard & Phrase Enrichment Agent:** Takes a `VocabListObject` entry and user mastery level to generate natural, region-aware example sentences, conjugation variations, and mnemonic hints.

2. **Graded Story & Dialogue Generator Agent:** Accepts a subset of due/target `LearningObject` items from a module and generates a cohesive short story or dialogue constrained to the learner's proficiency level (CEFR A1–C1), highlighting target vocabulary in context.

3. **Exercise & Grammar Coach Agent:** Evaluates free-text learner responses (conjugations, translations, cloze answers), explains *why* an answer is incorrect (e.g., subjunctive trigger vs. indicative), and avoids generic "try again" feedback.

---

## 4. Monetization, Subscriptions & AI Usage Strategy

### Payment Gateway Architecture `billing` Domain)

- **Web & PWA Checkout:** Integrate **Google Pay** via **Stripe** (Payment Element / Checkout) so users can subscribe in one tap using saved Google Pay cards/wallets.

- **Future Native Mobile Readiness:** Abstract subscription state behind an internal `Entitlement` model `plan_tier`, `status`, `current_period_end`, `ai_credits_remaining`). When packaging for Android/iOS app stores later, Google Play Billing / StoreKit webhooks map into the exact same `Entitlement` table without changing app feature gates.

### AI Usage Pricing Model: Hybrid Flat Subscription + Monthly AI Credits

To balance learner experience with Vertex AI token costs:

- **Free Tier:** Access to core modules, static flashcards, and limited daily AI phrase/story generations.

- **Pro Subscription (Flat Monthly / Annual Fee via Google Pay):** Unlimited access to all learning modules, spaced-repetition tracking, and a generous monthly **AI Credit Allowance** covering daily dynamic flashcards, short stories, and tutor feedback.

- **Usage Metering & Optional Top-Ups:** Every Vertex AI agent invocation records token usage in a `usage_ledger` table. Heavy power users who exhaust their monthly allowance can purchase on-demand **AI Credit Packs** (via Google Pay) rather than hitting a hard lockout or facing unpredictable surprise bills.

---

## 5. System Architecture Overview

| Layer | Directory | Responsibility |

| :--- | :--- | :--- |

| **Frontend** | `apps/web` | Mobile-first React + Vite + TypeScript SPA `shadcn/ui`, Tailwind v4, TanStack Query, Zustand). Renders module browsers, 3D flashcards, story readers, and Google Pay checkout. |

| **Core API** | `services/api` | Domain-Driven API `modules`, `learning_objects`, `study`, `billing`, `users`). Built in Python FastAPI for rapid schema iteration; structured for 1:1 migration to hardened Go. |

| **AI Agents** | `agents/` | Google Vertex AI agents `google-genai`), versioned prompts, deterministic tool functions, and evaluation datasets. |

| **Infrastructure** | `infra/` | Modular Terraform provisioning GCP Cloud Run, Vertex AI endpoints, Secret Manager, and least-privilege IAM. |

---

## 6. Phased Roadmap

- **Phase 1 (Foundation & Content Engine):** Finalize JSON schemas for `LearningModule` and `VocabListObject` / `RecipeObject` / `SongLyricsObject`; build core CRUD + flashcard/story study flows in FastAPI + React.

- **Phase 2 (Vertex AI Agent Upgrade):** Replace single-prompt Gemini calls with specialized Vertex AI agents (Enrichment, Graded Story, Grammar Coach) + token usage ledger.

- **Phase 3 (Subscriptions & Google Pay):** Implement `billing` domain with Stripe + Google Pay recurring subscriptions, webhook synchronization, and AI credit metering.

- **Phase 4 (Hardening & Mobile Packaging):** Port high-throughput API domains from FastAPI to Go `services/api`), validate mobile responsiveness, and package for iOS/Android distribution.