# Project Overview: FluencyLab

## 1. Aim

FluencyLab is a Spanish learning and study app built to be more useful than the study tools currently available. The product is a set of study experiences over modular content: lessons, vocabulary, songs, recipes, stories, exercises, and quizzes. AI supports that study by conjugating verbs, writing sentences, and parsing real material into structured resources.

Development follows three tracks. Path 1 is the JSON learning resources stored in the database. Path 2 is the app functionality for what a learner can do with each resource. Path 3 is overarching services that many resource types share. A resource type is defined and stored before its features are built. Songs, recipes, stories, and lessons are later resource types on the same API, the same Firestore collections, and the same module relationship. A new type is an additional document shape and handler path. Each type then declares which shared study tools it can launch, plus any feature that only that document needs. A study tool is built once and reused by every type that can feed it. A shared service is built once and called by every type that needs it.

---

## 2. Three development paths

### Path 1 — Learning resources in the database

This path is the catalog. Work here is schema, validation, fixtures, and Firestore reads and writes.

**Modules** group related learning resources into a category. Cooking can contain a lesson, a vocabulary list, and, later, recipes. The module stores that relationship.

**Vocabulary** is the first resource type on this path. A vocabulary document holds lexemes, senses, frequency, fallback icons, optional editorial illustrations (`visual_asset`), and seed examples. The cooking vocabulary fixture is the sample used to prove the catalog: create, validate, store, list, and fetch.

Later types on this same path are `song`, `recipe`, `story`, `lesson`, and `exercise_set`. Each one is another JSON document with the shared envelope and its own body. Adding one leaves vocabulary storage as it is.

Every resource carries `visibility`, `owner_user_id`, and `curation_status` from the start, so a later personal library and a curated global catalog use the same documents. Progress tracking is a later feature. Resource ids and sense ids stay stable so progress can attach to them without rewriting the resource.

### Path 2 — App functionality

This path is what the learner can do with a resource that already exists. A feature is a study tool with a clear input. The tool has one implementation. Each resource type declares which tools it can launch and how its document maps onto that input. One type can launch several tools. Two types that practice the same kind of item call the same tool.

**Flashcards** are the first shared tool. They need a set of senses: a term, a translation, and the fields a variation uses, such as part of speech, an example, or a verb that can be conjugated. Any resource that can produce that set opens the same flashcard session:

- a vocabulary list passes its senses directly
- a song passes the words in the lyric, with the line still available as context
- a recipe passes the words in the ingredients and steps, with the step still available as context
- a story passes the words in the prose, with the sentence still available as context

The variations live inside that one tool: normal reveal, speaking, typing, which language is on the front, verb filters, and conjugation. AI conjugation and example sentences are tasks the tool calls. They stay the same task whether the senses came from a word list, a lyric, or a recipe.

**AI short stories** are another shared tool. They need a vocabulary set and a CEFR band. A vocabulary resource launches them from its list. A song, recipe, or story launches the same tool from the words extracted from that source.

A resource can also have a feature that only its document needs, such as reading a lyric, following recipe steps, or a guided lesson. Those stay specific to the type. Exercises and quizzes are shared tools too: a resource launches them when it can supply the prompt, and the drill implementation stays one.

A new resource type adds a mapping into the tools it can feed. Vocabulary is the first caller because its senses are already the flashcard input. Songs, recipes, and stories reuse those tools once their documents exist.

```text
Path 1 — documents                         Path 2 — tools that document can launch
─────────────────────                      ──────────────────────────────────────
module                                     groups resources; no study mode of its own
vocabulary                                 flashcards, AI short stories
song                                       read the lyric
                                           flashcards and short stories from its words
recipe                                     follow the steps
                                           flashcards and short stories from its words
story                                      read the story
                                           flashcards and short stories from its words
lesson                                     guided explanation
                                           the same tools where the lesson has vocabulary
exercise_set                               drills and quizzes, shared with any resource
                                           that can supply the prompt
```

### Path 3 — Overarching services

This path is shared capability. A service here is not a study mode of one resource and not a new document type. Several resource types call the same service.

The first service takes Spanish text, pulls out the verbs, nouns, and other vocabulary, and creates learning resources from that text. Songs, short stories, and recipes all use it. The caller says what kind of source it is and who it is for. The service returns the typed resource for that source and a vocabulary resource of the words it found. One implementation covers lyrics, prose, and recipe steps. A learner's own parse is saved as a personal resource. A curated global resource is a separate, reviewed document.

Later services are added on this same path when more than one resource type needs the same behavior.

---

## 3. Content Model

Content is stored in Cloud Firestore as JSON documents. New kinds of content are new resource types, not new tables or new app shells.

**Learning resources** are the core objects. Each document has a shared envelope (`schema_version`, `id`, `language`, `resource_type`, `visibility`, `owner_user_id`, `curation_status`, `cefr_level`, `title`, `visual_icon`, `updated_at`) and a `body` object selected by `resource_type`. Vocabulary is implemented. Its body is `{ "items": [ ... ] }`. The other names are reserved on the enum so a module can point at them, and each one joins the OpenAPI `oneOf` when its body schema exists:

| Resource type | What it holds |
| :--- | :--- |
| `vocabulary` | Lexemes, senses, frequency, fallback icons, optional editorial illustrations, and seed example sentences |
| `song` | Parsed lyrics, line translations, and the vocabulary found in the song |
| `recipe` | Ingredients, steps, and the vocabulary found in the recipe |
| `story` | A graded narrative and the vocabulary found in the story |
| `lesson` | A guided explanation tied to a topic |
| `exercise_set` | Cloze items, conjugation prompts, and other drills |

A vocabulary resource uses the same schema in every topic. A component or agent that can read `vocabulary` works for cooking, travel, or a word list extracted from a song.

**Global and personal.** `visibility: global` with `curation_status: approved` is the catalog offered to every user. That content is reviewed, including a pass through the content quality gate, before it is global. `visibility: personal` with `owner_user_id` set is a resource only that user can access. When a learner runs the text service on song lyrics, the resulting song and its vocabulary are personal. The same schema covers both. Promoting a personal resource into the global catalog is an explicit curation step.

**Progress, later.** Study results will be stored per user, keyed by resource id and sense id, separate from the resource document. Designing ids and ownership this way now means progress can be added without a new content model.

**Modules** are the parent that groups related resources into a category. A module does not copy the resources. It relates them. Cooking can contain a lesson, a vocabulary list, and several recipes. Travel can later contain its own lesson, vocabulary, and dialogues. Adding a resource to a module, or adding a new resource type, does not require a schema rewrite.

```text
Module "Cooking"                          tools each resource can launch
 ├── lesson        Cooking essentials     guided reading
 ├── vocabulary    Cooking & Kitchen      flashcards, AI short stories
 └── recipe[]      Parsed recipes         step reading
                                          the same flashcards and short stories,
                                          fed by the words in that recipe
```

Learner progress stays on stable sense ids, so the same meaning can be reviewed from a vocabulary list and from a recipe without becoming two unrelated cards.

---

## 4. Spanish text service

The first overarching service accepts raw Spanish and writes catalog documents:

- song lyrics become a `song` resource, plus a vocabulary resource of the words in the lyric
- a short story becomes a `story` resource, plus a vocabulary resource of the words in the prose
- a recipe becomes a `recipe` resource, plus a vocabulary resource of the words in the ingredients and steps

The extracted vocabulary uses the same vocabulary schema as a hand-authored list. Flashcards, short stories, and later study features can read it with the same handlers used for a hand-authored list. Songs, stories, and recipes stay thin callers of this service.

A call made for a signed-in learner writes `visibility: personal` and that learner's `owner_user_id`. Only that learner can read the song, story, or recipe, and the vocabulary extracted from it. Documents offered to everyone are global, `curation_status: approved`, and have passed curation. The cooking vocabulary fixture is that kind of global resource.

---

## 5. Vertex AI Agents

Agents are task workers. Each one does a single job and returns a strict output. Features and overarching services call them. The same task can serve flashcards, exercises, and later clients of the API.

The Go API is the only caller. A feature asks for a task. It does not carry its own copy of that prompt.

| Agent task | What it does | Who can call it |
| :--- | :--- | :--- |
| Verb conjugator | Conjugate a vocabulary verb for a person, tense, and dialect | Flashcards, exercises, and any later drill that needs a form |
| Example sentence | Write a sentence that uses one vocabulary sense | Flashcards and other vocabulary practice |
| Short story | Write a short narrative from a vocabulary list, inside a CEFR band | The vocabulary short-story feature |
| Spanish text analysis | Pull verbs, nouns, and other vocabulary out of Spanish text | The text service, for songs, short stories, and recipes |
| Answer coach | Explain why a typed answer is wrong | Exercises and quizzes |
| Content quality gate | Check a personal resource before it is promoted to the global catalog | Catalog publishing |
| Visual asset generator *(offline batch)* | Generate style-locked `editorial-v1` WebP illustrations + Vision QA for concrete vocabulary senses, reused across resources by `concept_key` | Offline curation CLI (`agents/`, published to GCS) |

---

## 6. Monetization and AI Usage

Learners subscribe. The working plan is a flat subscription price, paid on the web with Google Pay through Stripe. Feature gates read an entitlement (`plan_tier`, `status`, `current_period_end`). A later Play Billing or StoreKit integration writes that same entitlement.

How agent cost sits inside that price is still an open choice. One option is a flat subscription that includes agent use. The other is a subscription fee plus a charge for AI usage. The flat price is the one to design for now.

Either choice depends on knowing what each user costs. Every agent call is recorded against the user: which task ran, which model, input tokens, output tokens, and estimated cost. That per-user cost ledger is how a flat price stays honest, and how a usage charge can be added later from the same data. The learner sees the subscription price.

---

## 7. System Architecture

| Layer | Directory | Responsibility |
| :--- | :--- | :--- |
| **Frontend** | `apps/web` | Mobile-first React + Vite + TypeScript. shadcn/ui, Tailwind v4, TanStack Query, Zustand. Module browser, flashcards, parsed-source study, exercises, quizzes, and checkout. |
| **Core API** | `services/api` | Go service. Catalog reads and writes for modules and learning resources, study sessions, billing, and users. OpenAPI is the contract shared with the web app. |
| **Task agents** | `agents/` | Vertex AI agents, one task each. Features and overarching services call them through the Go API. |
| **Data** | Firestore | Learning resources, modules, user progress, and the AI cache. Documents are versioned JSON. |
| **Infrastructure** | `infra/` | Terraform for Cloud Run, Firestore, Vertex AI, Secret Manager, and least-privilege IAM. |

Local development loads sample resources from `services/api/fixtures/` into the Firestore emulator. The cooking vocabulary resource is the first sample.

---

## 8. Roadmap

Path 1 and Path 2 alternate. A resource type lands in the database before the app grows features for it. Path 3 services are built when more than one resource type needs the same behavior.

- **Phase 1 — Path 1, modules and vocabulary:** Firestore-backed Go API for module and vocabulary documents, with the cooking vocabulary sample. List, fetch, validate, and relate a vocabulary resource to a module.
- **Phase 2 — Path 2, shared study tools:** flashcards with their variations, and AI short stories. Vocabulary is the first caller. Later resource types launch these same tools.
- **Phase 3 — Path 1, more resource types:** song, recipe, story, and lesson documents on the same catalog, attached to modules.
- **Phase 4 — Path 3, Spanish text service:** one service that accepts Spanish text, extracts the verbs, nouns, and other vocabulary, and creates the source resource plus a vocabulary resource. Songs, short stories, and recipes call it. A learner's parse is stored as a personal resource. Global documents stay on the curated path.
- **Phase 5 — Path 2, more callers of those tools:** songs, recipes, and stories launch the same flashcards and short stories from their words, and add reading the source, exercises, quizzes, and the grammar coach. Those tools run on global resources and on that learner's personal resources.
- **Phase 6 — Progress tracking:** per-user progress keyed by resource id and sense id, kept apart from the resource documents. Designs in earlier phases keep those ids stable so this can attach later.
- **Phase 7 — Subscriptions:** flat Stripe and Google Pay subscription, entitlements, and a per-user cost ledger for every agent call.
- **Phase 8 — Mobile packaging:** responsive study surfaces packaged for iOS and Android, with store billing mapped onto the same entitlement.
