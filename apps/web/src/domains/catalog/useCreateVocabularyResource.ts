import { useMutation, useQueryClient } from "@tanstack/react-query";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import {
  vocabularyResourceSchema,
  type CreateVocabularyResourceInput,
  type VocabularyResource,
} from "@/domains/catalog/schemas";
import { request } from "@/lib/http/request";

/**
 * Creates a personal vocabulary resource, primes its detail cache entry, and
 * invalidates the personal resources list.
 */
export function useCreateVocabularyResource() {
  const queryClient = useQueryClient();

  return useMutation({
    retry: false,
    mutationFn: (input: CreateVocabularyResourceInput): Promise<VocabularyResource> =>
      request("/v1/resources", {
        method: "POST",
        body: input,
        retry: false,
        schema: vocabularyResourceSchema,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData(catalogQueryKeys.resourceDetail(created.id), created);
      void queryClient.invalidateQueries({
        queryKey: catalogQueryKeys.personalResources,
      });
    },
  });
}
