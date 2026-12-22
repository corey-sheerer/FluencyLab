import { useMemo } from "react";

import { compareUpdatedAtDesc } from "@/domains/catalog/moduleResources";
import type { CatalogModule, CatalogResource } from "@/domains/catalog/schemas";
import { searchModules } from "@/domains/catalog/searchModules";
import {
  buildUnifiedLibraryItems,
  getUnlinkedPersonalResources,
  searchResources,
  type PersonalLibraryFilter,
  type PersonalLibraryItem,
} from "@/domains/catalog/unlinkedResources";
import { usePersonalModules } from "@/domains/catalog/useModules";
import { usePersonalResources } from "@/domains/catalog/useResources";
import { ApiRequestError } from "@/lib/http/errors";

export type PersonalLibraryQueryStatus = "pending" | "error" | "success";

export interface PersonalLibraryCounts {
  readonly all: number;
  readonly modules: number;
  readonly resources: number;
}

export interface UsePersonalLibraryResult {
  modules: CatalogModule[];
  unlinkedResources: CatalogResource[];
  visibleItems: PersonalLibraryItem[];
  counts: PersonalLibraryCounts;
  modulesStatus: PersonalLibraryQueryStatus;
  resourcesStatus: PersonalLibraryQueryStatus;
  modulesError: unknown;
  resourcesError: unknown;
  isLibraryEmpty: boolean;
  isLoading: boolean;
  hasSearchQuery: boolean;
  trimmedQuery: string;
  showEmptySearchState: boolean;
  showEmptyFilterState: boolean;
  refetchModules: () => Promise<unknown>;
  refetchResources: () => Promise<unknown>;
}

/**
 * Extracts a user-facing detail message from an API error or returns the fallback.
 */
export function getLibraryErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiRequestError) {
    return error.detail;
  }
  return fallback;
}

/**
 * Coordinates the signed-in learner's personal modules and resources queries,
 * recency sorting, unlinked resource derivation, type filtering, and search.
 */
export function usePersonalLibrary(
  searchQuery: string,
  filter: PersonalLibraryFilter = "all",
): UsePersonalLibraryResult {
  const modulesQuery = usePersonalModules({ enabled: true });
  const resourcesQuery = usePersonalResources({ enabled: true });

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

  const visibleItems = useMemo(
    () => buildUnifiedLibraryItems(filteredModules, filteredUnlinkedResources, filter),
    [filteredModules, filteredUnlinkedResources, filter],
  );

  const counts = useMemo<PersonalLibraryCounts>(
    () => ({
      all: modules.length + unlinkedResources.length,
      modules: modules.length,
      resources: unlinkedResources.length,
    }),
    [modules.length, unlinkedResources.length],
  );

  const trimmedQuery = searchQuery.trim();
  const hasSearchQuery = trimmedQuery.length > 0;
  const isLibraryEmpty =
    modulesStatus === "success" &&
    resourcesStatus === "success" &&
    modules.length === 0 &&
    resources.length === 0;
  const isLoading =
    modulesStatus === "pending" || (resourcesStatus === "pending" && modules.length === 0);

  const isPendingForFilter =
    filter === "modules"
      ? modulesStatus === "pending"
      : filter === "resources"
        ? resourcesStatus === "pending"
        : modulesStatus === "pending" || resourcesStatus === "pending";

  const hasErrorForFilter =
    filter === "modules"
      ? modulesStatus === "error"
      : filter === "resources"
        ? resourcesStatus === "error"
        : modulesStatus === "error" || resourcesStatus === "error";

  const showEmptySearchState =
    !isLibraryEmpty &&
    hasSearchQuery &&
    !isLoading &&
    !isPendingForFilter &&
    !hasErrorForFilter &&
    visibleItems.length === 0;

  const showEmptyFilterState =
    !isLibraryEmpty &&
    !hasSearchQuery &&
    !isLoading &&
    !isPendingForFilter &&
    !hasErrorForFilter &&
    visibleItems.length === 0;

  return {
    modules,
    unlinkedResources,
    visibleItems,
    counts,
    modulesStatus,
    resourcesStatus,
    modulesError: modulesQuery.error,
    resourcesError: resourcesQuery.error,
    isLibraryEmpty,
    isLoading,
    hasSearchQuery,
    trimmedQuery,
    showEmptySearchState,
    showEmptyFilterState,
    refetchModules: modulesQuery.refetch,
    refetchResources: resourcesQuery.refetch,
  };
}
