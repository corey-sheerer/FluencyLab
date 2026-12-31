import type { KeyboardEvent, ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";
import type { SessionCard } from "@/domains/study/deckBuilder";
import { SenseVisual } from "@/domains/study/components/SenseVisual";
import type { SessionGrade } from "@/domains/study/flashcardSessionReducer";
import { cn } from "@/lib/utils";

const cardShell =
  "mx-auto w-full max-w-2xl rounded-3xl border border-border bg-card shadow-[0_16px_40px_-12px_color-mix(in_oklch,var(--foreground)_18%,transparent)]";

const faceLayout =
  "flex min-h-0 w-full flex-col items-center justify-center gap-4 px-5 py-5 sm:flex-row sm:gap-7 sm:px-8 sm:py-6";

export interface FlashcardFaceProps {
  card: SessionCard;
  shown: string;
  reference: string | null;
  note: ReactNode;
  showDetails: boolean;
  showVisual: boolean;
  mediaBaseUrl?: string;
  showTranslation: boolean;
  grade: SessionGrade | undefined;
  onGrade: (grade: SessionGrade) => void;
  onFlip?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  turnedKey?: string;
}

export function FlashcardFace({
  card,
  shown,
  reference,
  note,
  showDetails,
  showVisual,
  mediaBaseUrl,
  showTranslation,
  grade,
  onGrade,
  onFlip,
  onKeyDown,
  turnedKey,
}: FlashcardFaceProps) {
  const prompt = reference && reference !== shown ? reference : null;
  const expandedLayout = showVisual && showDetails;
  const body = (
    <>
      <CardVisual card={card} showVisual={showVisual} mediaBaseUrl={mediaBaseUrl} />
      <span
        className={cn(
          "flex min-h-0 min-w-0 flex-col items-center justify-center gap-2 py-1 text-center",
          expandedLayout ? "w-full flex-1 sm:items-start sm:text-left" : showVisual ? "w-full sm:w-auto sm:max-w-sm sm:flex-initial" : "w-full flex-1",
        )}
      >
        <span className={cn("flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5", expandedLayout && "sm:justify-start")}>
          <span className="text-xs font-medium tracking-widest text-muted-foreground uppercase">{card.partOfSpeech}</span>
          {prompt ? (
            <>
              <span aria-hidden="true" className="text-muted-foreground/60">
                ·
              </span>
              <span className="text-sm text-muted-foreground">{prompt}</span>
            </>
          ) : null}
        </span>
        <h2
          className={cn(
            "w-full max-w-full font-display leading-tight wrap-break-word text-foreground",
            showDetails ? "text-2xl sm:text-4xl" : "text-3xl sm:text-5xl",
          )}
        >
          {shown}
        </h2>
        {card.detail ? <span className="text-sm text-muted-foreground sm:text-base">{card.detail}</span> : null}
        {note}
        {showDetails ? <CardAnswerDetails card={card} showTranslation={showTranslation} /> : null}
        {onFlip && !showDetails ? <span className="text-sm text-muted-foreground">Tap to flip</span> : null}
      </span>
    </>
  );

  return (
    <div className={cn(cardShell, "flex min-h-[22rem] flex-col sm:min-h-[24rem]", onFlip && "[perspective:900px]")}>
      {onFlip ? (
        <button
          type="button"
          className={cn(faceLayout, "min-h-11 flex-1 cursor-pointer text-left whitespace-normal focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none")}
          onClick={onFlip}
          onKeyDown={onKeyDown}
        >
          <span key={turnedKey} className={cn(faceLayout, "px-0 py-0 motion-safe:[animation:card-turn_420ms_ease-out] sm:px-0 sm:py-0")}>
            {body}
          </span>
        </button>
      ) : (
        <div className={cn(faceLayout, "min-h-0 flex-1")}>{body}</div>
      )}
      {grade || onFlip ? (
        onFlip && !showDetails ? null : (
          <div className="flex items-center justify-center gap-4 px-6 pb-6">
            <GradeThumb label="Thumbs up" icon="lucide:thumbs-up" tone="success" pressed={grade === "correct"} onClick={() => onGrade("correct")} />
            <GradeThumb label="Thumbs down" icon="lucide:thumbs-down" tone="missed" pressed={grade === "missed"} onClick={() => onGrade("missed")} />
          </div>
        )
      ) : null}
    </div>
  );
}

const LISTEN_BAR_SCALES = [0.62, 1, 0.78] as const;
const LISTEN_BAR_MIN_PX = 4;
const LISTEN_BAR_MAX_PX = 16;

export interface ListeningBarsProps {
  level?: number | null;
}

export function ListeningBars({ level }: ListeningBarsProps) {
  const live = typeof level === "number";
  return (
    <span className="flex h-4 items-end gap-1" data-listening-bars="" aria-hidden="true">
      {LISTEN_BAR_SCALES.map((scale, index) => (
        <span
          key={scale}
          data-listen-bar=""
          className={
            live
              ? "w-1 origin-bottom rounded-full bg-current motion-safe:transition-[height] motion-safe:duration-150 motion-reduce:transition-none"
              : "h-4 w-1 origin-center rounded-full bg-current motion-safe:[animation:listen-level_900ms_ease-in-out_infinite]"
          }
          style={live ? { height: `${listenBarHeight(level, scale)}px` } : { animationDelay: `${index * 150}ms` }}
        />
      ))}
    </span>
  );
}

function listenBarHeight(level: number, scale: number): number {
  const raw = Math.min(1, Math.max(0, level));
  const curved = Math.min(1, Math.pow(raw * 4.5, 0.7));
  return LISTEN_BAR_MIN_PX + (LISTEN_BAR_MAX_PX - LISTEN_BAR_MIN_PX) * Math.min(1, curved * scale);
}

function CardVisual({
  card,
  showVisual,
  mediaBaseUrl,
}: {
  card: SessionCard;
  showVisual: boolean;
  mediaBaseUrl?: string;
}) {
  if (!showVisual) {
    return null;
  }
  return <SenseVisual asset={card.visualAsset} icon={card.icon} mediaBaseUrl={mediaBaseUrl} />;
}

function GradeThumb({
  label,
  icon,
  tone,
  pressed,
  onClick,
}: {
  label: string;
  icon: PermissiveIconName;
  tone: "success" | "missed";
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "size-14 min-h-11 min-w-11 rounded-full border-border bg-card p-0 shadow-sm",
        pressed && tone === "success" && "border-success bg-success text-success-foreground hover:bg-success hover:text-success-foreground",
        pressed && tone === "missed" && "border-missed bg-missed text-missed-foreground hover:bg-missed hover:text-missed-foreground",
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
    <span className="flex w-full flex-col gap-1.5 text-sm leading-snug text-muted-foreground sm:text-[0.95rem]">
      {showTranslation ? <span className="font-medium text-foreground/90">{card.translation}</span> : null}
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
