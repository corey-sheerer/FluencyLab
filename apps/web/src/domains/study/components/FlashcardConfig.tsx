import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/ui/AppIcon";
import {
  buildDeck,
  FLASHCARD_COUNTS,
  FLASHCARD_PERSONS,
  FLASHCARD_TENSES,
  type FlashcardCount,
  type FlashcardMode,
  type FlashcardPerson,
  type FlashcardSetup,
  type FlashcardTense,
  type SessionCard,
  type SpanishSide,
} from "@/domains/study/deckBuilder";
import { vocabularySummary, type StudySense } from "@/domains/study/studySense";
import { cn } from "@/lib/utils";

interface FlashcardConfigProps {
  title: string;
  cards: readonly StudySense[];
  onBack: () => void;
  onStart: (cards: readonly SessionCard[], setup: FlashcardSetup) => void;
}

const sectionClass = "flex flex-col gap-2 rounded-xl border border-border px-3 pt-2 pb-3";

const MODES: readonly { id: FlashcardMode; label: string; detail: string }[] = [
  { id: "normal", label: "Normal", detail: "Look, then reveal the other side." },
  { id: "speak", label: "Speak", detail: "Say the hidden side out loud." },
  { id: "write", label: "Write", detail: "Type the Spanish word." },
];

const SPANISH_SIDES: readonly { id: SpanishSide; label: string; detail: string }[] = [
  { id: "front", label: "On the front", detail: "See Spanish first." },
  { id: "back", label: "On the back", detail: "See English first." },
];

export function FlashcardConfig({ title, cards, onBack, onStart }: FlashcardConfigProps) {
  const [mode, setMode] = useState<FlashcardMode>("normal");
  const [spanishSide, setSpanishSide] = useState<SpanishSide>("front");
  const [count, setCount] = useState<FlashcardCount>(10);
  const [verbsOnly, setVerbsOnly] = useState(false);
  const [conjugate, setConjugate] = useState(false);
  const [tenses, setTenses] = useState<readonly FlashcardTense[]>([]);
  const [person, setPerson] = useState<FlashcardPerson>("tu");

  const writeForcesBack = mode === "write";
  const effectiveSpanishSide: SpanishSide = writeForcesBack ? "back" : spanishSide;

  const setup = useMemo(
    () => ({ mode, count, verbsOnly, conjugate, tenses, person, spanishSide: effectiveSpanishSide }),
    [mode, count, verbsOnly, conjugate, tenses, person, effectiveSpanishSide],
  );
  const deck = useMemo(() => buildDeck(cards, setup, () => 0.999), [cards, setup]);

  function toggleTense(tense: FlashcardTense) {
    setTenses((current) => (current.includes(tense) ? current.filter((item) => item !== tense) : [...current, tense]));
  }

  const verbCount = cards.filter((card) => card.partOfSpeech === "verb").length;
  const summary = vocabularySummary(cards);
  const breakdown = summary.parts.map((part) => `${part.count} ${part.label}`).join(", ");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
      <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
        <AppIcon icon="lucide:arrow-left" />
        Back to module
      </Button>

      <section className="flex flex-col gap-1">
        <h2 className="font-display text-xl text-foreground">Set up</h2>
        <p className="text-base text-muted-foreground">{title}</p>
        <p className="text-sm text-foreground">
          {summary.total === 1 ? "1 word" : `${summary.total} words`}
          {breakdown.length > 0 ? `: ${breakdown}` : ""}
        </p>
      </section>

      <fieldset className={sectionClass}>
        <legend className="bg-background px-1 text-sm font-medium text-foreground">Session</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {MODES.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="outline"
              aria-pressed={mode === item.id}
              className={cn(
                "h-auto min-h-11 min-w-11 flex-col items-start gap-1 px-3 py-3 text-left whitespace-normal",
                mode === item.id && "border-primary bg-accent",
              )}
              onClick={() => {
                setMode(item.id);
              }}
            >
              <span className="text-base font-medium">{item.label}</span>
              <span className="text-sm font-normal text-muted-foreground">{item.detail}</span>
            </Button>
          ))}
        </div>
      </fieldset>

      <fieldset className={sectionClass}>
        <legend className="bg-background px-1 text-sm font-medium text-foreground">Spanish</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SPANISH_SIDES.map((item) => {
            const disabled = writeForcesBack && item.id === "front";
            const selected = effectiveSpanishSide === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                variant="outline"
                disabled={disabled}
                aria-pressed={selected}
                className={cn(
                  "h-auto min-h-11 min-w-11 flex-col items-start gap-1 px-3 py-3 text-left whitespace-normal",
                  selected && "border-primary bg-accent",
                  disabled && "bg-muted/60 text-muted-foreground opacity-50",
                )}
                onClick={() => {
                  setSpanishSide(item.id);
                }}
              >
                <span className="text-base font-medium">{item.label}</span>
                <span className="text-sm font-normal text-muted-foreground">{item.detail}</span>
              </Button>
            );
          })}
        </div>
        {writeForcesBack ? (
          <p className="text-sm text-muted-foreground">Write sessions always prompt in English so you practice typing Spanish.</p>
        ) : null}
      </fieldset>

      <fieldset className={sectionClass}>
        <legend className="bg-background px-1 text-sm font-medium text-foreground">How many</legend>
        <div className="grid grid-cols-4 gap-2">
          {FLASHCARD_COUNTS.map((option) => (
            <Button
              key={option}
              type="button"
              variant="outline"
              aria-pressed={count === option}
              className={cn("min-h-11 min-w-11", count === option && "border-primary bg-accent")}
              onClick={() => {
                setCount(option);
              }}
            >
              {option}
            </Button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">Common words are more likely to appear.</p>
      </fieldset>

      <fieldset className={sectionClass}>
        <legend className="bg-background px-1 text-sm font-medium text-foreground">Verbs</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={verbsOnly}
            onChange={() => {
              setVerbsOnly((current) => !current);
            }}
          />
          <span className="flex flex-col">
            <span className="text-base font-medium text-foreground">Verbs only</span>
            <span className="text-sm text-muted-foreground">
              {verbCount === 1 ? "1 verb in this list" : `${verbCount} verbs in this list`}
            </span>
          </span>
        </label>

        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={conjugate}
            onChange={() => {
              const next = !conjugate;
              setConjugate(next);
              if (next && tenses.length === 0) {
                setTenses(["present"]);
              }
            }}
          />
          <span className="flex flex-col">
            <span className="text-base font-medium text-foreground">Conjugate verbs</span>
            <span className="text-sm text-muted-foreground">Off, the card shows the infinitive, such as mezclar.</span>
          </span>
        </label>

        {conjugate ? (
          <fieldset className="flex flex-col gap-3">
            <legend className="text-sm font-medium text-foreground">Tenses</legend>
            <p className="text-sm text-muted-foreground">Choose the forms and the person to practice.</p>
            <div className="grid grid-cols-2 gap-2">
              {FLASHCARD_PERSONS.map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant="outline"
                  aria-pressed={person === item.id}
                  className={cn("min-h-11 min-w-11", person === item.id && "border-primary bg-accent")}
                  onClick={() => {
                    setPerson(item.id);
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {FLASHCARD_TENSES.map((tense) => (
                <label key={tense.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={tenses.includes(tense.id)}
                    onChange={() => {
                      toggleTense(tense.id);
                    }}
                  />
                  <span className="text-base text-foreground">{tense.label}</span>
                </label>
              ))}
            </div>
            {tenses.length === 0 ? <p className="text-sm text-muted-foreground">Choose a tense to build cards.</p> : null}
            {deck.skipped > 0 ? (
              <p className="text-sm text-muted-foreground">
                {deck.skipped === 1
                  ? "1 verb was left out because its conjugated form is not generated yet."
                  : `${deck.skipped} verbs were left out because their conjugated forms are not generated yet.`}
              </p>
            ) : null}
          </fieldset>
        ) : null}
      </fieldset>

      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">
          {deck.cards.length === 1 ? "1 card ready" : `${deck.cards.length} cards ready`}
        </p>
        <Button
          type="button"
          className="min-h-11 min-w-11 px-4"
          disabled={deck.cards.length === 0}
          onClick={() => {
            onStart(buildDeck(cards, setup).cards, setup);
          }}
        >
          Start
        </Button>
      </div>
    </div>
  );
}
