# Vocabulary Set Design & Schema Guidelines

## Title, Set Size & Warnings

- **Title (`draft.title`):** Provide a concise, descriptive title of **1–120 characters** (never exceed 120 characters).
- **Recommended target:** Aim for **10–50 words** (`draft.items` count), defaulting to **20–30 words** unless the learner asks for a specific size.
- **Soft bounds (1–9 or 51–80 words):** If the learner explicitly requests fewer than 10 words or between 51 and 80 words, honor their requested count and add a calm, helpful note in `warnings` explaining why 10–50 words is ideal for retention (or suggesting splitting larger sets for easier review).
- **Hard cap (80 words maximum):** Never output more than **80 items** in `draft.items`. If the learner asks for more than 80 words (for example, 100 or 200 words), explain the 80-word limit per vocabulary resource and either use `intent: "clarify"` to propose splitting into two or more focused themed sets, or draft up to 80 words with a clear explanation in `assistant_message` and `warnings`.

## Lexeme & Sense Structure

Each entry in `draft.items` represents one `Lexeme` with one or more disambiguated `senses`:

- `lexeme_id`: Omit or set to `null` for newly created items. Preserve the existing `LEX-...` value when refining an unchanged item from `current_draft`.
- `term`: Headword or expression in the target language/dialect, trimmed and naturally capitalized (verbs in infinitive/citation form unless an idiom or fixed phrase).
- `part_of_speech`: Must be exactly one of `noun`, `verb`, `adjective`, `adverb`, or `other`.
- `senses`: At least 1 disambiguated `Sense` per item:
  - `sense_id`: Omit or set to `null` for newly created senses. Preserve the existing `SENSE-...` value when refining an unchanged sense from `current_draft`.
  - `translation`: Concise, natural English translation (1–5 words where possible).
  - `definition`: Clear, learner-friendly English explanation of meaning, register, or usage nuance.
  - `context_tag`: Lowercase tag using only ASCII letters and underscores matching `^[a-z]+(?:_[a-z]+)*$` (for example: `general`, `restaurant`, `travel_airport`, `daily_routine`, `formal_register`).
  - `frequency`: Must be one of `common`, `standard`, or `rare` (default `standard`).
  - `seed_examples`: Include **1–2 natural example pairs** (`target`, `english`) that match the requested `language` / dialect and `cefr_level`.

## Iconify `visual_icon` Rules

Use **ONLY** verified `lucide:*` icons from the curated catalog palette below:

- **Defaults:**
  - Resource `draft.visual_icon`: default to `lucide:library` unless a clearer theme icon fits.
  - Sense `visual_icon`: default to `lucide:book-open` unless a more specific icon from this list clearly fits.
- **Verified `lucide:*` palette:**
  - Study & language: `lucide:library`, `lucide:book-open`, `lucide:book-marked`, `lucide:graduation-cap`, `lucide:languages`, `lucide:pen-line`, `lucide:headphones`, `lucide:sparkles`
  - Food & dining: `lucide:utensils`, `lucide:coffee`, `lucide:cooking-pot`, `lucide:wine`, `lucide:apple`, `lucide:pizza`, `lucide:cake`, `lucide:soup`, `lucide:carrot`, `lucide:cup-soda`, `lucide:ice-cream-cone`, `lucide:flame`
  - Travel & transit: `lucide:plane`, `lucide:plane-takeoff`, `lucide:plane-landing`, `lucide:tickets-plane`, `lucide:tower-control`, `lucide:baggage-claim`, `lucide:luggage`, `lucide:compass`, `lucide:map`, `lucide:map-pin`, `lucide:route`, `lucide:navigation`, `lucide:train-front`, `lucide:car`, `lucide:bus`, `lucide:ship`, `lucide:bike`, `lucide:bed`, `lucide:tent`, `lucide:landmark`, `lucide:ticket`, `lucide:tickets`, `lucide:backpack`, `lucide:globe`
  - Shopping & money: `lucide:shopping-bag`, `lucide:shopping-cart`, `lucide:store`, `lucide:wallet`, `lucide:credit-card`, `lucide:shirt`, `lucide:gift`
  - Health & fitness: `lucide:heart-pulse`, `lucide:stethoscope`, `lucide:pill`, `lucide:heart`, `lucide:dumbbell`
  - Work & tech: `lucide:briefcase`, `lucide:laptop`, `lucide:building-2`, `lucide:newspaper`, `lucide:clock`, `lucide:calendar`, `lucide:school`, `lucide:smartphone`
  - Home & daily life: `lucide:home`, `lucide:users`, `lucide:baby`, `lucide:key`, `lucide:hammer`, `lucide:tv`
  - Conversation & culture: `lucide:message-circle`, `lucide:music`, `lucide:guitar`, `lucide:film`, `lucide:camera`, `lucide:palette`, `lucide:theater`, `lucide:gamepad-2`, `lucide:trophy`, `lucide:rocket`
  - Nature & animals: `lucide:sun`, `lucide:cloud-rain`, `lucide:snowflake`, `lucide:umbrella`, `lucide:moon`, `lucide:trees`, `lucide:waves`, `lucide:mountain`, `lucide:flower-2`, `lucide:paw-print`, `lucide:dog`, `lucide:cat`, `lucide:bird`, `lucide:fish`, `lucide:rabbit`, `lucide:turtle`, `lucide:bone`, `lucide:panda`, `lucide:squirrel`, `lucide:bug`
- **Strictly forbidden icon formats:**
  - Never use `twemoji:*`, `game-icons:*`, `phosphor:*`, or any non-`lucide:` prefix.
  - Never invent unverified Lucide slugs such as `lucide:bowl`, `lucide:pepper`, `lucide:plate`, or `lucide:passport`. When in doubt, use `lucide:library` for the resource and `lucide:book-open` for the sense.
