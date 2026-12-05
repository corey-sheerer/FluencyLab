import { render, screen } from "@testing-library/react";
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
  frequency: "common",
};

describe("flashcard setup screen", () => {
  it("says common words are more likely to appear", () => {
    render(<FlashcardConfig title="Cooking & Kitchen" cards={[olla]} onBack={() => undefined} onStart={() => undefined} />);
    expect(screen.getByText("Common words are more likely to appear.")).toBeInTheDocument();
  });
});
