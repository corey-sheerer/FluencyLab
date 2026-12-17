# Flashcards

How the flashcard study tool works in `apps/web`. This is a reference for the running app.

The deck is built in the browser from the vocabulary resource already loaded. The app does not send the word list back to the API to choose cards, and it does not store grades or progress.

## Process

1. From a module, the learner opens Flashcards for a vocabulary resource.
2. `FlashcardsPage` loads that resource with `useVocabularyResource`, which calls `GET /v1/resources/{id}` through `apps/web/src/lib/http/request.ts`.
3. `studySensesFromVocabulary` (`apps/web/src/app/toStudySenses.ts`) turns each sense into one `StudySense`. The term and part of speech come from the lexeme. The translation, definition, fallback icon, optional `visual_asset` illustration, first seed example, and `frequency` come from the sense.
4. Setup stays on screen while that list is in memory. It collects the session type (Normal, Write, or Speak), which side Spanish is on (Write locks Spanish to the back), how many cards (10, 20, 30, or 40), and verbs only. Conjugate is off until the learner turns it on. It then offers Present, Preterite, Imperfect, and Future, plus `tú` or `él / ella` for the grammatical person. Under How many, the screen says "Common words are more likely to appear." There is no separate frequency control.
5. The "cards ready" count is `buildDeck` with a fixed random source, `() => 0.999`, so the number does not jump around while the learner changes setup. Start calls `buildDeck` again with `Math.random` and hands those cards to `FlashcardSession`. Both calls use the same pool and the same limit, so the count matches the session length. The cards in the session are a new draw. Nothing about the draw is written to the API.
6. The session runs that fixed deck. Previous and Next move between cards. Leaving the session, including from the summary, returns to setup. The next Start draws a new deck. Grades exist only while the session is open.

```text
vocabulary resource
        │
        ▼
studySensesFromVocabulary  one StudySense per sense (frequency, icon, visualAsset)
        │
        ▼
buildDeck                  filter → conjugate regulars → weighted sample
        │
        ▼
FlashcardSession           the same deck for Normal, Write, and Speak
```

The code lives in `apps/web/src/domains/study/` (with the catalog adapter in `apps/web/src/app/` and media helpers in `apps/web/src/lib/media/`):

| Piece | File |
| :--- | :--- |
| Catalog to `StudySense` adapter | `app/toStudySenses.ts` |
| Sense shape and part-of-speech summary | `domains/study/studySense.ts` |
| Setup, conjugation, weighted deck | `domains/study/deckBuilder.ts` |
| Setup screen | `domains/study/components/FlashcardConfig.tsx` |
| Page and fetch | `domains/study/components/FlashcardsPage.tsx` |
| Session screen & card face | `domains/study/components/FlashcardSession.tsx`, `FlashcardFace.tsx` |
| Editorial illustration & icon fallback | `domains/study/components/SenseVisual.tsx` |
| Portable media URL & preloader | `lib/media/resolveMediaUrl.ts`, `lib/media/mediaPreloader.ts` |
| Microphone capture, boost, and speech recognition | `domains/study/audioInput.ts`, `audioRecorder.ts`, `speechApi.ts`, `apiSpeech.ts`, `micPreferences.ts`, `speech.ts` |

## From a vocabulary word to a card

A vocabulary resource is a list of lexemes. Each lexeme is one Spanish word, and its `senses` array is the list of meanings taught for that word. The cooking fixture is `services/api/fixtures/sample_cooking/res_cooking_vocab_01.json`. The same shape is validated by the API and parsed in `apps/web/src/domains/catalog/schemas.ts`. The flashcard code reads the resource already loaded in the browser. It does not import the API or the fixture.

```text
item (lexeme)                         sense (one meaning)
lexeme_id                             sense_id
term              "picar"             context_tag
part_of_speech    verb                translation
                                      definition
                                      frequency          common | standard | rare
                                      visual_icon        allowlisted Iconify fallback
                                      visual_asset?      path, concept_key, alt, style_version
                                      seed_examples[]    target + english
```

`studySensesFromVocabulary` makes one `StudySense` per sense. The card id is `sense_id`. The term and part of speech come from the lexeme. The translation, definition, icon, optional `visualAsset`, frequency, and first seed example come from the sense. `lexeme_id`, `context_tag`, and any later examples are not copied onto the card. Two senses of the same word become two cards, each with its own frequency, so the weighted draw and a later progress record can treat them separately.

The cooking list currently stores one sense on every lexeme. A second sense is the place for a different meaning, such as `picar` as "to itch," with its own definition, example, icon, illustration, and frequency.

Two English names for the same meaning stay on that one sense. `picar` is one kitchen meaning whose `translation` is the string `to chop / to mince`. `batir` is `to whisk / to beat`. The schema types `translation` as one string, so the fixture has no separate gloss list yet. Write and Speak accept either full gloss from that string. The card still shows the whole string, and the session still has one card for that sense.

## Building the deck

`buildDeck` is a pure function of the study senses, the setup, and a random source. Tests pass a seeded source. The session uses `Math.random`.

Order of work:

1. If verbs only is on, drop every card whose part of speech is not `verb`.
2. If conjugate is off, each remaining card becomes one study card. A verb stays in the infinitive.
3. If conjugate is on, a non-verb is still one card. A verb becomes one card per selected tense, using `conjugateRegular` for the chosen person (`tú` or `él / ella`). Verbs in `UNSTABLE_VERBS` return no form and are counted as skipped. That set is the irregular and stem-changing verbs the local conjugator does not form. The screen says how many were left out. The conjugator does not invent those forms.
4. Sample without replacement until the deck has the chosen count, or until the pool is empty. The count is applied after conjugation, so a verb expanded into two tenses is two cards.

Spanish on the front prompts with the Spanish term or the conjugated form and expects the English translation. Spanish on the back prompts with the English and expects the Spanish. A conjugated card keeps a `tú · Tense` or `él / ella · Tense` detail. Each study card also keeps the sense `frequency` and `visualAsset`, so weighting and illustrations still apply after a verb is expanded.

## Illustrations and media fallback

Curated concrete nouns, verbs, and visual adjectives carry a portable `visual_asset` (`path`, `concept_key`, `alt`, `style_version`) referencing a content-hashed `512×512` WebP in the environment's media bucket. `resolveMediaUrl` joins `asset.path` with `VITE_MEDIA_BASE_URL` at render time so Firestore documents never store environment-specific bucket URLs.

- **Graceful fallback:** When `visual_asset` is absent (e.g. abstract words like `paso`), `VITE_MEDIA_BASE_URL` is unset (offline dev), or the image fires `onError`, `SenseVisual` falls back cleanly to the circular `AppIcon` (`visual_icon`).
- **Anti-spoiler visibility:** On Spanish-on-front prompts (`answerLanguage === "en"`), `SenseVisual` is omitted from the DOM until the card is flipped or graded/revealed so the picture never gives away the English translation. On Spanish-on-back prompts (`answerLanguage === "es"`), it renders immediately alongside the English prompt. Rendered `<img>` tags use `alt=""` and `aria-hidden="true"` so screen readers do not duplicate or leak English glosses.
- **Preloading:** An injected `MediaPreloader` adapter (`browserMediaPreloader`) preloads the hidden current card (in Spanish-on-front mode) and the next card (`cards[index + 1]`) so flips and card advances feel instant.

## Frequency weights

High-utility senses are more likely to be drawn. Rare senses stay in the pool. A card's weight is the weight of its sense. Every conjugated form of that sense carries the same weight.

| Frequency | Weight |
| :--- | ---: |
| `common` | 4 |
| `standard` | 2 |
| `rare` | 1 |
| missing | 2 |

Missing uses the same weight as `standard`. A vocabulary sense from the API always has one of the three tags. `null` is there so a later caller can pass a sense that has no tag yet.

On each draw, a remaining card's chance is its weight divided by the total weight of the cards still in the pool. The chosen card is removed, the total is recalculated, and the next draw uses the smaller pool. Two cards of equal weight stay equally likely. A `common` card (4) is four times as likely as a `rare` card (1) on the same draw, and twice as likely as a `standard` card (2).

Example: one common card and one rare card are still in the pool. The total weight is 5. The common card has a 4/5 chance and the rare card has a 1/5 chance. After one is drawn, the other is certain if another card is still needed.

A pool smaller than the count returns every card. A larger pool is cut to exactly 10, 20, 30, or 40.

## Normal session

Normal is the flip-and-grade path. Write and Speak still use their own answer controls. All three share the same deck and the same prompt/answer pair from setup.

The card is a paper surface: `bg-card`, a border, a soft shadow, and padding. Its baseline size is `min-h-[22rem] sm:min-h-[24rem]` and `max-w-2xl`, expanding gently if extra text needs room instead of showing an inner scrollbar. When a sense has a `visual_asset` and `VITE_MEDIA_BASE_URL` is configured, `SenseVisual` renders the editorial WebP illustration inside a warm-paper frame (`size-24 sm:size-36`) and falls back to `AppIcon` on load failure or missing config. In Spanish-on-front sessions, the visual is omitted on the unrevealed prompt so it does not spoil the English translation, then revealed with the answer; in Spanish-on-back sessions, the visual and English prompt sit centered together on the front and expand into a left-aligned two-column layout beside the definition and example on reveal. The part of speech stays secondary, and a conjugated card still shows its `tú` or `él / ella · Tense` detail.

The front face is the prompt. The answer is not on the page until the card is flipped. Click, tap, Enter, or Space flips it when the card has focus. Clicking the back face returns to the prompt and does not grade the card. When the learner prefers reduced motion, the faces swap with no rotation.

Thumbs use `lucide:thumbs-up` and `lucide:thumbs-down`. Each control is 56px, above the 44px touch minimum. They are not on the front. After the flip they sit on the card itself: thumbs up records `correct` and thumbs down records `missed`. Either choice then advances to the next card. On the last card, the choice opens the summary.

Each card in the open session is `correct`, `missed`, or still open. Previous and Next do not flip or grade. They leave the stored grade as it was. Coming back to an open card shows the front. Coming back to a graded card shows the answer and the thumb that was chosen. Choosing the other thumb replaces the grade and advances.

The summary counts how many cards are correct and how many are missed, and offers a way back to setup. Those counts are not written to the API. A new session starts with every card open again.

## Write session

Write uses the same deck and landscape card, with Spanish locked to the back (**On the front** is disabled in setup) so learners always see the English prompt and illustration and practice typing Spanish. The face shows the prompt until the learner checks. Under the card, one row holds Previous, the text field, the accent button, and Next. Enter checks the field. The card does not flip.

Enter compares the field with `answersMatch`: trim, collapse internal spaces, Unicode NFC, and case-insensitive. Accents and ñ stay significant, so `cafe` does not match `café`, and `Mezclas` does match `mezclas`.

A close answer does not grade the card. Enter again with the same text records a miss. Changing it and pressing Enter checks the new text.

- The same letters with a missing accent or tilde, such as `cafe` for `café` or `nino` for `niño`, says "Close. Check the accents."
- A real word from a longer answer, such as `pan` for `frying pan` or `mix` for `to mix`, says "Close. There is more to this answer." A different word, or only `to`, is a miss.
- One letter off, such as `to miz` for `to mix`, says "Close. That looks like a typing error."
- Either full gloss in one translation, written as `to chop / to mince` or `to chop or to mince`, is correct. `to chop` and `to mince` both match that one sense. The bare word `chop` is still only part of `to chop`. These are two names for one meaning. A different meaning is another sense, described above, and becomes its own card.

- A match records `correct`, selects thumbs up, and shows the expected answer.
- A mismatch records `missed`, selects thumbs down, and shows the typed text and the expected answer.
- **Show answer** records `missed`, selects thumbs down, and shows the expected answer without a typed attempt.

Enter stays on the current card and selects the thumb there. Enter again, while the field is unchanged, moves to the next card. On the last card that second Enter opens the summary. Editing the field and pressing Enter checks the new text instead. **Next** moves to the next card and does not grade. It stays disabled on the last card. **Summary** is also on that last card. **Previous** restores the stored grade, the thumb, and the typed attempt. Changing a thumb replaces the grade and does not advance.

Accents can be entered two ways, both inserted at the caret:

- **Show accents** (`áéí`) opens a row under Previous and Next. It is closed at the start of the session. The row is `á é í ó ú ü ñ ¿ ¡` and `Á É Í Ó Ú Ü Ñ`.
- While Shift is held, `a e i o u n` insert `á é í ó ú ñ` instead of capitals, whether or not the row is open. `ü` and the inverted marks stay on the row.

## Speak session

Speak uses the same deck, prompt, and answer as Normal, and the same landscape card. The face shows the prompt until the learner is graded. The card does not flip.

Microphone capture, saved mic preferences, and speech recognition stay in `audioInput.ts`, `micPreferences.ts`, `audioRecorder.ts`, `speechApi.ts`, `apiSpeech.ts`, and `speech.ts`. The session receives a `SpeechListener` and a `MicPreferenceStore`. The default listener is `apiSpeech`. Tests pass fakes. Hooks and components stay free of `getUserMedia`, `AudioContext`, `MediaRecorder`, `SpeechRecognition`, and `localStorage`.

Listening uses the microphone on this device. The session checks the browser permission first. If it still needs a choice, the control is **Allow using mic**, with the line "This uses the microphone on this device." Choosing it asks the browser for the microphone, and the browser shows its own permission prompt. Once the microphone is allowed, opening a card that is not already correct starts a listen pass. The learner does not press **Listen** to begin that pass.

Capture stays warm across cards when the selected microphone and **Mic boost** stay the same, so the next card does not cold-start the headset. Each pass resets the measured peak. The previous recognizer is aborted, and the next card waits until that recognizer ends, or for 350ms if it never ends, before `start()`. A transient `"aborted"` error retries once; stopping during that retry finishes the handoff immediately so the next card can start. Leaving the session, opening the summary, or unmounting calls `release()`: every track is stopped and the `AudioContext` is closed. Pausing with **Listening…** also releases the stream, so the browser mic indicator turns off while the learner is paused. Changing the microphone or boost closes that stream and opens a new one. Stopping a pass while `getUserMedia` is still pending never starts recognition, and `stop()` on an already stopped pass does nothing.

The default listener records the boosted capture track with `MediaRecorder` from the moment the pass opens, so the start of a short word is not clipped. Voice activity still waits up to 10 seconds for speech that stays at or above a raw RMS of 0.022 for about 120 milliseconds, then stops after about 650 milliseconds of silence or 4.5 seconds of speech. If that wait expires with no speech, the recording is discarded and nothing is uploaded. A kept clip is capped at 256 KB and sent as base64 to `POST /v1/speech/transcribe`, with the answer glosses (split on `/` or `or`) as `phrase_hints`. While that request is in flight the status line says "Checking…". If `MediaRecorder` is missing, or the API returns `speech_unavailable`, later passes stay on the browser recognizer in `speech.ts`. A transient `503` or network error falls back for that pass only, and the next card calls the API again. A browser with a microphone and `MediaRecorder` can Speak even when it has no `SpeechRecognition`.

The capture request sets `autoGainControl` and noise suppression, and leaves echo cancellation off. A selected device uses `deviceId: { exact }`. If that device is gone (`OverconstrainedError` or `NotFoundError`), capture falls back to the default microphone and clears the saved device. The Web Audio graph is gain (**Normal** 1.0, **Boost** 1.8, **High** 2.6), then a compressor, then an analyser and a processed output track. If the `AudioContext` starts suspended, capture resumes it. When it is running, Chrome and Edge receive the processed track. When it stays suspended, or when `start(track)` is unsupported, recognition uses the original microphone track and the meter still runs. Firefox often hides microphone names until that stream is open, so the device list refreshes once capture resolves and again when the browser reports `devicechange`. The idle countdown starts when `onaudiostart` fires. If the browser never reports that event, the countdown starts on a short fallback.

The pass first waits 10 seconds so the learner can recall the word. Meter noise does not shorten that wait. When words arrive, the wait switches to a 3.5 second grace timer that resets as more words arrive. The whole pass still ends at 20 seconds. A miss does not start another pass by itself. **Listen** starts one. While the pass is open, the button says **Listening…** and shows three bars. The bars follow a perceptual curve of the live microphone level, with a small resting height so the indicator stays visible, and the level is sampled about 15 times a second. Until the first level arrives, they use the rise-and-fall animation. Reduced motion snaps level changes and, without a live level, holds the bars still. The status line says "Listening… words will appear here." Until words arrive, then `Hearing “…”`.

**Mic settings** sits with the Speak controls once the mic is allowed. It shows the active microphone, a **Microphone** selector (**System default** or any detected headset), **Mic boost** buttons **Normal**, **Boost**, and **High**, and a **Spanish accent** selector (**Latin American**, **Mexico**, **United States**, **Spain**). The choice is saved on this device and reused the next time Speak opens. Changing the microphone, boost, or Spanish accent during a Spanish pass restarts that pass.

Spanish answers use the saved accent, defaulting to `es-419`. English answers use `en-US`. A session locale passed into the session, such as `es-ES`, overrides the saved accent. If the recognizer reports `language-not-supported`, Spanish retries `es-419`, then `es-MX`, then `es-US`, then `es-ES`, then `es`.

Speak grades with `answersMatch`, the same exact match Write uses for a finished answer, including either gloss in one translation. It does not use the close prompts. A one-letter miss, a missing accent, or a partial phrase is a miss.

- An interim transcript that already matches records `correct` immediately, selects thumbs up, and shows the expected answer. A final transcript that matches does the same. After a short pause (1.5 seconds) it moves to the next card. On the last card that pause opens the summary.
- A transcript that does not match records `missed`, selects thumbs down, and shows the expected answer plus "You said …". The card stays. **Listen** starts another pass. A later match replaces the miss and then advances. When the timer fires or recognition ends early, a non-empty interim transcript is graded the same way.
- If the pass ends with no words and the raw peak stayed under `0.012`, it says "Your microphone was very quiet. Check which mic is selected or turn on Mic boost."
- If the pass ends with no words and the mic was not quiet, it says "I didn't hear any words. Try again."
- If the browser opens the microphone and its speech service then fails, it says "The microphone opened, then speech recognition failed before any words came back" and lists the microphones the browser can see. Chrome's recognizer can do this with a network error after the microphone has already started. The headset can be present and still produce no transcript.
- A blocked microphone keeps **Allow using mic** and says "The microphone is blocked. Allow using mic in the browser to try again."
- A browser with neither `MediaRecorder` nor speech recognition says "Listening is unavailable in this browser." and hides the mic control.
- **Show answer** records `missed`, selects thumbs down, and shows the expected answer without a heard attempt. It is available until the card has a grade.

**Previous** and **Next** do not grade. **Next** is disabled on the last card. **Summary** is also on that last card. Coming back to a missed card restores the answer, the thumb, and what was heard, and starts another listen pass. Coming back to a correct card restores it and does not listen. Changing a thumb replaces the grade and does not advance. Advancing calls `stop()` once for the pass that just finished.
