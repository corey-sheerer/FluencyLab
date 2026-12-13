import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { StudySense } from "@/domains/study/studySense";
import { FlashcardConfig } from "@/domains/study/components/FlashcardConfig";

const olla: StudySense = {
  senseId: "olla",
  term: "olla",
  partOfSpeech: "noun",
  translation: "pot",
  definition: "A pot.",
  exampleTarget: null,
  exampleEnglish: null,
  icon: "lucide:cooking-pot",
  visualAsset: null,
  frequency: "common",
};

const mezclar: StudySense = {
  ...olla,
  senseId: "mezclar",
  term: "mezclar",
  partOfSpeech: "verb",
  translation: "to mix",
  definition: "To mix.",
};

describe("flashcard setup screen", () => {
  it("says common words are more likely to appear", () => {
    render(<FlashcardConfig title="Cooking & Kitchen" cards={[olla]} onBack={() => undefined} onStart={() => undefined} />);
    expect(screen.getByText("Common words are more likely to appear.")).toBeInTheDocument();
  });

  it("offers a person and shows no cards when every tense is off", async () => {
    const user = userEvent.setup();
    render(<FlashcardConfig title="Cooking & Kitchen" cards={[mezclar]} onBack={() => undefined} onStart={() => undefined} />);

    expect(screen.queryByRole("button", { name: "tú" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /Conjugate verbs/i }));
    expect(screen.getByRole("button", { name: "tú" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 card ready")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "él / ella" }));
    expect(screen.getByRole("button", { name: "él / ella" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("checkbox", { name: "Present" }));
    expect(screen.getByText("0 cards ready")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    expect(screen.getByText("Choose a tense to build cards.")).toBeInTheDocument();
  });

  it("locks Spanish to the back when Write mode is selected", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<FlashcardConfig title="Cooking & Kitchen" cards={[olla]} onBack={() => undefined} onStart={onStart} />);

    const front = screen.getByRole("button", { name: /On the front/i });
    const back = screen.getByRole("button", { name: /On the back/i });
    expect(front).toBeEnabled();
    expect(front).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /Write/i }));
    expect(front).toBeDisabled();
    expect(front).toHaveAttribute("aria-pressed", "false");
    expect(back).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Write sessions always prompt in English/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalledTimes(1);
    const [cards, setup] = onStart.mock.calls[0] ?? [];
    expect(setup?.spanishSide).toBe("back");
    expect(cards?.[0]?.answerLanguage).toBe("es");
    expect(cards?.[0]?.prompt).toBe("pot");
    expect(cards?.[0]?.answer).toBe("olla");

    await user.click(screen.getByRole("button", { name: /Normal/i }));
    expect(front).toBeEnabled();
    expect(front).toHaveAttribute("aria-pressed", "true");
  });
});
