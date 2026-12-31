import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LibraryFilterPills } from "@/domains/catalog/components/LibraryFilterPills";
import { LibrarySearchInput } from "@/domains/catalog/components/LibrarySearchInput";
import { PersonalLibraryGrid } from "@/domains/catalog/components/PersonalLibraryGrid";
import {
  PersonalLibraryAlerts,
  PersonalLibraryEmptyFilter,
  PersonalLibraryEmptySearch,
  PersonalLibrarySkeleton,
} from "@/domains/catalog/components/PersonalLibraryStates";
import { studyLaunchesFor } from "@/domains/catalog/studyLaunches";
import type { PersonalLibraryFilter } from "@/domains/catalog/unlinkedResources";
import { usePersonalLibrary } from "@/domains/catalog/usePersonalLibrary";
import { cn } from "@/lib/utils";

export interface MyLibraryTabProps {
  className?: string;
}

/**
 * Signed-in learner's read-only personal library study view showing a unified,
 * recency-sorted grid of personal modules and standalone resources with type filters.
 */
export function MyLibraryTab({ className }: MyLibraryTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<PersonalLibraryFilter>("all");
  const {
    visibleItems,
    counts,
    modulesStatus,
    resourcesStatus,
    modulesError,
    resourcesError,
    isLibraryEmpty,
    isLoading,
    trimmedQuery,
    showEmptySearchState,
    showEmptyFilterState,
    refetchModules,
    refetchResources,
  } = usePersonalLibrary(searchQuery, filter);

  const isGridLoading = isLoading || (filter === "resources" && resourcesStatus === "pending");

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      {isLibraryEmpty ? (
        <Card className="bg-card">
          <CardHeader>
            <CardTitle>
              <h2 className="font-display text-xl text-foreground">
                Your personal library is empty
              </h2>
            </CardTitle>
            <CardDescription>
              Create a module to organize your study path, or add a standalone vocabulary list.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild className="min-h-11 min-w-11 px-4">
              <Link to="/create/module">Create module</Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11 min-w-11 px-4">
              <Link to="/create/resources">Add resource</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <LibrarySearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            onClear={() => setSearchQuery("")}
          />

          {!isLoading ? (
            <LibraryFilterPills value={filter} onChange={setFilter} counts={counts} />
          ) : null}

          <PersonalLibraryAlerts
            modulesStatus={modulesStatus}
            resourcesStatus={resourcesStatus}
            modulesError={modulesError}
            resourcesError={resourcesError}
            onRetryModules={refetchModules}
            onRetryResources={refetchResources}
          />

          {isGridLoading ? <PersonalLibrarySkeleton columns={3} /> : null}

          {!isGridLoading && visibleItems.length > 0 ? (
            <PersonalLibraryGrid
              items={visibleItems}
              moduleLinkTo="/modules/$moduleId"
              columns={3}
              renderResourceActions={(resource) => {
                const readyLaunches = studyLaunchesFor(resource.resource_type).filter(
                  (launch) => launch.ready,
                );
                if (readyLaunches.length === 0) {
                  return null;
                }
                return readyLaunches.map((launch) => (
                  <Button
                    key={launch.id}
                    asChild
                    variant="outline"
                    className="min-h-11 min-w-11 gap-1.5 px-3"
                  >
                    <Link
                      to="/resources/$resourceId/$toolId"
                      params={{ resourceId: resource.id, toolId: launch.id }}
                      search={{ from: "library" }}
                    >
                      <AppIcon icon={launch.icon} size={16} />
                      {launch.label}
                    </Link>
                  </Button>
                ));
              }}
            />
          ) : null}

          {showEmptyFilterState ? (
            <PersonalLibraryEmptyFilter filter={filter} onShowAll={() => setFilter("all")} />
          ) : null}

          {showEmptySearchState ? (
            <PersonalLibraryEmptySearch
              trimmedQuery={trimmedQuery}
              onClearSearch={() => setSearchQuery("")}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
