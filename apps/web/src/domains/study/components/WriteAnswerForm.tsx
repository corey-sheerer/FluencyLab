import type { FormEvent, KeyboardEvent, RefObject } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";

const ACCENT_KEYS = ["á", "é", "í", "ó", "ú", "ü", "ñ", "¿", "¡", "Á", "É", "Í", "Ó", "Ú", "Ü", "Ñ"] as const;

export interface WriteAnswerFormProps {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  index: number;
  total: number;
  showAccents: boolean;
  accentsOpen: boolean;
  submitLabel: string;
  enterKeyHint: "done" | "next";
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onPrevious: () => void;
  onNext: () => void;
  onToggleAccents: () => void;
  onInsert: (symbol: string) => void;
}

export function WriteAnswerForm({
  value,
  inputRef,
  index,
  total,
  showAccents,
  accentsOpen,
  submitLabel,
  enterKeyHint,
  onChange,
  onSubmit,
  onKeyDown,
  onPrevious,
  onNext,
  onToggleAccents,
  onInsert,
}: WriteAnswerFormProps) {
  return (
    <form className="flex flex-col gap-2" onSubmit={onSubmit}>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="size-11 shrink-0 p-0"
          aria-label="Previous card"
          disabled={index === 0}
          onClick={onPrevious}
        >
          <AppIcon icon="lucide:arrow-left" />
        </Button>
        <label htmlFor="flashcard-answer" className="sr-only">
          Answer
        </label>
        <input
          ref={inputRef}
          id="flashcard-answer"
          value={value}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="sentences"
          spellCheck={false}
          enterKeyHint={enterKeyHint}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          onChange={(event) => {
            onChange(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {showAccents ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 min-h-11 min-w-11 shrink-0 px-3"
            aria-pressed={accentsOpen}
            aria-expanded={accentsOpen}
            onClick={onToggleAccents}
          >
            <span aria-hidden="true">áéí</span>
            <span className="sr-only">{accentsOpen ? "Hide accents" : "Show accents"}</span>
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          className="size-11 shrink-0 p-0"
          aria-label="Next card"
          disabled={index === total - 1}
          onClick={onNext}
        >
          <AppIcon icon="lucide:arrow-right" />
        </Button>
      </div>
      <Button type="submit" className="min-h-11 min-w-11 w-full px-4 sm:w-fit">
        {submitLabel}
      </Button>
      {showAccents && accentsOpen ? (
        <div className="flex flex-wrap gap-2">
          {ACCENT_KEYS.map((symbol) => (
            <button
              key={symbol}
              type="button"
              className="min-h-11 min-w-11 rounded-lg border border-border bg-card px-2 text-base text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                onInsert(symbol);
              }}
            >
              {symbol}
            </button>
          ))}
        </div>
      ) : null}
    </form>
  );
}
