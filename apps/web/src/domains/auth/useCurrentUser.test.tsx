import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

import { type AuthUser } from "@/domains/auth/authAdapter";
import { AuthProvider } from "@/domains/auth/authContext";
import { createMemoryAuthAdapter } from "@/domains/auth/memoryAuthAdapter";
import { useCurrentUser } from "@/domains/auth/useCurrentUser";
import { ApiRequestError } from "@/lib/http/errors";
import { resetHttpAuth } from "@/lib/http/request";
import { server } from "@/test/setup";

const AUTH_USER: AuthUser = {
  uid: "uid-123",
  email: "learner@example.com",
  displayName: "Learner",
  photoURL: null,
};

const API_USER_PAYLOAD = {
  id: "uid-123",
  email: "learner@example.com",
  email_verified: true,
  display_name: "Learner",
  avatar_url: null,
  auth_providers: ["google.com"],
  status: "active" as const,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  last_seen_at: "2026-01-01T00:00:00Z",
};

function CurrentUserProbe() {
  const query = useCurrentUser();

  if (query.fetchStatus === "idle" && query.isPending) {
    return <div data-testid="me-state">idle</div>;
  }
  if (query.isPending) {
    return <div data-testid="me-state">loading</div>;
  }
  if (query.isError) {
    const code = query.error instanceof ApiRequestError ? query.error.errorCode : "unknown";
    const status = query.error instanceof ApiRequestError ? query.error.status : 0;
    return <div data-testid="me-state">{`error:${status}:${code}`}</div>;
  }
  return <div data-testid="me-state">{`ready:${query.data.id}:${query.data.status}`}</div>;
}

describe("useCurrentUser", () => {
  afterEach(() => {
    resetHttpAuth();
  });

  it("stays disabled while initializing or unauthenticated", () => {
    let calls = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => {
        calls += 1;
        return HttpResponse.json(API_USER_PAYLOAD);
      }),
    );

    const initAdapter = createMemoryAuthAdapter({ initialState: "initializing" });
    const queryClient = new QueryClient();

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={initAdapter}>
          <CurrentUserProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("me-state")).toHaveTextContent("idle");
    expect(calls).toBe(0);

    const anonAdapter = createMemoryAuthAdapter({ initialState: null });
    rerender(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={anonAdapter}>
          <CurrentUserProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("me-state")).toHaveTextContent("idle");
    expect(calls).toBe(0);
  });

  it("fetches and validates GET /v1/me when authenticated", async () => {
    let seenAuth: string | null = null;
    server.use(
      http.get("http://localhost:8000/v1/me", ({ request: req }) => {
        seenAuth = req.headers.get("Authorization");
        return HttpResponse.json(API_USER_PAYLOAD);
      }),
    );

    const adapter = createMemoryAuthAdapter({
      initialState: AUTH_USER,
      initialToken: "valid-firebase-jwt",
    });
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={adapter}>
          <CurrentUserProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("me-state")).toHaveTextContent("ready:uid-123:active");
    });
    expect(seenAuth).toBe("Bearer valid-firebase-jwt");
  });

  it("does not retry 403 account_disabled and surfaces the ProblemDetail error", async () => {
    let calls = 0;
    server.use(
      http.get("http://localhost:8000/v1/me", () => {
        calls += 1;
        return HttpResponse.json(
          {
            title: "Account disabled",
            status: 403,
            detail: "Your account has been disabled.",
            error_code: "account_disabled",
          },
          { status: 403 },
        );
      }),
    );

    const adapter = createMemoryAuthAdapter({ initialState: AUTH_USER });
    const queryClient = new QueryClient();

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider adapter={adapter}>
          <CurrentUserProbe />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("me-state")).toHaveTextContent("error:403:account_disabled");
    });
    expect(calls).toBe(1);
  });
});
