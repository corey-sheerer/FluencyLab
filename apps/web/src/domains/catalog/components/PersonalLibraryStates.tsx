import { Link } from "@tanstack/react-router";

import { RetryBanner } from "@/components/feedback/RetryBanner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PersonalLibraryFilter } from "@/domains/catalog/unlinkedResources";
import type { PersonalLibraryQueryStatus } from "@/domains/catalog/usePersonalLibrary";
import { getApiErrorMessage } from "@/lib/http/errors";
import { cn } from "@/lib/utils";

export interface PersonalLibraryAlertsProps {
  modulesStatus: PersonalLibraryQueryStatus;
  resourcesStatus: PersonalLibraryQueryStatus;
  modulesError: unknown;
  resourcesError: unknown;
  onRetryModules: () => Promise<unknown>;
  onRetryResources: () => Promise<unknown>;
}

/**
 * Independent partial-failure retry alerts for personal modules and resources.
 */
export function PersonalLibraryAlerts({
  modulesStatus,
  resourcesStatus,
  modulesError,
  resourcesError,
  onRetryModules,
  onRetryResources,
}: PersonalLibraryAlertsProps) {
  const alerts = [
    ...(modulesStatus === "error"
      ? [
          {
            key: "modules",
            message: getApiErrorMessage(modulesError, "Modules could not be loaded."),
            note:
              resourcesStatus === "success"
                ? "Showing all personal resources while modules couldn't load"
                : null,
            onRetry: onRetryModules,
          },
        ]
      : []),
    ...(resourcesStatus === "error"
      ? [
          {
            key: "resources",
            message: getApiErrorMessage(
              resourcesError,
              "Personal resources could not be loaded.",
            ),
            note: null,
            onRetry: onRetryResources,
          },
        ]
      : []),
  ];

  return (
    <>
      {alerts.map((alert) => (
        <RetryBanner
          key={alert.key}
          message={alert.message}
          description={alert.note}
          layout="inline"
          retryVariant="outline"
          onRetry={() => {
            void alert.onRetry();
          }}
        />
      ))}
    </>
  );
}

export interface PersonalLibrarySkeletonProps {
  columns?: 2 | 3;
}

/**
 * Loading skeleton grid matching the PersonalLibraryGrid column layout.
 */
export function PersonalLibrarySkeleton({ columns = 3 }: PersonalLibrarySkeletonProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2",
        columns === 3 && "lg:grid-cols-3",
      )}
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading library</span>
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-32 w-full rounded-xl" />
      {columns === 3 ? <Skeleton className="h-32 w-full rounded-xl" /> : null}
    </div>
  );
}

export interface PersonalLibraryEmptyFilterProps {
  filter: PersonalLibraryFilter;
  onShowAll: () => void;
}

/**
 * Calm empty state when a type filter has zero items in a non-empty library.
 */
export function PersonalLibraryEmptyFilter({
  filter,
  onShowAll,
}: PersonalLibraryEmptyFilterProps) {
  if (filter === "all") {
    return null;
  }

  return (
    <div className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">
        {filter === "modules" ? "No modules yet." : "No standalone resources yet."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" className="min-h-11 min-w-11 px-4">
          <Link to={filter === "modules" ? "/create/module" : "/create/resources"}>
            {filter === "modules" ? "Create module" : "Add resource"}
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 min-w-11 px-4"
          onClick={onShowAll}
        >
          Show all
        </Button>
      </div>
    </div>
  );
}

export interface PersonalLibraryEmptySearchProps {
  trimmedQuery: string;
  onClearSearch: () => void;
}

/**
 * Empty state when library search matches zero visible items.
 */
export function PersonalLibraryEmptySearch({
  trimmedQuery,
  onClearSearch,
}: PersonalLibraryEmptySearchProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
      <p className="text-sm text-muted-foreground">
        No items match &ldquo;{trimmedQuery}&rdquo;
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 min-w-11 px-4"
        onClick={onClearSearch}
      >
        Clear search
      </Button>
    </div>
  );
}
