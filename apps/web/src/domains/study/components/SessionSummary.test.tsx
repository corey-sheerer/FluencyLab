import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SessionCard } from "@/domains/study/deckBuilder";
import { SessionSummary } from "@/domains/study/components/SessionSummary";
import type { FlashcardSessionResult } from "@/domains/study/sessionMetrics";

function makeCard(id: string, prompt: string, answer: string, extras: Partial<SessionCard> = {}): SessionCard {
  return {
    id,
    senseId: `SENSE-${id}`,
    term: prompt,
    prompt,
    detail: null,
    answer,
    translation: answer,
    definition: "Short definition.",
    exampleTarget: null,
    exampleEnglish: null,
    icon: "lucide:sparkles",
    visualAsset: null,
    partOfSpeech: "noun",
    answerLanguage: "en",
    frequency: "common",
    ...extras,
  };
}

describe("SessionSummary", () => {
  it("renders tiered feedback, 2x2 stats, highlights, missed write attempts, and tabbed correct words", async () => {
    const user = userEvent.setup();
    const onPracticeMissed = vi.fn();
    const cards: SessionCard[] = [
      makeCard("coffee", "coffee", "café", {
        answerLanguage: "es",
        exampleTarget: "Tomo café por la mañana.",
        exampleEnglish: "I drink coffee in the morning.",
      }),
      makeCard("salt", "salt", "sal", { answerLanguage: "es", term: "sal" }),
      makeCard("mix", "to mix", "mezclas", {
        answerLanguage: "es",
        term: "mezclar",
        detail: "tú · Present",
        tense: "present",
        person: "tu",
      }),
      makeCard("pot", "pot", "olla", { answerLanguage: "es", term: "olla" }),
    ];

    const result: FlashcardSessionResult = {
      mode: "write",
      spanishSide: "back",
      isRetryRound: false,
      totalCards: 4,
      correctCount: 2,
      missedCount: 1,
      skippedCount: 1,
      accuracy: 50,
      totalDurationMs: 102_000,
      avgTimePerCardMs: 4800,
      bestStreak: 2,
      startedAt: "2026-01-15T12:00:00.000Z",
      completedAt: "2026-01-15T12:01:42.000Z",
      cards: [
        {
          cardId: "coffee",
          senseId: "SENSE-coffee",
          term: "coffee",
          prompt: "coffee",
          answer: "café",
          grade: "missed",
          responseTimeMs: 8200,
          firstTryCorrect: false,
          attempt: "cafe",
        },
        {
          cardId: "salt",
          senseId: "SENSE-salt",
          term: "sal",
          prompt: "salt",
          answer: "sal",
          grade: "correct",
          responseTimeMs: 1400,
          firstTryCorrect: true,
          attempt: "sal",
        },
        {
          cardId: "mix",
          senseId: "SENSE-mix",
          tense: "present",
          person: "tu",
          term: "mezclar",
          prompt: "to mix",
          answer: "mezclas",
          grade: "correct",
          responseTimeMs: 4800,
          firstTryCorrect: true,
          attempt: "mezclas",
        },
        {
          cardId: "pot",
          senseId: "SENSE-pot",
          term: "olla",
          prompt: "pot",
          answer: "olla",
          grade: "skipped",
          responseTimeMs: 0,
          firstTryCorrect: false,
          attempt: null,
        },
      ],
    };

    const { container } = render(
      <SessionSummary
        result={result}
        cards={cards}
        onBack={() => undefined}
        onPracticeMissed={onPracticeMissed}
        onNewDeck={() => undefined}
      />,
    );

    expect(screen.getByRole("heading", { name: "Solid progress" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "50% accuracy" })).toBeInTheDocument();
    expect(screen.getByText("3 / 4")).toBeInTheDocument();
    expect(screen.getByText("2 correct")).toBeInTheDocument();
    expect(screen.getByText("1 missed")).toBeInTheDocument();
    expect(screen.getByText("1 skipped")).toBeInTheDocument();
    expect(screen.getByText("1m 42s")).toBeInTheDocument();
    expect(screen.getByText("4.8s")).toBeInTheDocument();

    // Highlights strip
    expect(screen.getByText("2 in a row")).toBeInTheDocument();
    expect(screen.getByText("sal · 1.4s")).toBeInTheDocument();

    // Adaptive CTA: Practice 1 missed card is primary
    const practiceBtn = screen.getByRole("button", { name: "Practice 1 missed card" });
    expect(practiceBtn.className).toContain("bg-primary");
    await user.click(practiceBtn);
    expect(onPracticeMissed).toHaveBeenCalledWith([cards[0]]);

    // Missed tab is active by default and displays user attempt + example sentence
    expect(screen.getByRole("tab", { name: /Missed \(1\)/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("You wrote “cafe”")).toBeInTheDocument();
    expect(screen.getByText("Tomo café por la mañana.")).toBeInTheDocument();
    expect(screen.getByText(/I drink coffee in the morning/)).toBeInTheDocument();

    // Switching to Correct tab shows correct words and their response times
    await user.click(screen.getByRole("tab", { name: /Correct \(2\)/ }));
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getByText("tú · Present")).toBeInTheDocument();
    expect(screen.getByText("1.4s")).toBeInTheDocument();

    // Motion-safe class on accuracy ring ensures prefers-reduced-motion: reduce disables animation
    const ring = container.querySelector("[data-accuracy-ring]");
    expect(ring?.getAttribute("class")).toContain("motion-safe:");
  });

  it("shows spoken attempt text on missed speak cards and promotes plural practice CTA", () => {
    const cards = [makeCard("a", "olla", "pot"), makeCard("b", "ajo", "garlic")];
    const result: FlashcardSessionResult = {
      mode: "speak",
      spanishSide: "front",
      isRetryRound: false,
      totalCards: 2,
      correctCount: 0,
      missedCount: 2,
      skippedCount: 0,
      accuracy: 0,
      totalDurationMs: 6000,
      avgTimePerCardMs: 3000,
      bestStreak: 0,
      startedAt: "2026-01-15T12:00:00.000Z",
      completedAt: "2026-01-15T12:00:06.000Z",
      cards: [
        {
          cardId: "a",
          senseId: "SENSE-a",
          term: "olla",
          prompt: "olla",
          answer: "pot",
          grade: "missed",
          responseTimeMs: 3000,
          firstTryCorrect: false,
          attempt: "pan",
        },
        {
          cardId: "b",
          senseId: "SENSE-b",
          term: "ajo",
          prompt: "ajo",
          answer: "garlic",
          grade: "missed",
          responseTimeMs: 3000,
          firstTryCorrect: false,
          attempt: null,
        },
      ],
    };

    render(<SessionSummary result={result} cards={cards} onBack={() => undefined} />);

    expect(screen.getByRole("heading", { name: "Good warm-up" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Practice 2 missed cards" })).toBeInTheDocument();
    expect(screen.getByText("You said “pan”")).toBeInTheDocument();
    expect(screen.queryByLabelText("Session highlights")).not.toBeInTheDocument();
  });

  it("celebrates clearing a retry round, promotes New deck to primary, and opens Correct tab by default", () => {
    const cards = [makeCard("a", "olla", "pot")];
    const result: FlashcardSessionResult = {
      mode: "normal",
      spanishSide: "front",
      isRetryRound: true,
      totalCards: 1,
      correctCount: 1,
      missedCount: 0,
      skippedCount: 0,
      accuracy: 100,
      totalDurationMs: 2200,
      avgTimePerCardMs: 2200,
      bestStreak: 1,
      startedAt: "2026-01-15T12:00:00.000Z",
      completedAt: "2026-01-15T12:00:02.200Z",
      cards: [
        {
          cardId: "a",
          senseId: "SENSE-a",
          term: "olla",
          prompt: "olla",
          answer: "pot",
          grade: "correct",
          responseTimeMs: 2200,
          firstTryCorrect: true,
          attempt: null,
        },
      ],
    };

    const { container } = render(
      <SessionSummary result={result} cards={cards} onBack={() => undefined} onNewDeck={() => undefined} />,
    );

    expect(screen.getByRole("heading", { name: "Perfect deck" })).toBeInTheDocument();
    expect(screen.getByText("Retry round cleared")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Practice .* missed/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New deck" }).className).toContain("bg-primary");
    expect(screen.getByRole("tab", { name: /Correct \(1\)/ })).toHaveAttribute("aria-selected", "true");
    expect(container.querySelector("[data-summary-badge]")?.className).toContain("motion-safe:");
  });

  it("displays an em dash for avg time when all cards were skipped", () => {
    const cards = [makeCard("a", "olla", "pot")];
    const result: FlashcardSessionResult = {
      mode: "normal",
      spanishSide: "front",
      isRetryRound: false,
      totalCards: 1,
      correctCount: 0,
      missedCount: 0,
      skippedCount: 1,
      accuracy: 0,
      totalDurationMs: 1000,
      avgTimePerCardMs: 0,
      bestStreak: 0,
      startedAt: "2026-01-15T12:00:00.000Z",
      completedAt: "2026-01-15T12:00:01.000Z",
      cards: [
        {
          cardId: "a",
          senseId: "SENSE-a",
          term: "olla",
          prompt: "olla",
          answer: "pot",
          grade: "skipped",
          responseTimeMs: 1000,
          firstTryCorrect: false,
          attempt: null,
        },
      ],
    };

    render(<SessionSummary result={result} cards={cards} onBack={() => undefined} />);
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Skipped \(1\)/ })).toHaveAttribute("aria-selected", "true");
  });
});
