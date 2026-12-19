import { AppIcon } from "@/components/ui/AppIcon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { answersMatch } from "@/domains/language/answerEvaluation";
import type { SessionCard } from "@/domains/study/deckBuilder";
import {
  formatCardTime,
  type CardOutcome,
  type FlashcardSessionResult,
} from "@/domains/study/sessionMetrics";
import { cn } from "@/lib/utils";

export interface SessionSummaryBreakdownProps {
  result: FlashcardSessionResult;
  cards: readonly SessionCard[];
}

export function SessionSummaryBreakdown({ result, cards }: SessionSummaryBreakdownProps) {
  if (result.cards.length === 0) {
    return null;
  }

  const cardById = new Map(cards.map((card) => [card.id, card]));
  const missed = result.cards.filter((card) => card.grade === "missed");
  const correct = result.cards.filter((card) => card.grade === "correct");
  const skipped = result.cards.filter((card) => card.grade === "skipped");

  const defaultTab = missed.length > 0 ? "missed" : correct.length > 0 ? "correct" : "skipped";
  const triggerClass =
    "min-h-11 min-w-11 flex-1 gap-1.5 rounded-md px-3 py-2 text-sm font-medium data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm";

  return (
    <section className="flex flex-col gap-3" aria-label="Word breakdown">
      <Tabs defaultValue={defaultTab} className="flex flex-col gap-3">
        <TabsList className="flex h-auto w-full gap-1 rounded-xl bg-muted p-1">
          <TabsTrigger value="missed" className={triggerClass}>
            <AppIcon icon="lucide:thumbs-down" size={16} className="text-missed" />
            <span>Missed ({missed.length})</span>
          </TabsTrigger>
          <TabsTrigger value="correct" className={triggerClass}>
            <AppIcon icon="lucide:thumbs-up" size={16} className="text-success" />
            <span>Correct ({correct.length})</span>
          </TabsTrigger>
          {skipped.length > 0 ? (
            <TabsTrigger value="skipped" className={triggerClass}>
              <span>Skipped ({skipped.length})</span>
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="missed" className="mt-0">
          {missed.length === 0 ? (
            <p className="rounded-xl bg-card px-4 py-4 text-sm text-muted-foreground ring-1 ring-border">
              No missed words in this session.
            </p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {missed.map((outcome) => (
                <MissedWordRow
                  key={outcome.cardId}
                  outcome={outcome}
                  card={cardById.get(outcome.cardId)}
                  mode={result.mode}
                />
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="correct" className="mt-0">
          {correct.length === 0 ? (
            <p className="rounded-xl bg-card px-4 py-4 text-sm text-muted-foreground ring-1 ring-border">
              No correct words recorded yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {correct.map((outcome) => (
                <CorrectWordRow
                  key={outcome.cardId}
                  outcome={outcome}
                  card={cardById.get(outcome.cardId)}
                />
              ))}
            </ul>
          )}
        </TabsContent>

        {skipped.length > 0 ? (
          <TabsContent value="skipped" className="mt-0">
            <ul className="flex flex-col gap-2">
              {skipped.map((outcome) => {
                const card = cardById.get(outcome.cardId);
                return (
                  <li
                    key={outcome.cardId}
                    className="flex flex-col gap-1 rounded-xl bg-card px-4 py-3 ring-1 ring-border"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-base font-medium text-foreground">{outcome.prompt}</p>
                      {card?.detail ? <span className="text-xs text-muted-foreground">{card.detail}</span> : null}
                    </div>
                    <p className="text-sm text-muted-foreground">{outcome.answer}</p>
                  </li>
                );
              })}
            </ul>
          </TabsContent>
        ) : null}
      </Tabs>
    </section>
  );
}

function MissedWordRow({
  outcome,
  card,
  mode,
}: {
  outcome: CardOutcome;
  card: SessionCard | undefined;
  mode: FlashcardSessionResult["mode"];
}) {
  const attempt = outcome.attempt?.trim() ?? "";
  const showAttempt =
    (mode === "write" || mode === "speak") && attempt.length > 0 && !answersMatch(attempt, outcome.answer);
  const attemptPrefix = mode === "write" ? "You wrote" : "You said";

  return (
    <li className="flex flex-col gap-1.5 rounded-xl border-l-4 border-l-missed bg-card px-4 py-3.5 ring-1 ring-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-base font-medium text-foreground">{outcome.prompt}</p>
        {card?.detail ? <span className="text-xs text-muted-foreground">{card.detail}</span> : null}
      </div>
      <p className="text-sm font-medium text-foreground/90">{outcome.answer}</p>
      {showAttempt ? (
        <p className="text-sm text-missed">
          {attemptPrefix} “{attempt}”
        </p>
      ) : null}
      {card?.exampleTarget ? (
        <p className="text-sm text-foreground">
          {card.exampleTarget}
          {card.exampleEnglish ? <span className="text-muted-foreground"> — {card.exampleEnglish}</span> : null}
        </p>
      ) : null}
    </li>
  );
}

function CorrectWordRow({ outcome, card }: { outcome: CardOutcome; card: SessionCard | undefined }) {
  return (
    <li className="flex items-start justify-between gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-border">
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="text-base font-medium text-foreground">{outcome.prompt}</p>
          {card?.detail ? <span className="text-xs text-muted-foreground">{card.detail}</span> : null}
        </div>
        <p className="text-sm text-muted-foreground">{outcome.answer}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
        {outcome.responseTimeMs > 0 ? (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
            {formatCardTime(outcome.responseTimeMs)}
          </span>
        ) : null}
        <AppIcon
          icon="lucide:circle-check"
          size={18}
          className={cn(outcome.firstTryCorrect ? "text-success" : "text-muted-foreground")}
        />
      </div>
    </li>
  );
}
