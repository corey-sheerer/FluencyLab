import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import {
  createVocabularyResourceRequestSchema,
  type CreateVocabularyResourceInput,
  type VocabularyResource,
} from "@/domains/catalog/schemas";
import { useCreateVocabularyResource } from "@/domains/catalog/useCreateVocabularyResource";
import { useVocabularyResource } from "@/domains/catalog/useVocabularyResource";
import { ApiRequestError } from "@/lib/http/errors";
import { server } from "@/test/setup";

function makeVocabularyResource(overrides: Partial<VocabularyResource> = {}): VocabularyResource {
  return {
    schema_version: "1.0",
    id: "RES-0000000000000001",
    resource_type: "vocabulary",
    language: "es",
    visibility: "personal",
    owner_user_id: "uid-alice",
    curation_status: "private",
    cefr_level: null,
    title: "Kitchen Essentials",
    visual_icon: "lucide:library",
    updated_at: "2026-12-22T12:00:00Z",
    body: {
      items: [
        {
          lexeme_id: "LEX-0000000000000001",
          term: "la cuchara",
          part_of_speech: "noun",
          senses: [
            {
              sense_id: "SENSE-0000000000000001",
              context_tag: "general",
              translation: "spoon",
              definition: "A utensil with a shallow bowl for eating or stirring.",
              frequency: "standard",
              visual_icon: "lucide:book-open",
              seed_examples: [],
            },
          ],
        },
      ],
    },
    ...overrides,
  };
}

function makeCreateInput(
  overrides: Partial<CreateVocabularyResourceInput> = {},
): CreateVocabularyResourceInput {
  return {
    resource_type: "vocabulary",
    title: "Kitchen Essentials",
    body: {
      items: [
        {
          term: "la cuchara",
          part_of_speech: "noun",
          senses: [
            {
              translation: "spoon",
              definition: "A utensil with a shallow bowl for eating or stirring.",
            },
          ],
        },
      ],
    },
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

describe("useCreateVocabularyResource", () => {
  it("posts payload to /v1/resources, primes resourceDetail cache without refetching, and invalidates personalResources", async () => {
    const created = makeVocabularyResource({
      id: "RES-00000000000000C1",
      title: "Morning Routine",
      cefr_level: "A1",
      visual_icon: "lucide:sun",
    });

    let postCalls = 0;
    let capturedBody: unknown = null;
    const detailGetSpy = vi.fn();

    server.use(
      http.post("http://localhost:8000/v1/resources", async ({ request: req }) => {
        postCalls += 1;
        capturedBody = await req.json();
        return HttpResponse.json(created, { status: 201 });
      }),
      http.get("http://localhost:8000/v1/resources/:resourceId", ({ params }) => {
        detailGetSpy(params.resourceId);
        return HttpResponse.json(created);
      }),
    );

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(catalogQueryKeys.personalResources, []);
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = createWrapper(queryClient);

    const { result } = renderHook(() => useCreateVocabularyResource(), { wrapper });

    const payload = makeCreateInput({
      title: "Morning Routine",
      language: "es",
      cefr_level: "A1",
      visual_icon: "lucide:sun",
    });

    let returned: VocabularyResource | undefined;
    await act(async () => {
      returned = await result.current.mutateAsync(payload);
    });

    expect(postCalls).toBe(1);
    expect(capturedBody).toEqual(payload);
    expect(returned).toEqual(created);
    expect(queryClient.getQueryData(catalogQueryKeys.resourceDetail(created.id))).toEqual(created);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: catalogQueryKeys.personalResources,
    });

    const detailHook = renderHook(() => useVocabularyResource(created.id), { wrapper });
    await waitFor(() => {
      expect(detailHook.result.current.isSuccess).toBe(true);
    });
    expect(detailHook.result.current.data).toEqual(created);
    expect(detailGetSpy).not.toHaveBeenCalled();
  });

  it("surfaces 422 ApiRequestError with fieldErrors immediately and never retries", async () => {
    let attempts = 0;

    server.use(
      http.post("http://localhost:8000/v1/resources", () => {
        attempts += 1;
        return HttpResponse.json(
          {
            type: "https://fluencylab.dev/problems/validation-error",
            title: "Validation failed",
            status: 422,
            detail: "One or more fields are invalid.",
            error_code: "validation_error",
            errors: {
              title: "must be 120 characters or fewer",
              "body.items[0].senses[0].translation": "must be provided",
            },
          },
          { status: 422 },
        );
      }),
    );

    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useCreateVocabularyResource(), {
      wrapper: createWrapper(queryClient),
    });

    let caught: unknown = null;
    await act(async () => {
      try {
        await result.current.mutateAsync(makeCreateInput());
      } catch (error) {
        caught = error;
      }
    });

    expect(attempts).toBe(1);
    expect(caught).toBeInstanceOf(ApiRequestError);
    if (caught instanceof ApiRequestError) {
      expect(caught.status).toBe(422);
      expect(caught.errorCode).toBe("validation_error");
      expect(caught.fieldErrors).toEqual({
        title: "must be 120 characters or fewer",
        "body.items[0].senses[0].translation": "must be provided",
      });
    }
  });

  it("surfaces 413 and 500 ApiRequestError responses cleanly with zero retries", async () => {
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useCreateVocabularyResource(), {
      wrapper: createWrapper(queryClient),
    });

    for (const testCase of [
      {
        status: 413,
        title: "Payload too large",
        detail: "Request body exceeds maximum allowed size.",
        error_code: "payload_too_large",
      },
      {
        status: 500,
        title: "Server error",
        detail: "Unexpected server failure.",
        error_code: "internal_error",
      },
    ] as const) {
      let attempts = 0;
      server.use(
        http.post("http://localhost:8000/v1/resources", () => {
          attempts += 1;
          return HttpResponse.json(
            {
              type: `https://fluencylab.dev/problems/${testCase.error_code}`,
              title: testCase.title,
              status: testCase.status,
              detail: testCase.detail,
              error_code: testCase.error_code,
            },
            { status: testCase.status },
          );
        }),
      );

      let caught: unknown = null;
      await act(async () => {
        try {
          await result.current.mutateAsync(makeCreateInput());
        } catch (error) {
          caught = error;
        }
      });

      expect(attempts).toBe(1);
      expect(caught).toBeInstanceOf(ApiRequestError);
      if (caught instanceof ApiRequestError) {
        expect(caught.status).toBe(testCase.status);
        expect(caught.errorCode).toBe(testCase.error_code);
        expect(caught.detail).toBe(testCase.detail);
      }
    }
  });

  it("rejects non-vocabulary response payloads via vocabularyResourceSchema", async () => {
    server.use(
      http.post("http://localhost:8000/v1/resources", () =>
        HttpResponse.json(
          {
            ...makeVocabularyResource(),
            resource_type: "lesson",
          },
          { status: 201 },
        ),
      ),
    );

    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useCreateVocabularyResource(), {
      wrapper: createWrapper(queryClient),
    });

    let caught: unknown = null;
    await act(async () => {
      try {
        await result.current.mutateAsync(makeCreateInput());
      } catch (error) {
        caught = error;
      }
    });

    expect(caught).toBeInstanceOf(ApiRequestError);
    if (caught instanceof ApiRequestError) {
      expect(caught.errorCode).toBe("invalid_response");
    }
  });

  it("validates createVocabularyResourceRequestSchema defaults, nullability, and strict unknown-field rejection", () => {
    const parsed = createVocabularyResourceRequestSchema.parse({
      resource_type: "vocabulary",
      title: "  Travel Basics  ",
      body: {
        items: [
          {
            term: "  el boleto  ",
            part_of_speech: "noun",
            senses: [
              {
                translation: "  ticket  ",
                definition: "  A pass for travel.  ",
                seed_examples: null,
              },
            ],
          },
        ],
      },
    });

    expect(parsed).toEqual({
      resource_type: "vocabulary",
      title: "Travel Basics",
      language: "es",
      cefr_level: null,
      visual_icon: "lucide:library",
      body: {
        items: [
          {
            term: "el boleto",
            part_of_speech: "noun",
            senses: [
              {
                context_tag: "general",
                translation: "ticket",
                definition: "A pass for travel.",
                frequency: "standard",
                visual_icon: "lucide:book-open",
                seed_examples: null,
              },
            ],
          },
        ],
      },
    });

    const withVisualAsset = createVocabularyResourceRequestSchema.safeParse({
      resource_type: "vocabulary",
      title: "Travel Basics",
      body: {
        items: [
          {
            term: "el boleto",
            part_of_speech: "noun",
            senses: [
              {
                translation: "ticket",
                definition: "A pass for travel.",
                visual_asset: {
                  path: "senses/ticket/ticket-1234abcd.webp",
                  concept_key: "noun:ticket",
                  alt: "A ticket",
                  style_version: "v1",
                },
              },
            ],
          },
        ],
      },
    });

    expect(withVisualAsset.success).toBe(false);
  });
});
