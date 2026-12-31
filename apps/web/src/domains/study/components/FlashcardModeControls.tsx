import { BrowseBar, SessionNotes, SpeakBar } from "@/domains/study/components/SessionControls";
import { WriteAnswerForm } from "@/domains/study/components/WriteAnswerForm";
import type { FlashcardMode } from "@/domains/study/deckBuilder";
import type { useSpeakRecognition } from "@/domains/study/useSpeakRecognition";
import type { useWriteAnswer } from "@/domains/study/useWriteAnswer";

export interface FlashcardModeControlsProps {
  mode: FlashcardMode;
  index: number;
  total: number;
  showAccents: boolean;
  graded: boolean;
  write: Pick<
    ReturnType<typeof useWriteAnswer>,
    | "typed"
    | "setTyped"
    | "accentsOpen"
    | "toggleAccents"
    | "nudgeReading"
    | "submitLabel"
    | "answerRef"
    | "insertSymbol"
    | "recordWrite"
    | "onAnswerKeyDown"
    | "onWriteSubmit"
  >;
  speaking: ReturnType<typeof useSpeakRecognition>;
  onPrevious: () => void;
  onNext: () => void;
  onSummary: () => void;
}

export function FlashcardModeControls({
  mode,
  index,
  total,
  showAccents,
  graded,
  write,
  speaking,
  onPrevious,
  onNext,
  onSummary,
}: FlashcardModeControlsProps) {
  const summaryAvailable = index === total - 1 && !(mode === "write" && write.submitLabel === "Summary");

  return (
    <>
      {mode === "write" ? (
        <WriteAnswerForm
          value={write.typed}
          inputRef={write.answerRef}
          index={index}
          total={total}
          showAccents={showAccents}
          accentsOpen={write.accentsOpen}
          submitLabel={write.submitLabel}
          enterKeyHint={write.submitLabel === "Next" ? "next" : "done"}
          onChange={write.setTyped}
          onSubmit={write.onWriteSubmit}
          onKeyDown={write.onAnswerKeyDown}
          onPrevious={onPrevious}
          onNext={onNext}
          onToggleAccents={write.toggleAccents}
          onInsert={(symbol) => {
            write.insertSymbol(symbol);
          }}
        />
      ) : mode === "speak" ? (
        <SpeakBar
          index={index}
          total={total}
          mic={speaking.mic}
          listening={speaking.listening}
          level={speaking.level}
          micSettings={
            speaking.mic === "granted"
              ? {
                  microphones: speaking.microphones,
                  selectedDeviceId: speaking.selectedDeviceId,
                  activeMicLabel: speaking.activeMicLabel,
                  boost: speaking.boost,
                  spanishLocale: speaking.spanishLocale,
                  onDeviceId: speaking.setDeviceId,
                  onBoost: speaking.setBoost,
                  onSpanishLocale: speaking.setSpanishLocale,
                }
              : undefined
          }
          onPrevious={onPrevious}
          onNext={onNext}
          onListen={speaking.toggleListen}
        />
      ) : (
        <BrowseBar index={index} total={total} onPrevious={onPrevious} onNext={onNext} />
      )}
      <SessionNotes
        mode={mode}
        nudgeReading={write.nudgeReading}
        listening={speaking.listening}
        processing={speaking.processing}
        hearing={speaking.hearing}
        speechNote={speaking.speechNote}
        advancing={speaking.advancing}
        mic={speaking.mic}
        showWriteAnswer={mode === "write" && !graded}
        showSpeakAnswer={mode === "speak" && !graded}
        summaryAvailable={summaryAvailable}
        onStay={speaking.clearAdvanceTimer}
        onShowWriteAnswer={() => {
          write.recordWrite("missed", null);
        }}
        onShowSpeakAnswer={speaking.revealMiss}
        onSummary={onSummary}
      />
    </>
  );
}
