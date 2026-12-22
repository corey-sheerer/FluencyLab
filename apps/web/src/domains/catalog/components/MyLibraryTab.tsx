import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppIcon } from "@/components/ui/AppIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolvePermissiveIcon } from "@/components/ui/icon-allowlist";
import { Input } from "@/components/ui/input";
import { ModuleLoadState } from "@/domains/catalog/components/ModuleLoadState";
import { ModulePickerSheet } from "@/domains/catalog/components/ModulePickerSheet";
import { UnlinkedResourcesSection } from "@/domains/catalog/components/UnlinkedResourcesSection";
import { compareUpdatedAtDesc } from "@/domains/catalog/moduleResources";
import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";
import { searchModules } from "@/domains/catalog/searchModules";
import { getUnlinkedPersonalResources, searchResources } from "@/domains/catalog/unlinkedResources";
import { usePersonalModules } from "@/domains/catalog/useModules";
import { usePersonalResources } from "@/domains/catalog/useResources";
import { useUpdateModule } from "@/domains/catalog/useUpdateModule";
import { cn } from "@/lib/utils";

export interface MyLibraryTabProps {
  className?: string;
}

/**
 * Signed-in learner's personal library view showing personal modules, unlinked
 * personal resources, search filtering, and quick module attachment.
 */
export function MyLibraryTab({ className }: MyLibraryTabProps) {
  const modulesQuery = usePersonalModules({ enabled: true });
  const resourcesQuery = usePersonalResources({ enabled: true });
  const updateModule = useUpdateModule();

  const [searchQuery, setSearchQuery] = useState("");
  const [pickerResource, setPickerResource] = useState<CatalogResource | null>(null);
  const [pendingModuleId, setPendingModuleId] = useState<string | null>(null);

  const personalModules = useMemo(() => [...(modulesQuery.data ?? [])].sort(compareUpdatedAtDesc), [modulesQuery.data]);
  const personalResources = useMemo(() => [...(resourcesQuery.data ?? [])].sort(compareUpdatedAtDesc), [resourcesQuery.data]);

  const unlinkedResources = useMemo(() => {
    if (modulesQuery.isSuccess) return getUnlinkedPersonalResources(personalModules, personalResources);
    if (modulesQuery.isError) return personalResources;
    return [];
  }, [modulesQuery.isSuccess, modulesQuery.isError, personalModules, personalResources]);

  const filteredModules = useMemo(() => searchModules(personalModules, searchQuery), [personalModules, searchQuery]);
  const filteredUnlinkedResources = useMemo(() => searchResources(unlinkedResources, searchQuery), [unlinkedResources, searchQuery]);

  const trimmedQuery = searchQuery.trim();
  const hasSearchQuery = trimmedQuery.length > 0;
  const isLibraryEmpty =
    modulesQuery.isSuccess && resourcesQuery.isSuccess && personalModules.length === 0 && personalResources.length === 0;
  const showEmptySearchState =
    !isLibraryEmpty &&
    hasSearchQuery &&
    !modulesQuery.isPending &&
    !resourcesQuery.isPending &&
    !resourcesQuery.isError &&
    filteredModules.length === 0 &&
    filteredUnlinkedResources.length === 0;

  const modulesStatus: "pending" | "error" | "success" = modulesQuery.isError
    ? "error"
    : modulesQuery.isSuccess
      ? "success"
      : "pending";

  async function handleSelectModule(targetModule: CatalogModule) {
    if (!pickerResource || pendingModuleId) return;
    setPendingModuleId(targetModule.id);
    try {
      await updateModule.mutateAsync({
        moduleId: targetModule.id,
        input: { resource_ids: [...targetModule.resources.map((ref) => ref.id), pickerResource.id] },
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
    <div className={cn("flex flex-col gap-6", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <AppIcon
            icon="lucide:search"
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            aria-label="Search my library"
            placeholder="Search my library"
            autoComplete="off"
            className="min-h-11 pr-11 pl-9 text-base [&::-webkit-search-cancel-button]:appearance-none"
          />
          {searchQuery.length > 0 ? (
            <button
              type="button"
              aria-label="Clear library search"
              onClick={() => setSearchQuery("")}
              className="absolute top-1/2 right-0 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <AppIcon icon="lucide:x" size={16} />
            </button>
          ) : null}
        </div>

        <Button asChild className="min-h-11 min-w-11 shrink-0 gap-1.5 px-4">
          <Link to="/create/module">
            <AppIcon icon="lucide:plus" size={16} />
            New module
          </Link>
        </Button>
      </div>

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
          {!(hasSearchQuery && modulesQuery.isSuccess && filteredModules.length === 0) ? (
            <section aria-labelledby="my-modules-heading" className="flex flex-col gap-3">
              <h2 id="my-modules-heading" className="font-display text-xl text-foreground">
                My Modules
              </h2>

              <ModuleLoadState query={modulesQuery} columns={1} />

              {modulesQuery.isSuccess && personalModules.length === 0 ? (
                <p className="text-sm text-muted-foreground">No personal modules yet.</p>
              ) : null}

              {modulesQuery.isSuccess && filteredModules.length > 0 ? (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredModules.map((module) => {
                    const count = module.resources.length;
                    return (
                      <li key={module.id}>
                        <Link
                          to="/modules/$moduleId"
                          params={{ moduleId: module.id }}
                          className="flex h-full min-h-11 flex-col gap-2.5 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <div className="flex items-start gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                              <AppIcon icon={resolvePermissiveIcon(module.visual_icon)} size={24} />
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="line-clamp-2 text-sm font-medium text-foreground">{module.title}</span>
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant="outline" className="gap-1" aria-label="Personal, only visible to you">
                                  <AppIcon icon="lucide:lock" size={12} />
                                  Personal
                                </Badge>
                                {module.cefr_level ? <Badge>{module.cefr_level}</Badge> : null}
                                <Badge variant="secondary">{count === 1 ? "1 resource" : `${count} resources`}</Badge>
                              </div>
                            </div>
                          </div>
                          <p className="line-clamp-2 text-xs text-muted-foreground">{module.description}</p>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          ) : null}

          <UnlinkedResourcesSection
            resources={filteredUnlinkedResources}
            totalUnlinkedCount={unlinkedResources.length}
            isPending={resourcesQuery.isPending}
            isError={resourcesQuery.isError}
            error={resourcesQuery.error}
            onRetry={() => {
              void resourcesQuery.refetch();
            }}
            modulesStatus={modulesStatus}
            modulesCount={personalModules.length}
            searchQuery={searchQuery}
            onAddToModule={(resource) => setPickerResource(resource)}
          />

          {showEmptySearchState ? (
            <div className="flex flex-col items-start gap-3 rounded-xl bg-card px-4 py-4 ring-1 ring-foreground/10">
              <p className="text-sm text-muted-foreground">No items match &ldquo;{trimmedQuery}&rdquo;</p>
              <Button type="button" variant="outline" className="min-h-11 min-w-11 px-4" onClick={() => setSearchQuery("")}>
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
        modules={personalModules}
        pendingModuleId={pendingModuleId}
        onSelectModule={handleSelectModule}
      />
    </div>
  );
}
