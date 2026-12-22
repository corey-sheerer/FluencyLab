import { useMemo, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { SubtopicFilter } from "@/domains/study/components/SubtopicFilter";
import { VerbOptionsFieldset } from "@/domains/study/components/VerbOptionsFieldset";
import {
  buildDeck,
  filterSensesBySubtopics,
  FLASHCARD_COUNTS,
  type FlashcardCount,
  type FlashcardMode,
  type FlashcardPerson,
  type FlashcardSetup,
  type FlashcardTense,
  type SessionCard,
  type SpanishSide,
} from "@/domains/study/deckBuilder";
import { vocabularySummary, type StudySense, type StudySubtopic } from "@/domains/study/studySense";
import { cn } from "@/lib/utils";

interface FlashcardConfigProps {
  title: string;
  cards: readonly StudySense[];
  subtopics?: readonly StudySubtopic[];
  onBack: () => void;
  backLabel?: string;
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

export function FlashcardConfig({
  title,
  cards,
  subtopics = [],
  onBack,
  backLabel = "Back to module",
  onStart,
}: FlashcardConfigProps) {
  const [mode, setMode] = useState<FlashcardMode>("normal");
  const [spanishSide, setSpanishSide] = useState<SpanishSide>("front");
  const [count, setCount] = useState<FlashcardCount>(10);
  const [selectedSubtopicId, setSelectedSubtopicId] = useState<string | null>(null);
  const [verbsOnly, setVerbsOnly] = useState(false);
  const [conjugate, setConjugate] = useState(false);
  const [tenses, setTenses] = useState<readonly FlashcardTense[]>([]);
  const [person, setPerson] = useState<FlashcardPerson>("tu");

  const selectedSubtopicIds = useMemo(
    () => (selectedSubtopicId ? [selectedSubtopicId] : []),
    [selectedSubtopicId],
  );
  const filteredCards = useMemo(
    () => filterSensesBySubtopics(cards, subtopics, selectedSubtopicIds),
    [cards, subtopics, selectedSubtopicIds],
  );
  const verbCount = useMemo(
    () => filteredCards.filter((card) => card.partOfSpeech === "verb").length,
    [filteredCards],
  );

  const writeForcesBack = mode === "write";
  const effectiveSpanishSide: SpanishSide = writeForcesBack ? "back" : spanishSide;
  const effectiveVerbsOnly = verbCount > 0 && verbsOnly;
  const effectiveConjugate = verbCount > 0 && conjugate;

  const setup = useMemo(
    () => ({
      mode,
      count,
      subtopicIds: selectedSubtopicIds,
      verbsOnly: effectiveVerbsOnly,
      conjugate: effectiveConjugate,
      tenses,
      person,
      spanishSide: effectiveSpanishSide,
    }),
    [mode, count, selectedSubtopicIds, effectiveVerbsOnly, effectiveConjugate, tenses, person, effectiveSpanishSide],
  );
  const deck = useMemo(() => buildDeck(cards, setup, () => 0.999, subtopics), [cards, setup, subtopics]);

  function toggleTense(tense: FlashcardTense) {
    setTenses((current) => (current.includes(tense) ? current.filter((item) => item !== tense) : [...current, tense]));
  }

  const summary = vocabularySummary(filteredCards);
  const breakdown = summary.parts.map((part) => `${part.count} ${part.label}`).join(", ");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-5">
      <section className="flex flex-col gap-4 border-b border-border pb-5">
        <div className="flex items-start gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={backLabel}
            className="min-h-11 min-w-11 shrink-0"
            onClick={onBack}
          >
            <AppIcon icon="lucide:arrow-left" />
          </Button>
          <div className="flex min-w-0 flex-col gap-0.5 pt-0.5">
            <h2 className="font-display text-xl leading-snug text-foreground">{title}</h2>
            <p className="text-sm text-muted-foreground">
              {summary.total === 1 ? "1 word" : `${summary.total} words`}
              {breakdown.length > 0 ? `: ${breakdown}` : ""}
            </p>
          </div>
        </div>

        <SubtopicFilter
          cards={cards}
          subtopics={subtopics}
          selectedId={selectedSubtopicId}
          onSelect={setSelectedSubtopicId}
        />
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

      <VerbOptionsFieldset
        verbCount={verbCount}
        hasSubtopicFilter={selectedSubtopicIds.length > 0}
        verbsOnly={effectiveVerbsOnly}
        conjugate={effectiveConjugate}
        tenses={tenses}
        person={person}
        skipped={deck.skipped}
        onToggleVerbsOnly={() => {
          setVerbsOnly((current) => !current);
        }}
        onToggleConjugate={() => {
          const next = !conjugate;
          setConjugate(next);
          if (next && tenses.length === 0) {
            setTenses(["present"]);
          }
        }}
        onSelectPerson={setPerson}
        onToggleTense={toggleTense}
      />

      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">
          {deck.cards.length === 1 ? "1 card ready" : `${deck.cards.length} cards ready`}
        </p>
        <Button
          type="button"
          className="min-h-11 min-w-11 px-4"
          disabled={deck.cards.length === 0}
          onClick={() => {
            onStart(buildDeck(cards, setup, Math.random, subtopics).cards, setup);
          }}
        >
          Start
        </Button>
      </div>
    </div>
  );
}
