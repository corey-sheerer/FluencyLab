import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { FlashcardSession } from "@/domains/study/components/FlashcardSession";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { SpeechListener } from "@/domains/study/speech";

function card(id: string, prompt: string, answer: string, answerLanguage: "es" | "en" = "en"): SessionCard {
  return {
    id,
    term: prompt,
    prompt,
    detail: null,
    answer,
    translation: answer,
    definition: "A short definition.",
    exampleTarget: null,
    exampleEnglish: null,
    icon: "lucide:cooking-pot",
    visualAsset: null,
    partOfSpeech: "noun",
    answerLanguage,
    frequency: "common",
  };
}

const mix = card("mix", "mezclar", "to mix");
const pot = card("pot", "olla", "pot");

describe("normal flashcard session", () => {
  it("flips, grades, restores the thumb, and counts the replacement", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix, pot]} mode="normal" onBack={() => undefined} />);

    expect(screen.queryByText("to mix")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs up" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "0 correct, 0 missed, 2 remaining" })).toBeInTheDocument();

    expect(screen.getByText("Tap to flip")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /mezclar/ }));
    expect(screen.getByText("to mix")).toBeInTheDocument();
    expect(screen.getByText("mezclar")).toBeInTheDocument();
    expect(screen.queryByText("Tap to flip")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Thumbs up" }));
    expect(screen.getByRole("button", { name: /olla/ })).toBeInTheDocument();
    expect(screen.queryByText("to mix")).not.toBeInTheDocument();
    expect(screen.getByText("2 of 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("to mix")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Thumbs up" }).className).toContain("bg-success");
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Thumbs down" }).className).not.toContain("bg-missed");

    await user.click(screen.getByRole("button", { name: "Thumbs down" }));
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
    expect(screen.queryByText("to mix")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /olla/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));
    expect(screen.getByText("1 correct")).toBeInTheDocument();
    expect(screen.getByText("1 missed")).toBeInTheDocument();
  });

  it("turns a flipped card back to the prompt without grading it", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix, pot]} mode="normal" onBack={() => undefined} />);

    const face = screen.getByRole("button", { name: /mezclar/ });
    await user.click(face);
    expect(screen.getByText("to mix")).toBeInTheDocument();
    await user.click(face);
    expect(screen.queryByText("to mix")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs up" })).not.toBeInTheDocument();
  });

  it("flips the focused card with Space", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix]} mode="normal" onBack={() => undefined} />);

    const face = screen.getByRole("button", { name: /mezclar/ });
    face.focus();
    await user.keyboard(" ");
    expect(screen.getByText("to mix")).toBeInTheDocument();
    face.focus();
    await user.keyboard("{Enter}");
    expect(screen.queryByText("to mix")).not.toBeInTheDocument();
  });

  it("opens the summary from a thumb on a one-card deck", async () => {
    const user = userEvent.setup();
    const up = render(<FlashcardSession cards={[mix]} mode="normal" onBack={() => undefined} />);

    await user.click(screen.getByRole("button", { name: /mezclar/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));
    expect(screen.getByText("1 correct")).toBeInTheDocument();
    expect(screen.getByText("0 missed")).toBeInTheDocument();
    up.unmount();

    render(<FlashcardSession cards={[pot]} mode="normal" onBack={() => undefined} />);
    await user.click(screen.getByRole("button", { name: /olla/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs down" }));
    expect(screen.getByText("0 correct")).toBeInTheDocument();
    expect(screen.getByText("1 missed")).toBeInTheDocument();
  });

  it("accepts mezclas and Mezclas, and rejects cafe for café", async () => {
    const user = userEvent.setup();
    const form = card("form", "to mix", "mezclas");
    const coffee = card("coffee", "coffee", "café");
    render(<FlashcardSession cards={[form, coffee]} mode="write" onBack={() => undefined} />);

    const answer = screen.getByLabelText("Answer");
    expect(screen.getByRole("button", { name: "Check" })).toBeInTheDocument();
    expect(answer).toHaveAttribute("autocorrect", "off");
    expect(answer).toHaveAttribute("spellcheck", "false");
    expect(answer).toHaveAttribute("enterkeyhint", "done");
    expect(screen.queryByText("mezclas")).not.toBeInTheDocument();
    await user.type(answer, "mezclas");
    await user.keyboard("{Enter}");
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Thumbs up" }).className).toContain("bg-success");
    expect(screen.queryByText(/You wrote/)).not.toBeInTheDocument();

    await user.clear(answer);
    await user.type(answer, "Mezclas");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");

    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "coffee" })).toBeInTheDocument();
    expect(screen.queryByText("café")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Answer"), "cafe");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Close. Check the accents.")).toBeInTheDocument();
    expect(screen.queryByText("café")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs down" })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.getByText("café")).toBeInTheDocument();
    expect(screen.getByText("You wrote cafe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Thumbs down" }).className).toContain("bg-missed");

    await user.click(screen.getByRole("button", { name: "Previous card" }));
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByText("1 correct")).toBeInTheDocument();
    expect(screen.getByText("1 missed")).toBeInTheDocument();
  });

  it("leaves Shift+e as a letter and inserts é with Alt+e for Spanish answers", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[card("form", "to mix", "mezclas", "es")]} mode="write" onBack={() => undefined} />);

    const answer = screen.getByLabelText("Answer");
    expect(screen.queryByRole("button", { name: "ñ" })).not.toBeInTheDocument();
    await user.click(answer);
    await user.keyboard("{Shift>}e{/Shift}");
    expect(answer).toHaveValue("e");
    await user.keyboard("{Alt>}e{/Alt}");
    expect(answer).toHaveValue("eé");

    await user.click(screen.getByRole("button", { name: "Show accents" }));
    await user.click(screen.getByRole("button", { name: "ñ" }));
    expect(answer).toHaveValue("eéñ");
  });

  it("hides Spanish accent controls when the answer is English", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[card("egg", "huevo", "egg")]} mode="write" onBack={() => undefined} />);

    const answer = screen.getByLabelText("Answer");
    expect(screen.queryByRole("button", { name: "Show accents" })).not.toBeInTheDocument();
    await user.click(answer);
    await user.keyboard("Egg");
    expect(answer).toHaveValue("Egg");
    await user.keyboard("{Alt>}e{/Alt}");
    expect(answer).toHaveValue("Egg");
  });

  it("asks again when the English answer is only part of the phrase", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[card("pan", "sartén", "frying pan")]} mode="write" onBack={() => undefined} />);

    const answer = screen.getByLabelText("Answer");
    await user.type(answer, "pan");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Close. There is more to this answer.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs down" })).not.toBeInTheDocument();

    await user.clear(answer);
    await user.type(answer, "frying pan");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "frying pan" })).toBeInTheDocument();
  });

  it("asks again when the answer is one letter off", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[card("mix", "mezclar", "to mix")]} mode="write" onBack={() => undefined} />);

    const answer = screen.getByLabelText("Answer");
    await user.type(answer, "to miz");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Close. That looks like a typing error.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs down" })).not.toBeInTheDocument();

    await user.clear(answer);
    await user.type(answer, "to mix");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
  });

  it("records a miss when the answer is shown without a typed attempt", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[card("coffee", "coffee", "café")]} mode="write" onBack={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Show answer" }));
    expect(screen.getByText("café")).toBeInTheDocument();
    expect(screen.queryByText(/You wrote/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Answer")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "true");
  });

  it("opens the summary on the last card and reviews missed cards", async () => {
    const user = userEvent.setup();
    const missed = { ...pot, exampleTarget: "La olla es grande.", exampleEnglish: "The pot is big." };
    const practiced: string[] = [];
    let decks = 0;
    const skipped = render(
      <FlashcardSession
        cards={[mix, missed]}
        mode="normal"
        onBack={() => undefined}
        onPracticeMissed={(next) => {
          practiced.push(next[0]?.id ?? "");
        }}
        onNewDeck={() => {
          decks += 1;
        }}
      />,
    );

    expect(screen.queryByRole("button", { name: "Summary" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByRole("heading", { name: "Summary" })).toBeInTheDocument();
    expect(screen.getByText("0% accuracy")).toBeInTheDocument();
    expect(screen.getByText("2 skipped")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Practice missed cards" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "New deck" }));
    expect(decks).toBe(1);
    skipped.unmount();

    render(
      <FlashcardSession
        cards={[missed]}
        mode="normal"
        onBack={() => undefined}
        onPracticeMissed={(next) => {
          practiced.push(next[0]?.id ?? "");
        }}
      />,
    );
    await user.click(screen.getByRole("button", { name: /olla/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs down" }));
    expect(screen.getByText("La olla es grande.")).toBeInTheDocument();
    expect(screen.getByText(/The pot is big/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Practice missed cards" }));
    expect(practiced).toEqual(["pot"]);
  });

  it("moves with Next without grading", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix, pot]} mode="normal" onBack={() => undefined} />);

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.queryByText("to mix")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs up" })).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
  });
});

describe("speak flashcard session", () => {
  it("asks for the microphone, then grades a matching transcript correct", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={fakeSpeech(["to mix"])} />);

    expect(await screen.findByRole("button", { name: "Allow using mic" })).toBeInTheDocument();
    expect(screen.getByText("This uses the microphone on this device.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Listen" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Allow using mic" }));

    expect(await screen.findByText("1 correct", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText("0 missed")).toBeInTheDocument();
  });

  it("shows a miss and lets a later match replace it", async () => {
    const user = userEvent.setup();
    render(
      <FlashcardSession cards={[pot, mix]} mode="speak" onBack={() => undefined} speech={fakeSpeech(["pan", "pot"])} />,
    );

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByRole("heading", { name: "pot" })).toBeInTheDocument();
    expect(screen.getByText("You said pan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Listen" }));
    expect(await screen.findByRole("heading", { name: "mezclar" }, { timeout: 3000 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/You said/)).not.toBeInTheDocument();
  });

  it("offers Show answer when the browser cannot listen", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={silentSpeech("unavailable")} />);

    expect(await screen.findByText("Listening is unavailable in this browser.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Allow using mic" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show answer" }));
    expect(screen.getByRole("heading", { name: "to mix" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByText("0 correct")).toBeInTheDocument();
    expect(screen.getByText("1 missed")).toBeInTheDocument();
  });

  it("shows words while they are still arriving", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={hearingSpeech("to mi")} />);

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByRole("button", { name: "Listening…" })).toBeInTheDocument();
    expect(screen.getByText("Hearing “to mi”")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thumbs up" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "mezclar" })).toBeInTheDocument();
  });

  it("names the microphones when speech recognition fails", async () => {
    const user = userEvent.setup();
    render(
      <FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={failedSpeech(["Arctis Nova 7 Gen 2"])} />,
    );

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(
      await screen.findByText(
        "The microphone opened, then speech recognition failed before any words came back. Microphones: Arctis Nova 7 Gen 2.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "mezclar" })).toBeInTheDocument();
  });

  it("says when a pass ends without words", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={silentListen()} />);

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByText("I didn't hear any words. Try again.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "mezclar" })).toBeInTheDocument();
  });

  it("accepts a bare English verb and a punctuated transcript", async () => {
    const user = userEvent.setup();
    const bare = render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={fakeSpeech(["mix"])} />);
    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByText("1 correct", {}, { timeout: 3000 })).toBeInTheDocument();
    bare.unmount();

    render(<FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={fakeSpeech(["pot."])} />);
    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByText("1 correct", {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it("accepts a later speech alternative when the first guess misses", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={alternativeSpeech()} />);

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByText("1 correct", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByText(/You said/)).not.toBeInTheDocument();
  });

  it("stops listening when the listening button is clicked again", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={openMic()} />);

    await user.click(await screen.findByRole("button", { name: "Listening…" }));
    expect(screen.getByRole("button", { name: "Listen" })).toBeInTheDocument();
    expect(screen.queryByText("I didn't hear any words. Try again.")).not.toBeInTheDocument();
  });

  it("keeps the allow button when the microphone is blocked", async () => {
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={silentSpeech("denied")} />);

    expect(await screen.findByText("The microphone is blocked. Allow using mic in the browser to try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow using mic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show answer" })).toBeInTheDocument();
  });
});

describe("flashcard illustrations", () => {
  const base = "https://media.test";
  const path = "senses/editorial-v1/noun-pot-9c41e8a2.webp";

  function illustrated(
    prompt: string,
    answer: string,
    answerLanguage: "es" | "en",
    id = "pot",
    assetPath = path,
  ): SessionCard {
    return {
      ...card(id, prompt, answer, answerLanguage),
      visualAsset: {
        path: assetPath,
        conceptKey: "noun:pot",
        alt: answer,
        styleVersion: "editorial-v1",
      },
    };
  }

  function image(container: HTMLElement): HTMLImageElement | null {
    return container.querySelector("img");
  }

  it("hides the Spanish-to-English picture until the card is revealed", async () => {
    const user = userEvent.setup();
    const spanishFront = illustrated("olla", "pot", "en");
    const normal = render(
      <FlashcardSession cards={[spanishFront]} mode="normal" onBack={() => undefined} mediaBaseUrl={base} />,
    );
    expect(image(normal.container)).not.toBeInTheDocument();
    expect(screen.queryByText("pot")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /olla/ }));
    expect(image(normal.container)).toHaveAttribute("src", `${base}/${path}`);
    expect(image(normal.container)).toHaveAttribute("alt", "");
    normal.unmount();

    const write = render(
      <FlashcardSession cards={[spanishFront]} mode="write" onBack={() => undefined} mediaBaseUrl={base} />,
    );
    expect(image(write.container)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Answer"), "pot");
    await user.keyboard("{Enter}");
    expect(image(write.container)).toHaveAttribute("src", `${base}/${path}`);
    write.unmount();

    const speak = render(
      <FlashcardSession
        cards={[spanishFront]}
        mode="speak"
        onBack={() => undefined}
        mediaBaseUrl={base}
        speech={silentSpeech("unavailable")}
      />,
    );
    expect(image(speak.container)).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Show answer" }));
    expect(image(speak.container)).toHaveAttribute("src", `${base}/${path}`);
  });

  it("shows the English-to-Spanish picture on the prompt and after reveal", async () => {
    const user = userEvent.setup();
    const englishFront = illustrated("pot", "olla", "es");
    const normal = render(
      <FlashcardSession cards={[englishFront]} mode="normal" onBack={() => undefined} mediaBaseUrl={base} />,
    );
    expect(image(normal.container)).toHaveAttribute("src", `${base}/${path}`);
    await user.click(screen.getByRole("button", { name: /pot/ }));
    expect(image(normal.container)).toHaveAttribute("src", `${base}/${path}`);
    normal.unmount();

    const write = render(
      <FlashcardSession cards={[englishFront]} mode="write" onBack={() => undefined} mediaBaseUrl={base} />,
    );
    expect(image(write.container)).toHaveAttribute("src", `${base}/${path}`);
    await user.type(screen.getByLabelText("Answer"), "olla");
    await user.keyboard("{Enter}");
    expect(image(write.container)).toHaveAttribute("src", `${base}/${path}`);
    write.unmount();

    const speak = render(
      <FlashcardSession
        cards={[englishFront]}
        mode="speak"
        onBack={() => undefined}
        mediaBaseUrl={base}
        speech={silentSpeech("unavailable")}
      />,
    );
    expect(image(speak.container)).toHaveAttribute("src", `${base}/${path}`);
    await user.click(await screen.findByRole("button", { name: "Show answer" }));
    expect(image(speak.container)).toHaveAttribute("src", `${base}/${path}`);
  });

  it("preloads the next card illustration", () => {
    const seen: string[] = [];
    const nextPath = "senses/editorial-v1/noun-fork-aabbccdd.webp";
    const next = illustrated("tenedor", "fork", "en", "fork", nextPath);
    render(
      <FlashcardSession
        cards={[illustrated("olla", "pot", "en"), next]}
        mode="normal"
        onBack={() => undefined}
        mediaBaseUrl={base}
        mediaPreloader={{
          preload(url) {
            seen.push(url);
          },
        }}
      />,
    );
    expect(seen).toEqual([`${base}/${path}`, `${base}/${nextPath}`]);
  });
});

function openMic(): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("granted"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen() {
      return { stop() {} };
    },
  };
}

function alternativeSpeech(): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unknown"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onResult("pan", ["pan", "pot"]);
      return { stop() {} };
    },
  };
}

function fakeSpeech(transcripts: string[]): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unknown"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      const transcript = transcripts.shift();
      if (transcript === undefined) {
        return { stop() {} };
      }
      handlers.onResult(transcript);
      return { stop() {} };
    },
  };
}

function hearingSpeech(transcript: string): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unknown"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onHearing(transcript);
      return { stop() {} };
    },
  };
}

function failedSpeech(microphones: string[]): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unknown"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onService(microphones);
      return { stop() {} };
    },
  };
}

function silentListen(): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unknown"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onEnd();
      return { stop() {} };
    },
  };
}

function silentSpeech(state: "unavailable" | "denied"): SpeechListener {
  return {
    microphoneState: () => Promise.resolve(state),
    requestMicrophone: () => Promise.resolve(state),
    listen() {
      return { stop() {} };
    },
  };
}
