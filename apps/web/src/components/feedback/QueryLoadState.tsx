import type { ReactNode } from "react";

import { RetryBanner } from "@/components/feedback/RetryBanner";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/http/errors";
import { cn } from "@/lib/utils";

export interface QueryLoadStateProps {
  query: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => Promise<unknown>;
  };
  loadingLabel?: string;
  errorFallback?: string;
  columns?: 1 | 2;
  skeleton?: ReactNode;
}

/**
 * Renders a standardized pending skeleton or recoverable retry alert for a query.
 */
export function QueryLoadState({
  query,
  loadingLabel = "Loading",
  errorFallback = "Could not load data.",
  columns = 2,
  skeleton,
}: QueryLoadStateProps) {
  if (query.isPending) {
    if (skeleton !== undefined) {
      return skeleton;
    }

    return (
      <div
        className={cn(
          "grid gap-2",
          columns === 1 ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-2",
        )}
        aria-busy="true"
        aria-live="polite"
      >
        <span className="sr-only">{loadingLabel}</span>
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <RetryBanner
        message={getApiErrorMessage(query.error, errorFallback)}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  return null;
}
