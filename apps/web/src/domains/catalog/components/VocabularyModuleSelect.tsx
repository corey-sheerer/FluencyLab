import { useId } from "react";

import { Label } from "@/components/ui/label";
import { MAX_MODULE_RESOURCES, type CatalogModule } from "@/domains/catalog/schemas";

export interface VocabularyModuleSelectProps {
  readonly personalModules: readonly CatalogModule[];
  readonly selectedModuleId: string;
  readonly onSelectedModuleIdChange: (moduleId: string) => void;
  readonly disabled?: boolean;
  readonly infoNote?: string | null;
}

/**
 * Module attachment selector for vocabulary creation with capacity indicators.
 */
export function VocabularyModuleSelect({
  personalModules,
  selectedModuleId,
  onSelectedModuleIdChange,
  disabled = false,
  infoNote = null,
}: VocabularyModuleSelectProps) {
  const baseId = useId();
  const selectId = `${baseId}-module-select`;
  const noteId = `${baseId}-module-note`;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={selectId}>Add to module</Label>
      <select
        id={selectId}
        value={selectedModuleId}
        disabled={disabled}
        aria-describedby={infoNote ? noteId : undefined}
        onChange={(event) => onSelectedModuleIdChange(event.target.value)}
        className="min-h-11 w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="">Standalone (My Library only)</option>
        {personalModules.map((module) => {
          const isFull = module.resources.length >= MAX_MODULE_RESOURCES;
          return (
            <option key={module.id} value={module.id} disabled={isFull}>
              {isFull
                ? `${module.title} (Full — ${MAX_MODULE_RESOURCES}/${MAX_MODULE_RESOURCES})`
                : module.title}
            </option>
          );
        })}
      </select>
      {infoNote ? (
        <p id={noteId} className="text-sm text-muted-foreground">
          {infoNote}
        </p>
      ) : null}
    </div>
  );
}
