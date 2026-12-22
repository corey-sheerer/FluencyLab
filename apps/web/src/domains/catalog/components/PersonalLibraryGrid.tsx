import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import type { CatalogResource } from "@/domains/catalog/schemas";
import type {
  PersonalLibraryFilter,
  PersonalLibraryItem,
} from "@/domains/catalog/unlinkedResources";
import {
  getLibraryErrorMessage,
  type PersonalLibraryQueryStatus,
} from "@/domains/catalog/usePersonalLibrary";
import { cn } from "@/lib/utils";

export interface PersonalLibraryGridProps {
  items: readonly PersonalLibraryItem[];
  moduleLinkTo: "/modules/$moduleId" | "/create/modules/$moduleId";
  columns?: 2 | 3;
  renderResourceActions: (resource: CatalogResource) => ReactNode;
}

/**
 * Unified, recency-sorted card grid rendering personal modules and standalone
 * personal resources with clear type badges and caller-provided resource actions.
 */
export function PersonalLibraryGrid({
  items,
  moduleLinkTo,
  columns = 3,
  renderResourceActions,
}: PersonalLibraryGridProps) {
  return (
    <ul
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2",
        columns === 3 && "lg:grid-cols-3",
      )}
    >
      {items.map((item) => {
        if (item.kind === "module") {
          const { module } = item;
          const count = module.resources.length;

          return (
            <li key={`module:${module.id}`}>
              <Link
                to={moduleLinkTo}
                params={{ moduleId: module.id }}
                className="flex h-full min-h-11 flex-col gap-2.5 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={24} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-2 text-sm font-medium text-foreground">
                      {module.title}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="secondary" className="gap-1">
                        <AppIcon icon="lucide:folder" size={12} />
                        Module
                      </Badge>
                      <Badge variant="outline">
                        {count === 1 ? "1 resource" : `${count} resources`}
                      </Badge>
                      {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
                    </div>
                  </div>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{module.description}</p>
              </Link>
            </li>
          );
        }

        const { resource } = item;
        const actions = renderResourceActions(resource);
        const hasActions =
          actions !== null &&
          actions !== undefined &&
          actions !== false &&
          (!Array.isArray(actions) || actions.length > 0);

        return (
          <li key={`resource:${resource.id}`}>
            <div className="flex h-full flex-col justify-between gap-3 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <AppIcon icon={resourceTypeIcon(resource.resource_type)} size={24} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="line-clamp-2 text-sm font-medium text-foreground">
                    {resource.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="secondary">
                      {resourceTypeLabel(resource.resource_type)}
                    </Badge>
                    {resource.cefr_level ? <Badge>{resource.cefr_level}</Badge> : null}
                  </div>
                </div>
              </div>

              {hasActions ? (
                <div className="flex flex-wrap items-center gap-2">{actions}</div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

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
            message: getLibraryErrorMessage(modulesError, "Modules could not be loaded."),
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
            message: getLibraryErrorMessage(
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
        <div
          key={alert.key}
          role="alert"
          className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-col gap-1">
            <p className="text-sm text-foreground">{alert.message}</p>
            {alert.note ? (
              <p className="text-xs text-muted-foreground">{alert.note}</p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 shrink-0 px-4"
            onClick={() => {
              void alert.onRetry();
            }}
          >
            Try again
          </Button>
        </div>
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
