import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface RetryBannerProps {
  message: string;
  description?: string | null;
  onRetry: () => void;
  retryLabel?: string;
  retryVariant?: "default" | "outline";
  tone?: "default" | "destructive";
  layout?: "stacked" | "inline";
  className?: string;
}

/**
 * Shared accessible alert banner with a mobile-safe retry action.
 */
export function RetryBanner({
  message,
  description,
  onRetry,
  retryLabel = "Try again",
  retryVariant = "default",
  tone = "default",
  layout = "stacked",
  className,
}: RetryBannerProps) {
  const isInline = layout === "inline";
  const isDestructive = tone === "destructive";

  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-xl px-4 py-4",
        isInline ? "flex-col sm:flex-row sm:items-center sm:justify-between" : "flex-col",
        isDestructive
          ? "border border-destructive/30 bg-destructive/10"
          : "bg-card ring-1 ring-foreground/10",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className={cn("text-sm", isDestructive ? "text-destructive" : "text-foreground")}>
          {message}
        </p>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      <Button
        type="button"
        variant={retryVariant}
        className="min-h-11 min-w-11 shrink-0 px-4"
        onClick={onRetry}
      >
        {retryLabel}
      </Button>
    </div>
  );
}
