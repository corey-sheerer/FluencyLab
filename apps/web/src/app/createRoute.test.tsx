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
  resources: [
    {
      id: "VOCAB-8DFE31A04C92B7E1",
      resource_type: "vocabulary",
      title: "Cooking & Kitchen Vocabulary",
    },
  ],
  updated_at: "2026-11-28T17:41:00Z",
};

function renderCreateApp(
  initialEntry = "/create",
  initialAuthState: "initializing" | AuthUser | null = null,
) {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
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
    ...render(<App history={history} authAdapter={adapter} />, { wrapper: Wrapper }),
  };
}

describe("/create route integration", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("displays Create header, marks Create nav active, and activates Learning Resources by default", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])));

    renderCreateApp("/create");

    expect(await screen.findByRole("heading", { level: 1, name: "Create" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("tab", { name: "Learning Resources" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Modules" })).toHaveAttribute("aria-selected", "false");

    const group = screen.getByRole("group", { name: "Learning Resource types" });
    expect(within(group).getAllByRole("button")).toHaveLength(6);
    expect(within(group).getByRole("button", { name: /^Vocabulary/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(group).getByRole("button", { name: /^Lyrics/i })).toBeInTheDocument();
    expect(
      screen.getByText(/JSON-based vocabulary creation is coming next/i),
    ).toBeInTheDocument();
  });

  it("coerces invalid ?tab=bogus search parameter to Learning Resources", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    renderCreateApp("/create?tab=bogus");

    expect(await screen.findByRole("tab", { name: "Learning Resources" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tab", { name: "Modules" })).toHaveAttribute("aria-selected", "false");
  });

  it("activates Modules tab when ?tab=modules is present and shows calm sign-in prompt when signed out", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    renderCreateApp("/create?tab=modules");

    expect(await screen.findByRole("tab", { name: "Modules" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "Create a personal module" }),
    ).toBeInTheDocument();

    const main = screen.getByRole("main");
    const signInLink = within(main).getByRole("link", { name: "Sign in" });
    expect(signInLink.className).toContain("min-h-11");
    const href = signInLink.getAttribute("href") ?? "";
    const parsed = new URL(href, "https://app.invalid");
    expect(parsed.pathname).toBe("/login");
    expect(parsed.searchParams.get("redirect")).toBe("/create?tab=modules");
  });

  it("renders module form skeleton while auth is initializing without personal API calls", async () => {
    let personalGetCalls = 0;
    let postCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request: req }) => {
        const visibility = new URL(req.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalGetCalls += 1;
        }
        return HttpResponse.json([]);
      }),
      http.post("http://localhost:8000/v1/modules", () => {
        postCalls += 1;
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    renderCreateApp("/create?tab=modules", "initializing");

    const skeleton = await screen.findByRole("status", { name: "Loading module form" });
    expect(skeleton).toHaveAttribute("aria-busy", "true");
    expect(personalGetCalls).toBe(0);
    expect(postCalls).toBe(0);
  });

  it("creates a personal module, toasts Created in My Library, and navigates to the new module page", async () => {
    const user = userEvent.setup();
    const createdModule = {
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
      resources: [],
      updated_at: "2026-12-21T18:00:00Z",
    };

    let capturedBody: unknown = null;
    let detailGetCalls = 0;

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
      http.post("http://localhost:8000/v1/modules", async ({ request: req }) => {
        capturedBody = await req.json();
        return HttpResponse.json(createdModule, { status: 201 });
      }),
      http.get("http://localhost:8000/v1/modules/:moduleId", () => {
        detailGetCalls += 1;
        return HttpResponse.json(createdModule);
      }),
    );

    const { history } = renderCreateApp("/create?tab=modules", SIGNED_IN_USER);

    const titleInput = await screen.findByLabelText("Title");
    await user.type(titleInput, "Oaxaca Street Food");
    await user.type(
      screen.getByLabelText("Description"),
      "Key phrases for ordering tacos and salsas.",
    );

    const levelGroup = screen.getByRole("group", { name: "Level (optional)" });
    await user.click(within(levelGroup).getByRole("button", { name: "B1" }));

    const iconGroup = screen.getByRole("group", { name: "Icon" });
    await user.click(within(iconGroup).getByRole("button", { name: "Coffee cup" }));

    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(await screen.findByText("Created in My Library")).toBeInTheDocument();
    await waitFor(() => {
      expect(history.location.pathname).toBe("/modules/MOD-PERSONAL00000001");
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
    expect(screen.getByText("Key phrases for ordering tacos and salsas.")).toBeInTheDocument();
    expect(detailGetCalls).toBe(0);
  });

  it("preserves form input and displays inline field error on 422 ProblemDetail failure", async () => {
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

    const { history } = renderCreateApp("/create?tab=modules", SIGNED_IN_USER);

    const titleInput = await screen.findByLabelText("Title");
    const descriptionInput = screen.getByLabelText("Description");
    await user.type(titleInput, "Duplicate Title");
    await user.type(descriptionInput, "Some description here.");
    await user.click(screen.getByRole("button", { name: "Create module" }));

    expect(await screen.findByText("A module with this title already exists.")).toBeInTheDocument();
    expect(history.location.pathname).toBe("/create");
    expect(new URLSearchParams(history.location.search).get("tab")).toBe("modules");
    expect(titleInput).toHaveValue("Duplicate Title");
    expect(descriptionInput).toHaveValue("Some description here.");
  });

  it("switches to Learning Resources tab when Cancel is clicked while signed in", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
    );

    const { history } = renderCreateApp(
      "/create?tab=modules&module=MOD-A17C4E90B2D86F31",
      SIGNED_IN_USER,
    );

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("resources");
      expect(params.get("module")).toBe("MOD-A17C4E90B2D86F31");
    });
  });

  it("switches tabs in URL search while preserving ?module=<id>", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])));

    const { history } = renderCreateApp("/create?tab=resources&module=MOD-A17C4E90B2D86F31");

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Linking to module: Cooking & Kitchen",
      );
    });

    await user.click(screen.getByRole("tab", { name: "Modules" }));
    await waitFor(() => {
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("modules");
      expect(params.get("module")).toBe("MOD-A17C4E90B2D86F31");
    });

    await user.click(screen.getByRole("tab", { name: "Learning Resources" }));
    await waitFor(() => {
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("resources");
      expect(params.get("module")).toBe("MOD-A17C4E90B2D86F31");
    });
  });

  it("resolves module title from /v1/modules and clears module link while preserving tab", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])));

    const { history } = renderCreateApp("/create?tab=resources&module=MOD-A17C4E90B2D86F31");

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Linking to module: Cooking & Kitchen",
      );
    });

    await user.click(screen.getByRole("button", { name: "Clear module link" }));

    await waitFor(() => {
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      const params = new URLSearchParams(history.location.search);
      expect(params.get("tab")).toBe("resources");
      expect(params.has("module")).toBe(false);
    });
  });

  it("acknowledges an unknown module ID cleanly without error", async () => {
    let modulesResolved = false;
    server.use(
      http.get("http://localhost:8000/v1/modules", () => {
        modulesResolved = true;
        return HttpResponse.json([COOKING_MODULE]);
      }),
    );

    renderCreateApp("/create?module=MOD-UNKNOWN99");

    await waitFor(() => {
      expect(modulesResolved).toBe(true);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Linking to module: MOD-UNKNOWN99");
    expect(screen.getByRole("button", { name: "Clear module link" })).toBeInTheDocument();
  });
});
