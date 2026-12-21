import { useId, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";
import { CURATED_MODULE_ICONS, DEFAULT_VISIBLE_ICON_COUNT } from "@/domains/catalog/moduleIcons";
import { cn } from "@/lib/utils";

export interface ModuleIconPickerProps {
  value: PermissiveIconName;
  onChange: (icon: PermissiveIconName) => void;
  disabled?: boolean;
  error?: string;
  errorId?: string;
}

export function ModuleIconPicker({
  value,
  onChange,
  disabled = false,
  error,
  errorId,
}: ModuleIconPickerProps) {
  const generatedErrorId = useId();
  const resolvedErrorId = errorId ?? generatedErrorId;

  const [expanded, setExpanded] = useState(() => {
    const initialIndex = CURATED_MODULE_ICONS.findIndex((option) => option.icon === value);
    return initialIndex >= DEFAULT_VISIBLE_ICON_COUNT;
  });

  const visibleIcons = expanded
    ? CURATED_MODULE_ICONS
    : CURATED_MODULE_ICONS.slice(0, DEFAULT_VISIBLE_ICON_COUNT);

  return (
    <fieldset
      className="flex flex-col gap-2.5"
      aria-invalid={Boolean(error)}
      aria-describedby={error ? resolvedErrorId : undefined}
    >
      <legend className="text-sm font-medium text-foreground">Icon</legend>

      <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
        {visibleIcons.map((option) => {
          const isSelected = option.icon === value;

          return (
            <button
              key={option.icon}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={option.label}
              onClick={() => onChange(option.icon)}
              className={cn(
                "flex min-h-11 min-w-11 items-center justify-center rounded-lg transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
                isSelected
                  ? "bg-primary/10 text-primary ring-2 ring-primary"
                  : "border border-border bg-card text-foreground hover:bg-muted/60",
              )}
            >
              <AppIcon icon={option.icon} size={20} />
            </button>
          );
        })}
      </div>

      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="h-auto min-h-11 w-fit px-3 text-sm text-muted-foreground hover:text-foreground"
      >
        {expanded ? "Show fewer icons" : "Show more icons"}
      </Button>

      {error ? (
        <p id={resolvedErrorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
