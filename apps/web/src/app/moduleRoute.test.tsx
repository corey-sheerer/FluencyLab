import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { act, render, screen, waitFor, within } from "@testing-library/react";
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

const PERSONAL_MODULE = {
  schema_version: "1.0",
  id: "MOD-PERSONAL12345678",
  slug: "market-phrases",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Oaxaca Market Phrases",
  description: "Bargaining and produce vocabulary for street markets.",
  visual_icon: "lucide:shopping-bag",
  resources: [],
  updated_at: "2026-12-21T16:00:00Z",
};

const POPULATED_PERSONAL_MODULE = {
  ...PERSONAL_MODULE,
  resources: [
    {
      id: "VOCAB-PERSONAL00000001",
      resource_type: "vocabulary",
      title: "Fruit & Produce Stand",
    },
    {
      id: "VOCAB-PERSONAL00000002",
      resource_type: "vocabulary",
      title: "Bargaining Numbers",
    },
  ],
};

const GLOBAL_MODULE = {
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

const POPULATED_GLOBAL_MODULE = {
  ...GLOBAL_MODULE,
  resources: [
    {
      id: "VOCAB-8DFE31A04C92B7E1",
      resource_type: "vocabulary",
      title: "Cooking & Kitchen Vocabulary",
    },
  ],
};

function renderModuleApp(
  initialEntry: string,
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

describe("/modules/$moduleId route integration", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("loads a personal module on signed-in cold deep link, shows Personal badge, and resolves header title with a single detail GET", async () => {
    let detailCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([GLOBAL_MODULE])),
      http.get("http://localhost:8000/v1/modules/:moduleId", ({ params }) => {
        detailCalls += 1;
        expect(params.moduleId).toBe(PERSONAL_MODULE.id);
        return HttpResponse.json(PERSONAL_MODULE);
      }),
    );

    renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, SIGNED_IN_USER);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Oaxaca Market Phrases" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Bargaining and produce vocabulary for street markets."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Personal, only visible to you")).toHaveTextContent("Personal");
    expect(detailCalls).toBe(1);
  });

  it("does not show the Personal badge on global approved modules", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([GLOBAL_MODULE])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () => HttpResponse.json(GLOBAL_MODULE)),
    );

    renderModuleApp(`/modules/${GLOBAL_MODULE.id}`, null);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Cooking & Kitchen" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Personal, only visible to you")).not.toBeInTheDocument();
    expect(screen.queryByText("Personal")).not.toBeInTheDocument();
  });

  it("gates module detail fetch while auth is initializing and resolves without 404 flash once authenticated", async () => {
    let detailCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/modules/:moduleId", ({ params }) => {
        detailCalls += 1;
        expect(params.moduleId).toBe(PERSONAL_MODULE.id);
        return HttpResponse.json(PERSONAL_MODULE);
      }),
    );

    const { adapter } = renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, "initializing");

    expect(await screen.findByText("Loading modules")).toBeInTheDocument();
    expect(detailCalls).toBe(0);
    expect(screen.queryByText(/isn't available/i)).not.toBeInTheDocument();

    act(() => {
      adapter.emitAuthState(SIGNED_IN_USER);
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Oaxaca Market Phrases" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Personal, only visible to you")).toHaveTextContent("Personal");
    expect(detailCalls).toBe(1);
  });

  it("prompts unauthenticated users with a sign-in redirect when a module returns 404", async () => {
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(
          {
            title: "Not found",
            status: 404,
            detail: "Module not found.",
            error_code: "not_found",
          },
          { status: 404 },
        ),
      ),
    );

    renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, null);

    expect(
      await screen.findByText(
        "This module isn't available. If it's a personal module, sign in to view it.",
      ),
    ).toBeInTheDocument();

    const main = screen.getByRole("main");
    const signInLink = within(main).getByRole("link", { name: "Sign in" });
    expect(signInLink.className).toContain("min-h-11");
    const parsed = new URL(signInLink.getAttribute("href") ?? "", "https://app.invalid");
    expect(parsed.pathname).toBe("/login");
    expect(parsed.searchParams.get("redirect")).toBe(`/modules/${PERSONAL_MODULE.id}`);
    expect(within(main).getByRole("link", { name: "Back to catalog" })).toHaveAttribute(
      "href",
      "/catalog",
    );
  });

  it("shows a calm not-found fallback without Sign in CTA for signed-in users on 404", async () => {
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(
          {
            title: "Not found",
            status: 404,
            detail: "Module not found.",
            error_code: "not_found",
          },
          { status: 404 },
        ),
      ),
    );

    renderModuleApp("/modules/MOD-MISSING000000001", SIGNED_IN_USER);

    expect(await screen.findByText("This module isn't available.")).toBeInTheDocument();
    const main = screen.getByRole("main");
    expect(within(main).getByRole("link", { name: "Back to catalog" })).toHaveAttribute(
      "href",
      "/catalog",
    );
    expect(within(main).queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(within(main).queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("renders retry state on transient 500 error and recovers when Try again is clicked", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    let attempts = 0;

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () => {
        attempts += 1;
        if (shouldFail) {
          return HttpResponse.json(
            {
              title: "Internal server error",
              status: 500,
              detail: "Temporary server failure.",
              error_code: "internal_error",
            },
            { status: 500 },
          );
        }
        return HttpResponse.json(PERSONAL_MODULE);
      }),
    );

    renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, SIGNED_IN_USER);

    const retryButton = await screen.findByRole(
      "button",
      { name: "Try again" },
      { timeout: 5000 },
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Temporary server failure.");
    const attemptsBeforeRetry = attempts;

    shouldFail = false;
    await user.click(retryButton);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Oaxaca Market Phrases" }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(attempts).toBe(attemptsBeforeRetry + 1);
    });
  });

  it("renders global modules as strictly read-only for both signed-out and signed-in learners with zero Create or manage controls", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([GLOBAL_MODULE])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () => HttpResponse.json(GLOBAL_MODULE)),
    );

    const signedOut = renderModuleApp(`/modules/${GLOBAL_MODULE.id}`, null);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Cooking & Kitchen" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to catalog" })).toBeInTheDocument();
    expect(screen.getByText("This module has no resources yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Manage in Create/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add resources in Create/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit details/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add resource/i })).not.toBeInTheDocument();
    signedOut.unmount();

    server.use(
      http.get("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(POPULATED_GLOBAL_MODULE),
      ),
    );
    const { history } = renderModuleApp(`/modules/${GLOBAL_MODULE.id}`, SIGNED_IN_USER);
    expect(await screen.findByText("Cooking & Kitchen Vocabulary")).toBeInTheDocument();
    const backButton = screen.getByRole("button", { name: "Back to catalog" });
    expect(backButton).toBeInTheDocument();
    expect(screen.queryByLabelText("Personal, only visible to you")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Manage in Create/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit details/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add resource/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move .* up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move .* down/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove .* from module/i })).not.toBeInTheDocument();

    await user.click(backButton);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("");
    });
  });

  it("renders empty personal module with Back to My Library and Add resources in Create CTA without Manage in Create or inline authoring controls", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([PERSONAL_MODULE])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(PERSONAL_MODULE),
      ),
    );

    const { history } = renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, SIGNED_IN_USER);

    expect(
      await screen.findByRole("heading", { level: 3, name: "No resources yet" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to My Library" })).toBeInTheDocument();

    const addInCreateLink = screen.getByRole("link", { name: "Add resources in Create" });
    expect(addInCreateLink.className).toContain("min-h-11");
    expect(addInCreateLink).toHaveAttribute("href", `/create/modules/${PERSONAL_MODULE.id}`);

    expect(screen.queryByRole("link", { name: "Manage in Create" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit details/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add existing resource/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(addInCreateLink);
    await waitFor(() => {
      expect(history.location.pathname).toBe(`/create/modules/${PERSONAL_MODULE.id}`);
    });
  });

  it("renders populated personal module as read-only study view with study launches and one quiet Manage in Create link", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () =>
        HttpResponse.json([POPULATED_PERSONAL_MODULE]),
      ),
      http.get("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(POPULATED_PERSONAL_MODULE),
      ),
    );

    const { history } = renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, SIGNED_IN_USER);

    expect(await screen.findByText("Fruit & Produce Stand")).toBeInTheDocument();
    expect(screen.getByText("Bargaining Numbers")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to My Library" })).toBeInTheDocument();

    const manageLinks = screen.getAllByRole("link", { name: "Manage in Create" });
    expect(manageLinks).toHaveLength(1);
    expect(manageLinks[0]).toHaveAttribute("href", `/create/modules/${PERSONAL_MODULE.id}`);
    expect(manageLinks[0]?.className).toContain("min-h-11");

    expect(screen.queryByRole("button", { name: /Edit details/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add resource/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move .* up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Move .* down/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove .* from module/i })).not.toBeInTheDocument();

    const [firstLaunchButton] = screen.getAllByRole("button", { name: "Open Flashcards" });
    if (!firstLaunchButton) {
      throw new Error("Expected at least one Open Flashcards button");
    }
    await user.click(firstLaunchButton);

    await waitFor(() => {
      expect(history.location.pathname).toBe(
        `/resources/${POPULATED_PERSONAL_MODULE.resources[0]?.id}/flashcards`,
      );
      expect(history.location.search).toBe(`?module=${PERSONAL_MODULE.id}`);
    });
  });

  it("navigates Back to My Library to /catalog?tab=library from a personal module", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([PERSONAL_MODULE])),
      http.get("http://localhost:8000/v1/modules/:moduleId", () =>
        HttpResponse.json(PERSONAL_MODULE),
      ),
    );

    const { history } = renderModuleApp(`/modules/${PERSONAL_MODULE.id}`, SIGNED_IN_USER);

    const backButton = await screen.findByRole("button", { name: "Back to My Library" });
    await user.click(backButton);

    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("?tab=library");
    });
  });
});
