import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory } from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "@/App";
import { AuthError, type AuthUser } from "@/domains/auth/authAdapter";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const AUTH_USER: AuthUser = {
  uid: "uid-login-1",
  email: "maria@example.com",
  displayName: "Maria Lopez",
  photoURL: null,
};

const API_USER = {
  id: "uid-login-1",
  email: "maria@example.com",
  email_verified: true,
  display_name: "Maria Lopez",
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

function renderLoginRoute(initialEntry: string, adapter = createMemoryAuthAdapter({ initialState: null })) {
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

describe("LoginPage", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("renders default Welcome heading, honest copy, emulator badge, and redirects to sanitized target after sign-in", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER)),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(COOKING_VOCABULARY)),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInUser: AUTH_USER,
      isEmulator: true,
    });

    const { history } = renderLoginRoute("/login", adapter);

    expect(await screen.findByRole("heading", { name: "Welcome to FluencyLab" })).toBeInTheDocument();
    expect(screen.getByText("Local Auth Emulator")).toBeInTheDocument();
    expect(
      screen.getByText("Practice with flashcards and voice recognition. Progress tracking and personal resources are coming next."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse modules without signing in" })).toHaveAttribute("href", "/catalog");

    const googleButton = screen.getByRole("button", { name: "Continue with Google" });
    expect(googleButton.className).toContain("min-h-12");

    await user.click(googleButton);

    await waitFor(() => {
      expect(history.location.pathname).toBe("/");
    });
    expect(await screen.findByRole("heading", { name: "Welcome back, Maria" })).toBeInTheDocument();
  });

  it("shows study context heading, module subtitle, and back link, then redirects to gated study URL", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER)),
      http.get("http://localhost:8000/v1/resources/:resourceId", () => HttpResponse.json(COOKING_VOCABULARY)),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInUser: AUTH_USER,
    });

    const target = encodeURIComponent("/resources/VOCAB-8DFE31A04C92B7E1/flashcards?module=MOD-A17C4E90B2D86F31");
    const { history } = renderLoginRoute(`/login?redirect=${target}`, adapter);

    expect(await screen.findByRole("heading", { name: "Sign in to study" })).toBeInTheDocument();
    expect(await screen.findByText("Flashcards · Cooking & Kitchen")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Cooking & Kitchen" })).toHaveAttribute(
      "href",
      "/modules/MOD-A17C4E90B2D86F31",
    );

    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(history.location.pathname).toBe("/resources/VOCAB-8DFE31A04C92B7E1/flashcards");
      expect(history.location.search).toBe("?module=MOD-A17C4E90B2D86F31");
    });
    expect(await screen.findByRole("heading", { name: "Cooking & Kitchen Vocabulary" })).toBeInTheDocument();
  });

  it("rejects open redirects like //evil.com and falls back to /", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([COOKING_MODULE])),
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER)),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInUser: AUTH_USER,
    });

    const { history } = renderLoginRoute(`/login?redirect=${encodeURIComponent("//evil.com/phish")}`, adapter);

    expect(await screen.findByRole("heading", { name: "Welcome to FluencyLab" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(history.location.pathname).toBe("/");
      expect(history.location.search).toBe("");
    });
  });

  it("renders a quiet status note on popup_closed without an alert banner", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInError: new AuthError("popup_closed", "Sign-in was canceled before finishing."),
    });

    renderLoginRoute("/login", adapter);

    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Sign-in was cancelled. Try again when you're ready.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers a one-tap redirect fallback on popup_blocked and webview guidance on webview_disallowed", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/me", () => HttpResponse.json(API_USER)),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInUser: AUTH_USER,
      signInError: new AuthError("popup_blocked", "Sign-in popup was blocked."),
    });

    renderLoginRoute("/login", adapter);

    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByText("Your browser blocked the sign-in popup.")).toBeInTheDocument();

    adapter.setSignInError(null);
    await user.click(screen.getByRole("button", { name: "Continue with redirect" }));
    expect(adapter.getLastSignInMode()).toBe("redirect");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Welcome back, Maria" })).toBeInTheDocument();
    });
  });

  it("shows clear browser guidance for webview_disallowed", async () => {
    const user = userEvent.setup();
    server.use(http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])));

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInError: new AuthError("webview_disallowed", "Disallowed user agent"),
    });

    renderLoginRoute("/login", adapter);

    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Safari or Chrome/i);
  });

  it("recovers cleanly when GET /v1/me fails with 503 or 403 without redirect loops", async () => {
    const user = userEvent.setup();
    let failMode: "403" | "503" | null = "403";
    server.use(
      http.get("http://localhost:8000/v1/modules", () => HttpResponse.json([])),
      http.get("http://localhost:8000/v1/me", () => {
        if (failMode === "403") {
          return HttpResponse.json(
            {
              title: "Forbidden",
              status: 403,
              detail: "This account has been disabled.",
              error_code: "account_disabled",
            },
            { status: 403 },
          );
        }
        if (failMode === "503") {
          return HttpResponse.json(
            {
              title: "Service Unavailable",
              status: 503,
              detail: "Database temporarily unavailable.",
              error_code: "service_unavailable",
            },
            { status: 503 },
          );
        }
        return HttpResponse.json(API_USER);
      }),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: null,
      signInUser: AUTH_USER,
    });

    const { history } = renderLoginRoute("/login?redirect=%2Fcatalog", adapter);

    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));

    expect(await screen.findByRole("heading", { name: "Account unavailable" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("This account has been disabled.");
    expect(history.location.pathname).toBe("/login");

    failMode = "503";
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "Could not finish signing in" }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(history.location.pathname).toBe("/login");

    failMode = null;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => {
      expect(history.location.pathname).toBe("/catalog");
    });

    // Verify Sign out recovery works on 403 as well
    failMode = "403";
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await user.click(await screen.findByRole("link", { name: "Sign in" }));
    await user.click(await screen.findByRole("button", { name: "Continue with Google" }));

    expect(await screen.findByRole("heading", { name: "Account unavailable" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Welcome to FluencyLab" })).toBeInTheDocument();
  });
});
