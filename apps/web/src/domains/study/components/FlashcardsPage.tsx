import { useMemo, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useVocabularyResource } from "@/domains/catalog/useVocabularyResource";
import { flashcardsFromVocabulary } from "@/domains/study/flashcards";
import { FlashcardConfig } from "@/domains/study/components/FlashcardConfig";
import { FlashcardSession } from "@/domains/study/components/FlashcardSession";
import type { FlashcardMode, StudyCard } from "@/domains/study/flashcardSetup";
import { ApiRequestError } from "@/lib/http/errors";

interface FlashcardsPageProps {
  resourceId: string;
  onBack: () => void;
}

interface RunningSession {
  cards: readonly StudyCard[];
  mode: FlashcardMode;
}

export function FlashcardsPage({ resourceId, onBack }: FlashcardsPageProps) {
  const resourceQuery = useVocabularyResource(resourceId);
  const cards = useMemo(
    () => (resourceQuery.data ? flashcardsFromVocabulary(resourceQuery.data) : []),
    [resourceQuery.data],
  );
  const [session, setSession] = useState<RunningSession | null>(null);

  return (
    <div className="flex flex-col">
      {session ? (
        <FlashcardSession
          cards={session.cards}
          mode={session.mode}
          onBack={() => {
            setSession(null);
          }}
        />
      ) : null}
      <div hidden={session !== null}>
      {resourceQuery.isPending ? (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
          <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
            <AppIcon icon="lucide:arrow-left" />
            Back to module
          </Button>
          <div className="flex flex-col gap-2" aria-busy="true" aria-live="polite">
            <span className="sr-only">Loading words</span>
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : null}

      {resourceQuery.isError ? (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
          <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
            <AppIcon icon="lucide:arrow-left" />
            Back to module
          </Button>
          <div role="alert" className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
            <p className="text-sm text-foreground">{errorMessage(resourceQuery.error)}</p>
            <Button
              type="button"
              className="min-h-11 min-w-11 px-4"
              onClick={() => {
                void resourceQuery.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        </div>
      ) : null}

      {resourceQuery.isSuccess && cards.length === 0 ? (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
          <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
            <AppIcon icon="lucide:arrow-left" />
            Back to module
          </Button>
          <p className="text-sm text-muted-foreground">This list has no words to study.</p>
        </div>
      ) : null}

      {resourceQuery.isSuccess && cards.length > 0 ? (
        <FlashcardConfig
          title={resourceQuery.data.title}
          cards={cards}
          onBack={onBack}
          onStart={(nextCards, mode) => {
            setSession({ cards: nextCards, mode });
          }}
        />
      ) : null}
      </div>
    </div>
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.detail;
  }
  return "Words could not be loaded.";
}
