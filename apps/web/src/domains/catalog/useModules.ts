import { useQuery, type QueryClient } from "@tanstack/react-query";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import { compareUpdatedAtDesc } from "@/domains/catalog/moduleResources";
import { moduleListSchema, type CatalogModule } from "@/domains/catalog/schemas";
import { request } from "@/lib/http/request";

/**
 * Synchronizes an updated module into the detail cache, patches any cached
 * personal modules list in-place sorted by recency, and invalidates the list.
 */
export function syncUpdatedModuleInCache(
  queryClient: QueryClient,
  updated: CatalogModule,
): void {
  queryClient.setQueryData(catalogQueryKeys.moduleDetail(updated.id), updated);
  queryClient.setQueryData<CatalogModule[]>(
    catalogQueryKeys.personalModules,
    (existing) => {
      if (!existing) {
        return undefined;
      }
      return existing
        .map((module) => (module.id === updated.id ? updated : module))
        .sort(compareUpdatedAtDesc);
    },
  );
  void queryClient.invalidateQueries({
    queryKey: catalogQueryKeys.personalModules,
  });
}

export interface UsePersonalModulesOptions {
  enabled?: boolean;
}

export function useGlobalModules() {
  return useQuery({
    queryKey: catalogQueryKeys.globalModules,
    queryFn: ({ signal }): Promise<CatalogModule[]> =>
      request("/v1/modules?visibility=global", {
        schema: moduleListSchema,
        signal,
      }),
  });
}

export function usePersonalModules(options: UsePersonalModulesOptions = {}) {
  return useQuery({
    queryKey: catalogQueryKeys.personalModules,
    enabled: options.enabled ?? true,
    queryFn: ({ signal }): Promise<CatalogModule[]> =>
      request("/v1/modules?visibility=personal", {
        schema: moduleListSchema,
        signal,
      }),
  });
}
