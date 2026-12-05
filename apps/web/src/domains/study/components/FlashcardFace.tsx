import type { KeyboardEvent, ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon, type PermissiveIconName } from "@/components/ui/icon-allowlist";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { GradeMap, SessionGrade } from "@/domains/study/flashcardSessionReducer";
import { cn } from "@/lib/utils";

const cardShell =
  "mx-auto w-full max-w-xl rounded-3xl border border-border bg-card shadow-[0_16px_40px_-12px_color-mix(in_oklch,var(--foreground)_18%,transparent)]";

export function FlashcardFace({
  card,
  shown,
  note,
  showDetails,
  showTranslation,
  grade,
  onGrade,
  onFlip,
  onKeyDown,
  turnedKey,
}: {
  card: SessionCard;
  shown: string;
  note: ReactNode;
  showDetails: boolean;
  showTranslation: boolean;
  grade: SessionGrade | undefined;
  onGrade: (grade: SessionGrade) => void;
  onFlip?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  turnedKey?: string;
}) {
  const body = (
    <>
      <span className="flex size-20 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
        <AppIcon icon={resolvePermissiveIcon(card.icon)} size={40} />
      </span>
      <span className="flex max-h-full min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-2 overflow-y-auto py-3 text-center">
        <span className="text-sm font-medium tracking-widest text-muted-foreground uppercase">{card.partOfSpeech}</span>
        <h2 className="w-full max-w-full font-display text-4xl leading-tight wrap-break-word text-balance text-foreground sm:text-5xl">
          {shown}
        </h2>
        {card.detail ? <span className="text-base text-muted-foreground">{card.detail}</span> : null}
        {note}
        {showDetails ? <CardAnswerDetails card={card} showTranslation={showTranslation} /> : null}
      </span>
    </>
  );

  return (
    <div className={cn(cardShell, "flex h-[22rem] flex-col overflow-hidden", onFlip && "[perspective:900px]")}>
      {onFlip ? (
        <button
          type="button"
          className="flex min-h-0 w-full flex-1 cursor-pointer items-center gap-4 overflow-hidden px-5 text-left whitespace-normal focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:gap-6 sm:px-8"
          onClick={onFlip}
          onKeyDown={onKeyDown}
        >
          <span
            key={turnedKey}
            className="flex h-full min-h-0 w-full items-center gap-4 motion-safe:[animation:card-turn_420ms_ease-out] sm:gap-6"
          >
            {body}
          </span>
        </button>
      ) : (
        <div className="flex min-h-0 w-full flex-1 items-center gap-4 overflow-hidden px-5 sm:gap-6 sm:px-8">{body}</div>
      )}
      {grade || onFlip ? (
        onFlip && !showDetails ? null : (
          <div className="flex items-center justify-center gap-4 px-6 pb-6">
            <GradeThumb label="Thumbs up" icon="lucide:thumbs-up" pressed={grade === "correct"} onClick={() => onGrade("correct")} />
            <GradeThumb label="Thumbs down" icon="lucide:thumbs-down" pressed={grade === "missed"} onClick={() => onGrade("missed")} />
          </div>
        )
      ) : null}
    </div>
  );
}

export function ListeningBars() {
  return (
    <span className="flex h-4 items-center gap-1" aria-hidden="true">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="h-4 w-1 origin-center rounded-full bg-current motion-safe:[animation:listen-level_900ms_ease-in-out_infinite]"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

export function SessionSummary({ cards, grades, onBack }: { cards: readonly SessionCard[]; grades: GradeMap; onBack: () => void }) {
  const correct = cards.filter((card) => grades[card.id] === "correct").length;
  const missed = cards.filter((card) => grades[card.id] === "missed").length;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-5">
      <h2 className="font-display text-xl text-foreground">Summary</h2>
      <p className="flex items-center gap-2 text-base text-foreground">
        <AppIcon icon="lucide:thumbs-up" />
        <span>{correct} correct</span>
      </p>
      <p className="flex items-center gap-2 text-base text-foreground">
        <AppIcon icon="lucide:thumbs-down" />
        <span>{missed} missed</span>
      </p>
      <Button type="button" className="min-h-11 min-w-11 w-fit px-4" onClick={onBack}>
        Back to setup
      </Button>
    </div>
  );
}

function GradeThumb({
  label,
  icon,
  pressed,
  onClick,
}: {
  label: string;
  icon: PermissiveIconName;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "size-14 min-h-11 min-w-11 rounded-full border-border bg-card p-0 shadow-sm",
        pressed && "border-primary bg-primary text-primary-foreground",
      )}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <AppIcon icon={icon} size={26} />
      <span className="sr-only">{label}</span>
    </Button>
  );
}

function CardAnswerDetails({ card, showTranslation }: { card: SessionCard; showTranslation: boolean }) {
  return (
    <span className="flex max-w-md flex-col gap-2 text-base text-muted-foreground">
      {showTranslation ? <span>{card.translation}</span> : null}
      <span>{card.definition}</span>
      {card.exampleTarget ? (
        <span className="text-foreground">
          {card.exampleTarget}
          {card.exampleEnglish ? <span className="text-muted-foreground"> — {card.exampleEnglish}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
