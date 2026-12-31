import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "@/App";
import type { AuthUser } from "@/domains/auth/authAdapter";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
import {
  MAX_MODULE_RESOURCES,
  type CatalogModule,
  type VocabularyResource,
} from "@/domains/catalog/schemas";
import { VOCABULARY_EXAMPLE_JSON } from "@/domains/catalog/vocabularyJsonTemplates";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const SIGNED_IN_USER: AuthUser = {
  uid: "uid-learner-1",
  email: "learner@example.com",
  displayName: "Elena Vega",
  photoURL: null,
};

const API_USER_PAYLOAD = {
  id: "uid-learner-1",
  email: "learner@example.com",
  email_verified: true,
  display_name: "Elena Vega",
  avatar_url: null,
  auth_providers: ["google.com"],
  status: "active" as const,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  last_seen_at: "2026-01-01T00:00:00Z",
};

const GLOBAL_MODULE: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-A17C4E90B2D86F31",
  slug: "spanish-cooking",
  language: "es",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: "A2",
  title: "Cooking & Kitchen",
  description: "Kitchen Spanish for the stove.",
  visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
  resources: [],
  updated_at: "2026-11-28T17:41:00Z",
};

const PERSONAL_MODULE: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL00000001",
  slug: "oaxaca-street-food",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Oaxaca Street Food",
  description: "Key phrases for ordering tacos and salsas.",
  visual_icon: "lucide:coffee",
  resources: [
    {
      id: "VOCAB-0000000000000001",
      resource_type: "vocabulary",
      title: "Taco Stand Basics",
    },
  ],
  updated_at: "2026-12-21T18:00:00Z",
};

const CREATED_VOCABULARY: VocabularyResource = {
  schema_version: "1.0",
  id: "VOCAB-0000000000000099",
  resource_type: "vocabulary",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A1",
  title: "Coffee Shop Essentials",
  visual_icon: "lucide:coffee",
  updated_at: "2026-12-22T12:30:00Z",
  body: {
    items: [
      {
        lexeme_id: "LEX-0000000000000001",
        term: "el café",
        part_of_speech: "noun",
        senses: [
          {
            sense_id: "SENSE-0000000000000001",
            context_tag: "beverage",
            translation: "coffee",
            definition: "A hot brewed drink.",
            frequency: "common",
            visual_icon: "lucide:coffee",
            seed_examples: [{ target: "Quiero un café.", english: "I want a coffee." }],
          },
        ],
      },
    ],
  },
};

function renderVocabularyApp(
  initialEntries: string | string[],
  initialAuthState: "initializing" | AuthUser | null = null,
) {
  const entries = Array.isArray(initialEntries) ? initialEntries : [initialEntries];
  const history = createMemoryHistory({ initialEntries: entries });
  const adapter = createMemoryAuthAdapter({ initialState: initialAuthState });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  return {
    history,
    adapter,
    client,
    ...render(<App history={history} authAdapter={adapter} />, { wrapper: Wrapper }),
  };
}

describe("/create/resources/vocabulary integration", () => {
  afterEach(() => {
    toast.dismiss();
    resetHttpAuth();
  });

  it("renders initializing skeleton and signed-out login prompt with zero personal API calls", async () => {
    let personalGetCalls = 0;
    let postCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        if (new URL(req.url).searchParams.get("visibility") === "personal") {
          personalGetCalls += 1;
        }
        return HttpResponse.json([]);
      }),
      http.post("http://localhost:8000/v1/resources", () => {
        postCalls += 1;
        return HttpResponse.json(CREATED_VOCABULARY, { status: 201 });
      }),
    );

    const initView = renderVocabularyApp(
      `/create/resources/vocabulary?module=${PERSONAL_MODULE.id}`,
      "initializing",
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "New vocabulary" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("status", { name: "Loading vocabulary form" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(personalGetCalls).toBe(0);
    expect(postCalls).toBe(0);
    initView.unmount();

    renderVocabularyApp(`/create/resources/vocabulary?module=${PERSONAL_MODULE.id}`, null);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Create a vocabulary resource" }),
    ).toBeInTheDocument();
    const main = screen.getByRole("main");
    const signInLink = within(main).getByRole("link", { name: "Sign in" });
    expect(signInLink).toHaveAttribute(
      "href",
      `/login?redirect=${encodeURIComponent(`/create/resources/vocabulary?module=${PERSONAL_MODULE.id}`)}`,
    );
    expect(within(main).getByRole("link", { name: "Back to resources" })).toHaveAttribute(
      "href",
      "/create/resources",
    );
    expect(personalGetCalls).toBe(0);
    expect(postCalls).toBe(0);
  });

  it("creates a standalone vocabulary resource, invalidates personal resources, and resets on Create another", async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    let patchCalls = 0;

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        const visibility = new URL(req.url).searchParams.get("visibility");
        return HttpResponse.json(visibility === "personal" ? [PERSONAL_MODULE] : []);
      }),
      http.post("http://localhost:8000/v1/resources", () => {
        postCalls += 1;
        return HttpResponse.json(CREATED_VOCABULARY, { status: 201 });
      }),
      http.patch("http://localhost:8000/v1/modules/:moduleId", () => {
        patchCalls += 1;
        return HttpResponse.json(PERSONAL_MODULE);
      }),
    );

    const { client } = renderVocabularyApp("/create/resources/vocabulary", SIGNED_IN_USER);
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    expect(await screen.findByRole("link", { name: "Back to resources" })).toHaveAttribute(
      "href",
      "/create/resources",
    );

    await user.click(screen.getByRole("button", { name: "Load example" }));
    await user.click(screen.getByRole("button", { name: "Create vocabulary" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Vocabulary created");
    expect(postCalls).toBe(1);
    expect(patchCalls).toBe(0);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: catalogQueryKeys.personalResources,
    });

    expect(screen.getByRole("link", { name: "Start Flashcards" })).toHaveAttribute(
      "href",
      `/resources/${CREATED_VOCABULARY.id}/flashcards?from=library`,
    );
    expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");

    await user.click(screen.getByRole("button", { name: "Create another" }));
    expect(await screen.findByLabelText("Vocabulary JSON")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Create vocabulary" })).toBeDisabled();
  });

  it("preselects personal ?module=<id>, posts resource then patches module, and updates caches", async () => {
    const user = userEvent.setup();
    let capturedPatchBody: unknown = null;
    const updatedModule: CatalogModule = {
      ...PERSONAL_MODULE,
      resources: [
        ...PERSONAL_MODULE.resources,
        {
          id: CREATED_VOCABULARY.id,
          resource_type: "vocabulary",
          title: CREATED_VOCABULARY.title,
        },
      ],
      updated_at: "2026-12-22T12:31:00Z",
    };

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        const visibility = new URL(req.url).searchParams.get("visibility");
        return HttpResponse.json(visibility === "personal" ? [PERSONAL_MODULE] : []);
      }),
      http.post("http://localhost:8000/v1/resources", () =>
        HttpResponse.json(CREATED_VOCABULARY, { status: 201 }),
      ),
      http.patch(`http://localhost:8000/v1/modules/${PERSONAL_MODULE.id}`, async ({ request }) => {
        capturedPatchBody = await request.json();
        return HttpResponse.json(updatedModule);
      }),
    );

    const { client } = renderVocabularyApp(
      `/create/resources/vocabulary?module=${PERSONAL_MODULE.id}`,
      SIGNED_IN_USER,
    );
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    const backLink = await screen.findByRole("link", {
      name: `Back to ${PERSONAL_MODULE.title}`,
    });
    expect(backLink).toHaveAttribute("href", `/create/modules/${PERSONAL_MODULE.id}`);

    const moduleSelect = screen.getByLabelText("Add to module");
    await waitFor(() => {
      expect(moduleSelect).toHaveValue(PERSONAL_MODULE.id);
    });

    await user.click(screen.getByRole("button", { name: "Load example" }));
    await user.click(screen.getByRole("button", { name: "Create & add to module" }));

    expect(await screen.findByText(`Added to ${PERSONAL_MODULE.title}`)).toBeInTheDocument();
    expect(capturedPatchBody).toEqual({
      resource_ids: [...PERSONAL_MODULE.resources.map((r) => r.id), CREATED_VOCABULARY.id],
    });

    expect(client.getQueryData(catalogQueryKeys.moduleDetail(PERSONAL_MODULE.id))).toEqual(
      updatedModule,
    );
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: catalogQueryKeys.personalModules,
    });

    expect(screen.getByRole("link", { name: "Start Flashcards" })).toHaveAttribute(
      "href",
      `/resources/${CREATED_VOCABULARY.id}/flashcards?module=${PERSONAL_MODULE.id}`,
    );

    const main = screen.getByRole("main");
    expect(
      within(main).getAllByRole("link", { name: `Back to ${PERSONAL_MODULE.title}` })[0],
    ).toHaveAttribute("href", `/create/modules/${PERSONAL_MODULE.id}`);
  });

  it("falls back to Standalone with info note for global/unknown or full ?module= and fires zero PATCHes", async () => {
    const user = userEvent.setup();
    let postCalls = 0;
    let patchCalls = 0;

    const fullModule: CatalogModule = {
      ...PERSONAL_MODULE,
      id: "MOD-FULL000000000001",
      title: "Full Travel Pack",
      resources: Array.from({ length: MAX_MODULE_RESOURCES }, (_, index) => ({
        id: `VOCAB-${String(index + 1).padStart(16, "0")}`,
        resource_type: "vocabulary" as const,
        title: `Word List ${index + 1}`,
      })),
    };

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        const visibility = new URL(req.url).searchParams.get("visibility");
        return HttpResponse.json(
          visibility === "personal" ? [PERSONAL_MODULE, fullModule] : [GLOBAL_MODULE],
        );
      }),
      http.post("http://localhost:8000/v1/resources", () => {
        postCalls += 1;
        return HttpResponse.json(CREATED_VOCABULARY, { status: 201 });
      }),
      http.patch("http://localhost:8000/v1/modules/:moduleId", () => {
        patchCalls += 1;
        return HttpResponse.json(PERSONAL_MODULE);
      }),
    );

    const globalAttempt = renderVocabularyApp(
      `/create/resources/vocabulary?module=${GLOBAL_MODULE.id}`,
      SIGNED_IN_USER,
    );

    expect(
      await screen.findByText(/isn't editable in your library — saving as a standalone resource/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Add to module")).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Load example" }));
    await user.click(screen.getByRole("button", { name: "Create vocabulary" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Vocabulary created");
    expect(postCalls).toBe(1);
    expect(patchCalls).toBe(0);
    globalAttempt.unmount();

    renderVocabularyApp(`/create/resources/vocabulary?module=${fullModule.id}`, SIGNED_IN_USER);
    expect(
      await screen.findByText(/already reached the 50-resource limit/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Add to module")).toHaveValue("");
  });

  it("sanitizes invalid ?module= query param on navigation with replace: true", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    const { history } = renderVocabularyApp(
      ["/catalog", "/create/resources/vocabulary?module=bad%2Fid"],
      null,
    );

    await waitFor(() => {
      expect(history.location.pathname).toBe("/create/resources/vocabulary");
      expect(history.location.search).toBe("");
    });

    history.back();
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
    });
  });

  it("recovers from partial failure when POST succeeds and PATCH fails by retrying ONLY PATCH", async () => {
    const user = userEvent.setup();
    let postCount = 0;
    let patchCount = 0;
    const patchBodies: unknown[] = [];
    const updatedModule: CatalogModule = {
      ...PERSONAL_MODULE,
      resources: [
        ...PERSONAL_MODULE.resources,
        {
          id: CREATED_VOCABULARY.id,
          resource_type: "vocabulary",
          title: CREATED_VOCABULARY.title,
        },
      ],
    };

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        const visibility = new URL(req.url).searchParams.get("visibility");
        return HttpResponse.json(visibility === "personal" ? [PERSONAL_MODULE] : []);
      }),
      http.post("http://localhost:8000/v1/resources", () => {
        postCount += 1;
        return HttpResponse.json(CREATED_VOCABULARY, { status: 201 });
      }),
      http.patch(`http://localhost:8000/v1/modules/${PERSONAL_MODULE.id}`, async ({ request }) => {
        patchCount += 1;
        patchBodies.push(await request.json());
        if (patchCount === 1) {
          return HttpResponse.json(
            {
              title: "Internal server error",
              status: 500,
              detail: "Temporary database error while linking module.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        return HttpResponse.json(updatedModule);
      }),
    );

    renderVocabularyApp(
      `/create/resources/vocabulary?module=${PERSONAL_MODULE.id}`,
      SIGNED_IN_USER,
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Add to module")).toHaveValue(PERSONAL_MODULE.id);
    });

    await user.click(screen.getByRole("button", { name: "Load example" }));
    await user.click(screen.getByRole("button", { name: "Create & add to module" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      `Saved to My Library, but couldn't add to ${PERSONAL_MODULE.title}.`,
    );
    expect(alert).toHaveTextContent("Temporary database error while linking module.");
    expect(postCount).toBe(1);
    expect(patchCount).toBe(1);

    await user.click(screen.getByRole("button", { name: "Retry attach" }));

    expect(await screen.findByText(`Added to ${PERSONAL_MODULE.title}`)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(postCount).toBe(1);
    expect(patchCount).toBe(2);
    const expectedResourceIds = [
      ...PERSONAL_MODULE.resources.map((r) => r.id),
      CREATED_VOCABULARY.id,
    ];
    expect(patchBodies).toEqual([
      { resource_ids: expectedResourceIds },
      { resource_ids: expectedResourceIds },
    ]);
  });

  it("renders inline 422 ProblemDetail field errors with body. stripped and preserves draft", async () => {
    const user = userEvent.setup();

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.post("http://localhost:8000/v1/resources", () =>
        HttpResponse.json(
          {
            title: "Validation failed",
            status: 422,
            detail: "One or more fields are invalid.",
            error_code: "validation_error",
            errors: {
              "body.items[0].senses[0].translation": "Translation contains unsupported markup.",
            },
          },
          { status: 422 },
        ),
      ),
    );

    renderVocabularyApp("/create/resources/vocabulary", SIGNED_IN_USER);

    await user.click(await screen.findByRole("button", { name: "Load example" }));
    const textarea = screen.getByLabelText("Vocabulary JSON");
    expect(textarea).toHaveValue(VOCABULARY_EXAMPLE_JSON);

    await user.click(screen.getByRole("button", { name: "Create vocabulary" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("One or more fields are invalid.");
    expect(alert).toHaveTextContent("items[0].senses[0].translation");
    expect(alert).not.toHaveTextContent("body.items[0].senses[0].translation");
    expect(alert).toHaveTextContent("Translation contains unsupported markup.");
    expect(textarea).toHaveValue(VOCABULARY_EXAMPLE_JSON);
  });
});
