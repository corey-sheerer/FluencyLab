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
  resources: [
    {
      id: "VOCAB-8DFE31A04C92B7E1",
      resource_type: "vocabulary",
      title: "Cooking & Kitchen Vocabulary",
    },
  ],
  updated_at: "2026-11-28T17:41:00Z",
};

const PERSONAL_MODULE: CatalogModule = {
  schema_version: "1.0",
  id: "MOD-PERSONAL12345678",
  slug: "market-phrases",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "B1",
  title: "Oaxaca Market Phrases",
  description: "Bargaining and produce vocabulary.",
  visual_icon: "lucide:shopping-bag",
  resources: [],
  updated_at: "2026-12-21T16:00:00Z",
};

const UNLINKED_RESOURCE_SUMMARY: CatalogResource = {
  schema_version: "1.0",
  id: "VOCAB-PERSONAL99999999",
  language: "es",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A2",
  title: "Street Food Drinks",
  resource_type: "vocabulary",
  visual_icon: "lucide:cup-soda",
  updated_at: "2026-12-22T11:00:00Z",
};

const UNLINKED_VOCABULARY: VocabularyResource = {
  schema_version: "1.0",
  id: UNLINKED_RESOURCE_SUMMARY.id,
  language: "es",
  resource_type: "vocabulary",
  visibility: "personal",
  owner_user_id: "uid-learner-1",
  curation_status: "private",
  cefr_level: "A2",
  title: "Street Food Drinks",
  visual_icon: "lucide:cup-soda",
  updated_at: "2026-12-22T11:00:00Z",
  body: {
    items: [
      {
        lexeme_id: "LEX-0000000000000001",
        term: "horchata",
        part_of_speech: "noun",
        senses: [
          {
            sense_id: "SENSE-0000000000000001",
            context_tag: "drink",
            translation: "rice drink",
            definition: "A sweet cinnamon rice beverage.",
            frequency: "common",
            visual_icon: "lucide:cup-soda",
            seed_examples: [],
          },
        ],
      },
    ],
  },
};

function renderApp(initialEntry: string, authState: "initializing" | AuthUser | null) {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const adapter = createMemoryAuthAdapter({ initialState: authState });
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

describe("/catalog & My Library route integration", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("renders curated Catalog only for signed-out visitors on /catalog and /catalog?tab=library with zero personal API requests", async () => {
    let personalModuleCalls = 0;
    let personalResourceCalls = 0;

    server.use(
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalModuleCalls += 1;
          return HttpResponse.json({ status: 401 }, { status: 401 });
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalResourceCalls += 1;
          return HttpResponse.json({ status: 401 }, { status: 401 });
        }
        return HttpResponse.json([]);
      }),
    );

    const first = renderApp("/catalog", null);
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByText(/sign in to view/i)).not.toBeInTheDocument();
    expect(personalModuleCalls).toBe(0);
    expect(personalResourceCalls).toBe(0);
    first.unmount();

    renderApp("/catalog?tab=library", null);
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Filter library by type" })).not.toBeInTheDocument();
    expect(personalModuleCalls).toBe(0);
    expect(personalResourceCalls).toBe(0);
  });

  it("lazy-loads personal APIs only after switching to My Library, syncs URL, and returns from Flashcards via Back to My Library", async () => {
    const user = userEvent.setup();
    let personalModuleCalls = 0;
    let personalResourceCalls = 0;

    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalModuleCalls += 1;
          return HttpResponse.json([PERSONAL_MODULE]);
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
      http.get("http://localhost:8000/v1/resources", ({ request }) => {
        const visibility = new URL(request.url).searchParams.get("visibility");
        if (visibility === "personal") {
          personalResourceCalls += 1;
          return HttpResponse.json([UNLINKED_RESOURCE_SUMMARY]);
        }
        return HttpResponse.json([]);
      }),
      http.get(`http://localhost:8000/v1/resources/${UNLINKED_RESOURCE_SUMMARY.id}`, () =>
        HttpResponse.json(UNLINKED_VOCABULARY),
      ),
    );

    const { history } = renderApp("/catalog", SIGNED_IN_USER);

    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    const catalogTab = screen.getByRole("tab", { name: "Catalog" });
    const libraryTab = screen.getByRole("tab", { name: "My Library" });
    expect(catalogTab).toHaveAttribute("aria-selected", "true");
    expect(libraryTab).toHaveAttribute("aria-selected", "false");
    expect(catalogTab.className).toContain("min-h-11");
    expect(libraryTab.className).toContain("min-h-11");

    // Verify aria-controls resolves to a valid tabpanel element
    const activePanelId = catalogTab.getAttribute("aria-controls");
    const libraryPanelId = libraryTab.getAttribute("aria-controls");
    expect(activePanelId).toBeTruthy();
    expect(libraryPanelId).toBeTruthy();
    expect(document.getElementById(activePanelId!)).toHaveAttribute("role", "tabpanel");
    expect(document.getElementById(libraryPanelId!)).toHaveAttribute("role", "tabpanel");

    expect(personalModuleCalls).toBe(0);
    expect(personalResourceCalls).toBe(0);

    await user.click(libraryTab);

    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("?tab=library");
    });
    expect(await screen.findByText("Oaxaca Market Phrases")).toBeInTheDocument();
    expect(screen.getByText("Street Food Drinks")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "My Modules" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Unlinked Resources" })).not.toBeInTheDocument();
    const filterGroup = screen.getByRole("group", { name: "Filter library by type" });
    expect(within(filterGroup).getByRole("button", { name: /^All\s*2$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(filterGroup).getByRole("button", { name: /^Modules\s*1$/i })).toBeInTheDocument();
    expect(within(filterGroup).getByRole("button", { name: /^Resources\s*1$/i })).toBeInTheDocument();
    expect(personalModuleCalls).toBe(1);
    expect(personalResourceCalls).toBe(1);

    // Learn My Library tab is strictly read-only: zero authoring controls
    expect(screen.queryByRole("button", { name: /Add to module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add to module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New module/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /New module/i })).not.toBeInTheDocument();

    // Launch Flashcards from the unlinked resource
    await user.click(screen.getByRole("link", { name: "Flashcards" }));

    await waitFor(() => {
      expect(history.location.pathname).toBe(
        `/resources/${UNLINKED_RESOURCE_SUMMARY.id}/flashcards`,
      );
      expect(history.location.search).toBe("?from=library");
    });

    expect(await screen.findByRole("heading", { name: "Street Food Drinks" })).toBeInTheDocument();
    const backButton = screen.getByRole("button", { name: "Back to My Library" });
    expect(backButton.className).toContain("min-h-11");

    await user.click(backButton);

    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("?tab=library");
    });
    expect(await screen.findByText("Oaxaca Market Phrases")).toBeInTheDocument();

    // Switching back to Catalog clears ?tab=library from URL
    await user.click(screen.getByRole("tab", { name: "Catalog" }));
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
      expect(history.location.search).toBe("");
    });
  });

  it("strips invalid tab search params to default Catalog tab", async () => {
    let personalModuleCalls = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      http.get("http://localhost:8000/v1/modules", ({ request }) => {
        if (new URL(request.url).searchParams.get("visibility") === "personal") {
          personalModuleCalls += 1;
        }
        return HttpResponse.json([GLOBAL_MODULE]);
      }),
    );

    renderApp("/catalog?tab=invalid", SIGNED_IN_USER);

    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Catalog" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "My Library" })).toHaveAttribute("aria-selected", "false");
    expect(personalModuleCalls).toBe(0);
  });
});
