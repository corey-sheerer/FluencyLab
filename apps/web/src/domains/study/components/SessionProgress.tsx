import type { GradeMap } from "@/domains/study/flashcardSessionReducer";
import { cn } from "@/lib/utils";

export interface SessionProgressProps {
  index: number;
  cards: readonly { id: string }[];
  grades: GradeMap;
}

export function SessionProgress({
  index,
  cards,
  grades,
}: SessionProgressProps) {
  const correct = cards.filter((card) => grades[card.id] === "correct").length;
  const missed = cards.filter((card) => grades[card.id] === "missed").length;
  const remaining = cards.length - correct - missed;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {index + 1} of {cards.length}
      </p>
      <div
        className="flex h-2 gap-1"
        role="img"
        aria-label={`${correct} correct, ${missed} missed, ${remaining} remaining`}
      >
        {cards.map((card) => (
          <span
            key={card.id}
            className={cn(
              "h-full min-w-0 flex-1 rounded-full",
              grades[card.id] === "correct" && "bg-success",
              grades[card.id] === "missed" && "bg-missed",
              grades[card.id] === undefined && "bg-muted",
            )}
          />
        ))}
      </div>
    </div>
  );
}
