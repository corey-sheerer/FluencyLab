import { useQuery } from "@tanstack/react-query";

import { request } from "@/lib/http/request";

import { vocabularyResourceSchema, type VocabularyResource } from "@/domains/catalog/schemas";

export interface UseVocabularyResourceOptions {
  enabled?: boolean;
}

export function useVocabularyResource(resourceId: string, options: UseVocabularyResourceOptions = {}) {
  const { enabled = true } = options;

  return useQuery({
    queryKey: ["catalog", "resources", resourceId],
    enabled: enabled && Boolean(resourceId),
    queryFn: ({ signal }): Promise<VocabularyResource> =>
      request(`/v1/resources/${encodeURIComponent(resourceId)}`, {
        schema: vocabularyResourceSchema,
        signal,
      }),
  });
}
