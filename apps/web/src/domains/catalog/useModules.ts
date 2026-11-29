import { useQuery } from "@tanstack/react-query";

import { request } from "@/lib/http/request";

import { moduleListSchema, type CatalogModule } from "@/domains/catalog/schemas";

export function useGlobalModules() {
  return useQuery({
    queryKey: ["catalog", "modules", "global"],
    queryFn: ({ signal }): Promise<CatalogModule[]> =>
      request("/v1/modules?visibility=global", {
        schema: moduleListSchema,
        signal,
      }),
  });
}
