import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { LibraryFilterPills } from "@/domains/catalog/components/LibraryFilterPills";
import { LibrarySearchInput } from "@/domains/catalog/components/LibrarySearchInput";
import { ModulePickerSheet } from "@/domains/catalog/components/ModulePickerSheet";
import { PersonalLibraryGrid } from "@/domains/catalog/components/PersonalLibraryGrid";
import {
  PersonalLibraryAlerts,
  PersonalLibraryEmptyFilter,
  PersonalLibraryEmptySearch,
  PersonalLibrarySkeleton,
} from "@/domains/catalog/components/PersonalLibraryStates";
import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";
import type { PersonalLibraryFilter } from "@/domains/catalog/unlinkedResources";
import { usePersonalLibrary } from "@/domains/catalog/usePersonalLibrary";
import { useUpdateModule } from "@/domains/catalog/useUpdateModule";
import { cn } from "@/lib/utils";

export interface CreateLibrarySectionProps {
  className?: string;
}

/**
 * Signed-in learner's personal library management section on `/create`,
 * rendering a unified recency-sorted grid with type filters, module links to
 * `/create/modules/$moduleId`, and "Add to module" actions on standalone resources.
 */
export function CreateLibrarySection({ className }: CreateLibrarySectionProps) {
  const libraryHeadingId = useId();
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<PersonalLibraryFilter>("all");
  const [pickerResource, setPickerResource] = useState<CatalogResource | null>(null);
  const [pendingModuleId, setPendingModuleId] = useState<string | null>(null);

  const updateModule = useUpdateModule();
  const {
    modules,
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

  async function handleSelectModule(targetModule: CatalogModule) {
    if (!pickerResource || pendingModuleId) return;
    setPendingModuleId(targetModule.id);
    try {
      const resourceIds = Array.from(
        new Set([...targetModule.resources.map((ref) => ref.id), pickerResource.id]),
      );
      await updateModule.mutateAsync({
        moduleId: targetModule.id,
        input: { resource_ids: resourceIds },
      });
      setPickerResource(null);
      toast.success(`Added to ${targetModule.title}`);
    } catch {
      toast.error("Couldn't add resource to module. Please try again.");
    } finally {
      setPendingModuleId(null);
    }
  }

  const isGridLoading = isLoading || (filter === "resources" && resourcesStatus === "pending");

  return (
    <section
      aria-labelledby={libraryHeadingId}
      className={cn("flex flex-col gap-5 border-t border-border pt-6", className)}
    >
      <h2 id={libraryHeadingId} className="font-display text-xl text-foreground sm:text-2xl">
        My Library
      </h2>

      {isLibraryEmpty ? (
        <p className="text-sm text-muted-foreground">
          Modules and resources you create will appear here.
        </p>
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

          {isGridLoading ? <PersonalLibrarySkeleton columns={2} /> : null}

          {!isGridLoading && visibleItems.length > 0 ? (
            <PersonalLibraryGrid
              items={visibleItems}
              moduleLinkTo="/create/modules/$moduleId"
              columns={2}
              renderResourceActions={(resource) => {
                if (modulesStatus !== "success") {
                  return null;
                }
                if (modules.length === 0) {
                  return (
                    <Button asChild variant="outline" className="min-h-11 min-w-11 gap-1.5 px-3">
                      <Link to="/create/module">
                        <AppIcon icon="lucide:folder-plus" size={16} />
                        Add to module
                      </Link>
                    </Button>
                  );
                }
                return (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 min-w-11 gap-1.5 px-3"
                    onClick={() => setPickerResource(resource)}
                  >
                    <AppIcon icon="lucide:folder-plus" size={16} />
                    Add to module
                  </Button>
                );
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

      <ModulePickerSheet
        open={Boolean(pickerResource)}
        onOpenChange={(open) => {
          if (!open && !pendingModuleId) setPickerResource(null);
        }}
        resourceId={pickerResource?.id ?? ""}
        resourceTitle={pickerResource?.title ?? ""}
        modules={modules}
        pendingModuleId={pendingModuleId}
        onSelectModule={handleSelectModule}
      />
    </section>
  );
}
