import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { toast } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/button";
import { LibrarySearchInput } from "@/domains/catalog/components/LibrarySearchInput";
import { ModuleLoadState } from "@/domains/catalog/components/ModuleLoadState";
import { ModulePickerSheet } from "@/domains/catalog/components/ModulePickerSheet";
import { PersonalModulesGrid } from "@/domains/catalog/components/PersonalModulesGrid";
import { UnlinkedResourcesSection } from "@/domains/catalog/components/UnlinkedResourcesSection";
import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";
import { usePersonalLibrary } from "@/domains/catalog/usePersonalLibrary";
import { useUpdateModule } from "@/domains/catalog/useUpdateModule";
import { cn } from "@/lib/utils";

export interface CreateLibrarySectionProps {
  className?: string;
}

/**
 * Signed-in learner's personal library management section on `/create`,
 * linking personal modules to `/create/modules/$moduleId` and offering
 * "Add to module" (without study launch buttons) on unlinked resources.
 */
export function CreateLibrarySection({ className }: CreateLibrarySectionProps) {
  const libraryHeadingId = useId();
  const modulesHeadingId = useId();
  const [searchQuery, setSearchQuery] = useState("");
  const [pickerResource, setPickerResource] = useState<CatalogResource | null>(null);
  const [pendingModuleId, setPendingModuleId] = useState<string | null>(null);

  const updateModule = useUpdateModule();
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

          {!(hasSearchQuery && modulesStatus === "success" && filteredModules.length === 0) ? (
            <section aria-labelledby={modulesHeadingId} className="flex flex-col gap-3">
              <h3 id={modulesHeadingId} className="font-display text-lg text-foreground">
                My Modules
              </h3>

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
                <PersonalModulesGrid
                  modules={filteredModules}
                  linkTo="/create/modules/$moduleId"
                />
              ) : null}
            </section>
          ) : null}

          <UnlinkedResourcesSection
            headingLevel="h3"
            resources={filteredUnlinkedResources}
            totalUnlinkedCount={unlinkedResources.length}
            isPending={resourcesStatus === "pending"}
            isError={resourcesStatus === "error"}
            error={resourcesError}
            onRetry={() => {
              void refetchResources();
            }}
            modulesStatus={modulesStatus}
            modulesCount={modules.length}
            searchQuery={searchQuery}
            renderActions={(resource) => {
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
