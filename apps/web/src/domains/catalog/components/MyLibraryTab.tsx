import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LibrarySearchInput } from "@/domains/catalog/components/LibrarySearchInput";
import { ModuleLoadState } from "@/domains/catalog/components/ModuleLoadState";
import { PersonalModulesGrid } from "@/domains/catalog/components/PersonalModulesGrid";
import { UnlinkedResourcesSection } from "@/domains/catalog/components/UnlinkedResourcesSection";
import { studyLaunchesFor } from "@/domains/catalog/studyLaunches";
import { usePersonalLibrary } from "@/domains/catalog/usePersonalLibrary";
import { cn } from "@/lib/utils";

export interface MyLibraryTabProps {
  className?: string;
}

/**
 * Signed-in learner's read-only personal library study view showing personal
 * modules, unlinked personal resources with direct study launches, and search filtering.
 */
export function MyLibraryTab({ className }: MyLibraryTabProps) {
  const modulesHeadingId = useId();
  const [searchQuery, setSearchQuery] = useState("");
  const {
    modules,
    filteredModules,
    unlinkedResources,
    filteredUnlinkedResources,
    modulesStatus,
    resourcesStatus,
    modulesError,
    resourcesError,
    isLibraryEmpty,
    hasSearchQuery,
    trimmedQuery,
    showEmptySearchState,
    refetchModules,
    refetchResources,
  } = usePersonalLibrary(searchQuery);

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

          {!(hasSearchQuery && modulesStatus === "success" && filteredModules.length === 0) ? (
            <section aria-labelledby={modulesHeadingId} className="flex flex-col gap-3">
              <h2 id={modulesHeadingId} className="font-display text-xl text-foreground">
                My Modules
              </h2>

              <ModuleLoadState
                query={{
                  isPending: modulesStatus === "pending",
                  isError: modulesStatus === "error",
                  error: modulesError,
                  refetch: refetchModules,
                }}
                columns={1}
              />

              {modulesStatus === "success" && modules.length === 0 ? (
                <p className="text-sm text-muted-foreground">No personal modules yet.</p>
              ) : null}

              {modulesStatus === "success" && filteredModules.length > 0 ? (
                <PersonalModulesGrid modules={filteredModules} linkTo="/modules/$moduleId" />
              ) : null}
            </section>
          ) : null}

          <UnlinkedResourcesSection
            resources={filteredUnlinkedResources}
            totalUnlinkedCount={unlinkedResources.length}
            isPending={resourcesStatus === "pending"}
            isError={resourcesStatus === "error"}
            error={resourcesError}
            onRetry={() => {
              void refetchResources();
            }}
            modulesStatus={modulesStatus}
            searchQuery={searchQuery}
            renderActions={(resource) => {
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

          {showEmptySearchState ? (
            <div className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
              <p className="text-sm text-muted-foreground">
                No items match &ldquo;{trimmedQuery}&rdquo;
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 min-w-11 px-4"
                onClick={() => setSearchQuery("")}
              >
                Clear search
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
