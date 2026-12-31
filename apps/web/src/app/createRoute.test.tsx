import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "@/App";
import type { AuthUser } from "@/domains/auth/authAdapter";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { catalogQueryKeys } from "@/domains/catalog/catalogQueryKeys";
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

const COOKING_MODULE = {
  schema_version: "1.0" as const,
  id: "MOD-A17C4E90B2D86F31",
  slug: "spanish-cooking",
  language: "es",
  visibility: "global" as const,
  owner_user_id: null,
  curation_status: "approved" as const,
  cefr_level: "A2" as const,
  title: "Cooking & Kitchen",
  description: "Kitchen Spanish for the stove.",
  visual_icon: "fluent-emoji-flat:shallow-pan-of-food",
  resources: [
    {
      id: "VOCAB-8DFE31A04C92B7E1",
      resource_type: "vocabulary" as const,
      title: "Cooking & Kitchen Vocabulary",
    },
  ],
  updated_at: "2026-11-28T17:41:00Z",
};

const PERSONAL_MODULE = {
  schema_version: "1.0" as const,
  id: "MOD-PERSONAL00000001",
  slug: "oaxaca-street-food",
  language: "es",
  visibility: "personal" as const,
  owner_user_id: "uid-learner-1",
  curation_status: "private" as const,
  cefr_level: "B1" as const,
  title: "Oaxaca Street Food",
  description: "Key phrases for ordering tacos and salsas.",
  visual_icon: "lucide:coffee",
  resources: [],
  updated_at: "2026-12-21T18:00:00Z",
};

function renderCreateApp(
  initialEntries: string | string[] = "/create",
  initialAuthState: "initializing" | AuthUser | null = null,
  configureClient?: (client: QueryClient) => void,
) {
  const entries = Array.isArray(initialEntries) ? initialEntries : [initialEntries];
  const history = createMemoryHistory({ initialEntries: entries });
  const adapter = createMemoryAuthAdapter({ initialState: initialAuthState });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  configureClient?.(client);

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

describe("Create routes integration", () => {
  afterEach(() => {
    toast.dismiss();
    resetHttpAuth();
  });

  describe("/create hub", () => {
    it("displays Create header, marks Create nav active, and navigates cleanly from both hub cards", async () => {
      const user = userEvent.setup();
      server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

      const { history } = renderCreateApp("/create");

      expect(await screen.findByRole("heading", { level: 1, name: "Create" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
      expect(
        screen.getByRole("heading", { level: 2, name: "What would you like to create?" }),
      ).toBeInTheDocument();

      const moduleCard = screen.getByRole("link", { name: /Create a Module/i });
      const resourceCard = screen.getByRole("link", { name: /Create a Learning Resource/i });
      expect(moduleCard).toHaveAttribute("href", "/create/module");
      expect(resourceCard).toHaveAttribute("href", "/create/resources");

      await user.click(moduleCard);
      await waitFor(() => {
        expect(history.location.pathname).toBe("/create/module");
      });
      expect(
        await screen.findByRole("heading", { level: 1, name: "New module" }),
      ).toBeInTheDocument();

      await user.click(screen.getByRole("link", { name: "Back to Create" }));
      await waitFor(() => {
        expect(history.location.pathname).toBe("/create");
      });

      await user.click(await screen.findByRole("link", { name: /Create a Learning Resource/i }));
      await waitFor(() => {
        expect(history.location.pathname).toBe("/create/resources");
      });
      expect(
        await screen.findByRole("heading", { level: 1, name: "New resource" }),
      ).toBeInTheDocument();
    });

    it("shows 'Personal · Sign in to save' only when unauthenticated", async () => {
      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
        http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
      );

      const unauth = renderCreateApp("/create", null);
      expect(await screen.findByText("Personal · Sign in to save")).toBeInTheDocument();
      unauth.unmount();

      const init = renderCreateApp("/create", "initializing");
      await screen.findByRole("heading", { level: 2, name: "What would you like to create?" });
      expect(screen.queryByText("Personal · Sign in to save")).not.toBeInTheDocument();
      init.unmount();

      renderCreateApp("/create", SIGNED_IN_USER);
      await screen.findByRole("heading", { level: 2, name: "What would you like to create?" });
      expect(screen.queryByText("Personal · Sign in to save")).not.toBeInTheDocument();
    });

    it("fires zero personal API calls when signed out or initializing and keeps hub unchanged", async () => {
      let personalModulesCalls = 0;
      let personalResourcesCalls = 0;
      server.use(
        http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
          if (new URL(req.url).searchParams.get("visibility") === "personal") {
            personalModulesCalls += 1;
          }
          return HttpResponse.json([]);
        }),
        http.get("http://localhost:8000/v1/resources", ({ request: req }) => {
          if (new URL(req.url).searchParams.get("visibility") === "personal") {
            personalResourcesCalls += 1;
          }
          return HttpResponse.json([]);
        }),
      );

      const signedOut = renderCreateApp("/create", null);
      await screen.findByRole("heading", { level: 2, name: "What would you like to create?" });
      expect(screen.getByRole("link", { name: /Create a Module/i })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Create a Learning Resource/i })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2, name: "My Library" })).not.toBeInTheDocument();
      expect(personalModulesCalls).toBe(0);
      expect(personalResourcesCalls).toBe(0);
      signedOut.unmount();

      renderCreateApp("/create", "initializing");
      await screen.findByRole("heading", { level: 2, name: "What would you like to create?" });
      expect(screen.queryByRole("heading", { level: 2, name: "My Library" })).not.toBeInTheDocument();
      expect(personalModulesCalls).toBe(0);
      expect(personalResourcesCalls).toBe(0);
    });

    it("renders My Library below the 2 hub cards when signed in and navigates to /create/modules/<id> when clicking a personal module", async () => {
      const user = userEvent.setup();
      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
          const visibility = new URL(req.url).searchParams.get("visibility");
          return HttpResponse.json(visibility === "personal" ? [PERSONAL_MODULE] : []);
        }),
        http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
        http.get(`http://localhost:8000/v1/modules/${PERSONAL_MODULE.id}`, () =>
          HttpResponse.json(PERSONAL_MODULE),
        ),
      );

      const { history } = renderCreateApp("/create", SIGNED_IN_USER);

      const hubHeading = await screen.findByRole("heading", {
        level: 2,
        name: "What would you like to create?",
      });
      const libraryHeading = await screen.findByRole("heading", {
        level: 2,
        name: "My Library",
      });
      expect(hubHeading.compareDocumentPosition(libraryHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );

      const moduleCard = await screen.findByRole("link", { name: /Oaxaca Street Food/i });
      expect(moduleCard).toHaveAttribute("href", `/create/modules/${PERSONAL_MODULE.id}`);
      expect(screen.queryByRole("heading", { name: "My Modules" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
      const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
      expect(within(filterGroup).getByRole("button", { name: /^All\s*1$/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(within(filterGroup).getByRole("button", { name: /^Modules\s*1$/i })).toBeInTheDocument();
      expect(within(filterGroup).getByRole("button", { name: /^Resources\s*0$/i })).toBeInTheDocument();

      await user.click(moduleCard);
      await waitFor(() => {
        expect(history.location.pathname).toBe(`/create/modules/${PERSONAL_MODULE.id}`);
      });
      expect(
        await screen.findByRole("heading", { level: 1, name: "Oaxaca Street Food" }),
      ).toBeInTheDocument();
    });
  });

  describe("/create/module", () => {
    it("renders New module header, active Create nav, Back to Create link, and auth-initializing skeleton without personal API calls", async () => {
      let personalGetCalls = 0;
      let postCalls = 0;
      server.use(
        http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
          if (new URL(req.url).searchParams.get("visibility") === "personal") {
            personalGetCalls += 1;
          }
          return HttpResponse.json([]);
        }),
        http.post("http://localhost:8000/v1/modules", () => {
          postCalls += 1;
          return HttpResponse.json({}, { status: 201 });
        }),
      );

      renderCreateApp("/create/module", "initializing");

      expect(
        await screen.findByRole("heading", { level: 1, name: "New module" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
      expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");

      const skeleton = screen.getByRole("status", { name: "Loading module form" });
      expect(skeleton).toHaveAttribute("aria-busy", "true");
      expect(personalGetCalls).toBe(0);
      expect(postCalls).toBe(0);
    });

    it("renders signed-out lock card with h2 heading and /login?redirect=%2Fcreate%2Fmodule", async () => {
      server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

      renderCreateApp("/create/module", null);

      expect(
        await screen.findByRole("heading", { level: 2, name: "Create a personal module" }),
      ).toBeInTheDocument();

      const main = screen.getByRole("main");
      const signInLink = within(main).getByRole("link", { name: "Sign in" });
      expect(signInLink.className).toContain("min-h-11");
      const parsed = new URL(signInLink.getAttribute("href") ?? "", "https://app.invalid");
      expect(parsed.pathname).toBe("/login");
      expect(parsed.searchParams.get("redirect")).toBe("/create/module");
    });

    it("creates a personal module, toasts Created in My Library, and replaces history to /create/modules/<id>", async () => {
      const user = userEvent.setup();
      let capturedBody: unknown = null;
      let detailGetCalls = 0;

      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
        http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
        http.post("http://localhost:8000/v1/modules", async ({ request: req }) => {
          capturedBody = await req.json();
          return HttpResponse.json(PERSONAL_MODULE, { status: 201 });
        }),
        http.get("http://localhost:8000/v1/modules/:moduleId", () => {
          detailGetCalls += 1;
          return HttpResponse.json(PERSONAL_MODULE);
        }),
      );

      const { history } = renderCreateApp(["/create", "/create/module"], SIGNED_IN_USER);

      expect(
        await screen.findByRole("heading", { level: 2, name: "Create a module" }),
      ).toBeInTheDocument();

      await user.type(screen.getByLabelText("Title"), "Oaxaca Street Food");
      await user.type(
        screen.getByLabelText("Description"),
        "Key phrases for ordering tacos and salsas.",
      );
      await user.click(
        within(screen.getByRole("group", { name: "Level (optional)" })).getByRole("button", {
          name: "B1",
        }),
      );
      await user.click(
        within(screen.getByRole("group", { name: "Icon" })).getByRole("button", {
          name: "Coffee cup",
        }),
      );

      await user.click(screen.getByRole("button", { name: "Create module" }));

      expect(await screen.findByText("Created in My Library")).toBeInTheDocument();
      await waitFor(() => {
        expect(history.location.pathname).toBe("/create/modules/MOD-PERSONAL00000001");
      });

      expect(capturedBody).toEqual({
        title: "Oaxaca Street Food",
        description: "Key phrases for ordering tacos and salsas.",
        language: "es",
        cefr_level: "B1",
        visual_icon: "lucide:coffee",
      });
      expect(
        await screen.findByRole("heading", { level: 1, name: "Oaxaca Street Food" }),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Personal, only visible to you")).toHaveTextContent("Personal");
      expect(detailGetCalls).toBe(0);

      history.back();
      await waitFor(() => {
        expect(history.location.pathname).toBe("/create");
      });
    });

    it("preserves form input and stays on /create/module on 422 ProblemDetail failure", async () => {
      const user = userEvent.setup();
      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
        http.post("http://localhost:8000/v1/modules", () =>
          HttpResponse.json(
            {
              title: "Validation failed",
              status: 422,
              detail: "One or more fields are invalid.",
              error_code: "validation_error",
              errors: {
                title: "A module with this title already exists.",
              },
            },
            { status: 422 },
          ),
        ),
      );

      const { history } = renderCreateApp("/create/module", SIGNED_IN_USER);

      const titleInput = await screen.findByLabelText("Title");
      const descriptionInput = screen.getByLabelText("Description");
      await user.type(titleInput, "Duplicate Title");
      await user.type(descriptionInput, "Some description here.");
      await user.click(screen.getByRole("button", { name: "Create module" }));

      expect(
        await screen.findByText("A module with this title already exists."),
      ).toBeInTheDocument();
      expect(history.location.pathname).toBe("/create/module");
      expect(titleInput).toHaveValue("Duplicate Title");
      expect(descriptionInput).toHaveValue("Some description here.");
    });

    it("replaces history to /create when Cancel is clicked while signed in", async () => {
      const user = userEvent.setup();
      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
      );

      const { history } = renderCreateApp(["/catalog", "/create/module"], SIGNED_IN_USER);

      await user.click(await screen.findByRole("button", { name: "Cancel" }));

      await waitFor(() => {
        expect(history.location.pathname).toBe("/create");
      });

      history.back();
      await waitFor(() => {
        expect(history.location.pathname).toBe("/catalog");
      });
    });

    it("starts Link existing resources collapsed, lets user pick and remove resources, and submits resource_ids when >= 1 selected", async () => {
      const user = userEvent.setup();
      let capturedBody: unknown = null;

      const resourceA = {
        schema_version: "1.0" as const,
        id: "VOCAB-00000000000000A1",
        language: "es",
        resource_type: "vocabulary" as const,
        visibility: "personal" as const,
        owner_user_id: "uid-learner-1",
        curation_status: "private" as const,
        cefr_level: "A2" as const,
        title: "Market Phrases",
        visual_icon: "lucide:library",
        updated_at: "2026-12-22T12:00:00Z",
      };
      const resourceB = {
        ...resourceA,
        id: "SONG-00000000000000B2",
        resource_type: "song" as const,
        title: "Cielito Lindo",
        visual_icon: "lucide:music",
      };
      const createdWithResources = {
        ...PERSONAL_MODULE,
        resources: [
          {
            id: resourceB.id,
            resource_type: resourceB.resource_type,
            title: resourceB.title,
          },
        ],
      };

      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
        http.get("http://localhost:8000/v1/resources", ({ request: req }) => {
          const visibility = new URL(req.url).searchParams.get("visibility");
          if (visibility === "personal") {
            return HttpResponse.json([resourceA, resourceB]);
          }
          return HttpResponse.json([]);
        }),
        http.post("http://localhost:8000/v1/modules", async ({ request: req }) => {
          capturedBody = await req.json();
          return HttpResponse.json(createdWithResources, { status: 201 });
        }),
      );

      const { history } = renderCreateApp(["/create", "/create/module"], SIGNED_IN_USER);

      const toggleButton = await screen.findByRole("button", { name: /Link existing resources/i });
      expect(toggleButton).toHaveAttribute("aria-expanded", "false");
      expect(toggleButton).toHaveTextContent("Optional");
      expect(screen.queryByRole("button", { name: "Browse resources" })).not.toBeInTheDocument();

      await user.click(toggleButton);
      expect(toggleButton).toHaveAttribute("aria-expanded", "true");

      const browseButton = screen.getByRole("button", { name: "Browse resources" });
      await user.click(browseButton);

      const pickerDialog = await screen.findByRole("dialog", { name: "Add resources" });
      await user.click(await within(pickerDialog).findByRole("button", { name: /Market Phrases/i }));
      await user.click(within(pickerDialog).getByRole("button", { name: /Cielito Lindo/i }));
      await user.click(within(pickerDialog).getByRole("button", { name: "Add 2 resources" }));

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      expect(toggleButton).toHaveTextContent("2 linked");
      expect(screen.getByText("Market Phrases")).toBeInTheDocument();
      expect(screen.getByText("Cielito Lindo")).toBeInTheDocument();

      const removeFirstButton = screen.getByRole("button", { name: "Remove Market Phrases" });
      expect(removeFirstButton).toHaveClass("min-h-11", "min-w-11");
      await user.click(removeFirstButton);

      expect(screen.queryByText("Market Phrases")).not.toBeInTheDocument();
      expect(screen.getByText("Cielito Lindo")).toBeInTheDocument();
      expect(toggleButton).toHaveTextContent("1 linked");

      await user.type(screen.getByLabelText("Title"), "Oaxaca Street Food");
      await user.type(
        screen.getByLabelText("Description"),
        "Key phrases for ordering tacos and salsas.",
      );
      await user.click(screen.getByRole("button", { name: "Create module" }));

      expect(await screen.findByText("Created in My Library")).toBeInTheDocument();
      await waitFor(() => {
        expect(history.location.pathname).toBe(`/create/modules/${PERSONAL_MODULE.id}`);
      });

      expect(capturedBody).toEqual({
        title: "Oaxaca Street Food",
        description: "Key phrases for ordering tacos and salsas.",
        language: "es",
        cefr_level: null,
        visual_icon: "lucide:book-open",
        resource_ids: [resourceB.id],
      });
    });
  });

  describe("/create/resources", () => {
    it("renders New resource header, Back to Create link, h2 prompt, and all 6 canonical resource-type cards", async () => {
      server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

      renderCreateApp("/create/resources");

      expect(
        await screen.findByRole("heading", { level: 1, name: "New resource" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
      expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");
      expect(
        screen.getByRole("heading", { level: 2, name: "Choose a resource type" }),
      ).toBeInTheDocument();

      const group = screen.getByRole("group", { name: "Learning Resource types" });
      expect(within(group).getAllByRole("link")).toHaveLength(1);
      expect(within(group).getAllByRole("button")).toHaveLength(5);
      expect(within(group).getByRole("link", { name: /^Vocabulary/i })).toHaveAttribute(
        "href",
        "/create/resources/vocabulary",
      );
      for (const label of ["Song", "Recipe", "Story", "Lesson", "Exercise Set"]) {
        expect(
          within(group).getByRole("button", { name: new RegExp(`^${label}`, "i") }),
        ).toBeInTheDocument();
      }
      expect(screen.getByRole("heading", { level: 3, name: "Vocabulary" })).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 4, name: "Study tools unlocked" }),
      ).toBeInTheDocument();
    });

    it("preserves ?module=<id> on the Vocabulary link when module context is present", async () => {
      server.use(
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
      );

      renderCreateApp(`/create/resources?module=${COOKING_MODULE.id}`, null, (client) => {
        client.setQueryData(catalogQueryKeys.globalModules, [COOKING_MODULE]);
      });

      const group = await screen.findByRole("group", { name: "Learning Resource types" });
      expect(within(group).getByRole("link", { name: /^Vocabulary/i })).toHaveAttribute(
        "href",
        `/create/resources/vocabulary?module=${COOKING_MODULE.id}`,
      );
    });

    it("uses global module cache hit with 0 detail GETs and shows Back to Cooking & Kitchen link", async () => {
      let detailGetCalls = 0;
      server.use(
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
        http.get("http://localhost:8000/v1/modules/:moduleId", () => {
          detailGetCalls += 1;
          return HttpResponse.json(COOKING_MODULE);
        }),
      );

      renderCreateApp(
        `/create/resources?module=${COOKING_MODULE.id}`,
        null,
        (client) => {
          client.setQueryData(catalogQueryKeys.globalModules, [COOKING_MODULE]);
        },
      );

      const backLink = await screen.findByRole("link", { name: "Back to Cooking & Kitchen" });
      expect(backLink).toHaveAttribute("href", `/modules/${COOKING_MODULE.id}`);
      expect(screen.getByRole("status")).toHaveTextContent("Linking to module: Cooking & Kitchen");
      expect(detailGetCalls).toBe(0);
    });

    it("gates personal module cold deep link on status !== 'initializing' and resolves Back to personal title", async () => {
      let detailGetCalls = 0;
      server.use(
        http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
        http.get("http://localhost:8000/v1/modules/:moduleId", () => {
          detailGetCalls += 1;
          return HttpResponse.json(PERSONAL_MODULE);
        }),
      );

      const { adapter } = renderCreateApp(
        `/create/resources?module=${PERSONAL_MODULE.id}`,
        "initializing",
      );

      expect(await screen.findByRole("link", { name: "Back to Create" })).toBeInTheDocument();
      expect(detailGetCalls).toBe(0);

      act(() => {
        adapter.emitAuthState(SIGNED_IN_USER);
      });

      const backLink = await screen.findByRole("link", {
        name: `Back to ${PERSONAL_MODULE.title}`,
      });
      expect(backLink).toHaveAttribute("href", `/create/modules/${PERSONAL_MODULE.id}`);
      expect(detailGetCalls).toBe(1);
      expect(screen.getByRole("status")).toHaveTextContent(
        `Linking to module: ${PERSONAL_MODULE.title}`,
      );
    });

    it("falls back to Back to Create for unknown/404 module while preserving banner and clears URL on Clear module link", async () => {
      const user = userEvent.setup();
      let detailGetCalls = 0;
      server.use(
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
        http.get("http://localhost:8000/v1/modules/:moduleId", () => {
          detailGetCalls += 1;
          return HttpResponse.json(
            {
              title: "Not found",
              status: 404,
              detail: "Module not found.",
              error_code: "not_found",
            },
            { status: 404 },
          );
        }),
      );

      const { history } = renderCreateApp("/create/resources?module=MOD-UNKNOWN99");

      await waitFor(() => {
        expect(detailGetCalls).toBe(1);
      });
      expect(screen.getByRole("status")).toHaveTextContent("Linking to module: MOD-UNKNOWN99");
      expect(screen.getByRole("link", { name: "Back to Create" })).toHaveAttribute("href", "/create");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Clear module link" }));

      await waitFor(() => {
        expect(history.location.pathname).toBe("/create/resources");
        expect(history.location.search).toBe("");
        expect(screen.queryByRole("status")).not.toBeInTheDocument();
      });
    });
  });

  describe("legacy redirects and invalid module sanitization", () => {
    it.each([
      {
        from: "/create?tab=modules",
        expectedPath: "/create/module",
        expectedSearch: "",
      },
      {
        from: "/create?tab=modules&module=MOD-A17C4E90B2D86F31",
        expectedPath: "/create/module",
        expectedSearch: "",
      },
      {
        from: "/create?tab=resources",
        expectedPath: "/create/resources",
        expectedSearch: "",
      },
      {
        from: "/create?tab=resources&module=MOD-A17C4E90B2D86F31",
        expectedPath: "/create/resources",
        expectedSearch: "?module=MOD-A17C4E90B2D86F31",
      },
      {
        from: "/create?module=MOD-A17C4E90B2D86F31",
        expectedPath: "/create/resources",
        expectedSearch: "?module=MOD-A17C4E90B2D86F31",
      },
      {
        from: "/create?tab=bogus&module=MOD-A17C4E90B2D86F31",
        expectedPath: "/create/resources",
        expectedSearch: "?module=MOD-A17C4E90B2D86F31",
      },
      {
        from: "/create?tab=bogus",
        expectedPath: "/create",
        expectedSearch: "",
      },
      {
        from: "/create?module=bad%2Fid",
        expectedPath: "/create",
        expectedSearch: "",
      },
      {
        from: "/create/resources?module=bad%2Fid",
        expectedPath: "/create/resources",
        expectedSearch: "",
      },
    ])(
      "redirects $from to $expectedPath$expectedSearch with replace: true so back returns to /catalog",
      async ({ from, expectedPath, expectedSearch }) => {
        server.use(
          http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
          http.get("http://localhost:8000/v1/modules/:moduleId", () =>
            HttpResponse.json(COOKING_MODULE),
          ),
        );

        const { history } = renderCreateApp(["/catalog", from]);

        await waitFor(() => {
          expect(history.location.pathname).toBe(expectedPath);
          expect(history.location.search).toBe(expectedSearch);
        });

        history.back();
        await waitFor(() => {
          expect(history.location.pathname).toBe("/catalog");
        });
      },
    );
  });
});
