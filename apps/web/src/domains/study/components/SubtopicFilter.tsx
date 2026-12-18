import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import type { StudySense, StudySubtopic } from "@/domains/study/studySense";
import { cn } from "@/lib/utils";

interface SubtopicFilterProps {
  cards: readonly StudySense[];
  subtopics: readonly StudySubtopic[];
  selectedId: string | null;
  onSelect: (subtopicId: string | null) => void;
}

export function SubtopicFilter({ cards, subtopics, selectedId, onSelect }: SubtopicFilterProps) {
  const availableSenseIds = useMemo(() => new Set(cards.map((card) => card.senseId)), [cards]);

  if (subtopics.length === 0) {
    return null;
  }

  const allSelected = selectedId === null;

  return (
    <div role="group" aria-label="Subtopics" className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        aria-pressed={allSelected}
        className={cn(
          "min-h-11 min-w-11 gap-1.5 rounded-full px-3.5",
          allSelected && "border-primary bg-accent",
        )}
        onClick={() => {
          onSelect(null);
        }}
      >
        <span>All</span>
        <span className="text-xs font-normal tabular-nums text-muted-foreground">{cards.length}</span>
      </Button>
      {subtopics.map((subtopic) => {
        const selected = selectedId === subtopic.subtopicId;
        const count = subtopic.senseIds.filter((senseId) => availableSenseIds.has(senseId)).length;
        return (
          <Button
            key={subtopic.subtopicId}
            type="button"
            variant="outline"
            aria-pressed={selected}
            className={cn(
              "min-h-11 min-w-11 gap-1.5 rounded-full px-3.5",
              selected && "border-primary bg-accent",
            )}
            onClick={() => {
              onSelect(selected ? null : subtopic.subtopicId);
            }}
          >
            <span>{subtopic.title}</span>
            <span className="text-xs font-normal tabular-nums text-muted-foreground">{count}</span>
          </Button>
        );
      })}
    </div>
  );
}
