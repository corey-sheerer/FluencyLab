import { useId, useState, type KeyboardEvent } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import type { PermissiveIconName } from "@/components/ui/icon-allowlist";
import { Input } from "@/components/ui/input";
import {
  CURATED_CATALOG_ICONS,
  DEFAULT_VISIBLE_ICON_COUNT,
  findCatalogIconOption,
  formatCustomIconLabel,
  searchCatalogIcons,
  type CatalogIconOption,
} from "@/domains/catalog/catalogIcons";
import { cn } from "@/lib/utils";

export interface CatalogIconPickerProps {
  readonly value: PermissiveIconName;
  readonly onChange: (icon: PermissiveIconName) => void;
  readonly disabled?: boolean;
  readonly error?: string;
  readonly errorId?: string;
  readonly legend?: string;
  readonly placeholder?: string;
}

export function CatalogIconPicker({
  value,
  onChange,
  disabled = false,
  error,
  errorId,
  legend = "Icon",
  placeholder = "Search icons (e.g. pets, food, travel)",
}: CatalogIconPickerProps) {
  const generatedErrorId = useId();
  const resolvedErrorId = errorId ?? generatedErrorId;

  const [expanded, setExpanded] = useState(() => {
    const initialIndex = CURATED_CATALOG_ICONS.findIndex((option) => option.icon === value);
    return initialIndex >= DEFAULT_VISIBLE_ICON_COUNT;
  });
  const [searchQuery, setSearchQuery] = useState("");

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  const baseVisibleIcons = expanded
    ? CURATED_CATALOG_ICONS
    : CURATED_CATALOG_ICONS.slice(0, DEFAULT_VISIBLE_ICON_COUNT);
  const isCuratedIcon = CURATED_CATALOG_ICONS.some((option) => option.icon === value);
  const selectedNonCuratedOption: CatalogIconOption | undefined = isCuratedIcon
    ? undefined
    : (findCatalogIconOption(value) ?? {
        icon: value,
        label: formatCustomIconLabel(value),
        keywords: [],
      });

  const visibleIcons = isSearching
    ? searchCatalogIcons(searchQuery)
    : selectedNonCuratedOption
      ? [selectedNonCuratedOption, ...baseVisibleIcons]
      : baseVisibleIcons;

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  };

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2.5"
      aria-invalid={Boolean(error)}
      aria-describedby={error ? resolvedErrorId : undefined}
    >
      <legend className="text-sm font-medium text-foreground">{legend}</legend>

      <div className="relative">
        <AppIcon
          icon="lucide:search"
          size={16}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          disabled={disabled}
          aria-label="Search icons"
          placeholder={placeholder}
          className="min-h-11 pr-11 pl-9 text-base [&::-webkit-search-cancel-button]:appearance-none"
        />
        {searchQuery.length > 0 ? (
          <button
            type="button"
            disabled={disabled}
            aria-label="Clear icon search"
            onClick={() => setSearchQuery("")}
            className="absolute top-1/2 right-0 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
          >
            <AppIcon icon="lucide:x" size={16} />
          </button>
        ) : null}
      </div>

      {isSearching && visibleIcons.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-3">
          <p className="text-sm text-muted-foreground">
            {`No icons match "${trimmedQuery}". Try pets, food, travel, or music.`}
          </p>
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={() => setSearchQuery("")}
            className="h-auto min-h-11 min-w-11 w-fit px-3 text-sm text-muted-foreground hover:text-foreground"
          >
            Clear search
          </Button>
        </div>
      ) : (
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
      )}

      {!isSearching ? (
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="h-auto min-h-11 min-w-11 w-fit px-3 text-sm text-muted-foreground hover:text-foreground"
        >
          {expanded ? "Show fewer icons" : "Show more icons"}
        </Button>
      ) : null}

      {error ? (
        <p id={resolvedErrorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
