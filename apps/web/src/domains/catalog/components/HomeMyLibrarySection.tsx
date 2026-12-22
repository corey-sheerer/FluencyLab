import { Link } from "@tanstack/react-router";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceTypeIcon, resourceTypeLabel } from "@/domains/catalog/resourceTypes";
import { studyLaunchesFor } from "@/domains/catalog/studyLaunches";
import type { HomeLibraryItem } from "@/domains/catalog/unlinkedResources";

const MAX_HOME_LIBRARY_ITEMS = 4;

export interface HomeMyLibrarySectionProps {
  items: readonly HomeLibraryItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

/**
 * Compact Home preview of the signed-in learner's personal modules and unlinked
 * personal resources, with loading, empty, and retryable error states.
 */
export function HomeMyLibrarySection({
  items,
  isLoading,
  isError,
  onRetry,
}: HomeMyLibrarySectionProps) {
  if (isLoading) {
    return (
      <section
        aria-label="My Library"
        aria-busy="true"
        aria-live="polite"
        className="flex flex-col gap-2"
      >
        <span className="sr-only">Loading My Library</span>
        <Skeleton className="h-14 w-full rounded-xl" />
        <Skeleton className="h-14 w-full rounded-xl" />
      </section>
    );
  }

  if (isError) {
    return (
      <section aria-label="My Library">
        <div
          role="alert"
          className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl bg-card px-3 py-2 ring-1 ring-foreground/10"
        >
          <p className="min-w-0 text-sm text-muted-foreground">
            Couldn&apos;t load My Library.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 min-w-11 shrink-0 px-3"
            onClick={onRetry}
          >
            Try again
          </Button>
        </div>
      </section>
    );
  }

  const visibleItems = items.slice(0, MAX_HOME_LIBRARY_ITEMS);

  if (visibleItems.length === 0) {
    return (
      <section aria-label="My Library">
        <Link to="/create/module" className={ROW_LINK_CLASS}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <AppIcon icon="lucide:plus" size={18} />
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            Create your first module
          </span>
          <AppIcon icon="lucide:chevron-right" size={16} className="shrink-0 text-muted-foreground" />
        </Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="home-my-library-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="home-my-library-heading" className="font-display text-xl text-foreground">
          My Library
        </h2>
        <Button
          asChild
          variant="ghost"
          className="min-h-11 min-w-11 px-3 text-sm text-muted-foreground"
        >
          <Link
            to="/catalog"
            search={{ tab: "library" }}
            aria-label="View all in My Library"
          >
            View all
          </Link>
        </Button>
      </div>

      <ul className="flex flex-col gap-2">
        {visibleItems.map((item) => {
          if (item.kind === "module") {
            const count = item.module.resources.length;
            const countLabel = count === 1 ? "1 resource" : `${count} resources`;

            return (
              <li key={item.module.id}>
                <Link
                  to="/modules/$moduleId"
                  params={{ moduleId: item.module.id }}
                  className={ROW_LINK_CLASS}
                >
                  <AppIcon icon={resolvePermissiveIcon(item.module.visual_icon)} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-sm font-medium text-foreground">
                      {item.module.title}
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <PersonalBadge />
                      {item.module.cefr_level ? <Badge>{item.module.cefr_level}</Badge> : null}
                      <span>{countLabel}</span>
                    </span>
                  </span>
                  <AppIcon
                    icon="lucide:chevron-right"
                    size={16}
                    className="shrink-0 text-muted-foreground"
                  />
                </Link>
              </li>
            );
          }

          const readyLaunch = studyLaunchesFor(item.resource.resource_type).find(
            (launch) => launch.ready,
          );
          const rowContent = (
            <>
              <AppIcon icon={resourceTypeIcon(item.resource.resource_type)} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate text-sm font-medium text-foreground">
                  {item.resource.title}
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <PersonalBadge />
                  {item.resource.cefr_level ? <Badge>{item.resource.cefr_level}</Badge> : null}
                  <span>{resourceTypeLabel(item.resource.resource_type)}</span>
                </span>
              </span>
              <AppIcon
                icon="lucide:chevron-right"
                size={16}
                className="shrink-0 text-muted-foreground"
              />
            </>
          );

          return (
            <li key={item.resource.id}>
              {readyLaunch ? (
                <Link
                  to="/resources/$resourceId/$toolId"
                  params={{ resourceId: item.resource.id, toolId: readyLaunch.id }}
                  search={{ from: "library" }}
                  className={ROW_LINK_CLASS}
                >
                  {rowContent}
                </Link>
              ) : (
                <Link to="/catalog" search={{ tab: "library" }} className={ROW_LINK_CLASS}>
                  {rowContent}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const ROW_LINK_CLASS =
  "flex min-h-11 items-center gap-3 rounded-xl bg-card px-3 py-2.5 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50";

function PersonalBadge() {
  return (
    <Badge variant="outline" className="gap-1" aria-label="Personal, only visible to you">
      <AppIcon icon="lucide:lock" size={12} />
      Personal
    </Badge>
  );
}
