# Feature 03: Flashcard sessions

## Goal

Finish the flashcard study tool as one shared session pipeline with three ways to answer. The pipeline builds a deck of N cards from the vocabulary resource already loaded in the browser. The learner then runs that same deck as Normal, Write, or Speak.

Vocabulary is the first caller. The deck builder accepts senses, so a later song, recipe, or story can feed the same sessions once it can produce those senses.

This spec does not store progress, add a new API, or build the story tool.

## What already exists

- Opening Flashcards fetches the full vocabulary resource and shows the setup screen.
- Setup already collects session type, which side Spanish is on, how many cards (10, 20, 30, 40), verbs only, and conjugate-in-tú.
- `buildDeck` in `apps/web/src/domains/study/flashcardSetup.ts` filters, conjugates regular verbs, skips irregulars, shuffles uniformly, and cuts the deck to the chosen count.
- The session screen can reveal an answer, accept typed text, and listen with the browser speech API. Normal does not yet ask the learner whether they were right. Typed answers do not yet have a Spanish accent key. Speak is not yet the graded path this spec describes.

Each chunk below keeps that setup and replaces only the behavior named in the chunk.

## Session assembly

The API returns the vocabulary resource. The browser builds the deck. The UI does not send the word list back to a service for selection.

The resource is already on the client when setup opens. Choosing N cards is a pure function of that list, the setup, and a random source. A second request would upload the same words and wait to receive a subset. Tests can lock the function by passing a seeded random source.

Frequency weighting belongs in that function. Each sense already has `frequency`: `common`, `standard`, or `rare`. The design principles call for flashcards to prefer high-utility senses. Weighting does that without hiding rare words. A later filter can still remove a tier. A later progress service can change which senses are candidates. The sampler stays the same.

Carry `frequency` from the sense onto the flashcard. After filters and conjugation, sample cards without replacement:

| Frequency | Weight |
| :--- | ---: |
| `common` | 4 |
| `standard` | 2 |
| `rare` | 1 |
| missing | 2 |

A card's weight is the weight of its sense. On each draw, a card's chance is its weight divided by the total weight of the cards still in the pool. Stop at the chosen count, or sooner when the pool is smaller. "How many" is the number of cards in the session, counted after conjugation expands a verb into forms.

The setup screen keeps the How many control. Add one line under it: "Common words are more likely to appear." No new frequency control in this feature.

## Shared answer rules

Setup decides the prompt and the answer. Spanish on the front shows the Spanish term (or the conjugated form) and expects the English translation. Spanish on the back shows the English and expects the Spanish. Conjugated cards keep the `tú · Tense` detail on the card. All three session types use that same pair.

Comparison is `answersMatch`: trim, collapse internal spaces, Unicode NFC, case-insensitive. Accents and ñ stay significant, so `cafe` does not match `café`.

Grades exist only for the open session. The summary counts them. Nothing is written to the API.

## Session card

The card is the focus of the session, on every session type. Give it a paper surface that stands off the page: `bg-card`, a border, a soft shadow, generous padding, and the prompt in the display face at a large size. The part of speech and icon stay secondary. The card fills the width of the column and is tall enough to read as a card, not a line of text.

Each card keeps its own grade: correct, missed, or still open. **Previous** and **Next** move through the deck and leave that grade as it was. Coming back to a card restores it. An open card shows its front. A graded card shows its answer and which thumb is selected. Changing a thumb updates the stored grade.

The thumb controls are `lucide:thumbs-up` and `lucide:thumbs-down`, each a 44px target. Thumbs up means correct. Thumbs down means missed. In Normal, choosing either thumb records the grade and moves to the next card. On the last card it opens the summary. Write and Speak set the same grade from the attempt, so returning to a card shows the same selected thumb.

The flip itself is a Normal interaction, described in Chunk 2. A reduced-motion setting swaps faces without a rotation.

## Chunk 1: Build the deck

**Build**

- Add `frequency` to the flashcard mapped from each sense.
- Replace the uniform shuffle-and-slice in `buildDeck` with the weighted sample above.
- Leave filters, conjugation, skipped irregulars, and the setup controls as they are.

**Verify**

- Unit tests with a fixed random source:
  - a pool smaller than the count returns every card
  - the count cuts a larger pool to exactly 10, 20, 30, or 40
  - verbs only and conjugate still drop irregulars and produce `tú` forms
  - over many seeded draws, a `common` sense is selected more often than a `rare` sense of otherwise equal setup
- In the browser, open Cooking & Kitchen → Flashcards, choose 10, and start. The session shows 10 cards. Repeat with 20.

## Chunk 2: Normal session

**Build**

- The front face shows the prompt. The answer stays on the back face.
- Clicking or tapping the card flips it. Enter or Space does the same when the card has focus. The back face shows the answer. Clicking a flipped card turns it back to the prompt and does not grade it.
- Thumbs stay inactive on the front. On the back, thumbs up and thumbs down are available. Choosing one records the grade and advances, as in Session card.
- **Previous** and **Next** are still available. They do not flip or grade the card. Going back to a graded card shows the answer face and the thumb that was chosen. Going back to an open card shows the front.
- The summary lists how many got a thumbs up, how many got a thumbs down, and a way back to setup.

**Verify**

- Component test: the answer is absent until the card is clicked. Thumbs up on a two-card deck lands on the next front. Going back shows the answer and the selected thumb. Thumbs down on that card replaces the grade, advances, and the summary counts the new grade.
- A one-card deck opens the summary from the thumb, with 1 correct and 0 missed, or the reverse.
- In the browser, run a 10-card Normal session on the cooking list at 375px and at desktop width. Flip a card, mark it, go back, and confirm the thumb is still selected. Finish and confirm the summary totals 10.

## Chunk 3: Write session

**Build**

- Front of the card shows the same prompt. A text field is the answer.
- Accent entry, both ways, inserting into the field:
  - a row of keys: `á é í ó ú ü ñ ¿ ¡` and the capitals `Á É Í Ó Ú Ü Ñ`
  - while Shift is held on a physical keyboard, `a e i o u n` insert `á é í ó ú ñ` instead of capitals. `ü` and the inverted marks stay available from the row
- **Check** compares the field with `answersMatch`.
  - A match records correct, selects thumbs up, and shows the expected answer on the card.
  - A mismatch records missed, selects thumbs down, and shows the typed text and the expected answer.
- The card does not flip ahead of the check. **Next** moves on. **Show answer** records a miss, selects thumbs down, and reveals the expected answer without a typed attempt.

**Verify**

- Component tests: `mezclas` matches; `Mezclas` matches; `cafe` does not match `café`; Shift+e in an empty field produces `é`; a row key inserts `ñ`.
- In the browser, start Write with Spanish on the back and verbs conjugated. Type a conjugated form using the accent row where the form needs an accent. Check a wrong answer, then the right one. Confirm the summary counts both.

## Chunk 4: Speak session

**Build**

- Front of the card shows the same prompt. **Listen** starts one recognition pass in the answer language (`es` when the answer is Spanish, `en` when it is English).
- A transcript that matches records correct, selects thumbs up, and shows the expected answer.
- A transcript that does not match shows what was heard and the expected answer, selects thumbs down, and leaves **Listen** available to try again. A later match on that card replaces the miss with thumbs up.
- When the browser has no speech recognition, show that listening is unavailable and offer **Show answer**, which records a miss and selects thumbs down.
- Recognition stays behind the speech adapter. Tests pass a fake listener. The component does not call the browser API itself.

**Verify**

- Component tests with the fake listener: a matching transcript grades correct; a mismatch shows the transcript and grades missed; an unavailable listener exposes **Show answer**.
- In the browser, open Speak. If the browser can listen, say the answer and see a correct grade. If it cannot, confirm the unavailable message and **Show answer** still reach the summary.

## Done when

Chunks 1 through 4 are merged in that order. A learner can choose N, get a deck that prefers common senses, and finish Normal, Write, and Speak with a session summary. `npm run typecheck`, `npm run lint`, and `npm run test` pass in `apps/web`. No API or fixture change is required for this feature.
