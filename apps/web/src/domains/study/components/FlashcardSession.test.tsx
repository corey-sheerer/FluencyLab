import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { FlashcardSession } from "@/domains/study/components/FlashcardSession";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { SpeechListener } from "@/domains/study/speech";

function card(id: string, prompt: string, answer: string): SessionCard {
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
    partOfSpeech: "noun",
    answerLanguage: "en",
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

    await user.click(screen.getByRole("button", { name: /mezclar/ }));
    expect(screen.getByText("to mix")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Thumbs up" }));
    expect(screen.getByRole("button", { name: /olla/ })).toBeInTheDocument();
    expect(screen.queryByText("to mix")).not.toBeInTheDocument();
    expect(screen.getByText("2 of 2")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("to mix")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "false");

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
    expect(screen.queryByRole("button", { name: "Check" })).not.toBeInTheDocument();
    expect(screen.queryByText("mezclas")).not.toBeInTheDocument();
    await user.type(answer, "mezclas");
    await user.keyboard("{Enter}");
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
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

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Summary" }));
    expect(screen.getByText("1 correct")).toBeInTheDocument();
    expect(screen.getByText("1 missed")).toBeInTheDocument();
  });

  it("inserts é with Shift+e and ñ from the accent row", async () => {
    const user = userEvent.setup();
    render(<FlashcardSession cards={[card("form", "to mix", "mezclas")]} mode="write" onBack={() => undefined} />);

    const answer = screen.getByLabelText("Answer");
    expect(screen.queryByRole("button", { name: "ñ" })).not.toBeInTheDocument();
    await user.click(answer);
    await user.keyboard("{Shift>}e{/Shift}");
    expect(answer).toHaveValue("é");

    await user.click(screen.getByRole("button", { name: "Show accents" }));
    await user.click(screen.getByRole("button", { name: "ñ" }));
    expect(answer).toHaveValue("éñ");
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

    expect(await screen.findByText("1 correct")).toBeInTheDocument();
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
    expect(await screen.findByRole("heading", { name: "mezclar" })).toBeInTheDocument();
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

  it("keeps the allow button when the microphone is blocked", async () => {
    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={silentSpeech("denied")} />);

    expect(await screen.findByText("The microphone is blocked. Allow using mic in the browser to try again.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow using mic" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show answer" })).toBeInTheDocument();
  });
});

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
