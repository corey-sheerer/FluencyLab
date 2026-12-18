import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { StudySense, StudySubtopic } from "@/domains/study/studySense";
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

  it("hides subtopics when none are defined", () => {
    render(<FlashcardConfig title="Cooking & Kitchen" cards={[olla, mezclar]} onBack={() => undefined} onStart={() => undefined} />);
    expect(screen.queryByRole("group", { name: "Subtopics" })).not.toBeInTheDocument();
  });

  it("switches single-select subtopics and guards verb options when no verbs match", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const ajo: StudySense = { ...olla, senseId: "ajo", term: "ajo", translation: "garlic" };
    const receta: StudySense = { ...olla, senseId: "receta", term: "receta", translation: "recipe" };
    const subtopics: StudySubtopic[] = [
      { subtopicId: "sub-food", title: "Food & Ingredients", senseIds: ["ajo"] },
      { subtopicId: "sub-kitchenware", title: "Kitchenware", senseIds: ["olla"] },
      { subtopicId: "sub-prep", title: "Cooking & Prep", senseIds: ["mezclar"] },
    ];

    render(
      <FlashcardConfig
        title="Cooking & Kitchen"
        cards={[olla, ajo, mezclar, receta]}
        subtopics={subtopics}
        onBack={() => undefined}
        onStart={onStart}
      />,
    );

    const allButton = screen.getByRole("button", { name: /^All/i });
    const foodButton = screen.getByRole("button", { name: /^Food & Ingredients/i });
    const kitchenwareButton = screen.getByRole("button", { name: /^Kitchenware/i });
    const verbsOnlyCheckbox = screen.getByRole("checkbox", { name: /Verbs only/i });
    const conjugateCheckbox = screen.getByRole("checkbox", { name: /Conjugate verbs/i });

    expect(allButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("4 cards ready")).toBeInTheDocument();

    // Enable Verbs only first, then switch to a noun-only subtopic: verb options disable cleanly without yielding 0 cards.
    await user.click(verbsOnlyCheckbox);
    expect(verbsOnlyCheckbox).toBeChecked();
    expect(screen.getByText("1 card ready")).toBeInTheDocument();

    await user.click(kitchenwareButton);
    expect(allButton).toHaveAttribute("aria-pressed", "false");
    expect(kitchenwareButton).toHaveAttribute("aria-pressed", "true");
    expect(verbsOnlyCheckbox).toBeDisabled();
    expect(verbsOnlyCheckbox).not.toBeChecked();
    expect(conjugateCheckbox).toBeDisabled();
    expect(screen.getByText("No verbs in this subtopic")).toBeInTheDocument();
    expect(screen.getByText("1 card ready")).toBeInTheDocument();

    // Selecting Food & Ingredients replaces Kitchenware (single-select).
    await user.click(foodButton);
    expect(kitchenwareButton).toHaveAttribute("aria-pressed", "false");
    expect(foodButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 card ready")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalledTimes(1);
    const [cards, setup] = onStart.mock.calls[0] ?? [];
    expect(cards?.map((card: { id: string }) => card.id)).toEqual(["ajo"]);
    expect(setup?.subtopicIds).toEqual(["sub-food"]);
    expect(setup?.verbsOnly).toBe(false);

    // Tapping the active subtopic again returns to All and restores verb controls.
    await user.click(foodButton);
    expect(allButton).toHaveAttribute("aria-pressed", "true");
    expect(foodButton).toHaveAttribute("aria-pressed", "false");
    expect(verbsOnlyCheckbox).toBeEnabled();
    expect(verbsOnlyCheckbox).toBeChecked();
  });
});
