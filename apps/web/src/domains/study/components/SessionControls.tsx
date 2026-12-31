import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ListeningBars } from "@/domains/study/components/FlashcardFace";
import { MicSettingsButton, MicSettingsPanel, type MicSettings } from "@/domains/study/components/MicSettingsPanel";
import type { AnswerReading } from "@/domains/language/answerEvaluation";
import type { FlashcardMode } from "@/domains/study/deckBuilder";
import type { MicAccess } from "@/domains/study/speechTypes";

export interface BrowseBarProps {
  index: number;
  total: number;
  onPrevious: () => void;
  onNext: () => void;
}

export function BrowseBar({
  index,
  total,
  onPrevious,
  onNext,
}: BrowseBarProps) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-wrap gap-2">
      <Button type="button" variant="outline" className="min-h-11 min-w-11 px-4" disabled={index === 0} onClick={onPrevious}>
        Previous
      </Button>
      <Button type="button" variant="outline" className="min-h-11 min-w-11 px-4" disabled={index === total - 1} onClick={onNext}>
        Next
      </Button>
    </div>
  );
}

export interface SpeakBarProps {
  index: number;
  total: number;
  mic: MicAccess | "checking";
  listening: boolean;
  level?: number | null;
  micSettings?: MicSettings;
  onPrevious: () => void;
  onNext: () => void;
  onListen: () => void;
}

export function SpeakBar({
  index,
  total,
  mic,
  listening,
  level,
  micSettings,
  onPrevious,
  onNext,
  onListen,
}: SpeakBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const showSettings = mic === "granted" && micSettings !== undefined;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11 min-w-11 px-4" disabled={index === 0} onClick={onPrevious}>
          Previous
        </Button>
        {mic === "unavailable" || mic === "checking" ? null : (
          <Button type="button" className="min-h-11 min-w-11 px-4" onClick={onListen}>
            {listening ? <ListeningBars level={level} /> : null}
            {listening ? "Listening…" : mic === "granted" ? "Listen" : "Allow using mic"}
          </Button>
        )}
        <Button type="button" variant="outline" className="min-h-11 min-w-11 px-4" disabled={index === total - 1} onClick={onNext}>
          Next
        </Button>
        {showSettings ? (
          <MicSettingsButton
            open={settingsOpen}
            onToggle={() => {
              setSettingsOpen((current) => !current);
            }}
          />
        ) : null}
      </div>
      {showSettings && settingsOpen ? <MicSettingsPanel {...micSettings} /> : null}
    </div>
  );
}

export interface SessionNotesProps {
  mode: FlashcardMode;
  nudgeReading: AnswerReading | null;
  listening: boolean;
  processing?: boolean;
  hearing: string | null;
  speechNote: string | null;
  advancing: boolean;
  mic: MicAccess | "checking";
  showWriteAnswer: boolean;
  showSpeakAnswer: boolean;
  summaryAvailable: boolean;
  onStay: () => void;
  onShowWriteAnswer: () => void;
  onShowSpeakAnswer: () => void;
  onSummary: () => void;
}

export function SessionNotes({
  mode,
  nudgeReading,
  listening,
  processing = false,
  hearing,
  speechNote,
  advancing,
  mic,
  showWriteAnswer,
  showSpeakAnswer,
  summaryAvailable,
  onStay,
  onShowWriteAnswer,
  onShowSpeakAnswer,
  onSummary,
}: SessionNotesProps) {
  return (
    <>
      {mode === "write" && nudgeReading === "accent" ? <Status>Close. Check the accents.</Status> : null}
      {mode === "write" && nudgeReading === "typo" ? <Status>Close. That looks like a typing error.</Status> : null}
      {mode === "write" && nudgeReading === "partial" ? <Status>Close. There is more to this answer.</Status> : null}
      {mode === "speak" && listening ? (
        <Status>
          {processing ? "Checking…" : hearing ? `Hearing “${hearing}”` : "Listening… words will appear here."}
        </Status>
      ) : null}
      {mode === "speak" && !listening && speechNote ? <Status>{speechNote}</Status> : null}
      {mode === "speak" && advancing ? (
        <div className="flex flex-wrap items-center gap-2">
          <Status>Continuing in a moment.</Status>
          <Button type="button" variant="outline" className="min-h-11 min-w-11 px-4" onClick={onStay}>
            Stay
          </Button>
        </div>
      ) : null}
      {mode === "speak" && mic === "unknown" ? (
        <p className="text-sm text-muted-foreground" role="status">
          This uses the microphone on this device.
        </p>
      ) : null}
      {mode === "speak" && mic === "denied" ? (
        <Status>The microphone is blocked. Allow using mic in the browser to try again.</Status>
      ) : null}
      {mode === "speak" && mic === "unavailable" ? <Status>Listening is unavailable in this browser.</Status> : null}
      {showWriteAnswer ? (
        <Button type="button" variant="outline" className="min-h-11 min-w-11 self-start px-4" onClick={onShowWriteAnswer}>
          Show answer
        </Button>
      ) : null}
      {showSpeakAnswer ? (
        <Button type="button" variant="outline" className="min-h-11 min-w-11 self-start px-4" onClick={onShowSpeakAnswer}>
          Show answer
        </Button>
      ) : null}
      {summaryAvailable ? (
        <Button type="button" variant="outline" className="min-h-11 min-w-11 self-start px-4" onClick={onSummary}>
          Summary
        </Button>
      ) : null}
    </>
  );
}

function Status({ children }: { children: string }) {
  return (
    <p className="text-sm text-foreground" role="status">
      {children}
    </p>
  );
}
