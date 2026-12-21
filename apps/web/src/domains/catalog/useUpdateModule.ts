import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  moduleSchema,
  type CatalogModule,
  type UpdateModuleInput,
} from "@/domains/catalog/schemas";
import { catalogQueryKeys } from "@/domains/catalog/useModules";
import { request } from "@/lib/http/request";

export interface UpdateModuleVariables {
  moduleId: string;
  input: UpdateModuleInput;
}

/**
 * Partially updates a personal module, updates its detail cache entry, and
 * refreshes the personal modules list.
 */
export function useUpdateModule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ moduleId, input }: UpdateModuleVariables): Promise<CatalogModule> =>
      request(`/v1/modules/${encodeURIComponent(moduleId)}`, {
        method: "PATCH",
        body: input,
        schema: moduleSchema,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(catalogQueryKeys.moduleDetail(updated.id), updated);
      void queryClient.invalidateQueries({
        queryKey: catalogQueryKeys.personalModules,
      });
    },
  });
}
