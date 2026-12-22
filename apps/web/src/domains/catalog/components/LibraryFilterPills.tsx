import type { PersonalLibraryFilter } from "@/domains/catalog/unlinkedResources";
import { cn } from "@/lib/utils";

export interface LibraryFilterPillsProps {
  value: PersonalLibraryFilter;
  onChange: (next: PersonalLibraryFilter) => void;
  counts: {
    readonly all: number;
    readonly modules: number;
    readonly resources: number;
  };
  className?: string;
}

const FILTER_OPTIONS: ReadonlyArray<{
  readonly id: PersonalLibraryFilter;
  readonly label: string;
}> = [
  { id: "all", label: "All" },
  { id: "modules", label: "Modules" },
  { id: "resources", label: "Resources" },
];

/**
 * Mobile-first segmented pill bar filtering My Library by All, Modules, or Resources.
 */
export function LibraryFilterPills({
  value,
  onChange,
  counts,
  className,
}: LibraryFilterPillsProps) {
  return (
    <div
      role="group"
      aria-label="Filter library by type"
      className={cn("flex flex-wrap items-center gap-2", className)}
    >
      {FILTER_OPTIONS.map((option) => {
        const isActive = value === option.id;
        const count = counts[option.id];

        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.id)}
            className={cn(
              "inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              isActive
                ? "bg-primary text-primary-foreground shadow-xs"
                : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span>{option.label}</span>
            <span
              className={cn(
                "text-xs tabular-nums",
                isActive ? "text-primary-foreground/80" : "text-muted-foreground",
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
