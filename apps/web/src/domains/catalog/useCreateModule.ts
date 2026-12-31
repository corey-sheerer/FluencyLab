import { useMutation, useQueryClient } from "@tanstack/react-query";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import {
  moduleSchema,
  type CatalogModule,
  type CreateModuleInput,
} from "@/domains/catalog/schemas";
import { request } from "@/lib/http/request";

/**
 * Creates a personal module, primes its detail cache entry, and refreshes the
 * personal modules list.
 */
export function useCreateModule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateModuleInput): Promise<CatalogModule> =>
      request("/v1/modules", {
        method: "POST",
        body: input,
        schema: moduleSchema,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData(catalogQueryKeys.moduleDetail(created.id), created);
      void queryClient.invalidateQueries({
        queryKey: catalogQueryKeys.personalModules,
      });
    },
  });
}
