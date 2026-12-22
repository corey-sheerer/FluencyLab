import { useMemo } from "react";

import { compareUpdatedAtDesc } from "@/domains/catalog/moduleResources";
import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";
import { searchModules } from "@/domains/catalog/searchModules";
import { getUnlinkedPersonalResources, searchResources } from "@/domains/catalog/unlinkedResources";
import { usePersonalModules } from "@/domains/catalog/useModules";
import { usePersonalResources } from "@/domains/catalog/useResources";

export type PersonalLibraryQueryStatus = "pending" | "error" | "success";

export interface UsePersonalLibraryResult {
  modules: CatalogModule[];
  filteredModules: CatalogModule[];
  unlinkedResources: CatalogResource[];
  filteredUnlinkedResources: CatalogResource[];
  modulesStatus: PersonalLibraryQueryStatus;
  resourcesStatus: PersonalLibraryQueryStatus;
  modulesError: unknown;
  resourcesError: unknown;
  isLibraryEmpty: boolean;
  hasSearchQuery: boolean;
  trimmedQuery: string;
  showEmptySearchState: boolean;
  refetchModules: () => Promise<unknown>;
  refetchResources: () => Promise<unknown>;
}

/**
 * Coordinates the signed-in learner's personal modules and resources queries,
 * recency sorting, unlinked resource derivation, and search filtering.
 */
export function usePersonalLibrary(searchQuery: string): UsePersonalLibraryResult {
  const modulesQuery = usePersonalModules({ enabled: true });
  const resourcesQuery = usePersonalResources({ enabled: true });

  const modules = useMemo(
    () => [...(modulesQuery.data ?? [])].sort(compareUpdatedAtDesc),
    [modulesQuery.data],
  );
  const resources = useMemo(
    () => [...(resourcesQuery.data ?? [])].sort(compareUpdatedAtDesc),
    [resourcesQuery.data],
  );

  const unlinkedResources = useMemo(() => {
    if (modulesQuery.isSuccess) return getUnlinkedPersonalResources(modules, resources);
    if (modulesQuery.isError) return resources;
    return [];
  }, [modulesQuery.isSuccess, modulesQuery.isError, modules, resources]);

  const filteredModules = useMemo(() => searchModules(modules, searchQuery), [modules, searchQuery]);
  const filteredUnlinkedResources = useMemo(
    () => searchResources(unlinkedResources, searchQuery),
    [unlinkedResources, searchQuery],
  );

  const trimmedQuery = searchQuery.trim();
  const hasSearchQuery = trimmedQuery.length > 0;
  const isLibraryEmpty =
    modulesQuery.isSuccess &&
    resourcesQuery.isSuccess &&
    modules.length === 0 &&
    resources.length === 0;
  const showEmptySearchState =
    !isLibraryEmpty &&
    hasSearchQuery &&
    !modulesQuery.isPending &&
    !resourcesQuery.isPending &&
    !resourcesQuery.isError &&
    filteredModules.length === 0 &&
    filteredUnlinkedResources.length === 0;

  const modulesStatus: PersonalLibraryQueryStatus = modulesQuery.isError
    ? "error"
    : modulesQuery.isSuccess
      ? "success"
      : "pending";
  const resourcesStatus: PersonalLibraryQueryStatus = resourcesQuery.isError
    ? "error"
    : resourcesQuery.isSuccess
      ? "success"
      : "pending";

  return {
    modules,
    filteredModules,
    unlinkedResources,
    filteredUnlinkedResources,
    modulesStatus,
    resourcesStatus,
    modulesError: modulesQuery.error,
    resourcesError: resourcesQuery.error,
    isLibraryEmpty,
    hasSearchQuery,
    trimmedQuery,
    showEmptySearchState,
    refetchModules: modulesQuery.refetch,
    refetchResources: resourcesQuery.refetch,
  };
}
