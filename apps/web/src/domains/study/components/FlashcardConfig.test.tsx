import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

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
});
