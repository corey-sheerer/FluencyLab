import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import {
  mergeResourceRefs,
  moveResourceRef,
  reinsertResourceRef,
  removeResourceRef,
} from "@/domains/catalog/moduleResources";
import {
  moduleSchema,
  type CatalogModule,
  type ResourceRef,
  type UpdateModuleInput,
} from "@/domains/catalog/schemas";
import { syncUpdatedModuleInCache } from "@/domains/catalog/useModules";
import { request } from "@/lib/http/request";

interface UpdateModuleResourcesVariables {
  moduleId: string;
  nextResources: ResourceRef[];
}

interface UpdateModuleResourcesContext {
  detailKey: ReturnType<typeof catalogQueryKeys.moduleDetail>;
  previousModule: CatalogModule | undefined;
}

export interface DetachResourceResult {
  removed: ResourceRef | null;
  removedIndex: number;
}

function haveSameResourceOrder(a: readonly ResourceRef[], b: readonly ResourceRef[]): boolean {
  return a.length === b.length && a.every((ref, index) => ref.id === b[index]?.id);
}

/**
 * Optimistically mutates a personal module's ordered `resources` list via
 * `PATCH /v1/modules/{module_id}` with rollback on error and non-stale undo.
 */
export function useModuleResourceMutations(moduleId: string) {
  const queryClient = useQueryClient();
  const inFlightRef = useRef(false);

  const mutation = useMutation<
    CatalogModule,
    Error,
    UpdateModuleResourcesVariables,
    UpdateModuleResourcesContext
  >({
    retry: false,
    mutationFn: ({ moduleId: targetId, nextResources }) => {
      const payload: UpdateModuleInput = {
        resource_ids: nextResources.map((ref) => ref.id),
      };
      return request(`/v1/modules/${encodeURIComponent(targetId)}`, {
        method: "PATCH",
        body: payload,
        retry: false,
        schema: moduleSchema,
      });
    },
    onMutate: async ({ moduleId: targetId, nextResources }) => {
      const detailKey = catalogQueryKeys.moduleDetail(targetId);
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previousModule = queryClient.getQueryData<CatalogModule>(detailKey);

      if (previousModule) {
        queryClient.setQueryData<CatalogModule>(detailKey, {
          ...previousModule,
          resources: nextResources,
        });
      }

      return { detailKey, previousModule };
    },
    onError: (_error, _variables, context) => {
      if (
        context &&
        context.previousModule !== undefined &&
        queryClient.getQueryData(context.detailKey) !== undefined
      ) {
        queryClient.setQueryData(context.detailKey, context.previousModule);
      }
    },
    onSuccess: (updated) => {
      if (queryClient.getQueryData(catalogQueryKeys.moduleDetail(updated.id)) !== undefined) {
        syncUpdatedModuleInCache(queryClient, updated);
      }
    },
  });

  const { mutateAsync } = mutation;

  const runMutation = useCallback(
    async (
      targetModuleId: string,
      nextResources: ResourceRef[],
    ): Promise<CatalogModule | undefined> => {
      if (inFlightRef.current) {
        return undefined;
      }
      inFlightRef.current = true;
      try {
        return await mutateAsync({ moduleId: targetModuleId, nextResources });
      } finally {
        inFlightRef.current = false;
      }
    },
    [mutateAsync],
  );

  const getLatestModule = useCallback((): CatalogModule | undefined => {
    if (!moduleId) {
      return undefined;
    }
    return queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId));
  }, [moduleId, queryClient]);

  const reorder = useCallback(
    async (index: number, direction: "up" | "down"): Promise<CatalogModule | undefined> => {
      if (inFlightRef.current) {
        return undefined;
      }
      const current = getLatestModule();
      if (!current) {
        return undefined;
      }
      const nextResources = moveResourceRef(current.resources, index, direction);
      if (haveSameResourceOrder(current.resources, nextResources)) {
        return current;
      }
      return runMutation(current.id, nextResources);
    },
    [getLatestModule, runMutation],
  );

  const attach = useCallback(
    async (additions: readonly ResourceRef[]): Promise<CatalogModule | undefined> => {
      if (inFlightRef.current) {
        return undefined;
      }
      const current = getLatestModule();
      if (!current || additions.length === 0) {
        return current;
      }
      const nextResources = mergeResourceRefs(current.resources, additions);
      if (haveSameResourceOrder(current.resources, nextResources)) {
        return current;
      }
      return runMutation(current.id, nextResources);
    },
    [getLatestModule, runMutation],
  );

  const detach = useCallback(
    async (resourceId: string): Promise<DetachResourceResult> => {
      if (inFlightRef.current) {
        return { removed: null, removedIndex: -1 };
      }
      const current = getLatestModule();
      if (!current) {
        return { removed: null, removedIndex: -1 };
      }
      const { next, removed, removedIndex } = removeResourceRef(current.resources, resourceId);
      if (!removed) {
        return { removed: null, removedIndex: -1 };
      }
      await runMutation(current.id, next);
      return { removed, removedIndex };
    },
    [getLatestModule, runMutation],
  );

  const undoDetach = useCallback(
    async (ref: ResourceRef, originalIndex: number): Promise<CatalogModule | undefined> => {
      if (inFlightRef.current) {
        return undefined;
      }
      const current = getLatestModule();
      if (!current) {
        return undefined;
      }
      const nextResources = reinsertResourceRef(current.resources, ref, originalIndex);
      if (haveSameResourceOrder(current.resources, nextResources)) {
        return current;
      }
      return runMutation(current.id, nextResources);
    },
    [getLatestModule, runMutation],
  );

  return {
    reorder,
    attach,
    detach,
    undoDetach,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
