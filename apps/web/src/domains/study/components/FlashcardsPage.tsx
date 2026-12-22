import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FlashcardConfig } from "@/domains/study/components/FlashcardConfig";
import { FlashcardSession } from "@/domains/study/components/FlashcardSession";
import { buildDeck, type FlashcardSetup, type SessionCard } from "@/domains/study/deckBuilder";
import type { StudySense, StudySubtopic } from "@/domains/study/studySense";

interface FlashcardsPageProps {
  title: string;
  senses: readonly StudySense[];
  subtopics?: readonly StudySubtopic[];
  pending: boolean;
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  backLabel?: string;
}

interface RunningSession {
  cards: readonly SessionCard[];
  setup: FlashcardSetup;
  round: number;
  isRetryRound: boolean;
}

export function FlashcardsPage({
  title,
  senses,
  subtopics = [],
  pending,
  error,
  onRetry,
  onBack,
  backLabel = "Back to module",
}: FlashcardsPageProps) {
  const [session, setSession] = useState<RunningSession | null>(null);

  return (
    <div className="flex flex-col">
      {session ? (
        <FlashcardSession
          key={session.round}
          cards={session.cards}
          mode={session.setup.mode}
          spanishSide={session.setup.spanishSide}
          isRetryRound={session.isRetryRound}
          onBack={() => {
            setSession(null);
          }}
          onPracticeMissed={(missed) => {
            setSession((current) =>
              current ? { cards: missed, setup: current.setup, round: current.round + 1, isRetryRound: true } : current,
            );
          }}
          onNewDeck={() => {
            setSession((current) => {
              if (!current) {
                return current;
              }
              const nextCards = buildDeck(senses, current.setup, Math.random, subtopics).cards;
              if (nextCards.length === 0) {
                return null;
              }
              return { cards: nextCards, setup: current.setup, round: current.round + 1, isRetryRound: false };
            });
          }}
        />
      ) : null}
      <div hidden={session !== null}>
        {pending ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
            <BackButton onBack={onBack} label={backLabel} />
            <div className="flex flex-col gap-2" aria-busy="true" aria-live="polite">
              <span className="sr-only">Loading words</span>
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
            <BackButton onBack={onBack} label={backLabel} />
            <div role="alert" className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
              <p className="text-sm text-foreground">{error}</p>
              <Button type="button" className="min-h-11 min-w-11 px-4" onClick={onRetry}>
                Try again
              </Button>
            </div>
          </div>
        ) : null}

        {!pending && !error && senses.length === 0 ? (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-5">
            <BackButton onBack={onBack} label={backLabel} />
            <p className="text-sm text-muted-foreground">This list has no words to study.</p>
          </div>
        ) : null}

        {!pending && !error && senses.length > 0 ? (
          <FlashcardConfig
            title={title}
            cards={senses}
            subtopics={subtopics}
            onBack={onBack}
            backLabel={backLabel}
            onStart={(nextCards, setup) => {
              setSession({ cards: nextCards, setup, round: 1, isRetryRound: false });
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function BackButton({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <Button type="button" variant="ghost" className="min-h-11 min-w-11 w-fit gap-2 px-2" onClick={onBack}>
      <AppIcon icon="lucide:arrow-left" />
      {label}
    </Button>
  );
}
