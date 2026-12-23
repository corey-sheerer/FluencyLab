import { useQuery } from "@tanstack/react-query";

import { request } from "@/lib/http/request";

import { vocabularyResourceSchema, type VocabularyResource } from "@/domains/catalog/schemas";
import { catalogQueryKeys } from "@/domains/catalog/useModules";

export interface UseVocabularyResourceOptions {
  enabled?: boolean;
}

export function useVocabularyResource(resourceId: string, options: UseVocabularyResourceOptions = {}) {
  const { enabled = true } = options;

  return useQuery({
    queryKey: catalogQueryKeys.resourceDetail(resourceId),
    staleTime: 30_000,
    enabled: enabled && Boolean(resourceId),
    queryFn: ({ signal }): Promise<VocabularyResource> =>
      request(`/v1/resources/${encodeURIComponent(resourceId)}`, {
        schema: vocabularyResourceSchema,
        signal,
      }),
  });
}
