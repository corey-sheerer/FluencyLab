import { useQuery } from "@tanstack/react-query";

import { request } from "@/lib/http/request";

import { vocabularyResourceSchema, type VocabularyResource } from "@/domains/catalog/schemas";

export function useVocabularyResource(resourceId: string) {
  return useQuery({
    queryKey: ["catalog", "resources", resourceId],
    queryFn: ({ signal }): Promise<VocabularyResource> =>
      request(`/v1/resources/${encodeURIComponent(resourceId)}`, {
        schema: vocabularyResourceSchema,
        signal,
      }),
  });
}
