import { useQuery } from "@tanstack/react-query";

import { request } from "@/lib/http/request";

import { moduleListSchema, type CatalogModule } from "@/domains/catalog/schemas";

export const catalogQueryKeys = {
  globalModules: ["catalog", "modules", "global"] as const,
  personalModules: ["catalog", "modules", "personal"] as const,
  moduleDetail: (moduleId: string) =>
    ["catalog", "modules", "detail", moduleId] as const,
};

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
