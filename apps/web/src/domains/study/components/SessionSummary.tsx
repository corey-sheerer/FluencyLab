import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SessionCard } from "@/domains/study/deckBuilder";
import { SessionSummaryBreakdown } from "@/domains/study/components/SessionSummaryBreakdown";
import {
  formatCardTime,
  formatDuration,
  getSessionHighlights,
  getSummaryTier,
  type FlashcardSessionResult,
  type SummaryTone,
} from "@/domains/study/sessionMetrics";
import { cn } from "@/lib/utils";

export interface SessionSummaryProps {
  result: FlashcardSessionResult;
  cards: readonly SessionCard[];
  onBack: () => void;
  onPracticeMissed?: (cards: readonly SessionCard[]) => void;
  onNewDeck?: () => void;
}

const RING_RADIUS = 36;
const RING_CIRCUMFERENCE = Number((2 * Math.PI * RING_RADIUS).toFixed(1));

export function SessionSummary({
  result,
  cards,
  onBack,
  onPracticeMissed,
  onNewDeck,
}: SessionSummaryProps) {
  const tier = getSummaryTier(result);
  const highlights = getSessionHighlights(result);
  const gradedCount = result.correctCount + result.missedCount;
  const missedIds = new Set(result.cards.filter((card) => card.grade === "missed").map((card) => card.cardId));
  const missedCards = cards.filter((card) => missedIds.has(card.id));
  const hasMissed = result.missedCount > 0;
  const practiceLabel =
    result.missedCount === 1 ? "Practice 1 missed card" : `Practice ${result.missedCount} missed cards`;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
      <header className="flex flex-col items-center gap-3 rounded-3xl border border-border bg-card px-5 py-6 text-center shadow-[0_12px_32px_-14px_color-mix(in_oklch,var(--foreground)_14%,transparent)]">
        <div className="relative">
          <div
            data-summary-badge=""
            className={cn(
              "flex size-14 items-center justify-center rounded-2xl ring-1",
              badgeToneClasses(tier.tone),
              tier.celebrate && "motion-safe:[animation:summary-sparkle_500ms_ease-out]",
            )}
          >
            <AppIcon icon={tier.icon} size={28} />
          </div>
          {tier.celebrate ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1.5 -right-2 text-primary motion-safe:[animation:summary-sparkle_650ms_ease-out]"
            >
              <AppIcon icon="lucide:sparkles" size={18} />
            </span>
          ) : null}
        </div>

        {tier.retryCleared ? (
          <Badge variant="secondary" className="gap-1.5 bg-success/15 px-3 py-1 text-xs font-medium text-success">
            <AppIcon icon="lucide:party-popper" size={14} />
            Retry round cleared
          </Badge>
        ) : null}

        <div className="flex flex-col gap-1">
          <h2 className="font-display text-2xl leading-tight text-foreground sm:text-3xl">{tier.headline}</h2>
          <p className="text-sm text-muted-foreground sm:text-base">{tier.subcopy}</p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3" aria-label="Session statistics">
        <AccuracyStatCard accuracy={result.accuracy} />

        <div className="flex flex-col justify-between gap-2 rounded-2xl bg-card p-4 ring-1 ring-border">
          <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Cards</span>
          <p className="font-display text-2xl leading-none text-foreground">
            {gradedCount} / {result.totalCards}
          </p>
          <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 text-foreground">
              <AppIcon icon="lucide:thumbs-up" size={13} className="text-success" />
              {result.correctCount} correct
            </span>
            <span className="inline-flex items-center gap-1 text-foreground">
              <AppIcon icon="lucide:thumbs-down" size={13} className="text-missed" />
              {result.missedCount} missed
            </span>
            {result.skippedCount > 0 ? <span>{result.skippedCount} skipped</span> : null}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-2xl bg-card p-4 ring-1 ring-border">
          <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <AppIcon icon="lucide:clock" size={14} />
            Total time
          </span>
          <p className="font-display text-2xl leading-none text-foreground">
            {formatDuration(result.totalDurationMs)}
          </p>
        </div>

        <div className="flex flex-col justify-between gap-2 rounded-2xl bg-card p-4 ring-1 ring-border">
          <span className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <AppIcon icon="lucide:timer" size={14} />
            Avg / card
          </span>
          <p className="font-display text-2xl leading-none text-foreground">
            {gradedCount > 0 ? formatCardTime(result.avgTimePerCardMs) : "—"}
          </p>
        </div>
      </section>

      {highlights.length > 0 ? (
        <section className="flex flex-wrap gap-2" aria-label="Session highlights">
          {highlights.map((highlight) => (
            <div
              key={highlight.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-sm text-secondary-foreground ring-1 ring-border"
            >
              <AppIcon icon={highlight.icon} size={15} className="text-primary" />
              <span className="text-muted-foreground">{highlight.label}:</span>
              <span className="font-medium text-foreground">{highlight.value}</span>
            </div>
          ))}
        </section>
      ) : null}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
        {hasMissed ? (
          <Button
            type="button"
            className="min-h-11 min-w-11 gap-2 px-4 sm:flex-1"
            onClick={() => {
              onPracticeMissed?.(missedCards);
            }}
          >
            <AppIcon icon="lucide:rotate-ccw" size={18} />
            {practiceLabel}
          </Button>
        ) : null}
        <Button
          type="button"
          variant={hasMissed ? "outline" : "default"}
          className={cn("min-h-11 min-w-11 gap-2 px-4", !hasMissed && "sm:flex-1")}
          onClick={() => {
            onNewDeck?.();
          }}
        >
          <AppIcon icon="lucide:shuffle" size={18} />
          New deck
        </Button>
        <Button
          type="button"
          variant={hasMissed ? "ghost" : "outline"}
          className="min-h-11 min-w-11 gap-2 px-4"
          onClick={onBack}
        >
          <AppIcon icon="lucide:arrow-left" size={18} />
          Back to setup
        </Button>
      </div>

      <SessionSummaryBreakdown result={result} cards={cards} />
    </div>
  );
}

function AccuracyStatCard({ accuracy }: { accuracy: number }) {
  const clamped = Math.min(100, Math.max(0, accuracy));
  const offset = Number((RING_CIRCUMFERENCE * (1 - clamped / 100)).toFixed(1));
  const ringTone = clamped >= 80 ? "text-success" : clamped >= 50 ? "text-primary" : "text-missed";

  return (
    <div className="flex flex-col items-start justify-between gap-2 rounded-2xl bg-card p-4 ring-1 ring-border">
      <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Accuracy</span>
      <div className="flex items-center gap-3">
        <div className="relative flex size-16 shrink-0 items-center justify-center">
          <svg
            viewBox="0 0 84 84"
            className="size-16 -rotate-90"
            role="img"
            aria-label={`${clamped}% accuracy`}
          >
            <circle
              cx="42"
              cy="42"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="8"
              className="stroke-muted"
            />
            <circle
              data-accuracy-ring=""
              cx="42"
              cy="42"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={offset}
              className={cn(
                "stroke-current motion-safe:[animation:summary-ring-fill_700ms_ease-out]",
                ringTone,
              )}
            />
          </svg>
          <span aria-hidden="true" className="absolute font-display text-sm font-medium text-foreground">
            {clamped}%
          </span>
        </div>
      </div>
    </div>
  );
}

function badgeToneClasses(tone: SummaryTone): string {
  switch (tone) {
    case "success":
      return "bg-success/15 text-success ring-success/25";
    case "primary":
      return "bg-primary/15 text-primary ring-primary/25";
    case "muted":
      return "bg-secondary text-secondary-foreground ring-border";
  }
}
