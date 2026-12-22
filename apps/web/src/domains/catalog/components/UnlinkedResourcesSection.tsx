import { useId, type ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogResource } from "@/domains/catalog/schemas";
import { ApiRequestError } from "@/lib/http/errors";

export interface UnlinkedResourcesSectionProps {
  resources: readonly CatalogResource[];
  totalUnlinkedCount: number;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  modulesStatus: "pending" | "error" | "success";
  searchQuery: string;
  renderActions: (resource: CatalogResource) => ReactNode;
  headingLevel?: "h2" | "h3";
}

/**
 * Displays standalone personal resources not yet linked to a personal module,
 * with caller-provided row actions plus loading, error, and empty states.
 */
export function UnlinkedResourcesSection({
  resources,
  totalUnlinkedCount,
  isPending,
  isError,
  error,
  onRetry,
  modulesStatus,
  searchQuery,
  renderActions,
  headingLevel = "h2",
}: UnlinkedResourcesSectionProps) {
  const headingId = useId();
  const hasSearchQuery = searchQuery.trim().length > 0;
  const HeadingTag = headingLevel;
  const headingClassName =
    headingLevel === "h3"
      ? "font-display text-lg text-foreground"
      : "font-display text-xl text-foreground";

  if (isError) {
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-3">
        <HeadingTag id={headingId} className={headingClassName}>
          Unlinked Resources
        </HeadingTag>
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10"
        >
          <p className="text-sm text-foreground">{errorMessage(error)}</p>
          <Button type="button" className="min-h-11 min-w-11 px-4" onClick={onRetry}>
            Try again
          </Button>
        </div>
      </section>
    );
  }

  if (isPending || modulesStatus === "pending") {
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-3">
        <HeadingTag id={headingId} className={headingClassName}>
          Unlinked Resources
        </HeadingTag>
        <div className="flex flex-col gap-2" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading resources</span>
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </section>
    );
  }

  if (modulesStatus === "success" && totalUnlinkedCount === 0) {
    return null;
  }

  if (hasSearchQuery && resources.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <HeadingTag id={headingId} className={headingClassName}>
          Unlinked Resources
        </HeadingTag>
        {modulesStatus === "error" ? (
          <p className="text-sm text-muted-foreground">
            Showing all personal resources while modules couldn&apos;t load
          </p>
        ) : null}
      </div>

      {resources.length === 0 ? (
        <p className="text-sm text-muted-foreground">No personal resources yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {resources.map((resource) => {
            const actions = renderActions(resource);

            return (
              <li
                key={resource.id}
                className="flex flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <AppIcon icon={resourceTypeIcon(resource.resource_type)} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-sm font-medium text-foreground">
                      {resource.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">
                        {resourceTypeLabel(resource.resource_type)}
                      </span>
                      <Badge
                        variant="outline"
                        className="gap-1"
                        aria-label="Personal, only visible to you"
                      >
                        <AppIcon icon="lucide:lock" size={12} />
                        Personal
                      </Badge>
                      {resource.cefr_level ? <Badge>{resource.cefr_level}</Badge> : null}
                    </div>
                  </div>
                </div>

                {actions !== null && actions !== undefined && actions !== false ? (
                  <div className="flex flex-wrap items-center gap-2">{actions}</div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.detail;
  }
  return "Personal resources could not be loaded.";
}
