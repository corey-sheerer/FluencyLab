import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "@/App";
import type { AuthUser } from "@/domains/auth/authAdapter";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { currentUserQueryKey } from "@/domains/auth/useCurrentUser";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const COOKING_VOCABULARY = {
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
            seed_examples: [],
          },
        ],
      },
    ],
  },
};

function renderWithAuth(initialEntry: string, adapter: ReturnType<typeof createMemoryAuthAdapter>) {
  const history = createMemoryHistory({ initialEntries: [initialEntry] });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  return {
    history,
    client,
    ...render(<App history={history} authAdapter={adapter} />, { wrapper: Wrapper }),
  };
}

describe("AccountMenu", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("renders a loading skeleton while initializing without flashing sign-in", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));
    const adapter = createMemoryAuthAdapter({ initialState: "initializing" });

    renderWithAuth("/catalog", adapter);

    expect(await screen.findByRole("status", { name: "Loading account" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Account menu" })).not.toBeInTheDocument();
  });

  it("links unauthenticated users to /login with current redirect and omits redirect on /login", async () => {
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));
    const adapter = createMemoryAuthAdapter({ initialState: null });

    const { unmount } = renderWithAuth("/catalog", adapter);
    const catalogSignIn = await screen.findByRole("link", { name: "Sign in" });
    expect(catalogSignIn).toHaveAttribute("href", "/login?redirect=%2Fcatalog");
    expect(catalogSignIn.className).toContain("min-h-11");
    unmount();

    renderWithAuth("/login", adapter);
    const loginSignIn = await screen.findByRole("link", { name: "Sign in" });
    expect(loginSignIn).toHaveAttribute("href", "/login");
  });

  it("renders initials fallback, user info dropdown, and stays on public route on sign out while clearing user cache", async () => {
    const user = userEvent.setup();
    const authUser: AuthUser = {
      uid: "uid-acct-1",
      email: "maria.lopez@example.com",
      displayName: "Maria Lopez",
      photoURL: null,
    };

    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/me", () =>
        HttpResponse.json({
          id: "uid-acct-1",
          email: "maria.lopez@example.com",
          email_verified: true,
          display_name: "Maria Lopez",
          avatar_url: null,
          auth_providers: ["google.com"],
          status: "active",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
          last_seen_at: "2026-01-01T00:00:00Z",
        }),
      ),
    );

    const adapter = createMemoryAuthAdapter({ initialState: authUser });
    const { history, client } = renderWithAuth("/catalog", adapter);

    const menuButton = await screen.findByRole("button", { name: "Account menu" });
    expect(menuButton.className).toContain("min-h-11");
    expect(menuButton).toHaveTextContent("ML");

    await waitFor(() => {
      expect(client.getQueryData(currentUserQueryKey("uid-acct-1"))).toBeDefined();
    });

    await user.click(menuButton);
    expect(await screen.findByText("Maria Lopez")).toBeInTheDocument();
    expect(screen.getByText("maria.lopez@example.com")).toBeInTheDocument();
    expect(screen.getByText("Google account")).toBeInTheDocument();

    const signOutItem = screen.getByRole("menuitem", { name: "Sign out" });
    expect(signOutItem.className).toContain("min-h-11");
    await user.click(signOutItem);

    expect((await screen.findAllByText("Signed out.")).length).toBeGreaterThan(0);
    expect(history.location.pathname).toBe("/catalog");
    expect(client.getQueryData(currentUserQueryKey("uid-acct-1"))).toBeUndefined();
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("renders user icon fallback when name and photo are absent and uses referrerPolicy=no-referrer when photo is present", async () => {
    const user = userEvent.setup();
    const originalImage = window.Image;
    class ImmediateImage {
      complete = true;
      naturalWidth = 100;
      referrerPolicy = "";
      crossOrigin: string | null = null;
      private listeners = new Map<string, Set<(event: { currentTarget: ImmediateImage }) => void>>();

      set src(_value: string) {
        queueMicrotask(() => {
          for (const listener of this.listeners.get("load") ?? []) {
            listener({ currentTarget: this });
          }
        });
      }

      addEventListener(event: string, listener: (event: { currentTarget: ImmediateImage }) => void) {
        const set = this.listeners.get(event) ?? new Set();
        set.add(listener);
        this.listeners.set(event, set);
      }

      removeEventListener(event: string, listener: (event: { currentTarget: ImmediateImage }) => void) {
        this.listeners.get(event)?.delete(listener);
      }
    }
    Object.defineProperty(window, "Image", { value: ImmediateImage, configurable: true });

    try {
      server.use(
        http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
        http.get("http://localhost:8000/v1/me", () =>
          HttpResponse.json({
            id: "uid-photo",
            email: null,
            email_verified: true,
            display_name: null,
            avatar_url: "https://lh3.googleusercontent.com/avatar.png",
            auth_providers: ["google.com"],
            status: "active",
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
            last_seen_at: "2026-01-01T00:00:00Z",
          }),
        ),
      );

      const adapter = createMemoryAuthAdapter({
        initialState: {
          uid: "uid-photo",
          email: null,
          displayName: null,
          photoURL: "https://lh3.googleusercontent.com/avatar.png",
        },
      });

      renderWithAuth("/catalog", adapter);

      const trigger = await screen.findByRole("button", { name: "Account menu" });
      await waitFor(() => {
        const img = trigger.querySelector("img");
        expect(img).not.toBeNull();
        expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
      });

      await user.click(trigger);
      expect(await screen.findByText("FluencyLab learner")).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "Image", { value: originalImage, configurable: true });
    }

    const noPhotoAdapter = createMemoryAuthAdapter({
      initialState: {
        uid: "uid-no-photo",
        email: null,
        displayName: null,
        photoURL: null,
      },
    });
    renderWithAuth("/catalog", noPhotoAdapter);
    const fallbackTriggers = await screen.findAllByRole("button", { name: "Account menu" });
    const fallbackTrigger = fallbackTriggers[fallbackTriggers.length - 1];
    expect(fallbackTrigger?.querySelector("[data-icon='lucide:user']")).toBeInTheDocument();
  });

  it("redirects from /resources/... to /modules/$moduleId on sign out when module search param is present", async () => {
    const user = userEvent.setup();
    const authUser: AuthUser = {
      uid: "uid-study-out-1",
      email: "learner@example.com",
      displayName: null,
      photoURL: null,
    };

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
      http.get("http://localhost:8000/v1/me", () =>
        HttpResponse.json({
          id: "uid-study-out-1",
          email: "learner@example.com",
          email_verified: true,
          display_name: null,
          avatar_url: null,
          auth_providers: ["google.com"],
          status: "active",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
          last_seen_at: "2026-01-01T00:00:00Z",
        }),
      ),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(COOKING_VOCABULARY)),
    );

    const adapter = createMemoryAuthAdapter({ initialState: authUser });
    const { history } = renderWithAuth(
      "/resources/VOCAB-8DFE31A04C92B7E1/flashcards?module=MOD-A17C4E90B2D86F31",
      adapter,
    );

    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    expect((await screen.findAllByText("Signed out.")).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/modules/MOD-A17C4E90B2D86F31");
    });
  });

  it("redirects from /resources/... to /catalog on sign out when module search param is absent", async () => {
    const user = userEvent.setup();
    const authUser: AuthUser = {
      uid: "uid-study-out-2",
      email: "learner@example.com",
      displayName: null,
      photoURL: null,
    };

    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/me", () =>
        HttpResponse.json({
          id: "uid-study-out-2",
          email: "learner@example.com",
          email_verified: true,
          display_name: null,
          avatar_url: null,
          auth_providers: ["google.com"],
          status: "active",
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
          last_seen_at: "2026-01-01T00:00:00Z",
        }),
      ),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(COOKING_VOCABULARY)),
    );

    const adapter = createMemoryAuthAdapter({ initialState: authUser });
    const { history } = renderWithAuth("/resources/VOCAB-8DFE31A04C92B7E1/flashcards", adapter);

    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    expect((await screen.findAllByText("Signed out.")).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
    });
  });
});
