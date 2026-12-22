import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  moduleSchema,
  type CatalogModule,
  type UpdateModuleInput,
} from "@/domains/catalog/schemas";
import { syncUpdatedModuleInCache } from "@/domains/catalog/useModules";
import { request } from "@/lib/http/request";

export interface UpdateModuleVariables {
  moduleId: string;
  input: UpdateModuleInput;
}

/**
 * Partially updates a personal module, updates its detail cache entry, patches
 * the personal modules cache in-place, and triggers background invalidation.
 */
export function useUpdateModule() {
  const queryClient = useQueryClient();

  return useMutation({
    retry: false,
    mutationFn: ({ moduleId, input }: UpdateModuleVariables): Promise<CatalogModule> =>
      request(`/v1/modules/${encodeURIComponent(moduleId)}`, {
        method: "PATCH",
        body: input,
        retry: false,
        schema: moduleSchema,
      }),
    onSuccess: (updated) => {
      syncUpdatedModuleInCache(queryClient, updated);
    },
  });
}
