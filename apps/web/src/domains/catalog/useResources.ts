import { useQuery } from "@tanstack/react-query";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import { resourceListSchema, type CatalogResource } from "@/domains/catalog/schemas";
import { request } from "@/lib/http/request";

export interface UseResourcesOptions {
  enabled?: boolean;
}

export function usePersonalResources(options: UseResourcesOptions = {}) {
  return useQuery({
    queryKey: catalogQueryKeys.personalResources,
    staleTime: 60_000,
    enabled: options.enabled ?? true,
    queryFn: ({ signal }): Promise<CatalogResource[]> =>
      request("/v1/resources?visibility=personal", {
        schema: resourceListSchema,
        signal,
      }),
  });
}

export function useGlobalResources(options: UseResourcesOptions = {}) {
  return useQuery({
    queryKey: catalogQueryKeys.globalResources,
    staleTime: 5 * 60_000,
    enabled: options.enabled ?? true,
    queryFn: ({ signal }): Promise<CatalogResource[]> =>
      request("/v1/resources?visibility=global", {
        schema: resourceListSchema,
        signal,
      }),
  });
}
