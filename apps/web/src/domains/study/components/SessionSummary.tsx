import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { FlashcardSessionResult } from "@/domains/study/sessionMetrics";

export interface SessionSummaryProps {
  result: FlashcardSessionResult;
  cards: readonly SessionCard[];
  onBack: () => void;
  onPracticeMissed?: (cards: readonly SessionCard[]) => void;
  onNewDeck?: () => void;
}

export function SessionSummary({
  result,
  cards,
  onBack,
  onPracticeMissed,
  onNewDeck,
}: SessionSummaryProps) {
  const missedIds = new Set(result.cards.filter((card) => card.grade === "missed").map((card) => card.cardId));
  const missedCards = cards.filter((card) => missedIds.has(card.id));
  const correct = result.correctCount;
  const missed = result.missedCount;
  const skipped = result.skippedCount;
  const accuracy = result.accuracy;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5">
      <h2 className="font-display text-xl text-foreground">Summary</h2>
      <p className="text-base text-foreground">{accuracy}% accuracy</p>
      <p className="flex items-center gap-2 text-base text-foreground">
        <AppIcon icon="lucide:thumbs-up" />
        <span>{correct} correct</span>
      </p>
      <p className="flex items-center gap-2 text-base text-foreground">
        <AppIcon icon="lucide:thumbs-down" />
        <span>{missed} missed</span>
      </p>
      <p className="text-base text-foreground">{skipped} skipped</p>
      {missedCards.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="missed-heading">
          <h3 id="missed-heading" className="font-display text-lg text-foreground">
            Missed cards
          </h3>
          <ul className="flex flex-col gap-3">
            {missedCards.map((card) => (
              <li key={card.id} className="flex flex-col gap-1 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
                <p className="text-base font-medium text-foreground">{card.prompt}</p>
                <p className="text-sm text-muted-foreground">{card.answer}</p>
                {card.exampleTarget ? (
                  <p className="text-sm text-foreground">
                    {card.exampleTarget}
                    {card.exampleEnglish ? <span className="text-muted-foreground"> — {card.exampleEnglish}</span> : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          className="min-h-11 min-w-11 px-4"
          disabled={missed === 0}
          onClick={() => {
            onPracticeMissed?.(missedCards);
          }}
        >
          Practice missed cards
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11 px-4"
          onClick={() => {
            onNewDeck?.();
          }}
        >
          New deck
        </Button>
        <Button type="button" variant="outline" className="min-h-11 min-w-11 w-fit px-4" onClick={onBack}>
          Back to setup
        </Button>
      </div>
    </div>
  );
}
