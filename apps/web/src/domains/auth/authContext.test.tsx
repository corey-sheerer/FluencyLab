import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { AuthError, type AuthUser } from "@/domains/auth/authAdapter";
import { AuthProvider, useAuth } from "@/domains/auth/authContext";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { ApiRequestError } from "@/lib/http/errors";
import { request, resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const USER_A: AuthUser = {
  uid: "uid-alice",
  email: "alice@example.com",
  displayName: "Alice",
  photoURL: null,
};

const USER_B: AuthUser = {
  uid: "uid-bob",
  email: "bob@example.com",
  displayName: "Bob",
  photoURL: null,
};

function AuthProbe() {
  const {
    status,
    user,
    isEmulator,
    signInWithGoogle,
    signOut,
    lastError,
    clearError,
    sessionExpired,
    clearSessionExpired,
  } = useAuth();

  return (
    <div>
      <div data-testid="status">{status}</div>
      <div data-testid="uid">{user?.uid ?? "none"}</div>
      <div data-testid="emulator">{String(isEmulator)}</div>
      <div data-testid="error">{lastError ? `${lastError.code}:${lastError.message}` : "none"}</div>
      <div data-testid="expired">{String(sessionExpired)}</div>
      <button type="button" onClick={() => void signInWithGoogle()}>
        Sign in
      </button>
      <button type="button" onClick={() => void signOut()}>
        Sign out
      </button>
      <button type="button" onClick={clearError}>
        Clear error
      </button>
      <button type="button" onClick={clearSessionExpired}>
        Clear expired
      </button>
    </div>
  );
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

describe("AuthProvider and useAuth", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("transitions from initializing to authenticated and unauthenticated", async () => {
    const adapter = createMemoryAuthAdapter({
      initialState: "initializing",
      isEmulator: true,
    });
    const queryClient = createTestQueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={adapter}>
          <AuthProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("status")).toHaveTextContent("initializing");
    expect(screen.getByTestId("uid")).toHaveTextContent("none");
    expect(screen.getByTestId("emulator")).toHaveTextContent("true");

    act(() => {
      adapter.emitAuthState(USER_A);
    });

    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");
    expect(screen.getByTestId("uid")).toHaveTextContent("uid-alice");

    act(() => {
      adapter.emitAuthState(null);
    });

    expect(screen.getByTestId("status")).toHaveTextContent("unauthenticated");
    expect(screen.getByTestId("uid")).toHaveTextContent("none");
  });

  it("evicts user-scoped caches on sign-out and sign-in while preserving global modules, and clears all caches on UID switch", async () => {
    const adapter = createMemoryAuthAdapter({
      initialState: USER_A,
    });
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(["users", "me", USER_A.uid], { id: USER_A.uid });
    queryClient.setQueryData(["catalog", "resources", "RES-1"], { id: "RES-1" });
    queryClient.setQueryData(["catalog", "resources", "personal"], [{ id: "RES-P1" }]);
    queryClient.setQueryData(["catalog", "resources", "global"], [{ id: "RES-G1" }]);
    queryClient.setQueryData(["catalog", "modules", "personal"], [{ id: "MOD-PERSONAL" }]);
    queryClient.setQueryData(["catalog", "modules", "detail", "MOD-1"], { id: "MOD-1" });
    queryClient.setQueryData(["catalog", "modules", "global"], [{ id: "MOD-1" }]);

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={adapter}>
          <AuthProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(queryClient.getQueryData(["users", "me", USER_A.uid])).toBeDefined();
    expect(queryClient.getQueryData(["catalog", "resources", "RES-1"])).toBeDefined();
    expect(queryClient.getQueryData(["catalog", "resources", "personal"])).toBeDefined();
    expect(queryClient.getQueryData(["catalog", "resources", "global"])).toBeDefined();
    expect(queryClient.getQueryData(["catalog", "modules", "personal"])).toBeDefined();
    expect(queryClient.getQueryData(["catalog", "modules", "detail", "MOD-1"])).toBeDefined();
    expect(queryClient.getQueryData(["catalog", "modules", "global"])).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(queryClient.getQueryData(["users", "me", USER_A.uid])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "resources", "RES-1"])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "resources", "personal"])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "resources", "global"])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "modules", "personal"])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "modules", "detail", "MOD-1"])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "modules", "global"])).toEqual([{ id: "MOD-1" }]);

    // Simulate a signed-out visit leaving a stale detail query (e.g. anonymous 404) before sign-in.
    queryClient.setQueryData(["catalog", "modules", "detail", "MOD-1"], { id: "stale-404" });
    act(() => {
      adapter.emitAuthState(USER_A);
    });
    expect(queryClient.getQueryData(["catalog", "modules", "detail", "MOD-1"])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "modules", "global"])).toEqual([{ id: "MOD-1" }]);

    queryClient.setQueryData(["users", "me", USER_A.uid], { id: USER_A.uid });
    queryClient.setQueryData(["catalog", "modules", "global"], [{ id: "MOD-1" }]);

    act(() => {
      adapter.emitAuthState(USER_B);
    });

    expect(queryClient.getQueryData(["users", "me", USER_A.uid])).toBeUndefined();
    expect(queryClient.getQueryData(["catalog", "modules", "global"])).toBeUndefined();
    expect(screen.getByTestId("uid")).toHaveTextContent("uid-bob");
  });

  it("wires configureHttpAuth and flags sessionExpired on unrecoverable 401 without clearing active auth state", async () => {
    const adapter = createMemoryAuthAdapter({
      initialState: USER_A,
      initialToken: "expired-tok",
      refreshedToken: "expired-tok",
    });
    const queryClient = createTestQueryClient();

    server.use(
      http.get("http://localhost:8000/v1/protected", ({ request: req }) => {
        if (req.headers.get("Authorization") === "Bearer valid-tok") {
          return HttpResponse.json({ ok: true });
        }
        return HttpResponse.json(
          { title: "Unauthorized", status: 401, detail: "Expired", error_code: "unauthorized" },
          { status: 401 },
        );
      }),
    );

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={adapter}>
          <AuthProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await expect(
      request("/v1/protected", { schema: z.object({ ok: z.boolean() }) }),
    ).rejects.toBeInstanceOf(ApiRequestError);

    await waitFor(() => {
      expect(screen.getByTestId("expired")).toHaveTextContent("true");
    });
    expect(screen.getByTestId("status")).toHaveTextContent("authenticated");

    await user.click(screen.getByRole("button", { name: "Clear expired" }));
    expect(screen.getByTestId("expired")).toHaveTextContent("false");

    adapter.setTokens({ current: "stale-tok", refreshed: "valid-tok" });
    await expect(
      request("/v1/protected", { schema: z.object({ ok: z.boolean() }) }),
    ).resolves.toEqual({ ok: true });
    expect(screen.getByTestId("expired")).toHaveTextContent("false");
  });

  it("normalizes redirect result errors and sign-in errors into lastError", async () => {
    const adapter = createMemoryAuthAdapter({
      initialState: null,
      redirectResultError: new AuthError("webview_disallowed", "Open in Safari"),
      signInError: new AuthError("popup_blocked", "Popup blocked"),
    });
    const queryClient = createTestQueryClient();
    const user = userEvent.setup();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={adapter}>
          <AuthProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("error")).toHaveTextContent("webview_disallowed:Open in Safari");
    });

    await user.click(screen.getByRole("button", { name: "Clear error" }));
    expect(screen.getByTestId("error")).toHaveTextContent("none");

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByTestId("error")).toHaveTextContent("popup_blocked:Popup blocked");
  });
});
