import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ListeningBars } from "@/domains/study/components/FlashcardFace";
import { FlashcardSession } from "@/domains/study/components/FlashcardSession";
import { FlashcardsPage } from "@/domains/study/components/FlashcardsPage";
import type { SessionCard } from "@/domains/study/deckBuilder";
import type { MicPreferenceStore, MicPreferences } from "@/domains/study/micPreferences";
import { MAX_CARD_ACTIVE_MS, type FlashcardSessionResult } from "@/domains/study/sessionMetrics";
import type { SpeechListenOptions, SpeechListener } from "@/domains/study/speechTypes";
import type { StudySense } from "@/domains/study/studySense";
import type { Clock, VisibilityObserver } from "@/domains/study/timer";
import { phraseHints, SPEAK_ACTIVE_GRACE_MS, SPEAK_ADVANCE_MS, SPEAK_IDLE_MS, SPEAK_MAX_MS } from "@/domains/study/useSpeakRecognition";

function card(id: string, prompt: string, answer: string, answerLanguage: "es" | "en" = "en"): SessionCard {
  return {
    id,
    senseId: id,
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
    expect(screen.getByRole("heading", { name: "Good warm-up" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "0% accuracy" })).toBeInTheDocument();
    expect(screen.getByText("2 skipped")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Practice .* missed/i })).not.toBeInTheDocument();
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
    await user.click(screen.getByRole("button", { name: "Practice 1 missed card" }));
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
  it("shows Checking while transcription is in flight, then grades the answer", async () => {
    const clock = manualTimer();
    const seen: SpeechListenOptions[] = [];
    let finish = () => undefined;
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listen(_language, handlers, options) {
        if (typeof options !== "string" && options) {
          seen.push(options);
        }
        handlers.onReady?.();
        handlers.onProcessing?.();
        finish = () => {
          handlers.onResult("olla");
        };
        return { stop() {} };
      },
    };
    render(
      <FlashcardSession
        cards={[card("spoon", "spoon", "olla / cazuela", "es")]}
        mode="speak"
        onBack={() => undefined}
        speech={speech}
        timer={clock.timer}
      />,
    );
    expect(await screen.findByText("Checking…")).toBeInTheDocument();
    expect(seen[0]?.hints).toEqual(phraseHints("olla / cazuela"));
    finish();
    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
  });

  it("asks for the microphone, then grades a matching transcript correct", async () => {
    const clock = manualTimer();
    const user = userEvent.setup();
    render(
      <FlashcardSession
        cards={[mix]}
        mode="speak"
        onBack={() => undefined}
        speech={fakeSpeech(["to mix"])}
        timer={clock.timer}
      />,
    );

    expect(await screen.findByRole("button", { name: "Allow using mic" })).toBeInTheDocument();
    expect(screen.getByText("This uses the microphone on this device.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Listen" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Allow using mic" }));

    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
    expect(screen.getByText("0 missed")).toBeInTheDocument();
  });

  it("shows a miss and lets a later match replace it", async () => {
    const clock = manualTimer();
    const user = userEvent.setup();
    render(
      <FlashcardSession
        cards={[pot, mix]}
        mode="speak"
        onBack={() => undefined}
        speech={fakeSpeech(["pan", "pot"])}
        timer={clock.timer}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByRole("heading", { name: "pot" })).toBeInTheDocument();
    expect(screen.getByText("You said pan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Listen" }));
    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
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

  it("shows a session-expired notice and keeps the active card when speech auth fails", async () => {
    const user = userEvent.setup();
    render(
      <FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={sessionExpiredSpeech()} />,
    );

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(
      await screen.findByText("Session expired — sign in again to keep using voice recognition."),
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
    const clock = manualTimer();
    const user = userEvent.setup();
    const bare = render(
      <FlashcardSession
        cards={[mix]}
        mode="speak"
        onBack={() => undefined}
        speech={fakeSpeech(["mix"])}
        timer={clock.timer}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
    bare.unmount();

    render(
      <FlashcardSession
        cards={[pot]}
        mode="speak"
        onBack={() => undefined}
        speech={fakeSpeech(["pot."])}
        timer={clock.timer}
      />,
    );
    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
  });

  it("accepts a later speech alternative when the first guess misses", async () => {
    const clock = manualTimer();
    const user = userEvent.setup();
    render(
      <FlashcardSession
        cards={[pot]}
        mode="speak"
        onBack={() => undefined}
        speech={alternativeSpeech()}
        timer={clock.timer}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Allow using mic" }));
    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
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

  it("stops each pass once and releases the microphone when the session finishes or unmounts", async () => {
    const clock = manualTimer();
    let stops = 0;
    let releases = 0;
    const pending = ["pot"];
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      release() {
        releases += 1;
      },
      listen(_language, handlers) {
        const transcript = pending.shift();
        const session = {
          stop() {
            stops += 1;
          },
        };
        if (transcript) {
          queueMicrotask(() => {
            handlers.onResult(transcript);
          });
        }
        return session;
      },
    };
    const view = render(
      <FlashcardSession cards={[pot, mix]} mode="speak" onBack={() => undefined} speech={speech} timer={clock.timer} />,
    );

    expect(await screen.findByRole("heading", { name: "pot" })).toBeInTheDocument();
    expect(stops).toBe(1);
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByRole("heading", { name: "mezclar" })).toBeInTheDocument();
    expect(stops).toBe(1);
    view.unmount();
    expect(releases).toBe(1);

    pending.push("pot");
    const finished = render(
      <FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={speech} timer={clock.timer} />,
    );
    expect(await screen.findByRole("heading", { name: "pot" })).toBeInTheDocument();
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
    expect(releases).toBe(2);
    finished.unmount();
    expect(releases).toBe(3);
  });

  it("grades a matching interim transcript without waiting for a final result", async () => {
    const clock = manualTimer();
    render(
      <FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={interimSpeech("pot")} timer={clock.timer} />,
    );

    expect(await screen.findByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/You said/)).not.toBeInTheDocument();
    await act(async () => {
      clock.fire(SPEAK_ADVANCE_MS);
    });
    expect(await screen.findByText("1 correct")).toBeInTheDocument();
  });

  it("extends the timeout while speech is arriving and grades the interim text when time runs out", async () => {
    const clock = manualTimer();
    render(
      <FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={interimSpeech("pan")} timer={clock.timer} />,
    );

    expect(await screen.findByText("Hearing “pan”")).toBeInTheDocument();
    expect(clock.delays()).toContain(SPEAK_ACTIVE_GRACE_MS);
    expect(clock.delays()).toContain(SPEAK_MAX_MS);
    expect(clock.delays()).not.toContain(SPEAK_IDLE_MS);
    await act(async () => {
      clock.fire(SPEAK_IDLE_MS);
    });
    expect(screen.queryByText("You said pan")).not.toBeInTheDocument();
    await act(async () => {
      clock.fire(SPEAK_ACTIVE_GRACE_MS);
    });
    expect(screen.getByText("You said pan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thumbs down" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the recall window when the meter hears noise without words", async () => {
    const clock = manualTimer();
    render(
      <FlashcardSession
        cards={[pot]}
        mode="speak"
        onBack={() => undefined}
        speech={levelSpeech(0.2)}
        timer={clock.timer}
      />,
    );

    expect(await screen.findByRole("button", { name: "Listening…" })).toBeInTheDocument();
    expect(clock.delays()).toContain(SPEAK_IDLE_MS);
    expect(clock.delays()).not.toContain(SPEAK_ACTIVE_GRACE_MS);
    await act(async () => {
      clock.fire(SPEAK_ACTIVE_GRACE_MS);
    });
    expect(screen.queryByText("I didn't hear any words. Try again.")).not.toBeInTheDocument();
    await act(async () => {
      clock.fire(SPEAK_IDLE_MS);
    });
    expect(screen.getByText("I didn't hear any words. Try again.")).toBeInTheDocument();
  });

  it("explains a quiet microphone when the pass ends without words", async () => {
    const clock = manualTimer();
    const timed = render(
      <FlashcardSession
        cards={[pot]}
        mode="speak"
        onBack={() => undefined}
        speech={levelSpeech(0.01)}
        timer={clock.timer}
      />,
    );
    expect(await screen.findByRole("button", { name: "Listening…" })).toBeInTheDocument();
    await act(async () => {
      clock.fire(SPEAK_IDLE_MS);
    });
    expect(screen.getByText("Your microphone was very quiet. Check which mic is selected or turn on Mic boost.")).toBeInTheDocument();
    timed.unmount();

    render(<FlashcardSession cards={[mix]} mode="speak" onBack={() => undefined} speech={quietEnd()} />);
    expect(await screen.findByText("Your microphone was very quiet. Check which mic is selected or turn on Mic boost.")).toBeInTheDocument();
  });

  it("saves the microphone and boost, then restarts the pass with those settings", async () => {
    const clock = manualTimer();
    const store = memoryPreferences();
    const seen: SpeechListenOptions[] = [];
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listMicrophones: () => Promise.resolve([{ deviceId: "headset", label: "Arctis Nova 7" }]),
      listen(_language, handlers, options) {
        seen.push(typeof options === "string" || options === undefined ? {} : options);
        handlers.onReady?.();
        handlers.onDeviceResolved?.("Arctis Nova 7", false);
        return { stop() {} };
      },
    };
    const first = render(
      <FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={speech} timer={clock.timer} micPreferences={store} />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Mic settings" }));
    expect(screen.getByText("Active mic: Arctis Nova 7")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Normal" })).toHaveAttribute("aria-pressed", "true");
    await user.selectOptions(screen.getByRole("combobox", { name: "Microphone" }), "headset");
    expect(store.read()).toEqual({ deviceId: "headset", boost: "normal", spanishLocale: "es-419" });
    expect(seen.at(-1)).toMatchObject({ deviceId: "headset", boost: "normal" });
    await user.click(screen.getByRole("button", { name: "Boost" }));
    expect(store.read()).toEqual({ deviceId: "headset", boost: "boost", spanishLocale: "es-419" });
    expect(seen.at(-1)).toMatchObject({ deviceId: "headset", boost: "boost" });
    first.unmount();

    render(
      <FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={speech} timer={clock.timer} micPreferences={store} />,
    );
    await user.click(await screen.findByRole("button", { name: "Mic settings" }));
    expect(screen.getByRole("button", { name: "Boost" })).toHaveAttribute("aria-pressed", "true");
  });

  it("clears a saved microphone when capture falls back to the default device", async () => {
    const store = memoryPreferences({ deviceId: "gone", boost: "high", spanishLocale: "es-419" });
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listMicrophones: () => Promise.resolve([{ deviceId: "built-in", label: "Built-in" }]),
      listen(_language, handlers) {
        handlers.onDeviceResolved?.("Built-in", true);
        return { stop() {} };
      },
    };
    render(<FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={speech} micPreferences={store} />);
    expect(await screen.findByRole("button", { name: "Mic settings" })).toBeInTheDocument();
    expect(store.read().deviceId).toBeNull();
    expect(store.read().boost).toBe("high");
  });

  it("releases the microphone when the learner pauses and keeps it warm while changing cards", async () => {
    let releases = 0;
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      release() {
        releases += 1;
      },
      listen() {
        return { stop() {} };
      },
    };
    const user = userEvent.setup();
    render(<FlashcardSession cards={[pot, mix]} mode="speak" onBack={() => undefined} speech={speech} />);
    await user.click(await screen.findByRole("button", { name: "Listening…" }));
    expect(releases).toBe(1);
    expect(screen.getByRole("button", { name: "Listen" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Listen" }));
    expect(screen.getByRole("button", { name: "Listening…" })).toBeInTheDocument();
    expect(releases).toBe(1);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(releases).toBe(1);
  });

  it("fills the microphone list after capture and when devices change", async () => {
    let plugged = false;
    let refresh: (() => void) | undefined;
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listMicrophones: () => Promise.resolve(plugged ? [{ deviceId: "headset", label: "Headset" }] : []),
      watchDevices(onChange) {
        refresh = onChange;
        return () => {
          refresh = undefined;
        };
      },
      listen(_language, handlers) {
        handlers.onReady?.();
        handlers.onDeviceResolved?.("Headset", false);
        return { stop() {} };
      },
    };
    const user = userEvent.setup();
    render(<FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={speech} />);
    await user.click(await screen.findByRole("button", { name: "Mic settings" }));
    expect(screen.queryByRole("option", { name: "Headset" })).not.toBeInTheDocument();
    plugged = true;
    await act(async () => {
      refresh?.();
    });
    expect(await screen.findByRole("option", { name: "Headset" })).toBeInTheDocument();
  });

  it("saves the Spanish accent and restarts a Spanish pass unless a session locale overrides it", async () => {
    const clock = manualTimer();
    const store = memoryPreferences();
    const seen: SpeechListenOptions[] = [];
    const speech: SpeechListener = {
      microphoneState: () => Promise.resolve("granted"),
      requestMicrophone: () => Promise.resolve("granted"),
      listen(_language, handlers, options) {
        seen.push(typeof options === "string" || options === undefined ? {} : options);
        handlers.onReady?.();
        return { stop() {} };
      },
    };
    const user = userEvent.setup();
    const spanish = card("olla", "pot", "olla", "es");
    const saved = render(
      <FlashcardSession cards={[spanish]} mode="speak" onBack={() => undefined} speech={speech} timer={clock.timer} micPreferences={store} />,
    );
    expect(await screen.findByRole("button", { name: "Listening…" })).toBeInTheDocument();
    expect(seen.at(-1)?.locale).toBe("es-419");
    await user.click(screen.getByRole("button", { name: "Mic settings" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Spanish accent" }), "es-MX");
    expect(store.read().spanishLocale).toBe("es-MX");
    expect(seen.at(-1)?.locale).toBe("es-MX");
    saved.unmount();

    seen.length = 0;
    render(
      <FlashcardSession
        cards={[spanish]}
        mode="speak"
        onBack={() => undefined}
        speech={speech}
        timer={clock.timer}
        micPreferences={store}
        speechLocale="es-ES"
      />,
    );
    expect(await screen.findByRole("button", { name: "Listening…" })).toBeInTheDocument();
    expect(seen.at(-1)?.locale).toBe("es-ES");
    const before = seen.length;
    await user.click(screen.getByRole("button", { name: "Mic settings" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Spanish accent" }), "es-US");
    expect(store.read().spanishLocale).toBe("es-US");
    expect(seen).toHaveLength(before);
    expect(seen.at(-1)?.locale).toBe("es-ES");
  });

  it("scales the listening bars from the live level and keeps the animation when level is omitted", async () => {
    const { container, unmount } = render(<ListeningBars level={1} />);
    const bars = container.querySelectorAll("[data-listen-bar]");
    expect(bars[1]).toHaveStyle({ height: "16px" });
    const spoken = render(<ListeningBars level={0.05} />);
    const spokenHeight = Number.parseFloat((spoken.container.querySelectorAll("[data-listen-bar]")[1] as HTMLElement).style.height);
    expect(spokenHeight).toBeGreaterThan(7);
    expect(spokenHeight).toBeLessThan(16);
    spoken.unmount();
    expect(bars[1]?.className).toContain("motion-reduce:transition-none");
    expect(bars[1]?.className).not.toContain("listen-level");
    unmount();

    const still = render(<ListeningBars />);
    const animated = still.container.querySelector("[data-listen-bar]");
    expect(animated?.className).toContain("listen-level");
    expect(animated).not.toHaveStyle({ height: "16px" });
    still.unmount();

    render(<FlashcardSession cards={[pot]} mode="speak" onBack={() => undefined} speech={levelSpeech(1)} />);
    const button = await screen.findByRole("button", { name: "Listening…" });
    expect(button.querySelectorAll("[data-listen-bar]")[1]).toHaveStyle({ height: "16px" });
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

describe("session metrics and rich summary integration", () => {
  it("emits a typed FlashcardSessionResult once via onComplete using an injected Clock", async () => {
    const user = userEvent.setup();
    const fakeClock = manualClock(Date.UTC(2026, 2, 10, 15, 0, 0));
    const onComplete = vi.fn<(result: FlashcardSessionResult) => void>();
    const conjugated: SessionCard = {
      ...card("SENSE-mix:present:tu", "to mix", "mezclas", "es"),
      senseId: "SENSE-mix",
      term: "mezclar",
      tense: "present",
      person: "tu",
      detail: "tú · Present",
    };
    const garlic: SessionCard = {
      ...card("SENSE-ajo", "garlic", "ajo", "es"),
      senseId: "SENSE-ajo",
      term: "ajo",
    };

    render(
      <FlashcardSession
        cards={[conjugated, garlic]}
        mode="normal"
        spanishSide="back"
        clock={fakeClock.clock}
        onComplete={onComplete}
        onBack={() => undefined}
      />,
    );

    await user.click(screen.getByRole("button", { name: /to mix/ }));
    fakeClock.advance(2500);
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));

    await user.click(screen.getByRole("button", { name: /garlic/ }));
    fakeClock.advance(1500);
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    const result = onComplete.mock.calls[0]?.[0];
    expect(result).toEqual({
      mode: "normal",
      spanishSide: "back",
      isRetryRound: false,
      totalCards: 2,
      correctCount: 2,
      missedCount: 0,
      skippedCount: 0,
      accuracy: 100,
      totalDurationMs: 4000,
      avgTimePerCardMs: 2000,
      bestStreak: 2,
      startedAt: "2026-03-10T15:00:00.000Z",
      completedAt: "2026-03-10T15:00:04.000Z",
      cards: [
        {
          cardId: "SENSE-mix:present:tu",
          senseId: "SENSE-mix",
          tense: "present",
          person: "tu",
          term: "mezclar",
          prompt: "to mix",
          answer: "mezclas",
          grade: "correct",
          responseTimeMs: 2500,
          firstTryCorrect: true,
          attempt: null,
        },
        {
          cardId: "SENSE-ajo",
          senseId: "SENSE-ajo",
          term: "ajo",
          prompt: "garlic",
          answer: "ajo",
          grade: "correct",
          responseTimeMs: 1500,
          firstTryCorrect: true,
          attempt: null,
        },
      ],
    });
    expect(screen.getByRole("heading", { name: "Perfect deck" })).toBeInTheDocument();
    expect(screen.getByText("4s")).toBeInTheDocument();
    expect(screen.getByText("2.0s")).toBeInTheDocument();
    expect(screen.getByText("2 in a row")).toBeInTheDocument();
    expect(screen.getByText("ajo · 1.5s")).toBeInTheDocument();
  });

  it("pauses timing when hidden via VisibilityObserver and caps long visible idle gaps", async () => {
    const user = userEvent.setup();
    const fakeClock = manualClock(0);
    const fakeVisibility = manualVisibility(false);
    const onComplete = vi.fn<(result: FlashcardSessionResult) => void>();

    render(
      <FlashcardSession
        cards={[mix, pot]}
        mode="normal"
        clock={fakeClock.clock}
        visibility={fakeVisibility.observer}
        onComplete={onComplete}
        onBack={() => undefined}
      />,
    );

    // Spend 2s on card 1, hide tab for 10 minutes, return, spend 1s, then grade
    fakeClock.advance(2000);
    act(() => {
      fakeVisibility.setHidden(true);
    });
    fakeClock.advance(600_000);
    act(() => {
      fakeVisibility.setHidden(false);
    });
    fakeClock.advance(1000);
    await user.click(screen.getByRole("button", { name: /mezclar/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));

    // Leave tab visible for 5 minutes on card 2 before grading (capped at MAX_CARD_ACTIVE_MS)
    fakeClock.advance(300_000);
    await user.click(screen.getByRole("button", { name: /olla/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));

    const result = onComplete.mock.calls[0]?.[0];
    expect(result?.cards[0]?.responseTimeMs).toBe(3000);
    expect(result?.cards[1]?.responseTimeMs).toBe(MAX_CARD_ACTIVE_MS);
    expect(result?.totalDurationMs).toBe(3000 + MAX_CARD_ACTIVE_MS);
    expect(result?.avgTimePerCardMs).toBe(Math.round((3000 + MAX_CARD_ACTIVE_MS) / 2));
  });

  it("records firstTryCorrect as false after a Write nudge, a Write retry, or a thumb toggle", async () => {
    const user = userEvent.setup();
    const fakeClock = manualClock(0);
    const onComplete = vi.fn<(result: FlashcardSessionResult) => void>();
    const coffee = card("coffee", "coffee", "café", "es");
    const potCard = card("pot", "pot", "olla", "es");

    render(
      <FlashcardSession
        cards={[coffee, potCard]}
        mode="write"
        spanishSide="back"
        clock={fakeClock.clock}
        onComplete={onComplete}
        onBack={() => undefined}
      />,
    );

    // Card 1: accent nudge, then corrected
    const input = screen.getByLabelText("Answer");
    await user.type(input, "cafe");
    fakeClock.advance(1500);
    await user.keyboard("{Enter}");
    expect(screen.getByText("Close. Check the accents.")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "café");
    fakeClock.advance(1000);
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Thumbs up" })).toHaveAttribute("aria-pressed", "true");

    // Card 2: missed first, then toggled to Thumbs up
    await user.click(screen.getByRole("button", { name: "Next" }));
    fakeClock.advance(2000);
    await user.click(screen.getByRole("button", { name: "Show answer" }));
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));
    await user.click(screen.getByRole("button", { name: "Summary" }));

    const result = onComplete.mock.calls[0]?.[0];
    expect(result?.correctCount).toBe(2);
    expect(result?.cards[0]?.firstTryCorrect).toBe(false);
    expect(result?.cards[1]?.firstTryCorrect).toBe(false);
  });

  it("tracks a Practice missed cards retry round in FlashcardsPage and shows the retry-cleared callout", async () => {
    const user = userEvent.setup();
    const senses: StudySense[] = [
      {
        senseId: "SENSE-olla",
        term: "olla",
        partOfSpeech: "noun",
        translation: "pot",
        definition: "A pot.",
        exampleTarget: null,
        exampleEnglish: null,
        icon: "lucide:cooking-pot",
        visualAsset: null,
        frequency: "common",
      },
    ];

    render(
      <FlashcardsPage
        title="Cooking & Kitchen"
        senses={senses}
        pending={false}
        error={null}
        onRetry={() => undefined}
        onBack={() => undefined}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Start" }));
    await user.click(screen.getByRole("button", { name: /olla/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs down" }));

    expect(screen.getByRole("heading", { name: "Good warm-up" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Practice 1 missed card" }));

    await user.click(screen.getByRole("button", { name: /olla/ }));
    await user.click(screen.getByRole("button", { name: "Thumbs up" }));

    expect(screen.getByRole("heading", { name: "Perfect deck" })).toBeInTheDocument();
    expect(screen.getByText("Retry round cleared")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Practice .* missed/i })).not.toBeInTheDocument();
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

function sessionExpiredSpeech(): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("unknown"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onSessionExpired?.();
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

function interimSpeech(transcript: string): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("granted"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onReady?.();
      handlers.onHearing(transcript);
      return { stop() {} };
    },
  };
}

function levelSpeech(level: number): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("granted"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onReady?.();
      handlers.onLevel?.(level);
      return { stop() {} };
    },
  };
}

function quietEnd(): SpeechListener {
  return {
    microphoneState: () => Promise.resolve("granted"),
    requestMicrophone: () => Promise.resolve("granted"),
    listen(_language, handlers) {
      handlers.onEnd({ peakLevel: 0.01 });
      return { stop() {} };
    },
  };
}

function memoryPreferences(
  initial: MicPreferences = { deviceId: null, boost: "normal", spanishLocale: "es-419" },
): MicPreferenceStore {
  let current = initial;
  return {
    read: () => current,
    write(next) {
      current = next;
    },
  };
}

function manualTimer() {
  let id = 0;
  const tasks = new Map<number, { delay: number; cb: () => void }>();
  return {
    timer: {
      set(callback: () => void, delay: number) {
        id += 1;
        tasks.set(id, { delay, cb: callback });
        return id;
      },
      clear(handle: number) {
        tasks.delete(handle);
      },
    },
    delays() {
      return [...tasks.values()].map((task) => task.delay);
    },
    fire(delay: number) {
      const due = [...tasks.entries()].filter(([, task]) => task.delay === delay);
      for (const [handle] of due) {
        tasks.delete(handle);
      }
      for (const [, task] of due) {
        task.cb();
      }
    },
  };
}

function manualClock(initialMs: number) {
  let current = initialMs;
  const clock: Clock = {
    now: () => current,
  };
  return {
    clock,
    advance(ms: number) {
      current += ms;
    },
  };
}

function manualVisibility(initialHidden = false) {
  let hidden = initialHidden;
  const listeners = new Set<(next: boolean) => void>();
  const observer: VisibilityObserver = {
    isHidden: () => hidden,
    subscribe(onChange) {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
  };
  return {
    observer,
    setHidden(next: boolean) {
      hidden = next;
      for (const listener of listeners) {
        listener(next);
      }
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
