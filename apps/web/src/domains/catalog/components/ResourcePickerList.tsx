import { Link } from "@tanstack/react-router";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogResource } from "@/domains/catalog/schemas";
import { ApiRequestError } from "@/lib/http/errors";
import { cn } from "@/lib/utils";

export type ResourcePickerTab = "personal" | "catalog";

export interface ResourcePickerListProps {
  activeTab: ResourcePickerTab;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  totalCount: number;
  resources: readonly CatalogResource[];
  searchQuery: string;
  onClearSearch: () => void;
  existingIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  isAtLimit: boolean;
  isSubmitting: boolean;
  onToggleResource: (resource: CatalogResource) => void;
  createResourceModuleId?: string;
  showCreateResourceLink?: boolean;
}

export function ResourcePickerList({
  activeTab,
  isPending,
  isError,
  error,
  onRetry,
  totalCount,
  resources,
  searchQuery,
  onClearSearch,
  existingIds,
  selectedIds,
  isAtLimit,
  isSubmitting,
  onToggleResource,
  createResourceModuleId,
  showCreateResourceLink = true,
}: ResourcePickerListProps) {
  if (isPending) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading resources</span>
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    );
  }

  if (isError) {
    const message =
      error instanceof ApiRequestError ? error.detail : "Resources could not be loaded.";
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-4"
      >
        <p className="text-sm text-destructive">{message}</p>
        <Button type="button" variant="outline" className="min-h-11 px-4" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  if (totalCount === 0) {
    if (activeTab === "personal") {
      return (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-border bg-background p-4">
          <p className="text-sm text-muted-foreground">
            You haven&apos;t created any personal resources yet.
          </p>
          {showCreateResourceLink ? (
            <Button asChild variant="outline" className="min-h-11 px-4">
              <Link
                to="/create/resources"
                search={createResourceModuleId ? { module: createResourceModuleId } : undefined}
              >
                Create your own resource
              </Link>
            </Button>
          ) : null}
        </div>
      );
    }

    return (
      <p className="rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">
        No catalog resources are available yet.
      </p>
    );
  }

  const trimmedQuery = searchQuery.trim();
  if (resources.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-xl border border-border bg-background p-4">
        <p className="text-sm text-muted-foreground">
          {`No resources match "${trimmedQuery}".`}
        </p>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 px-3 text-sm text-muted-foreground hover:text-foreground"
          onClick={onClearSearch}
        >
          Clear search
        </Button>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {resources.map((resource) => {
        const isAlreadyAdded = existingIds.has(resource.id);
        const isSelected = selectedIds.has(resource.id);
        const isDisabled = isSubmitting || isAlreadyAdded || (isAtLimit && !isSelected);

        return (
          <li key={resource.id}>
            <button
              type="button"
              disabled={isDisabled}
              aria-pressed={isAlreadyAdded ? undefined : isSelected}
              onClick={() => onToggleResource(resource)}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors outline-none",
                "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                "disabled:cursor-not-allowed disabled:opacity-60",
                isSelected
                  ? "border-primary bg-primary/10"
                  : "border-border bg-card hover:bg-accent/40",
              )}
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <AppIcon icon={resourceTypeIcon(resource.resource_type)} size={20} />
              </span>

              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate text-sm font-medium text-foreground">
                  {resource.title}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{resourceTypeLabel(resource.resource_type)}</span>
                  {resource.cefr_level ? (
                    <Badge variant="outline" className="h-4 px-1.5 text-[11px]">
                      {resource.cefr_level}
                    </Badge>
                  ) : null}
                  <span className="inline-flex items-center gap-1">
                    <AppIcon
                      icon={resource.visibility === "personal" ? "lucide:lock" : "lucide:globe"}
                      size={12}
                    />
                    <span>{resource.visibility === "personal" ? "Personal" : "Catalog"}</span>
                  </span>
                </span>
              </span>

              {isAlreadyAdded ? (
                <Badge variant="secondary" className="shrink-0 gap-1">
                  <AppIcon icon="lucide:check" size={12} />
                  Added
                </Badge>
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border transition-colors",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-transparent",
                  )}
                >
                  <AppIcon icon="lucide:check" size={14} />
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
