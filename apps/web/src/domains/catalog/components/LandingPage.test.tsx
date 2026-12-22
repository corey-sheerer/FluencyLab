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

const cooking = {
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

const cookingVocabulary = {
  schema_version: "1.0",
  id: "VOCAB-8DFE31A04C92B7E1",
  language: "es",
  resource_type: "vocabulary",
  visibility: "global",
  owner_user_id: null,
  curation_status: "approved",
  cefr_level: null,
  title: "Cooking & Kitchen Vocabulary",
  visual_icon: "lucide:library",
  updated_at: "2026-11-28T17:41:00Z",
  body: {
    items: [
      {
        lexeme_id: "LEX-CB03020A58183A7C",
        term: "olla",
        part_of_speech: "noun",
        senses: [
          {
            sense_id: "SENSE-599A4B48C2016407",
            context_tag: "cookware",
            translation: "pot",
            definition: "A deep pot used to boil, simmer, or stew food.",
            frequency: "common",
            visual_icon: "lucide:cooking-pot",
            seed_examples: [{ target: "Pon las papas en la olla.", english: "Put the potatoes in the pot." }],
          },
        ],
      },
      {
        lexeme_id: "LEX-4B6AD391A29C5C48",
        term: "aceite",
        part_of_speech: "noun",
        senses: [
          {
            sense_id: "SENSE-9EA0B1568200A726",
            context_tag: "ingredient",
            translation: "oil",
            definition: "Oil used for cooking.",
            frequency: "common",
            visual_icon: "lucide:droplet",
            seed_examples: [],
          },
        ],
      },
      {
        lexeme_id: "LEX-880AA952E1E37695",
        term: "mezclar",
        part_of_speech: "verb",
        senses: [
          {
            sense_id: "SENSE-07A890523AFEA4F5",
            context_tag: "food_prep",
            translation: "to mix",
            definition: "To combine ingredients.",
            frequency: "common",
            visual_icon: "lucide:blend",
            seed_examples: [],
          },
        ],
      },
    ],
  },
};

const travel = {
  ...cooking,
  id: "MOD-B28D5FA01C3E7042",
  slug: "spanish-travel",
  cefr_level: null,
  title: "Travel & Transit",
  description: "Tickets, platforms, and station phrases.",
  visual_icon: "lucide:luggage",
  resources: [
    {
      id: "VOCAB-11AA22BB33CC44DD",
      resource_type: "vocabulary",
      title: "Travel Vocabulary",
    },
  ],
  updated_at: "2026-11-20T17:41:00Z",
};

function renderApp(initialEntry = "/", adapter = createMemoryAuthAdapter({ initialState: null })) {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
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

function expectTouchTarget(element: HTMLElement) {
  expect(element.className).toContain("min-h-11");
  expect(element.className).toContain("min-w-11");
}

function modulesHandler(globalModules: readonly unknown[]) {
  return http.get("http://localhost:8000/v1/modules", ({ request }) => {
    const visibility = new URL(request.url).searchParams.get("visibility");
    return HttpResponse.json(visibility === "personal" ? [] : globalModules);
  });
}

describe("App navigation & auth flows", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("renders signed-out Home welcome card, clickable Explore modules, Module sign-in cue, and keeps Coming soon Story local", async () => {
    const user = userEvent.setup();
    server.use(
      modulesHandler([cooking, travel]),
    );

    const { history } = renderApp("/", createMemoryAuthAdapter({ initialState: null }));

    expect(await screen.findByRole("heading", { name: "FluencyLab" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Learn Spanish with real material" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" }).className).toContain("min-h-12");
    expect(screen.getByRole("link", { name: "Browse catalog" })).toHaveAttribute("href", "/catalog");
    expectTouchTarget(screen.getByRole("link", { name: "Sign in" }));
    expectTouchTarget(screen.getByRole("button", { name: "Switch to dark theme" }));

    expect(await screen.findByRole("heading", { name: "Explore modules" })).toBeInTheDocument();
    const cookingRow = await screen.findByRole("link", { name: /Cooking & Kitchen/i });
    expect(cookingRow).toHaveAttribute("href", "/modules/MOD-A17C4E90B2D86F31");
    expect(cookingRow.className).toContain("min-h-11");

    await user.click(cookingRow);
    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen" })).toBeInTheDocument();

    const story = screen.getByRole("button", { name: "Open Story" });
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    await user.click(story);
    expect(screen.getByText("Story is planned for later.")).toBeInTheDocument();
    expect(history.location.pathname).toBe("/modules/MOD-A17C4E90B2D86F31");

    const signInFlashcards = screen.getByRole("button", { name: "Sign in to open Flashcards" });
    expectTouchTarget(signInFlashcards);
    expect(screen.getByText("Sign in", { selector: "[data-slot='badge']" })).toBeInTheDocument();
    await user.click(signInFlashcards);

    await waitFor(() => {
      expect(history.location.pathname).toBe("/login");
    });
    expect(await screen.findByRole("heading", { name: "Sign in to study" })).toBeInTheDocument();
    expect(await screen.findByText("Flashcards · Cooking & Kitchen")).toBeInTheDocument();
  });

  it("renders Home initializing skeleton in top slot while public Explore modules render immediately", async () => {
    server.use(
      modulesHandler([cooking]),
    );

    renderApp("/", createMemoryAuthAdapter({ initialState: "initializing" }));

    expect(await screen.findByRole("status", { name: "Loading account" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading account summary" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Cooking & Kitchen/i })).toBeInTheDocument();
  });

  it("redirects deep-linked /resources/... while unauthenticated to /login without fetching resource", async () => {
    let resourceFetches = 0;
    server.use(
      modulesHandler([cooking]),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => {
        resourceFetches += 1;
        return HttpResponse.json(cookingVocabulary);
      }),
    );

    const { history } = renderApp(
      "/resources/VOCAB-8DFE31A04C92B7E1/flashcards?module=MOD-A17C4E90B2D86F31",
      createMemoryAuthAdapter({ initialState: null }),
    );

    await waitFor(() => {
      expect(history.location.pathname).toBe("/login");
    });
    expect(await screen.findByRole("heading", { name: "Sign in to study" })).toBeInTheDocument();
    expect(resourceFetches).toBe(0);
  });

  it("supports signed-in flow: personalized Home, Catalog search, Module launches, and Services", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      modulesHandler([cooking, travel]),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(cookingVocabulary)),
    );

    renderApp("/", createMemoryAuthAdapter({ initialState: SIGNED_IN_USER }));

    expect(await screen.findByRole("heading", { name: "Welcome back, Elena" })).toBeInTheDocument();
    expect(screen.getByText(/Study history and/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/catalog");
    expectTouchTarget(await screen.findByRole("button", { name: "Account menu" }));
    expect(await screen.findByText("Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox", { name: "Search modules" })).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.getAttribute("aria-label")),
    ).toEqual(["Home", "Learn", "Create", "Services"]);

    const home = screen.getByRole("link", { name: "Home" });
    const learn = screen.getByRole("link", { name: "Learn" });
    const create = screen.getByRole("link", { name: "Create" });
    const services = screen.getByRole("link", { name: "Services" });
    expectTouchTarget(home);
    expectTouchTarget(learn);
    expectTouchTarget(create);
    expectTouchTarget(services);
    expect(home).toHaveAttribute("aria-current", "page");

    await user.click(learn);
    expect(learn).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Learning Catalog" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "FluencyLab" })).not.toBeInTheDocument();
    const grid = screen.getByRole("list");
    expect(grid).toHaveClass("grid-cols-2");

    const cookingCard = screen.getByRole("button", { name: "Open Cooking & Kitchen" });
    expect(screen.getByRole("button", { name: "Open Travel & Transit" })).toBeInTheDocument();
    expect(cookingCard.className).toContain("min-h-11");
    expect(screen.getByText("2 modules")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search modules" }), "travel");
    expect(screen.queryByRole("button", { name: "Open Cooking & Kitchen" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open Travel & Transit" })).toBeInTheDocument();
    expect(screen.getByText("1 module")).toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Search modules" }));
    await user.click(screen.getByRole("button", { name: "Open Cooking & Kitchen" }));
    expect(screen.getByRole("heading", { name: "Cooking & Kitchen" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Resources" })).toBeInTheDocument();
    expect(screen.getByText("Cooking & Kitchen Vocabulary")).toBeInTheDocument();
    expect(screen.getByText("Vocabulary")).toBeInTheDocument();

    const flashcards = screen.getByRole("button", { name: "Open Flashcards" });
    const story = screen.getByRole("button", { name: "Open Story" });
    expectTouchTarget(flashcards);
    expectTouchTarget(story);
    await user.click(flashcards);
    expect(await screen.findByRole("heading", { name: "Flashcards" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Normal/i })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Back to module" }));
    expect(screen.getByRole("heading", { name: "Resources" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to catalog" }));
    await user.click(services);
    const lyrics = screen.getByRole("button", { name: /Lyrics/i });
    expectTouchTarget(lyrics);
    expect(screen.getByText("Coming soon")).toBeInTheDocument();

    await user.click(lyrics);
    expect(lyrics).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Lyrics will use the parsing service/i)).toBeInTheDocument();
  });

  it("shows only the study options defined for that resource type", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      modulesHandler([
        {
          ...cooking,
          resources: [
            ...cooking.resources,
            {
              id: "RECIPE-01",
              resource_type: "recipe",
              title: "Tortilla de patatas",
            },
          ],
        },
      ]),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
    );
    renderApp("/", createMemoryAuthAdapter({ initialState: SIGNED_IN_USER }));

    await user.click(await screen.findByRole("link", { name: "Learn" }));
    await user.click(screen.getByRole("button", { name: "Open Cooking & Kitchen" }));

    expect(screen.getByRole("button", { name: /Flashcards/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Story/i })).toBeInTheDocument();
    expect(screen.getByText("Tortilla de patatas")).toBeInTheDocument();
    expect(screen.getByText("No study options are defined for this resource yet.")).toBeInTheDocument();
  });

  it("opens the same flashcard setup from any module and studies the chosen verbs", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER_PAYLOAD)),
      modulesHandler([cooking, travel]),
      http.get("http://localhost:8000/v1/resources", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(cookingVocabulary)),
    );
    renderApp("/", createMemoryAuthAdapter({ initialState: SIGNED_IN_USER }));

    await user.click(await screen.findByRole("link", { name: "Learn" }));
    await user.click(screen.getByRole("button", { name: "Open Travel & Transit" }));
    await user.click(screen.getByRole("button", { name: "Open Flashcards" }));
    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    expect(screen.getByText("3 words: 2 nouns, 1 verb")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to module" }));
    await user.click(screen.getByRole("button", { name: "Back to catalog" }));

    await user.click(screen.getByRole("button", { name: "Open Cooking & Kitchen" }));
    await user.click(screen.getByRole("button", { name: "Open Flashcards" }));
    expect(await screen.findByRole("checkbox", { name: /Verbs only/i })).not.toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: /Verbs only/i }));
    await user.click(screen.getByRole("checkbox", { name: /Conjugate verbs/i }));
    await user.click(screen.getByRole("button", { name: /On the back/i }));
    await user.click(screen.getByRole("button", { name: /Write/i }));
    await user.click(screen.getByRole("button", { name: "Start" }));

    expect(screen.getByRole("heading", { name: "to mix" })).toBeInTheDocument();
    expect(screen.getByText("tú · Present")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Answer" }), "mezclas");
    await user.keyboard("{Enter}");
    expect(screen.getByText("mezclas")).toBeInTheDocument();
    expect(screen.getAllByText("to mix").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Next card" })).toBeDisabled();
  });

  it("shows session-expired toast without discarding an active Flashcards deck", async () => {
    const user = userEvent.setup();
    let meCalls = 0;
    server.use(
      modulesHandler([cooking]),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(cookingVocabulary)),
      http.get("http://localhost:8000/v1/me", () => {
        meCalls += 1;
        if (meCalls === 1) {
          return HttpResponse.json(API_USER_PAYLOAD);
        }
        return HttpResponse.json(
          { title: "Unauthorized", status: 401, detail: "Expired token", error_code: "unauthorized" },
          { status: 401 },
        );
      }),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: SIGNED_IN_USER,
      initialToken: "token-1",
      refreshedToken: null,
    });
    renderApp("/resources/VOCAB-8DFE31A04C92B7E1/flashcards?module=MOD-A17C4E90B2D86F31", adapter);

    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /Verbs only/i }));
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByRole("heading", { name: "mezclar" })).toBeInTheDocument();

    // Trigger a 401 via /v1/me refetch (e.g. clicking Account menu or background token failure)
    const { request } = await import("@/lib/http/request");
    const { UserSchema } = await import("@/domains/auth/schemas");
    await expect(request("/v1/me", { schema: UserSchema })).rejects.toThrow();

    expect(await screen.findByText("Your session expired. Sign in again to continue.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "mezclar" })).toBeInTheDocument();
  });
});
