import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import { updateModuleRequestSchema, type CatalogModule, type CatalogResource, type ResourceRef } from "@/domains/catalog/schemas";
import { useCreateModule } from "@/domains/catalog/useCreateModule";
import { useModule } from "@/domains/catalog/useModule";
import { useModuleResourceMutations } from "@/domains/catalog/useModuleResourceMutations";
import { usePersonalModules } from "@/domains/catalog/useModules";
import { useGlobalResources, usePersonalResources } from "@/domains/catalog/useResources";
import { useUpdateModule } from "@/domains/catalog/useUpdateModule";
import { ApiRequestError } from "@/lib/http/errors";
import { server } from "@/test/setup";

function makeModule(overrides: Partial<CatalogModule> = {}): CatalogModule {
  return {
    schema_version: "1.0",
    id: "MOD-0000000000000001",
    slug: "everyday-spanish",
    language: "es",
    visibility: "personal",
    owner_user_id: "uid-alice",
    curation_status: "private",
    cefr_level: "A2",
    title: "Everyday Spanish",
    description: "Core phrases for daily conversation.",
    visual_icon: "lucide:book-open",
    resources: [],
    updated_at: "2026-12-21T12:00:00Z",
    ...overrides,
  };
}

function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
    },
  });
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

describe("catalog module hooks", () => {
  it("fetches personal modules when enabled and skips network requests when disabled", async () => {
    const personalModule = makeModule({ id: "MOD-00000000000000A1", title: "My Travel Deck" });
    let requestCount = 0;

    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        const url = new URL(req.url);
        if (url.searchParams.get("visibility") === "personal") {
          requestCount += 1;
          return HttpResponse.json([personalModule]);
        }
        return HttpResponse.json([]);
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = createWrapper(queryClient);

    const disabledHook = renderHook(() => usePersonalModules({ enabled: false }), { wrapper });
    expect(disabledHook.result.current.fetchStatus).toBe("idle");
    expect(requestCount).toBe(0);

    const enabledHook = renderHook(() => usePersonalModules(), { wrapper });
    await waitFor(() => {
      expect(enabledHook.result.current.isSuccess).toBe(true);
    });

    expect(requestCount).toBe(1);
    expect(enabledHook.result.current.data).toEqual([personalModule]);
  });

  it("gates useModule on enabled=false and reuses cached global or personal module lists without extra GETs", async () => {
    const globalMod = makeModule({
      id: "MOD-00000000000000G1",
      visibility: "global",
      owner_user_id: null,
      curation_status: "approved",
      title: "Global Greetings",
    });
    const personalMod = makeModule({
      id: "MOD-00000000000000P1",
      visibility: "personal",
      title: "Personal Verbs",
    });

    const detailSpy = vi.fn();
    server.use(
      http.get("http://localhost:8000/v1/modules/:moduleId", ({ params }) => {
        detailSpy(params.moduleId);
        return HttpResponse.json(
          makeModule({ id: String(params.moduleId), title: "Fetched From Detail" }),
        );
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = createWrapper(queryClient);

    // 1. Auth-initializing gate: enabled=false fires zero requests
    const gated = renderHook(
      () => useModule("MOD-00000000000000P1", { enabled: false, isAuthenticated: false }),
      { wrapper },
    );
    expect(gated.result.current.fetchStatus).toBe("idle");
    expect(detailSpy).not.toHaveBeenCalled();

    // 2. Cache hit from globalModules fires zero detail requests
    queryClient.setQueryData(catalogQueryKeys.globalModules, [globalMod]);
    const globalHit = renderHook(() => useModule(globalMod.id, { isAuthenticated: false }), {
      wrapper,
    });
    expect(globalHit.result.current.data).toEqual(globalMod);
    expect(globalHit.result.current.isPending).toBe(false);
    expect(detailSpy).not.toHaveBeenCalled();

    // 3. Personal cache is ignored when isAuthenticated=false (falls back to GET /v1/modules/:id)
    queryClient.setQueryData(catalogQueryKeys.personalModules, [personalMod]);
    const unauthPersonal = renderHook(
      () => useModule(personalMod.id, { isAuthenticated: false }),
      { wrapper },
    );
    await waitFor(() => {
      expect(unauthPersonal.result.current.isSuccess).toBe(true);
    });
    expect(detailSpy).toHaveBeenCalledTimes(1);
    expect(detailSpy).toHaveBeenCalledWith(personalMod.id);
    expect(unauthPersonal.result.current.data?.title).toBe("Fetched From Detail");

    // 4. Cache hit from personalModules when isAuthenticated=true fires zero detail requests
    detailSpy.mockClear();
    const freshClient = createTestQueryClient();
    freshClient.setQueryData(catalogQueryKeys.personalModules, [personalMod]);
    const authPersonal = renderHook(
      () => useModule(personalMod.id, { isAuthenticated: true }),
      { wrapper: createWrapper(freshClient) },
    );
    expect(authPersonal.result.current.data).toEqual(personalMod);
    expect(authPersonal.result.current.isPending).toBe(false);
    expect(detailSpy).not.toHaveBeenCalled();
  });

  it("fetches GET /v1/modules/:id on a cold deep link", async () => {
    const deepLinked = makeModule({
      id: "MOD-00000000000000D1",
      title: "Deep Linked Module",
    });
    let calls = 0;

    server.use(
      http.get("http://localhost:8000/v1/modules/:moduleId", ({ params }) => {
        calls += 1;
        expect(params.moduleId).toBe(deepLinked.id);
        return HttpResponse.json(deepLinked);
      }),
    );

    const queryClient = createTestQueryClient();
    const { result } = renderHook(
      () => useModule(deepLinked.id, { enabled: true, isAuthenticated: true }),
      { wrapper: createWrapper(queryClient) },
    );

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(calls).toBe(1);
    expect(result.current.data).toEqual(deepLinked);
  });

  it("creates a module, primes detail cache, invalidates personal modules, and never auto-retries on 500 or 422", async () => {
    const created = makeModule({
      id: "MOD-00000000000000C1",
      title: "Cafe Ordering",
      description: "Coffee shop phrases",
      cefr_level: "A1",
      visual_icon: "lucide:coffee",
    });

    let postCalls = 0;
    let capturedBody: unknown = null;

    server.use(
      http.post("http://localhost:8000/v1/modules", async ({ request: req }) => {
        postCalls += 1;
        capturedBody = await req.json();
        return HttpResponse.json(created, { status: 201 });
      }),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([created])),
    );

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.personalModules, []);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createWrapper(queryClient);

    const { result } = renderHook(() => useCreateModule(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        title: "Cafe Ordering",
        description: "Coffee shop phrases",
        language: "es",
        cefr_level: "A1",
        visual_icon: "lucide:coffee",
      });
    });

    expect(postCalls).toBe(1);
    expect(capturedBody).toEqual({
      title: "Cafe Ordering",
      description: "Coffee shop phrases",
      language: "es",
      cefr_level: "A1",
      visual_icon: "lucide:coffee",
    });
    expect(queryClient.getQueryData(catalogQueryKeys.moduleDetail(created.id))).toEqual(created);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: catalogQueryKeys.personalModules,
    });

    // Verify zero auto-retries on 500 and 422
    for (const status of [500, 422] as const) {
      let errorAttempts = 0;
      server.use(
        http.post("http://localhost:8000/v1/modules", () => {
          errorAttempts += 1;
          return HttpResponse.json(
            {
              title: status === 422 ? "Validation failed" : "Server error",
              status,
              detail: "Request failed",
              error_code: status === 422 ? "validation_error" : "internal_error",
            },
            { status },
          );
        }),
      );

      let caught: unknown = null;
      await act(async () => {
        try {
          await result.current.mutateAsync({
            title: "Will Fail",
            description: "Should not retry",
            language: "es",
            visual_icon: "lucide:book-open",
          });
        } catch (error) {
          caught = error;
        }
      });

      expect(errorAttempts).toBe(1);
      expect(caught).toBeInstanceOf(ApiRequestError);
      if (caught instanceof ApiRequestError) {
        expect(caught.status).toBe(status);
      }
    }
  });

  it("updates a module with explicit null cefr_level, refreshes detail cache, invalidates personal list, and updates useModule immediately", async () => {
    const original = makeModule({
      id: "MOD-00000000000000U1",
      title: "Original Title",
      cefr_level: "B1",
    });
    const updated = makeModule({
      id: "MOD-00000000000000U1",
      title: "Updated Title",
      cefr_level: null,
      updated_at: "2026-12-21T13:00:00Z",
    });

    let capturedPatchBody: unknown = null;
    let personalListVersion = 0;

    server.use(
      http.patch("http://localhost:8000/v1/modules/:moduleId", async ({ params, request: req }) => {
        expect(params.moduleId).toBe(original.id);
        capturedPatchBody = await req.json();
        return HttpResponse.json(updated);
      }),
      http.get("http://localhost:8000/v1/modules", () => {
        personalListVersion += 1;
        return HttpResponse.json([updated]);
      }),
    );

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.personalModules, [original]);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createWrapper(queryClient);

    const moduleHook = renderHook(
      () => useModule(original.id, { isAuthenticated: true }),
      { wrapper },
    );
    expect(moduleHook.result.current.data).toEqual(original);

    const updateHook = renderHook(() => useUpdateModule(), { wrapper });
    await act(async () => {
      await updateHook.result.current.mutateAsync({
        moduleId: original.id,
        input: {
          title: "Updated Title",
          cefr_level: null,
        },
      });
    });

    expect(capturedPatchBody).toEqual({
      title: "Updated Title",
      cefr_level: null,
    });
    expect(queryClient.getQueryData(catalogQueryKeys.moduleDetail(original.id))).toEqual(updated);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: catalogQueryKeys.personalModules,
    });

    await waitFor(() => {
      expect(moduleHook.result.current.data).toEqual(updated);
    });
    expect(moduleHook.result.current.data?.cefr_level).toBeNull();
    expect(personalListVersion).toBeGreaterThanOrEqual(0);
  });

  it("patches and re-sorts personalModules cache in-place on useUpdateModule and never auto-retries PATCH on 422 or 500", async () => {
    const olderTarget = makeModule({
      id: "MOD-00000000000000U2",
      title: "Older Target",
      updated_at: "2026-12-20T10:00:00Z",
    });
    const newerSibling = makeModule({
      id: "MOD-00000000000000U3",
      title: "Newer Sibling",
      updated_at: "2026-12-21T10:00:00Z",
    });
    const updatedTarget = makeModule({
      id: olderTarget.id,
      title: "Renamed Target",
      updated_at: "2026-12-22T10:00:00Z",
    });

    server.use(
      http.patch("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(updatedTarget),
      ),
    );

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.personalModules, [newerSibling, olderTarget]);
    const wrapper = createWrapper(queryClient);

    const { result } = renderHook(() => useUpdateModule(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        moduleId: olderTarget.id,
        input: { title: "Renamed Target" },
      });
    });

    expect(queryClient.getQueryData(catalogQueryKeys.personalModules)).toEqual([
      updatedTarget,
      newerSibling,
    ]);

    for (const status of [422, 500] as const) {
      let attempts = 0;
      server.use(
        http.patch("http://localhost:8000/v1/modules/:moduleId", () => {
          attempts += 1;
          return HttpResponse.json(
            {
              title: status === 422 ? "Validation failed" : "Server error",
              status,
              detail: "PATCH failed",
              error_code: status === 422 ? "validation_error" : "internal_error",
            },
            { status },
          );
        }),
      );

      let caught: unknown = null;
      await act(async () => {
        try {
          await result.current.mutateAsync({
            moduleId: olderTarget.id,
            input: { title: "Should Fail" },
          });
        } catch (error) {
          caught = error;
        }
      });

      expect(attempts).toBe(1);
      expect(caught).toBeInstanceOf(ApiRequestError);
      if (caught instanceof ApiRequestError) {
        expect(caught.status).toBe(status);
      }
    }
  });

  it("fetches personal and global resources when enabled, skips requests when disabled, and accepts any canonical ResourceType body", async () => {
    const personalVocab = {
      schema_version: "1.0" as const,
      id: "VOCAB-0000000000000001",
      language: "es-419",
      resource_type: "vocabulary" as const,
      visibility: "personal" as const,
      owner_user_id: "uid-alice",
      curation_status: "private" as const,
      cefr_level: "A2" as const,
      title: "Personal Food Vocab",
      visual_icon: "lucide:library",
      body: { items: [] },
      updated_at: "2026-12-22T12:00:00Z",
    };
    const globalSong = {
      schema_version: "1.0" as const,
      id: "SONG-0000000000000002",
      language: "es-419",
      resource_type: "song" as const,
      visibility: "global" as const,
      owner_user_id: null,
      curation_status: "approved" as const,
      cefr_level: "B1" as const,
      title: "Cancion de Prueba",
      visual_icon: "lucide:music",
      body: { lyrics: ["Hola mundo"], tempo_bpm: 96 },
      updated_at: "2026-12-22T11:00:00Z",
    };

    const expectedPersonal: CatalogResource = {
      schema_version: "1.0",
      id: personalVocab.id,
      language: personalVocab.language,
      resource_type: "vocabulary",
      visibility: "personal",
      owner_user_id: "uid-alice",
      curation_status: "private",
      cefr_level: "A2",
      title: personalVocab.title,
      visual_icon: "lucide:library",
      updated_at: personalVocab.updated_at,
    };
    const expectedGlobal: CatalogResource = {
      schema_version: "1.0",
      id: globalSong.id,
      language: globalSong.language,
      resource_type: "song",
      visibility: "global",
      owner_user_id: null,
      curation_status: "approved",
      cefr_level: "B1",
      title: globalSong.title,
      visual_icon: "lucide:music",
      updated_at: globalSong.updated_at,
    };

    let personalCalls = 0;
    let globalCalls = 0;

    server.use(
      http.get("http://localhost:8000/v1/resources", ({ request: req }) => {
        const visibility = new URL(req.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalCalls += 1;
          return HttpResponse.json([personalVocab]);
        }
        if (visibility === "global") {
          globalCalls += 1;
          return HttpResponse.json([globalSong]);
        }
        return HttpResponse.json([]);
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = createWrapper(queryClient);

    const disabledPersonal = renderHook(() => usePersonalResources({ enabled: false }), { wrapper });
    const disabledGlobal = renderHook(() => useGlobalResources({ enabled: false }), { wrapper });
    expect(disabledPersonal.result.current.fetchStatus).toBe("idle");
    expect(disabledGlobal.result.current.fetchStatus).toBe("idle");
    expect(personalCalls).toBe(0);
    expect(globalCalls).toBe(0);

    const personalHook = renderHook(() => usePersonalResources(), { wrapper });
    const globalHook = renderHook(() => useGlobalResources(), { wrapper });

    await waitFor(() => {
      expect(personalHook.result.current.isSuccess).toBe(true);
      expect(globalHook.result.current.isSuccess).toBe(true);
    });

    expect(personalCalls).toBe(1);
    expect(globalCalls).toBe(1);
    expect(personalHook.result.current.data).toEqual([expectedPersonal]);
    expect(globalHook.result.current.data).toEqual([expectedGlobal]);
  });

  it("performs optimistic updates, error rollback, and non-stale undoDetach in useModuleResourceMutations", async () => {
    const refA: ResourceRef = {
      id: "VOCAB-0000000000000001",
      resource_type: "vocabulary",
      title: "Alpha",
    };
    const refB: ResourceRef = {
      id: "VOCAB-0000000000000002",
      resource_type: "vocabulary",
      title: "Beta",
    };
    const refC: ResourceRef = {
      id: "SONG-0000000000000003",
      resource_type: "song",
      title: "Gamma",
    };
    const refD: ResourceRef = {
      id: "STORY-0000000000000004",
      resource_type: "story",
      title: "Delta",
    };

    const moduleId = "MOD-00000000000000R1";
    const initialModule = makeModule({
      id: moduleId,
      resources: [refA, refB, refC],
      updated_at: "2026-12-21T10:00:00Z",
    });

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.moduleDetail(moduleId), initialModule);
    queryClient.setQueryData(catalogQueryKeys.personalModules, [initialModule]);
    const wrapper = createWrapper(queryClient);

    // 1. Optimistic reorder while PATCH is in flight, then synced on resolve
    let resolvePendingPatch: () => void = () => {};
    const pendingPatchGate = new Promise<void>((resolve) => {
      resolvePendingPatch = resolve;
    });
    const patchPayloads: unknown[] = [];

    server.use(
      http.patch("http://localhost:8000/v1/modules/:id", async ({ request: req }) => {
        const body = updateModuleRequestSchema.parse(await req.json());
        const resourceIds = body.resource_ids ?? [];
        patchPayloads.push(body);
        await pendingPatchGate;
        const byId = new Map([refA, refB, refC, refD].map((r) => [r.id, r]));
        return HttpResponse.json(
          makeModule({
            id: moduleId,
            resources: resourceIds
              .map((id) => byId.get(id))
              .filter((r): r is ResourceRef => r !== undefined),
            updated_at: "2026-12-22T11:00:00Z",
          }),
        );
      }),
    );

    const { result } = renderHook(() => useModuleResourceMutations(moduleId), { wrapper });

    let reorderPromise: Promise<unknown> | null = null;
    act(() => {
      reorderPromise = result.current.reorder(0, "down");
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
      expect(
        queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
      ).toEqual([refB, refA, refC]);
    });

    resolvePendingPatch();
    await act(async () => {
      await reorderPromise;
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
    });
    expect(patchPayloads).toEqual([{ resource_ids: [refB.id, refA.id, refC.id] }]);
    expect(
      queryClient.getQueryData<CatalogModule[]>(catalogQueryKeys.personalModules)?.[0]?.resources,
    ).toEqual([refB, refA, refC]);

    // 2. Error rollback on 500 (restores snapshot and does not retry)
    let failedAttempts = 0;
    server.use(
      http.patch("http://localhost:8000/v1/modules/:id", () => {
        failedAttempts += 1;
        return HttpResponse.json(
          {
            title: "Server error",
            status: 500,
            detail: "Write failed",
            error_code: "internal_error",
          },
          { status: 500 },
        );
      }),
    );

    await act(async () => {
      await expect(result.current.attach([refD])).rejects.toBeInstanceOf(ApiRequestError);
    });

    expect(failedAttempts).toBe(1);
    expect(
      queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
    ).toEqual([refB, refA, refC]);

    // 3. Detach -> intervening mutation -> non-stale undoDetach reads latest cache
    server.use(
      http.patch("http://localhost:8000/v1/modules/:id", async ({ request: req }) => {
        const body = updateModuleRequestSchema.parse(await req.json());
        const resourceIds = body.resource_ids ?? [];
        const byId = new Map([refA, refB, refC, refD].map((r) => [r.id, r]));
        return HttpResponse.json(
          makeModule({
            id: moduleId,
            resources: resourceIds
              .map((id) => byId.get(id))
              .filter((r): r is ResourceRef => r !== undefined),
            updated_at: "2026-12-22T12:00:00Z",
          }),
        );
      }),
    );

    let detachResult: { removed: ResourceRef | null; removedIndex: number } = {
      removed: null,
      removedIndex: -1,
    };
    await act(async () => {
      detachResult = await result.current.detach(refA.id);
    });
    expect(detachResult).toEqual({ removed: refA, removedIndex: 1 });
    expect(
      queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
    ).toEqual([refB, refC]);

    // Intervening mutation attaches refD while refA is detached
    await act(async () => {
      await result.current.attach([refD]);
    });
    expect(
      queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
    ).toEqual([refB, refC, refD]);

    // Undo detach must reinsert refA into the LATEST [refB, refC, refD] at index 1, NOT overwrite refD!
    expect(detachResult.removed).not.toBeNull();
    if (!detachResult.removed) {
      throw new Error("Expected detached resource");
    }
    const removedRef = detachResult.removed;
    await act(async () => {
      await result.current.undoDetach(removedRef, detachResult.removedIndex);
    });
    expect(
      queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
    ).toEqual([refB, refA, refC, refD]);
  });

  it("prevents mid-flight cache resurrection after sign-out eviction on 401 or late 200, and guards same-tick double invocation", async () => {
    const refA: ResourceRef = {
      id: "VOCAB-0000000000000001",
      resource_type: "vocabulary",
      title: "Alpha",
    };
    const refB: ResourceRef = {
      id: "VOCAB-0000000000000002",
      resource_type: "vocabulary",
      title: "Beta",
    };
    const moduleId = "MOD-00000000000000E1";
    const initialModule = makeModule({
      id: moduleId,
      resources: [refA, refB],
      updated_at: "2026-12-21T10:00:00Z",
    });

    // 1. Same-tick double invocation fires only one PATCH
    let sameTickPatchCount = 0;
    let resolveSameTick: () => void = () => {};
    const sameTickGate = new Promise<void>((resolve) => {
      resolveSameTick = resolve;
    });
    server.use(
      http.patch("http://localhost:8000/v1/modules/:id", async ({ request: req }) => {
        sameTickPatchCount += 1;
        const body = updateModuleRequestSchema.parse(await req.json());
        const byId = new Map([refA, refB].map((r) => [r.id, r]));
        await sameTickGate;
        return HttpResponse.json(
          makeModule({
            id: moduleId,
            resources: (body.resource_ids ?? [])
              .map((id) => byId.get(id))
              .filter((r): r is ResourceRef => r !== undefined),
            updated_at: "2026-12-22T12:00:00Z",
          }),
        );
      }),
    );

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.moduleDetail(moduleId), initialModule);
    const wrapper = createWrapper(queryClient);
    const { result } = renderHook(() => useModuleResourceMutations(moduleId), { wrapper });

    let firstPromise: Promise<unknown> | null = null;
    let secondPromise: Promise<unknown> | null = null;
    act(() => {
      firstPromise = result.current.reorder(0, "down");
      secondPromise = result.current.detach(refA.id);
    });
    resolveSameTick();
    await act(async () => {
      await Promise.all([firstPromise, secondPromise]);
    });
    expect(sameTickPatchCount).toBe(1);

    // 2. Evicting moduleDetail mid-flight prevents 401 rollback from resurrecting evicted cache
    let resolve401: () => void = () => {};
    const gate401 = new Promise<void>((resolve) => {
      resolve401 = resolve;
    });
    server.use(
      http.patch("http://localhost:8000/v1/modules/:id", async () => {
        await gate401;
        return HttpResponse.json(
          {
            title: "Unauthorized",
            status: 401,
            detail: "Expired",
            error_code: "unauthorized",
          },
          { status: 401 },
        );
      }),
    );

    queryClient.setQueryData(catalogQueryKeys.moduleDetail(moduleId), initialModule);
    queryClient.setQueryData(catalogQueryKeys.personalModules, [initialModule]);

    let reject401Promise: Promise<unknown> | null = null;
    act(() => {
      reject401Promise = result.current.reorder(0, "down");
    });
    await waitFor(() => {
      expect(
        queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
      ).toEqual([refB, refA]);
    });

    // Simulate sign-out cache eviction mid-flight
    queryClient.removeQueries({ queryKey: ["catalog", "modules"] });
    resolve401();

    await act(async () => {
      await expect(reject401Promise).rejects.toBeInstanceOf(ApiRequestError);
    });
    expect(queryClient.getQueryData(catalogQueryKeys.moduleDetail(moduleId))).toBeUndefined();
    expect(queryClient.getQueryData(catalogQueryKeys.personalModules)).toBeUndefined();

    // 3. Evicting moduleDetail mid-flight prevents late 200 response from resurrecting evicted cache
    let resolveLate200: () => void = () => {};
    const gateLate200 = new Promise<void>((resolve) => {
      resolveLate200 = resolve;
    });
    server.use(
      http.patch("http://localhost:8000/v1/modules/:id", async () => {
        await gateLate200;
        return HttpResponse.json(
          makeModule({
            id: moduleId,
            resources: [refB, refA],
            updated_at: "2026-12-22T13:00:00Z",
          }),
        );
      }),
    );

    queryClient.setQueryData(catalogQueryKeys.moduleDetail(moduleId), initialModule);
    queryClient.setQueryData(catalogQueryKeys.personalModules, [initialModule]);

    let late200Promise: Promise<unknown> | null = null;
    act(() => {
      late200Promise = result.current.reorder(0, "down");
    });
    await waitFor(() => {
      expect(
        queryClient.getQueryData<CatalogModule>(catalogQueryKeys.moduleDetail(moduleId))?.resources,
      ).toEqual([refB, refA]);
    });

    // Simulate sign-out cache eviction mid-flight
    queryClient.removeQueries({ queryKey: ["catalog", "modules"] });
    resolveLate200();

    await act(async () => {
      await late200Promise;
    });
    expect(queryClient.getQueryData(catalogQueryKeys.moduleDetail(moduleId))).toBeUndefined();
    expect(queryClient.getQueryData(catalogQueryKeys.personalModules)).toBeUndefined();
  });
});
