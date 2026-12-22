import { AppIcon } from "@/components/ui/AppIcon";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface LibrarySearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
  ariaLabel?: string;
  placeholder?: string;
  clearAriaLabel?: string;
  className?: string;
}

/**
 * Mobile-first personal library search input (`16px` text, `44px` touch targets)
 * with an accessible clear button when non-empty.
 */
export function LibrarySearchInput({
  value,
  onChange,
  onClear,
  ariaLabel = "Search my library",
  placeholder = "Search my library",
  clearAriaLabel = "Clear library search",
  className,
}: LibrarySearchInputProps) {
  return (
    <div className={cn("relative flex-1", className)}>
      <AppIcon
        icon="lucide:search"
        size={16}
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        placeholder={placeholder}
        autoComplete="off"
        className="min-h-11 pr-11 pl-9 text-base [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value.length > 0 ? (
        <button
          type="button"
          aria-label={clearAriaLabel}
          onClick={onClear}
          className="absolute top-1/2 right-0 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <AppIcon icon="lucide:x" size={16} />
        </button>
      ) : null}
    </div>
  );
}
