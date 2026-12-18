import { Button } from "@/components/ui/button";
import {
  FLASHCARD_PERSONS,
  FLASHCARD_TENSES,
  type FlashcardPerson,
  type FlashcardTense,
} from "@/domains/study/deckBuilder";
import { cn } from "@/lib/utils";

interface VerbOptionsFieldsetProps {
  verbCount: number;
  hasSubtopicFilter: boolean;
  verbsOnly: boolean;
  conjugate: boolean;
  tenses: readonly FlashcardTense[];
  person: FlashcardPerson;
  skipped: number;
  onToggleVerbsOnly: () => void;
  onToggleConjugate: () => void;
  onSelectPerson: (person: FlashcardPerson) => void;
  onToggleTense: (tense: FlashcardTense) => void;
}

export function VerbOptionsFieldset({
  verbCount,
  hasSubtopicFilter,
  verbsOnly,
  conjugate,
  tenses,
  person,
  skipped,
  onToggleVerbsOnly,
  onToggleConjugate,
  onSelectPerson,
  onToggleTense,
}: VerbOptionsFieldsetProps) {
  const noVerbs = verbCount === 0;
  const scopeLabel = hasSubtopicFilter ? "this subtopic" : "this list";
  const verbSummary = noVerbs
    ? `No verbs in ${scopeLabel}`
    : verbCount === 1
      ? `1 verb in ${scopeLabel}`
      : `${verbCount} verbs in ${scopeLabel}`;

  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-border px-3 pt-2 pb-3">
      <legend className="bg-background px-1 text-sm font-medium text-foreground">Verbs</legend>
      <label
        className={cn(
          "flex min-h-11 items-center gap-3",
          noVerbs ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        )}
      >
        <input
          type="checkbox"
          className="size-5 accent-primary"
          disabled={noVerbs}
          checked={verbsOnly}
          onChange={onToggleVerbsOnly}
        />
        <span className="flex flex-col">
          <span className="text-base font-medium text-foreground">Verbs only</span>
          <span className="text-sm text-muted-foreground">{verbSummary}</span>
        </span>
      </label>

      <label
        className={cn(
          "flex min-h-11 items-center gap-3",
          noVerbs ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        )}
      >
        <input
          type="checkbox"
          className="size-5 accent-primary"
          disabled={noVerbs}
          checked={conjugate}
          onChange={onToggleConjugate}
        />
        <span className="flex flex-col">
          <span className="text-base font-medium text-foreground">Conjugate verbs</span>
          <span className="text-sm text-muted-foreground">Off, the card shows the infinitive, such as mezclar.</span>
        </span>
      </label>

      {conjugate && !noVerbs ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-medium text-foreground">Tenses</legend>
          <p className="text-sm text-muted-foreground">Choose the forms and the person to practice.</p>
          <div className="grid grid-cols-2 gap-2">
            {FLASHCARD_PERSONS.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant="outline"
                aria-pressed={person === item.id}
                className={cn("min-h-11 min-w-11", person === item.id && "border-primary bg-accent")}
                onClick={() => {
                  onSelectPerson(item.id);
                }}
              >
                {item.label}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {FLASHCARD_TENSES.map((tense) => (
              <label key={tense.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-1">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={tenses.includes(tense.id)}
                  onChange={() => {
                    onToggleTense(tense.id);
                  }}
                />
                <span className="text-base text-foreground">{tense.label}</span>
              </label>
            ))}
          </div>
          {tenses.length === 0 ? <p className="text-sm text-muted-foreground">Choose a tense to build cards.</p> : null}
          {skipped > 0 ? (
            <p className="text-sm text-muted-foreground">
              {skipped === 1
                ? "1 verb was left out because its conjugated form is not generated yet."
                : `${skipped} verbs were left out because their conjugated forms are not generated yet.`}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </fieldset>
  );
}
