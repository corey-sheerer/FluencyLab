import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import { moduleSchema, type CatalogModule } from "@/domains/catalog/schemas";
import { request } from "@/lib/http/request";

export interface UseModuleOptions {
  enabled?: boolean;
  isAuthenticated?: boolean;
}

function findCachedModule(
  queryClient: QueryClient,
  moduleId: string,
  isAuthenticated: boolean,
): CatalogModule | undefined {
  if (!moduleId) {
    return undefined;
  }

  const globalModules = queryClient.getQueryData<CatalogModule[]>(
    catalogQueryKeys.globalModules,
  );
  const globalMatch = globalModules?.find((module) => module.id === moduleId);
  if (globalMatch) {
    return globalMatch;
  }

  if (!isAuthenticated) {
    return undefined;
  }

  const personalModules = queryClient.getQueryData<CatalogModule[]>(
    catalogQueryKeys.personalModules,
  );
  return personalModules?.find((module) => module.id === moduleId);
}

/**
 * Resolves a single catalog module, reusing cached global or personal module
 * lists before falling back to a direct detail fetch.
 */
export function useModule(moduleId: string, options: UseModuleOptions = {}) {
  const { enabled = true, isAuthenticated = false } = options;
  const queryClient = useQueryClient();
  const cachedModule = findCachedModule(queryClient, moduleId, isAuthenticated);

  return useQuery({
    queryKey: catalogQueryKeys.moduleDetail(moduleId),
    initialData: cachedModule,
    staleTime: 30_000,
    enabled: enabled && Boolean(moduleId) && !cachedModule,
    queryFn: ({ signal }): Promise<CatalogModule> =>
      request(`/v1/modules/${encodeURIComponent(moduleId)}`, {
        schema: moduleSchema,
        signal,
      }),
  });
}
