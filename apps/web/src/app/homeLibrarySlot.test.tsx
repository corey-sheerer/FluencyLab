import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "@/App";
import type { AuthUser } from "@/domains/auth/authAdapter";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import type { CatalogModule, CatalogResource, VocabularyResource } from "@/domains/catalog/schemas";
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

const PERSONAL_MODULE_OLDER: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL11111111",
  slug: "cafe-phrases",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A1",
  title: "Cafe Ordering",
  description: "Ordering coffee and pastries.",
  visual_icon: "lucide:coffee",
  resources: [],
  updated_at: "2026-12-20T10:00:00Z",
};

const PERSONAL_MODULE_NEWER: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL22222222",
  slug: "oaxaca-market",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Oaxaca Market",
  description: "Bargaining and produce vocabulary.",
  visual_icon: "lucide:shopping-bag",
  resources: [
    {
      id: "VOCAB-LINKED11111111",
      resource_type: "vocabulary",
      title: "Linked Produce Words",
    },
  ],
  updated_at: "2026-12-22T12:00:00Z",
};

const LINKED_RESOURCE: CatalogResource = {
  schema_version: "1.0",
  id: "VOCAB-LINKED11111111",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A2",
  title: "Linked Produce Words",
  resource_type: "vocabulary",
  visual_icon: "lucide:library",
  updated_at: "2026-12-22T13:00:00Z",
};

const UNLINKED_VOCAB_SUMMARY: CatalogResource = {
  schema_version: "1.0",
  id: "VOCAB-UNLINKED222222",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A2",
  title: "Street Food Drinks",
  resource_type: "vocabulary",
  visual_icon: "lucide:library",
  updated_at: "2026-12-22T11:00:00Z",
};

const UNLINKED_STORY_SUMMARY: CatalogResource = {
  schema_version: "1.0",
  id: "STORY-UNLINKED333333",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Train Station Story",
  resource_type: "story",
  visual_icon: "lucide:book-open",
  updated_at: "2026-12-22T10:00:00Z",
};

const UNLINKED_OLDEST_SUMMARY: CatalogResource = {
  schema_version: "1.0",
  id: "VOCAB-OLDEST44444444",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: null,
  title: "Oldest Unlinked List",
  resource_type: "vocabulary",
  visual_icon: "lucide:library",
  updated_at: "2026-12-18T10:00:00Z",
};

const UNLINKED_VOCAB_DETAIL: VocabularyResource = {
  schema_version: "1.0",
  id: UNLINKED_VOCAB_SUMMARY.id,
  language: "es",
  resource_type: "vocabulary",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A2",
  title: "Street Food Drinks",
  visual_icon: "lucide:library",
  updated_at: "2026-12-22T11:00:00Z",
  body: {
    items: [
      {
        lexeme_id: "LEX-1111111111111111",
        term: "agua fresca",
        part_of_speech: "noun",
        senses: [
          {
            sense_id: "SENSE-1111111111111111",
            context_tag: "drink",
            translation: "fruit-infused water",
            definition: "A light, chilled fruit drink.",
            frequency: "common",
            visual_icon: "lucide:cup-soda",
            seed_examples: [],
          },
        ],
      },
    ],
  },
};

function renderApp(initialEntry = "/", adapter = createMemoryAuthAdapter({ initialState: SIGNED_IN_USER })) {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return {
    history,
    ...render(<App history={history} authAdapter={adapter} />, { wrapper: Wrapper }),
  };
}

describe("Home My Library slot", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("renders no My Library section and fires zero personal API requests when signed out or initializing", async () => {
    let personalModuleRequests = 0;
    let personalResourceRequests = 0;

    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalModuleRequests += 1;
          return HttpResponse.json([PERSONAL_MODULE_NEWER]);
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalResourceRequests += 1;
        }
        return HttpResponse.json([UNLINKED_VOCAB_SUMMARY]);
      }),
    );

    const signedOut = renderApp("/", createMemoryAuthAdapter({ initialState: null }));
    expect(await screen.findByRole("heading", { name: "Explore modules" })).toBeInTheDocument();
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "My Library" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Create your first module/i })).not.toBeInTheDocument();
    signedOut.unmount();

    renderApp("/", createMemoryAuthAdapter({ initialState: "initializing" }));
    expect(await screen.findByRole("status", { name: "Loading account summary" })).toBeInTheDocument();
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "My Library" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Create your first module/i })).not.toBeInTheDocument();

    expect(personalModuleRequests).toBe(0);
    expect(personalResourceRequests).toBe(0);
  });

  it("renders compact Create your first module row above Explore/Modules when signed-in library is empty and navigates to /create/module", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        return HttpResponse.json(visibility === "personal" ? [] : [GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
    );

    const { history } = renderApp("/");

    const createLink = await screen.findByRole("link", { name: "Create your first module" });
    expect(createLink).toHaveAttribute("href", "/create/module");
    expect(createLink.className).toContain("min-h-11");

    const modulesHeading = screen.getByRole("heading", { name: "Modules" });
    expect(
      createLink.compareDocumentPosition(modulesHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(createLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/create/module");
    });
  });

  it("renders up to 4 ordered My Library items with Personal badges and routes View all, modules, ready resources, and non-ready fallbacks", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          return HttpResponse.json([PERSONAL_MODULE_OLDER, PERSONAL_MODULE_NEWER]);
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([
          UNLINKED_OLDEST_SUMMARY,
          LINKED_RESOURCE,
          UNLINKED_STORY_SUMMARY,
          UNLINKED_VOCAB_SUMMARY,
        ]),
      ),
      http.get("http://localhost:8000/v1/resources/:resourceId", ({ params }) => {
        if (params.resourceId === UNLINKED_VOCAB_DETAIL.id) {
          return HttpResponse.json(UNLINKED_VOCAB_DETAIL);
        }
        return HttpResponse.json({ title: "Not found", status: 404, detail: "Not found" }, { status: 404 });
      }),
    );

    const { history } = renderApp("/");

    expect(await screen.findByRole("heading", { name: "My Library" })).toBeInTheDocument();
    const viewAllLibrary = screen.getByRole("link", { name: "View all in My Library" });
    expect(viewAllLibrary).toHaveAttribute("href", "/catalog?tab=library");
    expect(viewAllLibrary.className).toContain("min-h-11");

    const librarySection = screen.getByRole("region", { name: "My Library" });
    const listItems = within(librarySection).getAllByRole("listitem");
    expect(listItems).toHaveLength(4);
    expect(listItems.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Oaxaca Market"),
      expect.stringContaining("Cafe Ordering"),
      expect.stringContaining("Street Food Drinks"),
      expect.stringContaining("Train Station Story"),
    ]);

    expect(within(librarySection).queryByText("Linked Produce Words")).not.toBeInTheDocument();
    expect(within(librarySection).queryByText("Oldest Unlinked List")).not.toBeInTheDocument();
    expect(within(librarySection).getAllByText("Personal")).toHaveLength(4);
    expect(within(librarySection).getByText("1 resource")).toBeInTheDocument();
    expect(within(librarySection).getByText("0 resources")).toBeInTheDocument();

    // 1. Clicking View all in My Library navigates to /catalog?tab=library
    await user.click(viewAllLibrary);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("?tab=library");
    });

    // Return Home and click personal module row
    await user.click(screen.getByRole("link", { name: "Home" }));
    const moduleLink = await screen.findByRole("link", { name: /Oaxaca Market/i });
    expect(moduleLink.className).toContain("min-h-11");
    await user.click(moduleLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe(`/modules/${PERSONAL_MODULE_NEWER.id}`);
    });

    // Return Home and click ready unlinked vocabulary resource
    await user.click(screen.getByRole("link", { name: "Home" }));
    const vocabLink = await screen.findByRole("link", { name: /Street Food Drinks/i });
    expect(vocabLink.className).toContain("min-h-11");
    await user.click(vocabLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe(`/resources/${UNLINKED_VOCAB_SUMMARY.id}/flashcards`);
      expect(history.location.search).toBe("?from=library");
    });
    expect(await screen.findByRole("button", { name: "Back to My Library" })).toBeInTheDocument();

    // Return Home and click non-ready story resource -> falls back to /catalog?tab=library
    await user.click(screen.getByRole("button", { name: "Back to My Library" }));
    await user.click(screen.getByRole("link", { name: "Home" }));
    const storyLink = await screen.findByRole("link", { name: /Train Station Story/i });
    await user.click(storyLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("?tab=library");
    });
  });

  it("isolates partial failure when personal resources fail 500 while personal modules and global modules stay intact", async () => {
    let resourceAttempts = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        return HttpResponse.json(
          visibility === "personal" ? [PERSONAL_MODULE_NEWER] : [GLOBAL_MODULE],
        );
      }),
      http.get("http://localhost:8000/v1/resources", () => {
        resourceAttempts += 1;
        return HttpResponse.json(
          {
            title: "Server Error",
            status: 500,
            detail: "Resources unavailable.",
            error_code: "internal_error",
          },
          { status: 500 },
        );
      }),
    );

    renderApp("/");

    expect(await screen.findByRole("heading", { name: "My Library" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Oaxaca Market/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Modules" })).toBeInTheDocument();
    expect(screen.getByText("Cooking & Kitchen")).toBeInTheDocument();

    await waitFor(() => expect(resourceAttempts).toBe(3), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Oaxaca Market/i })).toBeInTheDocument();
    expect(screen.getByText("Cooking & Kitchen")).toBeInTheDocument();
  });

  it("isolates partial failure when personal modules fail 500 while personal resources still render sorted by updated_at", async () => {
    let moduleAttempts = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          moduleAttempts += 1;
          return HttpResponse.json(
            {
              title: "Server Error",
              status: 500,
              detail: "Personal modules unavailable.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([UNLINKED_STORY_SUMMARY, UNLINKED_VOCAB_SUMMARY]),
      ),
    );

    renderApp("/");

    expect(await screen.findByRole("heading", { name: "My Library" }, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(moduleAttempts).toBe(3), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const librarySection = screen.getByRole("region", { name: "My Library" });
    const listItems = within(librarySection).getAllByRole("listitem");
    expect(listItems.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Street Food Drinks"),
      expect.stringContaining("Train Station Story"),
    ]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getByText("Cooking & Kitchen")).toBeInTheDocument();
  });

  it("shows Try again alert instead of empty state on partial-empty error (modules 500 with empty resources), and recovers on retry", async () => {
    const user = userEvent.setup();
    let shouldFailPersonalModules = true;

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          if (shouldFailPersonalModules) {
            return HttpResponse.json(
              {
                title: "Server Error",
                status: 500,
                detail: "Personal modules unavailable.",
                error_code: "internal_error",
              },
              { status: 500 },
            );
          }
          return HttpResponse.json([PERSONAL_MODULE_NEWER]);
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
    );

    renderApp("/");

    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    const retryButton = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    expect(retryButton.className).toContain("min-h-11");
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn't load My Library/i);
    expect(screen.queryByRole("link", { name: /Create your first module/i })).not.toBeInTheDocument();

    shouldFailPersonalModules = false;
    await user.click(retryButton);

    expect(await screen.findByRole("heading", { name: "My Library" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Oaxaca Market/i })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows compact inline Try again alert on total failure without breaking global Modules, and recovers on retry", async () => {
    const user = userEvent.setup();
    let shouldFailPersonal = true;

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          if (shouldFailPersonal) {
            return HttpResponse.json(
              {
                title: "Server Error",
                status: 500,
                detail: "Personal modules unavailable.",
                error_code: "internal_error",
              },
              { status: 500 },
            );
          }
          return HttpResponse.json([PERSONAL_MODULE_NEWER]);
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", () => {
        if (shouldFailPersonal) {
          return HttpResponse.json(
            {
              title: "Server Error",
              status: 500,
              detail: "Personal resources unavailable.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        return HttpResponse.json([UNLINKED_VOCAB_SUMMARY]);
      }),
    );

    renderApp("/");

    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    const retryButton = await screen.findByRole("button", { name: "Try again" }, { timeout: 5000 });
    expect(retryButton.className).toContain("min-h-11");
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn't load My Library/i);
    expect(screen.getByRole("heading", { name: "Modules" })).toBeInTheDocument();

    shouldFailPersonal = false;
    await user.click(retryButton);

    expect(await screen.findByRole("heading", { name: "My Library" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Oaxaca Market/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Street Food Drinks/i })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders custom resource visual_icon and falls back to resourceTypeIcon when visual_icon is invalid", async () => {
    const customVocab: CatalogResource = {
      ...UNLINKED_VOCAB_SUMMARY,
      id: "VOCAB-CUSTOM11111111",
      title: "Airport Phrases",
      resource_type: "vocabulary",
      visual_icon: "lucide:plane",
      updated_at: "2026-12-23T12:00:00Z",
    };
    const invalidStory: CatalogResource = {
      ...UNLINKED_STORY_SUMMARY,
      id: "STORY-INVALID2222222",
      title: "Midnight Express",
      resource_type: "story",
      visual_icon: "mdi:book",
      updated_at: "2026-12-23T11:00:00Z",
    };
    const emptyVocab: CatalogResource = {
      ...UNLINKED_VOCAB_SUMMARY,
      id: "VOCAB-EMPTY333333333",
      title: "Core Adjectives",
      resource_type: "vocabulary",
      visual_icon: "",
      updated_at: "2026-12-23T10:00:00Z",
    };

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        return HttpResponse.json(visibility === "personal" ? [] : [GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", () =>
        HttpResponse.json([customVocab, invalidStory, emptyVocab]),
      ),
    );

    renderApp("/");

    expect(await screen.findByRole("heading", { name: "My Library" })).toBeInTheDocument();
    const librarySection = screen.getByRole("region", { name: "My Library" });
    const listItems = within(librarySection).getAllByRole("listitem");
    expect(listItems).toHaveLength(3);
    expect(listItems[0]!.querySelector('[data-icon="lucide:plane"]')).toBeInTheDocument();
    expect(listItems[1]!.querySelector('[data-icon="lucide:book-open"]')).toBeInTheDocument();
    expect(listItems[2]!.querySelector('[data-icon="lucide:library"]')).toBeInTheDocument();
  });
});
