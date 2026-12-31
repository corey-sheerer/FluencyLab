import { useId } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";
import { findCatalogIconOption, formatCustomIconLabel } from "@/domains/catalog/catalogIcons";
import { CatalogIconPicker } from "@/domains/catalog/components/CatalogIconPicker";

export interface VocabularyCoverIconFieldProps {
  readonly value: PermissiveIconName;
  readonly isOpen: boolean;
  readonly onToggleOpen: () => void;
  readonly onChange: (icon: PermissiveIconName) => void;
  readonly disabled?: boolean;
  readonly error?: string;
  readonly errorId?: string;
}

/**
 * Collapsible cover icon row and picker for a validated vocabulary JSON draft.
 */
export function VocabularyCoverIconField({
  value,
  isOpen,
  onToggleOpen,
  onChange,
  disabled = false,
  error,
  errorId,
}: VocabularyCoverIconFieldProps) {
  const baseId = useId();
  const panelId = `${baseId}-picker-panel`;
  const resolvedErrorId = errorId ?? `${baseId}-error`;
  const activeLabel = findCatalogIconOption(value)?.label ?? formatCustomIconLabel(value);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <AppIcon icon={value} size={20} />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="text-xs font-medium text-muted-foreground">Cover icon</span>
            <span className="truncate text-sm font-medium text-foreground">{activeLabel}</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-expanded={isOpen}
          aria-controls={panelId}
          aria-describedby={!isOpen && error ? resolvedErrorId : undefined}
          onClick={onToggleOpen}
          className="h-auto min-h-11 min-w-11 shrink-0 px-3.5 py-2 text-sm"
        >
          Change icon
        </Button>
      </div>

      {!isOpen && error ? (
        <p id={resolvedErrorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {isOpen ? (
        <div id={panelId} className="border-t border-border pt-3">
          <CatalogIconPicker
            legend="Cover icon"
            placeholder="Search icons (e.g. airport, travel, food)"
            value={value}
            onChange={onChange}
            disabled={disabled}
            error={error}
            errorId={resolvedErrorId}
          />
        </div>
      ) : null}
    </div>
  );
}
